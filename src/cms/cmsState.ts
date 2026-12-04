import { useEffect, useState } from 'react';
import { RealtimeChannel } from '@supabase/supabase-js';
import { COMPANY_INFO, IMAGES } from '../data/company';
import { PROJECT_CATEGORIES, PROJECTS_DATA } from '../data/projects';
import { SERVICE_CATEGORIES, SERVICES_DATA } from '../data/services';
import { TRANSLATIONS } from '../translations';
import {
  buildInitialRelationalMetadata,
  diagnoseSupabaseConnection,
  fetchSnapshotFromSupabase,
  getSupabaseClient,
  SupabaseDiagnosticResult,
  syncSnapshotToSupabase,
} from './supabaseClient';
import {
  AdminRoleRecord,
  AuditLogRecord,
  CmsContentSnapshot,
  ContentBackupRecord,
} from './types';

const LOCAL_CACHE_KEY = 'lamsat_roya_cms_snapshot_v1';
const BROADCAST_CHANNEL_NAME = 'lamsat_roya_cms_live_channel';

function deepClone<T>(val: T): T {
  return JSON.parse(JSON.stringify(val));
}

function deepAssign(target: any, source: any) {
  if (!source || typeof source !== 'object') return;
  for (const key of Object.keys(source)) {
    const srcVal = source[key];
    if (Array.isArray(srcVal)) {
      target[key] = deepClone(srcVal);
    } else if (
      srcVal &&
      typeof srcVal === 'object' &&
      target[key] &&
      typeof target[key] === 'object'
    ) {
      deepAssign(target[key], srcVal);
    } else if (srcVal !== undefined) {
      target[key] = srcVal;
    }
  }
}

/**
 * Identifies static CDN/edge hosts where Express `/api/*` routes do not exist
 * (and instead rewrite to SPA `index.html`).
 */
export function isStaticHost(hostname?: string): boolean {
  const h =
    hostname ??
    (typeof window !== 'undefined' ? window.location.hostname : '');
  if (!h) return false;
  return (
    h.endsWith('.vercel.app') ||
    h.endsWith('.pages.dev') ||
    h.endsWith('.workers.dev') ||
    h.endsWith('.netlify.app')
  );
}

/**
 * Resolves which snapshot is authoritative when comparing a local snapshot vs. a fresh DB snapshot.
 * Never allows unverified local cache/baseline state to block newer or equal DB state.
 */
export function reconcileAuthoritativeSnapshot(
  localSnap: CmsContentSnapshot,
  remoteSnap: CmsContentSnapshot | null,
  localIsVerifiedDb = false
): CmsContentSnapshot {
  if (!remoteSnap || !remoteSnap.companyInfo) {
    return localSnap;
  }
  if (!localIsVerifiedDb) {
    return remoteSnap;
  }
  const remoteTime = Date.parse(remoteSnap.updatedAt || '') || 0;
  const localTime = Date.parse(localSnap.updatedAt || '') || 0;
  if (remoteTime > localTime) {
    return remoteSnap;
  }
  if (remoteTime === localTime && remoteSnap.version >= localSnap.version) {
    return remoteSnap;
  }
  return localSnap;
}

/**
 * Propagates an image URL replacement across `services`, `projects`, and `mediaAssets`
 * whenever a shared image asset or service/project image is replaced.
 */
export function propagateImageReplacementInSnapshot(
  snapshot: CmsContentSnapshot,
  oldUrl: string,
  newUrl: string,
  assetKey?: string
): CmsContentSnapshot {
  const next = deepClone(snapshot);
  const now = new Date().toISOString();

  if (oldUrl && oldUrl !== newUrl) {
    next.services = next.services.map((srv) => ({
      ...srv,
      image: srv.image === oldUrl ? newUrl : srv.image,
      relatedImages: srv.relatedImages.map((u) => (u === oldUrl ? newUrl : u)),
    }));

    next.projects = next.projects.map((prj) => ({
      ...prj,
      coverImage: prj.coverImage === oldUrl ? newUrl : prj.coverImage,
      gallery: prj.gallery.map((u) => (u === oldUrl ? newUrl : u)),
    }));

    if (next.companyInfo.seo?.ogImage === oldUrl) {
      next.companyInfo.seo.ogImage = newUrl;
    }
  }

  if (Array.isArray(next.mediaAssets)) {
    let matched = false;
    next.mediaAssets = next.mediaAssets.map((asset) => {
      if (
        (assetKey && asset.assetKey === assetKey) ||
        (oldUrl && asset.url === oldUrl)
      ) {
        matched = true;
        return { ...asset, url: newUrl, updatedAt: now };
      }
      return asset;
    });

    if (!matched && assetKey) {
      next.mediaAssets.push({
        id: `asset-${assetKey}`,
        assetKey,
        labelAr: assetKey,
        sectionName: 'صور الموقع',
        url: newUrl,
        mimeType: newUrl.toLowerCase().includes('.png')
          ? 'image/png'
          : 'image/webp',
        updatedAt: now,
      });
    }
  }

  return next;
}

/**
 * Synchronizes `mediaAssets` records with current `images`, `logoUrl`, and `faviconUrl`.
 */
function syncMediaAssetsWithSnapshot(snapshot: CmsContentSnapshot): CmsContentSnapshot {
  const next = deepClone(snapshot);
  const now = next.updatedAt || new Date().toISOString();
  const assetMap = new Map(
    (next.mediaAssets || []).map((m) => [m.assetKey, { ...m }])
  );

  const upsertAsset = (key: string, url: string) => {
    const existing = assetMap.get(key);
    if (existing) {
      if (existing.url !== url) {
        assetMap.set(key, { ...existing, url, updatedAt: now });
      }
    } else {
      assetMap.set(key, {
        id: `asset-${key}`,
        assetKey: key,
        labelAr: key,
        sectionName: 'صور الموقع',
        url,
        mimeType: url.toLowerCase().includes('.png') ? 'image/png' : 'image/webp',
        updatedAt: now,
      });
    }
  };

  if (next.companyInfo.logoUrl) upsertAsset('logoUrl', next.companyInfo.logoUrl);
  if (next.companyInfo.faviconUrl) upsertAsset('faviconUrl', next.companyInfo.faviconUrl);
  for (const [k, v] of Object.entries(next.images || {})) {
    if (typeof v === 'string' && v) upsertAsset(k, v);
  }

  next.mediaAssets = Array.from(assetMap.values());
  return next;
}

/**
 * Captures the exact current live modules as a normalized CmsContentSnapshot
 */
export function captureInitialSnapshot(): CmsContentSnapshot {
  const imagesCopy = deepClone(IMAGES) as Record<string, string>;
  const companyCopy = deepClone(COMPANY_INFO);
  const { pages, sections, mediaAssets } = buildInitialRelationalMetadata(
    imagesCopy,
    companyCopy.logoUrl || '/logo.png',
    companyCopy.faviconUrl || '/favicon.png'
  );

  return {
    version: 1,
    updatedAt: '2026-01-01T00:00:00.000Z',
    updatedBy: 'lmstrwyalldykwr@gmail.com',
    companyInfo: companyCopy,
    images: imagesCopy,
    services: deepClone(SERVICES_DATA),
    serviceCategories: deepClone(SERVICE_CATEGORIES),
    projects: deepClone(PROJECTS_DATA),
    projectCategories: deepClone(PROJECT_CATEGORIES),
    translations: deepClone(TRANSLATIONS) as {
      ar: Record<string, any>;
      en: Record<string, any>;
    },
    pages,
    sections,
    mediaAssets,
  };
}

export const buildSnapshotFromLiveModules = captureInitialSnapshot;

const ADMIN_TOKEN_STORAGE_KEY = 'lamsat_roya_admin_session_token';

export function getAdminSessionToken(): string | null {
  try {
    if (typeof window !== 'undefined') {
      return window.localStorage.getItem(ADMIN_TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore
  }
  return null;
}

export function setAdminSessionToken(token: string | null) {
  try {
    if (typeof window !== 'undefined') {
      if (token) {
        window.localStorage.setItem(ADMIN_TOKEN_STORAGE_KEY, token);
      } else {
        window.localStorage.removeItem(ADMIN_TOKEN_STORAGE_KEY);
      }
    }
  } catch {
    // Ignore
  }
}

export const INITIAL_BASELINE_SNAPSHOT: CmsContentSnapshot = captureInitialSnapshot();

let currentSnapshot: CmsContentSnapshot = deepClone(INITIAL_BASELINE_SNAPSHOT);
let snapshotVerifiedFromDb = false;
let currentAuditLogs: AuditLogRecord[] = [];
let currentBackups: ContentBackupRecord[] = [];
let currentAdmins: AdminRoleRecord[] = [
  {
    id: 'admin-primary',
    email: 'lmstrwyalldykwr@gmail.com',
    role: 'super_admin',
    permissions: ['all'],
    lastLoginAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
];

let realtimeConnected = false;
let supabaseConnected = false;
let supabaseDiagnostics: SupabaseDiagnosticResult | null = null;
let activeChannel: RealtimeChannel | null = null;
let broadcastChannel: BroadcastChannel | null = null;
let initialized = false;
let refreshDebounceTimer: ReturnType<typeof setTimeout> | null = null;

const listeners = new Set<() => void>();

function notifyListeners() {
  listeners.forEach((fn) => fn());
}

/**
 * Applies a CmsContentSnapshot directly into the live imported objects
 * (`COMPANY_INFO`, `IMAGES`, `SERVICES_DATA`, `PROJECTS_DATA`, `TRANSLATIONS`)
 * so that all existing site components render the updated database values
 * with zero visual layout changes.
 */
export function applySnapshotToLiveModules(
  snapshot: CmsContentSnapshot,
  persistCache = true
) {
  if (!snapshot || !snapshot.companyInfo) return;

  // 1. Update IMAGES in-place
  if (snapshot.images) {
    Object.keys(snapshot.images).forEach((k) => {
      (IMAGES as Record<string, string>)[k] = snapshot.images[k];
    });
  }

  // 2. Update COMPANY_INFO in-place
  deepAssign(COMPANY_INFO, snapshot.companyInfo);

  // 3. Update SERVICES_DATA & SERVICE_CATEGORIES in-place
  if (Array.isArray(snapshot.services)) {
    SERVICES_DATA.splice(0, SERVICES_DATA.length, ...deepClone(snapshot.services));
  }
  if (Array.isArray(snapshot.serviceCategories)) {
    SERVICE_CATEGORIES.splice(
      0,
      SERVICE_CATEGORIES.length,
      ...deepClone(snapshot.serviceCategories)
    );
  }

  // 4. Update PROJECTS_DATA & PROJECT_CATEGORIES in-place
  if (Array.isArray(snapshot.projects)) {
    PROJECTS_DATA.splice(0, PROJECTS_DATA.length, ...deepClone(snapshot.projects));
  }
  if (Array.isArray(snapshot.projectCategories)) {
    PROJECT_CATEGORIES.splice(
      0,
      PROJECT_CATEGORIES.length,
      ...deepClone(snapshot.projectCategories)
    );
  }

  // 5. Update TRANSLATIONS in-place
  if (snapshot.translations?.ar) {
    deepAssign(TRANSLATIONS.ar, snapshot.translations.ar);
  }
  if (snapshot.translations?.en) {
    deepAssign(TRANSLATIONS.en, snapshot.translations.en);
  }

  // 6. Sync DOM SEO & Favicon tags if running in browser
  if (typeof document !== 'undefined') {
    const lang = (document.documentElement.lang === 'en' ? 'en' : 'ar') as 'ar' | 'en';
    const seo = snapshot.companyInfo.seo;
    if (seo) {
      if (window.location.pathname === '/') {
        const legacyHomeTitleAr =
          'مؤسسة لمسة رؤيا للديكور | تصميم داخلي وديكورات بالمدينة المنورة';
        const resolvedTitleAr =
          !seo.titleAr || seo.titleAr === legacyHomeTitleAr
            ? 'مؤسسة لمسة رؤيا للديكور'
            : seo.titleAr;
        const resolvedTitle = lang === 'ar' ? resolvedTitleAr : seo.titleEn;
        document.title = resolvedTitle;
        const ogTitle = document.querySelector('meta[property="og:title"]');
        if (ogTitle) {
          ogTitle.setAttribute('content', resolvedTitle);
        }
        const twitterTitle = document.querySelector('meta[name="twitter:title"]');
        if (twitterTitle) {
          twitterTitle.setAttribute('content', resolvedTitle);
        }
      }
      const metaDesc = document.querySelector('meta[name="description"]');
      if (metaDesc && window.location.pathname === '/') {
        metaDesc.setAttribute(
          'content',
          lang === 'ar' ? seo.descriptionAr : seo.descriptionEn
        );
      }
      const metaKeywords = document.querySelector('meta[name="keywords"]');
      if (metaKeywords && seo.keywords) {
        metaKeywords.setAttribute('content', seo.keywords);
      }
    }
    if (snapshot.companyInfo.faviconUrl) {
      const fav = document.querySelector('link[rel="icon"]');
      if (fav) {
        fav.setAttribute('href', snapshot.companyInfo.faviconUrl);
      }
    }
  }

  currentSnapshot = deepClone(snapshot);
  if (persistCache) {
    try {
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(LOCAL_CACHE_KEY, JSON.stringify(currentSnapshot));
      }
    } catch {
      // Ignore storage quota errors
    }
  }

  notifyListeners();
}

export function getCurrentSnapshot(): CmsContentSnapshot {
  return currentSnapshot;
}

export function getSupabaseDiagnostics(): SupabaseDiagnosticResult | null {
  return supabaseDiagnostics;
}

export async function runSupabaseDiagnostics(): Promise<SupabaseDiagnosticResult> {
  const diag = await diagnoseSupabaseConnection();
  supabaseDiagnostics = diag;
  supabaseConnected = diag.reachable && diag.tablesReady;
  notifyListeners();
  return diag;
}

export function getCmsMetadata() {
  return {
    auditLogs: currentAuditLogs,
    backups: currentBackups,
    admins: currentAdmins,
    realtimeConnected,
    supabaseConnected,
    supabaseDiagnostics,
    snapshotVerifiedFromDb,
  };
}

/**
 * Pulls latest authoritative snapshot from Supabase (no-store) and updates live site modules.
 */
export async function refreshSnapshotFromSupabase(): Promise<CmsContentSnapshot | null> {
  const remoteSnap = await fetchSnapshotFromSupabase(INITIAL_BASELINE_SNAPSHOT);
  if (!remoteSnap) return null;

  const reconciled = reconcileAuthoritativeSnapshot(
    currentSnapshot,
    remoteSnap,
    snapshotVerifiedFromDb
  );
  snapshotVerifiedFromDb = true;
  supabaseConnected = true;
  applySnapshotToLiveModules(reconciled, true);
  return reconciled;
}

function scheduleSupabaseRefresh() {
  if (refreshDebounceTimer) clearTimeout(refreshDebounceTimer);
  refreshDebounceTimer = setTimeout(() => {
    refreshSnapshotFromSupabase().catch(() => {
      // Ignore transient network errors
    });
  }, 150);
}

/**
 * Initializes multi-transport real-time synchronization:
 * 1. Cross-tab BroadcastChannel + local cache warm-up (only if unverified; authoritative DB overrides)
 * 2. Express backend (/api/cms/state + /api/cms/stream) ONLY when not running on a static host
 * 3. Authoritative Supabase PostgreSQL fetch + Realtime (all content tables + broadcast)
 * 4. Visibility/focus revalidation so visitors always see the latest DB edits immediately
 */
export function initCmsRealtimeEngine() {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  // 1. Warm-up from local cache ONLY while DB response is in flight (marked unverified)
  try {
    const cached = window.localStorage.getItem(LOCAL_CACHE_KEY);
    if (cached) {
      const parsed = JSON.parse(cached) as CmsContentSnapshot;
      if (parsed && typeof parsed.version === 'number' && parsed.companyInfo) {
        applySnapshotToLiveModules(parsed, false);
      }
    }
  } catch {
    // Ignore invalid cache
  }

  // 2. Setup Cross-Tab BroadcastChannel & storage listener
  try {
    if ('BroadcastChannel' in window) {
      broadcastChannel = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
      broadcastChannel.onmessage = (ev) => {
        if (ev.data?.type === 'cms_update' && ev.data?.snapshot) {
          snapshotVerifiedFromDb = Boolean(ev.data?.verifiedDb);
          applySnapshotToLiveModules(ev.data.snapshot, true);
        }
      };
    }
    window.addEventListener('storage', (ev) => {
      if (ev.key === LOCAL_CACHE_KEY && ev.newValue) {
        try {
          const parsed = JSON.parse(ev.newValue) as CmsContentSnapshot;
          if (parsed && parsed.companyInfo) {
            applySnapshotToLiveModules(parsed, false);
          }
        } catch {
          // Ignore
        }
      }
    });
  } catch {
    // Ignore
  }

  const staticHost = isStaticHost();

  // 3. Express Backend (/api/cms/state + SSE) ONLY when running on full-stack Node host
  if (!staticHost) {
    fetch('/api/cms/state', { cache: 'no-store' })
      .then((res) => {
        const ct = res.headers.get('content-type') || '';
        return res.ok && ct.includes('application/json') ? res.json() : null;
      })
      .then((data) => {
        if (!data?.snapshot) return;
        snapshotVerifiedFromDb = true;
        applySnapshotToLiveModules(data.snapshot, true);
        if (Array.isArray(data.auditLogs)) currentAuditLogs = data.auditLogs;
        if (Array.isArray(data.backups)) currentBackups = data.backups;
        if (Array.isArray(data.admins)) currentAdmins = data.admins;
        realtimeConnected = true;
        notifyListeners();

        // Only open EventSource if Express /api/cms/state genuinely responded with JSON
        try {
          const es = new EventSource('/api/cms/stream');
          es.onopen = () => {
            realtimeConnected = true;
            notifyListeners();
          };
          es.onmessage = (event) => {
            try {
              const payload = JSON.parse(event.data);
              if (payload?.type === 'cms_update' && payload.snapshot) {
                if (Array.isArray(payload.auditLogs)) currentAuditLogs = payload.auditLogs;
                if (Array.isArray(payload.backups)) currentBackups = payload.backups;
                if (Array.isArray(payload.admins)) currentAdmins = payload.admins;
                snapshotVerifiedFromDb = true;
                applySnapshotToLiveModules(payload.snapshot, true);
              }
            } catch {
              // Ignore malformed SSE message
            }
          };
          es.onerror = () => {
            // Browser EventSource reconnects when server is online
          };
        } catch {
          // Ignore if EventSource unavailable
        }
      })
      .catch(() => {
        // Static/offline fallback handled by Supabase below
      });
  }

  // 4. Authoritative Supabase Hydration, Full Multi-Table Realtime & Background Diagnostics
  const bootSupabase = async () => {
    // CRITICAL: Fetch published snapshot FIRST in 1 parallel round-trip (~150-300ms)
    // Never block visitor page updates behind admin diagnostics!
    const refreshed = await refreshSnapshotFromSupabase();
    if (!refreshed && staticHost) {
      // Run lightweight background check so diagnostics reflect network/table status if empty/unreachable
      runSupabaseDiagnostics().catch(() => {
        // Ignore
      });
    }

    if (!activeChannel) {
      const supabase = getSupabaseClient();
      const channel = supabase
        .channel('lamsat_roya_cms_realtime', {
          config: {
            broadcast: { self: false },
          },
        })
        .on('broadcast', { event: 'cms_state_updated' }, (payload) => {
          const snap = payload?.payload?.snapshot as CmsContentSnapshot | undefined;
          if (snap && snap.companyInfo) {
            snapshotVerifiedFromDb = true;
            supabaseConnected = true;
            applySnapshotToLiveModules(snap, true);
          } else {
            scheduleSupabaseRefresh();
          }
        })
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'site_settings' },
          (payload: any) => {
            const raw = payload?.new?.raw_json as CmsContentSnapshot | undefined;
            if (raw && raw.companyInfo) {
              snapshotVerifiedFromDb = true;
              supabaseConnected = true;
              applySnapshotToLiveModules(raw, true);
            } else {
              scheduleSupabaseRefresh();
            }
          }
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'texts' },
          () => scheduleSupabaseRefresh()
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'media_assets' },
          () => scheduleSupabaseRefresh()
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'services' },
          () => scheduleSupabaseRefresh()
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'projects' },
          () => scheduleSupabaseRefresh()
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'contact_info' },
          () => scheduleSupabaseRefresh()
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'pages' },
          () => scheduleSupabaseRefresh()
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'sections' },
          () => scheduleSupabaseRefresh()
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'links_buttons' },
          () => scheduleSupabaseRefresh()
        )
        .subscribe((status) => {
          if (status === 'SUBSCRIBED') {
            supabaseConnected = true;
            realtimeConnected = true;
            notifyListeners();
          }
        });

      activeChannel = channel;
    }

    // Revalidate whenever a visitor switches back to the tab, focuses window, or restores from mobile bfcache
    const onFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        refreshSnapshotFromSupabase().catch(() => {
          // Ignore transient error
        });
      }
    };
    window.addEventListener('visibilitychange', onFocusOrVisible);
    window.addEventListener('focus', onFocusOrVisible);
    window.addEventListener('pageshow', () => {
      refreshSnapshotFromSupabase().catch(() => {
        // Ignore transient error
      });
    });
  };

  bootSupabase().catch(() => {
    // Non-fatal; diagnostics record exact reason
  });
}

/**
 * Publishes an updated CmsContentSnapshot from the Admin Dashboard.
 * CRITICAL: On static production hosts (Vercel), changes are ONLY committed
 * after verified persistence in Supabase (Read-After-Write check).
 * Never caches failed writes into localStorage or claims fake success.
 */
export async function publishCmsSnapshot(
  nextSnapshot: CmsContentSnapshot,
  summaryAr = 'تحديث محتوى الموقع من لوحة التحكم',
  targetSection = 'عام',
  actionType: AuditLogRecord['actionType'] = 'update',
  createBackup = true,
  authToken: string | null = getAdminSessionToken()
): Promise<{
  ok: boolean;
  version: number;
  snapshot: CmsContentSnapshot;
  supabaseSynced: boolean;
  message: string;
  error?: string;
}> {
  let prepared = syncMediaAssetsWithSnapshot({
    ...deepClone(nextSnapshot),
    version: (currentSnapshot.version || 1) + 1,
    updatedAt: new Date().toISOString(),
  });

  // Also propagate any changed shared image keys across services & projects automatically
  if (currentSnapshot.images && prepared.images) {
    for (const [key, newVal] of Object.entries(prepared.images)) {
      const oldVal = currentSnapshot.images[key];
      if (oldVal && newVal && oldVal !== newVal) {
        prepared = propagateImageReplacementInSnapshot(prepared, oldVal, newVal, key);
      }
    }
  }

  const now = prepared.updatedAt;
  const newLog: AuditLogRecord = {
    id: `log-${Date.now()}`,
    adminEmail: prepared.updatedBy || 'lmstrwyalldykwr@gmail.com',
    actionType,
    targetSection,
    summaryAr,
    createdAt: now,
  };
  const nextAuditLogs = [newLog, ...currentAuditLogs].slice(0, 100);
  const nextBackups = createBackup
    ? [
        {
          id: `backup-v${prepared.version}-${Date.now()}`,
          versionNumber: prepared.version,
          labelAr: `${targetSection}: ${summaryAr}`,
          createdBy: prepared.updatedBy || 'lmstrwyalldykwr@gmail.com',
          createdAt: now,
          snapshot: deepClone(prepared),
        },
        ...currentBackups,
      ].slice(0, 25)
    : currentBackups;

  const staticHost = isStaticHost();
  let serverSaved = false;

  // 1. If running on full-stack Express host, persist via backend API first
  if (!staticHost) {
    try {
      const res = await fetch('/api/admin/cms/publish', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        body: JSON.stringify({
          snapshot: prepared,
          summaryAr,
          targetSection,
          actionType,
          createBackup,
        }),
      });
      const ct = res.headers.get('content-type') || '';
      if (res.ok && ct.includes('application/json')) {
        const data = await res.json();
        serverSaved = true;
        if (Array.isArray(data.auditLogs)) currentAuditLogs = data.auditLogs;
        if (Array.isArray(data.backups)) currentBackups = data.backups;
        if (Array.isArray(data.admins)) currentAdmins = data.admins;
      }
    } catch {
      // Static/non-Express fallback goes straight to Supabase verification below
    }
  }

  // 2. Persist to Supabase PostgreSQL tables & verify Read-After-Write
  const supaRes = await syncSnapshotToSupabase(
    prepared,
    activeChannel,
    nextAuditLogs,
    nextBackups
  );

  if (supaRes.syncedTables && supaRes.verifiedWrite) {
    supabaseConnected = true;
    realtimeConnected = true;
  }

  // CRITICAL SAFEGUARD:
  // If we are on a static production host (or Express backend didn't save),
  // Supabase MUST verify persistence before we commit locally or report success!
  if (!serverSaved && (!supaRes.syncedTables || !supaRes.verifiedWrite)) {
    supabaseConnected = false;
    runSupabaseDiagnostics().catch(() => {
      // Refresh diagnostic details in background
    });
    return {
      ok: false,
      version: currentSnapshot.version,
      snapshot: currentSnapshot,
      supabaseSynced: false,
      message:
        supaRes.error ||
        'لم يتم حفظ التعديلات في قاعدة بيانات Supabase! لن تظهر التغييرات للزوار حتى يتم إصلاح الاتصال بقاعدة البيانات.',
      error:
        supaRes.error ||
        'فشل الحفظ والتحقق من كتابة البيانات في قاعدة بيانات Supabase.',
    };
  }

  // 3. Persistence verified! Commit state, audit logs, backups, and live modules + broadcast
  if (!serverSaved) {
    currentAuditLogs = nextAuditLogs;
    currentBackups = nextBackups;
  }
  snapshotVerifiedFromDb = true;
  applySnapshotToLiveModules(prepared, true);

  try {
    broadcastChannel?.postMessage({
      type: 'cms_update',
      snapshot: prepared,
      verifiedDb: true,
    });
  } catch {
    // Ignore
  }

  return {
    ok: true,
    version: prepared.version,
    snapshot: prepared,
    supabaseSynced: supaRes.syncedTables && supaRes.verifiedWrite,
    message: supaRes.syncedTables
      ? 'تم الحفظ في قاعدة بيانات Supabase وتحديث الموقع المباشر لجميع الزوار لحظياً (Real-Time).'
      : 'تم الحفظ والنشر بنجاح على الخادم وتحديث الموقع لحظياً.',
    error: supaRes.syncedTables ? undefined : supaRes.error,
  };
}

/**
 * React hook that subscribes any component to live CMS updates
 */
export function useCmsState() {
  const [, setTick] = useState(0);

  useEffect(() => {
    initCmsRealtimeEngine();
    const onUpdate = () => setTick((t) => t + 1);
    listeners.add(onUpdate);
    return () => {
      listeners.delete(onUpdate);
    };
  }, []);

  return {
    snapshot: currentSnapshot,
    ...getCmsMetadata(),
  };
}
