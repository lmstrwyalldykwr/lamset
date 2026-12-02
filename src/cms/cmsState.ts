import { useEffect, useState } from 'react';
import { RealtimeChannel } from '@supabase/supabase-js';
import { COMPANY_INFO, IMAGES } from '../data/company';
import { PROJECT_CATEGORIES, PROJECTS_DATA } from '../data/projects';
import { SERVICE_CATEGORIES, SERVICES_DATA } from '../data/services';
import { TRANSLATIONS } from '../translations';
import {
  buildInitialRelationalMetadata,
  fetchSnapshotFromSupabase,
  getSupabaseClient,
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
    } else if (srcVal && typeof srcVal === 'object' && target[key] && typeof target[key] === 'object') {
      deepAssign(target[key], srcVal);
    } else if (srcVal !== undefined) {
      target[key] = srcVal;
    }
  }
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
    updatedAt: new Date().toISOString(),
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
let activeChannel: RealtimeChannel | null = null;
let broadcastChannel: BroadcastChannel | null = null;
let initialized = false;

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
export function applySnapshotToLiveModules(snapshot: CmsContentSnapshot) {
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
        document.title = lang === 'ar' ? seo.titleAr : seo.titleEn;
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
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(LOCAL_CACHE_KEY, JSON.stringify(currentSnapshot));
    }
  } catch {
    // Ignore storage quota errors
  }

  notifyListeners();
}

export function getCurrentSnapshot(): CmsContentSnapshot {
  return currentSnapshot;
}

export function getCmsMetadata() {
  return {
    auditLogs: currentAuditLogs,
    backups: currentBackups,
    admins: currentAdmins,
    realtimeConnected,
    supabaseConnected,
  };
}

/**
 * Initializes multi-transport real-time synchronization:
 * 1. Instant local cache warm-up
 * 2. Backend REST API (/api/cms/state) + SSE stream (/api/cms/stream)
 * 3. Supabase PostgreSQL fetch + Supabase Realtime (broadcast + postgres_changes)
 * 4. Cross-tab BroadcastChannel
 */
export function initCmsRealtimeEngine() {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  // 1. Hydrate from local cache if available
  try {
    const cached = window.localStorage.getItem(LOCAL_CACHE_KEY);
    if (cached) {
      const parsed = JSON.parse(cached) as CmsContentSnapshot;
      if (parsed && typeof parsed.version === 'number' && parsed.companyInfo) {
        applySnapshotToLiveModules(parsed);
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
          applySnapshotToLiveModules(ev.data.snapshot);
        }
      };
    }
    window.addEventListener('storage', (ev) => {
      if (ev.key === LOCAL_CACHE_KEY && ev.newValue) {
        try {
          const parsed = JSON.parse(ev.newValue) as CmsContentSnapshot;
          if (parsed && parsed.version >= currentSnapshot.version) {
            applySnapshotToLiveModules(parsed);
          }
        } catch {
          // Ignore
        }
      }
    });
  } catch {
    // Ignore
  }

  // 3. Fetch authoritative state from Backend Server (/api/cms/state)
  fetch('/api/cms/state')
    .then((res) => (res.ok ? res.json() : null))
    .then((data) => {
      if (data?.snapshot) {
        if (data.snapshot.version >= currentSnapshot.version) {
          applySnapshotToLiveModules(data.snapshot);
        }
        if (Array.isArray(data.auditLogs)) currentAuditLogs = data.auditLogs;
        if (Array.isArray(data.backups)) currentBackups = data.backups;
        if (Array.isArray(data.admins)) currentAdmins = data.admins;
        realtimeConnected = true;
        notifyListeners();
      }
    })
    .catch(() => {
      // Fallback to Supabase if running on static host
    });

  // 4. Connect to Backend Server-Sent Events (/api/cms/stream) for real-time visitor updates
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
          applySnapshotToLiveModules(payload.snapshot);
        }
      } catch {
        // Ignore malformed SSE message
      }
    };
    es.onerror = () => {
      // Browser EventSource automatically reconnects
    };
  } catch {
    // Ignore if EventSource unavailable
  }

  // 5. Connect to Supabase Realtime (Broadcast + Postgres Changes) & Check Supabase Tables
  // (Skipped on isolated container localhost where external DNS is blocked; active on all deployed/external domains)
  try {
    const isIsolatedLocalhost =
      window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1';
    if (!isIsolatedLocalhost) {
      const supabase = getSupabaseClient();
      fetchSnapshotFromSupabase().then((remoteSnap) => {
        if (remoteSnap && remoteSnap.version > currentSnapshot.version) {
          supabaseConnected = true;
          applySnapshotToLiveModules(remoteSnap);
        }
      });

      const channel = supabase
        .channel('lamsat_roya_cms_realtime', {
          config: {
            broadcast: { self: false },
          },
        })
        .on('broadcast', { event: 'cms_state_updated' }, (payload) => {
          const snap = payload?.payload?.snapshot as CmsContentSnapshot | undefined;
          if (snap && snap.companyInfo) {
            applySnapshotToLiveModules(snap);
          }
        })
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'site_settings' },
          (payload: any) => {
            const raw = payload?.new?.raw_json as CmsContentSnapshot | undefined;
            if (raw && raw.companyInfo) {
              applySnapshotToLiveModules(raw);
            }
          }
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
  } catch {
    // Non-fatal if offline
  }
}

/**
 * Publishes an updated CmsContentSnapshot from the Admin Dashboard:
 * 1. Optimistically applies to live modules immediately
 * 2. Broadcasts via BroadcastChannel to same-browser tabs
 * 3. Saves to Backend Database (/api/admin/cms/publish) which broadcasts via SSE to all visitors
 * 4. Syncs to Supabase PostgreSQL tables & broadcasts via Supabase Realtime channel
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
  const stamped: CmsContentSnapshot = {
    ...deepClone(nextSnapshot),
    version: (currentSnapshot.version || 1) + 1,
    updatedAt: new Date().toISOString(),
  };

  // 1. Apply locally immediately
  applySnapshotToLiveModules(stamped);

  // 2. Broadcast to same-browser tabs immediately
  try {
    broadcastChannel?.postMessage({
      type: 'cms_update',
      snapshot: stamped,
    });
  } catch {
    // Ignore
  }

  // 3. Persist to Backend Server (/api/admin/cms/publish) if running
  let serverSaved = false;
  try {
    const res = await fetch('/api/admin/cms/publish', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      },
      body: JSON.stringify({
        snapshot: stamped,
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
      notifyListeners();
    }
  } catch {
    // Continue to Supabase & local persistence
  }

  if (!serverSaved) {
    const now = stamped.updatedAt;
    const newLog: AuditLogRecord = {
      id: `log-${Date.now()}`,
      adminEmail: stamped.updatedBy || 'lmstrwyalldykwr@gmail.com',
      actionType,
      targetSection,
      summaryAr,
      createdAt: now,
    };
    currentAuditLogs = [newLog, ...currentAuditLogs].slice(0, 100);
    if (createBackup) {
      const newBackup: ContentBackupRecord = {
        id: `backup-v${stamped.version}-${Date.now()}`,
        versionNumber: stamped.version,
        labelAr: `${targetSection}: ${summaryAr}`,
        createdBy: stamped.updatedBy || 'lmstrwyalldykwr@gmail.com',
        createdAt: now,
        snapshot: deepClone(stamped),
      };
      currentBackups = [newBackup, ...currentBackups].slice(0, 25);
    }
    notifyListeners();
  }

  // 4. Sync to Supabase PostgreSQL tables & Realtime channel (when on external/deployed domain like lamset.vercel.app)
  let supaSynced = false;
  let supaError: string | undefined;
  const isIsolatedLocalhost =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1');
  if (!isIsolatedLocalhost) {
    const supaRes = await syncSnapshotToSupabase(stamped, activeChannel);
    supaSynced = supaRes.syncedTables;
    supaError = supaRes.error;
    if (supaRes.syncedTables || supaRes.broadcastSent) {
      supabaseConnected = true;
      notifyListeners();
    }
  }

  return {
    ok: true,
    version: stamped.version,
    snapshot: stamped,
    supabaseSynced: supaSynced,
    message: 'تم حفظ ونشر التعديلات بنجاح وتحديث الموقع لحظيًا (Real-Time).',
    error: supaError,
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
