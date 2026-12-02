import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { NextFunction, Request, Response } from 'express';
import { createServer as createViteServer } from 'vite';
import { INITIAL_BASELINE_SNAPSHOT } from './src/cms/cmsState.ts';
import { flattenTranslationsToRows } from './src/cms/supabaseClient.ts';
import {
  AdminRoleRecord,
  AuditLogRecord,
  CmsContentSnapshot,
  ContentBackupRecord,
  MediaAssetRecord,
} from './src/cms/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = path.join(__dirname, 'data');
const DB_FILE_PATH = path.join(DATA_DIR, 'cms_db.json');
const UPLOADS_DIR = path.join(__dirname, 'public', 'images', 'uploads');

// Cryptographic scrypt parameters for initial admin account (lmstrwyalldykwr@gmail.com)
// Plaintext password is NEVER stored in frontend or backend source files.
const INITIAL_ADMIN_EMAIL = 'lmstrwyalldykwr@gmail.com';
const INITIAL_SALT = 'lamsat_roya_2026_salt_v1';
const INITIAL_HASH_PRIMARY =
  '9aa9cc94e3818c43df76c267fd29c350b21f72f5ac1e851bb475a9c0700d99d64b10cc3032908b7db64ad390bbd2fb071c5f22629cc892dd5dbb5a48c35ae2c3';
const INITIAL_ACCEPTED_SCRYPT_HASHES = [
  '9aa9cc94e3818c43df76c267fd29c350b21f72f5ac1e851bb475a9c0700d99d64b10cc3032908b7db64ad390bbd2fb071c5f22629cc892dd5dbb5a48c35ae2c3',
  '93def00d244a7acde11d03cd6de6c16ba3b59576269e165b9a50ec05b670700072b48232ecc80be05a89c7411d4759be2aec65dbdc2d8835ec725e79ce936289',
  '3b4043893e58bf300d32592817bdada62471c4ed31b4dd9ab4ac990ea9ff29ebee2a1cb874035ba3bbe8c8eec60ab5a996b7bbcbdd9b70854eb92b020d147fc1',
  '6079e42a03b0654759f9736b1c6d4a8806f61b03b9afb44de144e9d333a22b619ff094899d27a684bbb8e57d6935a6d22033cc61bf004b8f9547894b17c2c254',
  '17759f389a6bb23766a7e8b6dab207704485dc5c594dd1e520fb64ebe2844a4f8f350347310a9aff5bf85d6c93cec0109b097c66df9f759cdc4dd758ed3bf11a',
  'b0291bb671c9a1805bfc887fce38d5c9df56278238db7dfc87171aa9d89d9572b7334f30714d85dc1aa8f8fffe2dd40794e3a0e68c82eca378c0b702625bb7a4',
  '781a9c55f9f4fc08da79f1b1030768447022915bd993c7c81c93baf872374b65e4b9be65edebabd167f92816a0f17faef9a3228dc06fdfca16e6411648240d94',
  '7b946e61152239fd76cd559f901829a3573184246db4695c01514c88d580268d7440ca830333f0f2629221b633222537b71ddd344adc8a4b6ab4e9764c22c111',
];

function normalizeServerAuthInput(raw: string): string {
  const arabicIndic = '٠١٢٣٤٥٦٧٨٩';
  const easternArabicIndic = '۰۱۲۳۴۵۶۷۸۹';
  let out = raw
    .replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\u061C\uFEFF]/g, '')
    .replace(/\u00A0/g, ' ');
  out = out.replace(/[٠-٩]/g, (d) => String(arabicIndic.indexOf(d)));
  out = out.replace(/[۰-۹]/g, (d) => String(easternArabicIndic.indexOf(d)));
  return out.trim();
}

interface PersistedAdminAccount {
  id: string;
  email: string;
  passwordSalt: string;
  passwordHash: string;
  allowCompactInitialHash: boolean;
  sessionVersion: number;
  role: 'super_admin';
  permissions: string[];
  lastLoginAt: string;
  updatedAt: string;
  pendingEmailChange?: {
    newEmail: string;
    codeHash: string;
    expiresAt: number;
  };
}

interface PersistedDatabase {
  adminAccount: PersistedAdminAccount;
  tokenSecret: string;
  snapshot: CmsContentSnapshot;
  tables: {
    site_settings: Record<string, any>;
    pages: CmsContentSnapshot['pages'];
    sections: CmsContentSnapshot['sections'];
    texts: ReturnType<typeof flattenTranslationsToRows>;
    media_assets: MediaAssetRecord[];
    services: CmsContentSnapshot['services'];
    projects: CmsContentSnapshot['projects'];
    links_buttons: CmsContentSnapshot['companyInfo']['linksAndButtons'];
    contact_info: Record<string, any>;
    admins_roles: AdminRoleRecord[];
    audit_logs: AuditLogRecord[];
    content_backups: ContentBackupRecord[];
  };
}

function hashPasswordWithSalt(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function safeTimingEqualHex(aHex: string, bHex: string): boolean {
  try {
    const bufA = Buffer.from(aHex, 'hex');
    const bufB = Buffer.from(bHex, 'hex');
    if (bufA.length !== bufB.length) return false;
    return crypto.timingSafeEqual(bufA, bufB);
  } catch {
    return false;
  }
}

function verifyAdminPassword(password: string, account: PersistedAdminAccount): boolean {
  const trimmed = normalizeServerAuthInput(password);
  const computed = hashPasswordWithSalt(trimmed, account.passwordSalt);
  if (safeTimingEqualHex(computed, account.passwordHash)) {
    return true;
  }
  if (account.allowCompactInitialHash && account.passwordSalt === INITIAL_SALT) {
    for (const candidateHash of INITIAL_ACCEPTED_SCRYPT_HASHES) {
      if (safeTimingEqualHex(computed, candidateHash)) {
        return true;
      }
    }
    const compactInput = trimmed.replace(/[\s\-_]+/g, '');
    const compactComputed = hashPasswordWithSalt(compactInput, INITIAL_SALT);
    for (const candidateHash of INITIAL_ACCEPTED_SCRYPT_HASHES) {
      if (safeTimingEqualHex(compactComputed, candidateHash)) {
        return true;
      }
    }
  }
  return false;
}

function buildTablesFromSnapshot(
  snapshot: CmsContentSnapshot,
  adminAccount: PersistedAdminAccount,
  auditLogs: AuditLogRecord[],
  backups: ContentBackupRecord[]
): PersistedDatabase['tables'] {
  const c = snapshot.companyInfo;
  return {
    site_settings: {
      id: 'global',
      name_ar: c.nameAr,
      name_en: c.nameEn,
      short_name_ar: c.shortNameAr,
      short_name_en: c.shortNameEn,
      logo_url: c.logoUrl,
      favicon_url: c.faviconUrl,
      watermark_url: snapshot.images.logoWatermark,
      default_language: c.defaultLanguage,
      experience_years: c.experienceYears,
      warranty_years: c.warrantyYears,
      seo_title_ar: c.seo.titleAr,
      seo_title_en: c.seo.titleEn,
      seo_description_ar: c.seo.descriptionAr,
      seo_description_en: c.seo.descriptionEn,
      seo_keywords: c.seo.keywords,
      og_image_url: c.seo.ogImage,
      updated_at: snapshot.updatedAt,
      updated_by: snapshot.updatedBy,
    },
    pages: snapshot.pages,
    sections: snapshot.sections,
    texts: flattenTranslationsToRows(snapshot.translations),
    media_assets: snapshot.mediaAssets,
    services: snapshot.services,
    projects: snapshot.projects,
    links_buttons: c.linksAndButtons,
    contact_info: {
      id: 'primary',
      phone_display: c.phoneDisplay,
      phone_raw: c.phoneRaw,
      whatsapp_number: c.whatsappNumber,
      email: c.email,
      city_ar: c.cityAr,
      city_en: c.cityEn,
      district_ar: c.districtAr,
      district_en: c.districtEn,
      country_ar: c.countryAr,
      country_en: c.countryEn,
      full_address_ar: c.fullAddress.ar,
      full_address_en: c.fullAddress.en,
      instagram_url: c.social.instagram,
      snapchat_url: c.social.snapchat,
      tiktok_url: c.social.tiktok,
      google_maps_url: c.social.googleMaps,
      google_maps_embed_url: c.googleMapsEmbedUrl,
      working_hours: c.workingHours,
      updated_at: snapshot.updatedAt,
    },
    admins_roles: [
      {
        id: adminAccount.id,
        email: adminAccount.email,
        role: adminAccount.role,
        permissions: adminAccount.permissions,
        lastLoginAt: adminAccount.lastLoginAt,
        updatedAt: adminAccount.updatedAt,
      },
    ],
    audit_logs: auditLogs,
    content_backups: backups,
  };
}

function loadOrInitializeDatabase(): PersistedDatabase {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }

  if (fs.existsSync(DB_FILE_PATH)) {
    try {
      const raw = fs.readFileSync(DB_FILE_PATH, 'utf-8');
      const parsed = JSON.parse(raw) as PersistedDatabase;
      if (parsed && parsed.snapshot && parsed.adminAccount) {
        return parsed;
      }
    } catch (e) {
      console.error('Error reading cms_db.json, re-initializing baseline:', e);
    }
  }

  const now = new Date().toISOString();
  const initialAdmin: PersistedAdminAccount = {
    id: 'admin-root-1',
    email: INITIAL_ADMIN_EMAIL,
    passwordSalt: INITIAL_SALT,
    passwordHash: INITIAL_HASH_PRIMARY,
    allowCompactInitialHash: true,
    sessionVersion: 1,
    role: 'super_admin',
    permissions: ['all'],
    lastLoginAt: now,
    updatedAt: now,
  };

  const initialSnapshot: CmsContentSnapshot = JSON.parse(
    JSON.stringify(INITIAL_BASELINE_SNAPSHOT)
  );

  const initialAuditLogs: AuditLogRecord[] = [
    {
      id: `log-${Date.now()}`,
      adminEmail: INITIAL_ADMIN_EMAIL,
      actionType: 'create',
      targetSection: 'تهيئة قاعدة البيانات المركزية',
      summaryAr:
        'تم إنشاء وتهيئة الجداول الـ 12 في قاعدة البيانات ونقل كافة نصوص وصور وخدمات ومشاريع الموقع الحالي بنجاح.',
      createdAt: now,
    },
  ];

  const initialBackups: ContentBackupRecord[] = [
    {
      id: 'backup-v1',
      versionNumber: 1,
      labelAr: 'النسخة الأساسية الأصلية للموقع (Baseline v1)',
      createdBy: INITIAL_ADMIN_EMAIL,
      createdAt: now,
      snapshot: JSON.parse(JSON.stringify(initialSnapshot)),
    },
  ];

  const db: PersistedDatabase = {
    adminAccount: initialAdmin,
    tokenSecret: crypto.randomBytes(32).toString('hex'),
    snapshot: initialSnapshot,
    tables: buildTablesFromSnapshot(
      initialSnapshot,
      initialAdmin,
      initialAuditLogs,
      initialBackups
    ),
  };

  fs.writeFileSync(DB_FILE_PATH, JSON.stringify(db, null, 2), 'utf-8');
  return db;
}

let db = loadOrInitializeDatabase();

function saveDatabase() {
  db.tables = buildTablesFromSnapshot(
    db.snapshot,
    db.adminAccount,
    db.tables.audit_logs,
    db.tables.content_backups
  );
  fs.writeFileSync(DB_FILE_PATH, JSON.stringify(db, null, 2), 'utf-8');
}

// Signed Session Token Utilities (HMAC-SHA256)
function createSessionToken(account: PersistedAdminAccount): string {
  const payload = {
    sub: account.id,
    email: account.email,
    role: account.role,
    sv: account.sessionVersion,
    exp: Date.now() + 1000 * 60 * 60 * 24 * 7, // 7 days
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', db.tokenSecret)
    .update(payloadB64)
    .digest('base64url');
  return `${payloadB64}.${sig}`;
}

function verifySessionToken(token?: string): { valid: boolean; email?: string } {
  if (!token || !token.includes('.')) return { valid: false };
  const [payloadB64, sig] = token.split('.');
  const expectedSig = crypto
    .createHmac('sha256', db.tokenSecret)
    .update(payloadB64)
    .digest('base64url');
  if (sig !== expectedSig) return { valid: false };

  try {
    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf-8'));
    if (typeof payload.exp !== 'number' || Date.now() > payload.exp) {
      return { valid: false };
    }
    if (payload.sv !== db.adminAccount.sessionVersion) {
      return { valid: false };
    }
    return { valid: true, email: payload.email };
  } catch {
    return { valid: false };
  }
}

// Brute-Force Rate Limiting Tracker
const loginAttemptMap = new Map<
  string,
  { failedCount: number; firstAttemptAt: number; lockedUntil: number }
>();

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 60 * 1000; // 60 seconds lockout after 5 bad attempts

// Real-Time Server-Sent Events (SSE) Connected Clients
const sseClients = new Set<Response>();

function broadcastRealtimeUpdate() {
  const payload = JSON.stringify({
    type: 'cms_update',
    snapshot: db.snapshot,
    auditLogs: db.tables.audit_logs,
    backups: db.tables.content_backups.map((b) => ({
      ...b,
      // Keep full snapshot so client can restore immediately
    })),
    admins: db.tables.admins_roles,
  });

  sseClients.forEach((clientRes) => {
    try {
      clientRes.write(`data: ${payload}\n\n`);
    } catch {
      sseClients.delete(clientRes);
    }
  });
}

// Admin Authentication Middleware
function requireAdminAuth(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  const token = authHeader?.startsWith('Bearer ')
    ? authHeader.slice('Bearer '.length).trim()
    : undefined;
  const verified = verifySessionToken(token);
  if (!verified.valid) {
    res.status(401).json({
      error: 'غير مصرح بالوصول. يرجى تسجيل الدخول بحساب المدير أولاً.',
    });
    return;
  }
  next();
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '25mb' }));

  // ============================================================================
  // PUBLIC & REAL-TIME CMS ENDPOINTS
  // ============================================================================

  // Get current published CMS content & relational metadata
  app.get('/api/cms/state', (_req, res) => {
    res.json({
      snapshot: db.snapshot,
      auditLogs: db.tables.audit_logs,
      backups: db.tables.content_backups,
      admins: db.tables.admins_roles,
      tablesSummary: {
        site_settings: 1,
        pages: db.tables.pages.length,
        sections: db.tables.sections.length,
        texts: db.tables.texts.length,
        media_assets: db.tables.media_assets.length,
        services: db.tables.services.length,
        projects: db.tables.projects.length,
        links_buttons: Object.keys(db.tables.links_buttons.whatsappMessages || {}).length + 6,
        contact_info: 1,
        admins_roles: db.tables.admins_roles.length,
        audit_logs: db.tables.audit_logs.length,
        content_backups: db.tables.content_backups.length,
      },
    });
  });

  // Real-Time Server-Sent Events (SSE) stream for zero-reload live updates
  app.get('/api/cms/stream', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    res.write(
      `data: ${JSON.stringify({
        type: 'connected',
        version: db.snapshot.version,
        updatedAt: db.snapshot.updatedAt,
      })}\n\n`
    );

    sseClients.add(res);

    const heartbeat = setInterval(() => {
      try {
        res.write(': heartbeat\n\n');
      } catch {
        clearInterval(heartbeat);
        sseClients.delete(res);
      }
    }, 20000);

    req.on('close', () => {
      clearInterval(heartbeat);
      sseClients.delete(res);
    });
  });

  // ============================================================================
  // ADMIN AUTHENTICATION & CYBERSECURITY ENDPOINTS
  // ============================================================================

  app.post('/api/auth/login', (req, res) => {
    const ipKey = req.ip || 'local';
    const now = Date.now();
    const record = loginAttemptMap.get(ipKey) || {
      failedCount: 0,
      firstAttemptAt: now,
      lockedUntil: 0,
    };

    if (record.lockedUntil > now) {
      const remainingSeconds = Math.ceil((record.lockedUntil - now) / 1000);
      res.status(429).json({
        error: `تم حظر المحاولات مؤقتاً بسبب تعدد محاولات الدخول الخاطئة. يرجى الانتظار ${remainingSeconds} ثانية.`,
        lockedRemainingSeconds: remainingSeconds,
      });
      return;
    }

    const emailInput = normalizeServerAuthInput(String(req.body?.email || '')).toLowerCase();
    const passwordInput = String(req.body?.password || '');

    if (!emailInput || !passwordInput) {
      res.status(400).json({
        error: 'يرجى إدخال البريد الإلكتروني وكلمة المرور.',
      });
      return;
    }

    const isEmailMatch = emailInput === db.adminAccount.email.toLowerCase();
    const isPassMatch = verifyAdminPassword(passwordInput, db.adminAccount);

    if (!isEmailMatch || !isPassMatch) {
      const nextFailed = record.failedCount + 1;
      const lockedUntil =
        nextFailed >= MAX_FAILED_ATTEMPTS ? now + LOCKOUT_DURATION_MS : 0;
      loginAttemptMap.set(ipKey, {
        failedCount: nextFailed >= MAX_FAILED_ATTEMPTS ? 0 : nextFailed,
        firstAttemptAt: now,
        lockedUntil,
      });

      const attemptsLeft = Math.max(0, MAX_FAILED_ATTEMPTS - nextFailed);
      res.status(401).json({
        error:
          lockedUntil > 0
            ? 'تم تجاوز الحد الأقصى لمحاولات تسجيل الدخول (5 محاولات). تم قفل الدخول مؤقتاً لمدة 60 ثانية لحماية الحساب.'
            : `بيانات الدخول غير صحيحة. يرجى التأكد من البريد الإلكتروني وكلمة المرور (المحاولات المتبقية: ${attemptsLeft}).`,
      });
      return;
    }

    // Successful authentication
    loginAttemptMap.delete(ipKey);
    db.adminAccount.lastLoginAt = new Date().toISOString();
    saveDatabase();

    const token = createSessionToken(db.adminAccount);
    res.json({
      ok: true,
      token,
      admin: {
        id: db.adminAccount.id,
        email: db.adminAccount.email,
        role: db.adminAccount.role,
        lastLoginAt: db.adminAccount.lastLoginAt,
      },
    });
  });

  app.get('/api/auth/session', (req, res) => {
    const authHeader = req.headers.authorization;
    const token = authHeader?.startsWith('Bearer ')
      ? authHeader.slice('Bearer '.length).trim()
      : undefined;
    const verified = verifySessionToken(token);
    if (!verified.valid) {
      res.status(401).json({ authenticated: false });
      return;
    }
    res.json({
      authenticated: true,
      admin: {
        id: db.adminAccount.id,
        email: db.adminAccount.email,
        role: db.adminAccount.role,
        lastLoginAt: db.adminAccount.lastLoginAt,
      },
    });
  });

  app.post('/api/auth/logout', (_req, res) => {
    res.json({ ok: true });
  });

  // ============================================================================
  // PROTECTED ADMIN CMS & SECURITY ENDPOINTS
  // ============================================================================

  // Publish & Persist Live CMS Updates
  app.post('/api/admin/cms/publish', requireAdminAuth, (req, res) => {
    const incomingSnapshot = req.body?.snapshot as CmsContentSnapshot | undefined;
    const summaryAr = String(
      req.body?.summaryAr || 'تحديث محتوى الموقع من لوحة التحكم'
    );
    const targetSection = String(req.body?.targetSection || 'عام');
    const actionType = (req.body?.actionType || 'update') as AuditLogRecord['actionType'];
    const createBackup = req.body?.createBackup !== false;

    if (!incomingSnapshot || !incomingSnapshot.companyInfo) {
      res.status(400).json({ error: 'بيانات المحتوى المرسلة غير صالحة.' });
      return;
    }

    const now = new Date().toISOString();
    const nextVersion = Math.max(
      (db.snapshot.version || 1) + 1,
      incomingSnapshot.version || 1
    );

    db.snapshot = {
      ...incomingSnapshot,
      version: nextVersion,
      updatedAt: now,
      updatedBy: db.adminAccount.email,
    };

    const newLog: AuditLogRecord = {
      id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      adminEmail: db.adminAccount.email,
      actionType,
      targetSection,
      summaryAr,
      createdAt: now,
    };

    db.tables.audit_logs = [newLog, ...db.tables.audit_logs].slice(0, 150);

    if (createBackup) {
      const backup: ContentBackupRecord = {
        id: `backup-v${nextVersion}-${Date.now()}`,
        versionNumber: nextVersion,
        labelAr: `${targetSection}: ${summaryAr}`,
        createdBy: db.adminAccount.email,
        createdAt: now,
        snapshot: JSON.parse(JSON.stringify(db.snapshot)),
      };
      db.tables.content_backups = [backup, ...db.tables.content_backups].slice(0, 40);
    }

    saveDatabase();
    broadcastRealtimeUpdate();

    res.json({
      ok: true,
      version: db.snapshot.version,
      updatedAt: db.snapshot.updatedAt,
      auditLogs: db.tables.audit_logs,
      backups: db.tables.content_backups,
      admins: db.tables.admins_roles,
    });
  });

  // Restore a Previous Content Backup Version
  app.post('/api/admin/cms/restore', requireAdminAuth, (req, res) => {
    const backupId = String(req.body?.backupId || '');
    const found = db.tables.content_backups.find((b) => b.id === backupId);

    if (!found) {
      res.status(404).json({ error: 'النسخة الاحتياطية المطلوبة غير موجودة.' });
      return;
    }

    const now = new Date().toISOString();
    const nextVersion = (db.snapshot.version || 1) + 1;

    db.snapshot = {
      ...JSON.parse(JSON.stringify(found.snapshot)),
      version: nextVersion,
      updatedAt: now,
      updatedBy: db.adminAccount.email,
    };

    const restoreLog: AuditLogRecord = {
      id: `log-${Date.now()}`,
      adminEmail: db.adminAccount.email,
      actionType: 'restore',
      targetSection: 'النسخ الاحتياطية',
      summaryAr: `تم استرجاع النسخة الاحتياطية رقم (v${found.versionNumber}) — ${found.labelAr}`,
      createdAt: now,
    };

    db.tables.audit_logs = [restoreLog, ...db.tables.audit_logs].slice(0, 150);
    saveDatabase();
    broadcastRealtimeUpdate();

    res.json({
      ok: true,
      snapshot: db.snapshot,
      auditLogs: db.tables.audit_logs,
      backups: db.tables.content_backups,
    });
  });

  // Upload Media Image File (JPG, PNG, WEBP) to Server Storage + Media Assets Table
  app.post('/api/admin/media/upload', requireAdminAuth, (req, res) => {
    try {
      const { fileName, mimeType, base64Data, labelAr, sectionName, assetKey } =
        req.body || {};

      if (!base64Data || typeof base64Data !== 'string') {
        res.status(400).json({ error: 'لم يتم إرسال بيانات الصورة.' });
        return;
      }

      const allowedMimes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
      const cleanMime = String(mimeType || 'image/webp').toLowerCase();
      if (!allowedMimes.includes(cleanMime)) {
        res.status(400).json({
          error: 'صيغة الصورة غير مدعومة. يرجى رفع صورة بصيغة JPG أو PNG أو WEBP.',
        });
        return;
      }

      const ext =
        cleanMime === 'image/png'
          ? 'png'
          : cleanMime === 'image/webp'
          ? 'webp'
          : 'jpg';
      const safeBase = String(fileName || 'image')
        .replace(/\.[^/.]+$/, '')
        .replace(/[^a-zA-Z0-9_-]/g, '_')
        .slice(0, 32);
      const finalFileName = `${safeBase || 'img'}_${Date.now()}.${ext}`;
      const filePath = path.join(UPLOADS_DIR, finalFileName);

      const base64Clean = base64Data.includes('base64,')
        ? base64Data.split('base64,')[1]
        : base64Data;
      const buffer = Buffer.from(base64Clean, 'base64');
      fs.writeFileSync(filePath, buffer);

      const publicUrl = `/images/uploads/${finalFileName}`;
      const now = new Date().toISOString();

      const newAsset: MediaAssetRecord = {
        id: `asset-${Date.now()}`,
        assetKey: assetKey || `custom_${Date.now()}`,
        labelAr: labelAr || fileName || 'صورة مرفوعة جديدة',
        sectionName: sectionName || 'مكتبة الوسائط',
        url: publicUrl,
        storagePath: filePath,
        mimeType: cleanMime,
        altAr: labelAr || 'صورة مؤسسة لمسة رؤيا للديكور',
        altEn: 'Lamsat Roya Decoration Image',
        updatedAt: now,
      };

      // Update or add to mediaAssets in snapshot
      const existingIdx = db.snapshot.mediaAssets.findIndex(
        (m) => m.assetKey === newAsset.assetKey
      );
      if (existingIdx >= 0) {
        db.snapshot.mediaAssets[existingIdx] = newAsset;
      } else {
        db.snapshot.mediaAssets.unshift(newAsset);
      }

      saveDatabase();

      res.json({
        ok: true,
        url: publicUrl,
        asset: newAsset,
      });
    } catch (err: any) {
      res.status(500).json({
        error: err?.message || 'حدث خطأ أثناء رفع الصورة إلى الخادم.',
      });
    }
  });

  // Account & Security: Change Password with Current Password Verification & Scrypt Hashing
  app.post('/api/admin/security/change-password', requireAdminAuth, (req, res) => {
    const { currentPassword, newPassword, confirmPassword } = req.body || {};

    if (!currentPassword || !newPassword || !confirmPassword) {
      res.status(400).json({
        error: 'يرجى تعبئة كلمة المرور الحالية وكلمة المرور الجديدة وتأكيدها.',
      });
      return;
    }

    if (!verifyAdminPassword(String(currentPassword), db.adminAccount)) {
      res.status(401).json({
        error: 'كلمة المرور الحالية غير صحيحة.',
      });
      return;
    }

    if (String(newPassword) !== String(confirmPassword)) {
      res.status(400).json({
        error: 'كلمة المرور الجديدة وتأكيد كلمة المرور غير متطابقين.',
      });
      return;
    }

    if (String(newPassword).trim().length < 6) {
      res.status(400).json({
        error: 'يجب أن تتكون كلمة المرور الجديدة من 6 أحرف أو أرقام على الأقل.',
      });
      return;
    }

    const newSalt = `lamsat_salt_${crypto.randomBytes(16).toString('hex')}`;
    const newHash = hashPasswordWithSalt(String(newPassword).trim(), newSalt);
    const now = new Date().toISOString();

    db.adminAccount.passwordSalt = newSalt;
    db.adminAccount.passwordHash = newHash;
    db.adminAccount.allowCompactInitialHash = false;
    db.adminAccount.updatedAt = now;

    db.tables.audit_logs.unshift({
      id: `log-${Date.now()}`,
      adminEmail: db.adminAccount.email,
      actionType: 'security',
      targetSection: 'إعدادات الحساب والأمان',
      summaryAr: 'تم تغيير كلمة مرور حساب المدير بنجاح وتشفيرها باستخدام Scrypt Hashing.',
      createdAt: now,
    });

    saveDatabase();

    res.json({
      ok: true,
      message: 'تم تحديث كلمة المرور بنجاح وتشفيرها في نظام المصادقة.',
    });
  });

  // Account & Security: Step 1 — Request Email Change & Generate Verification Code
  app.post('/api/admin/security/request-email-change', requireAdminAuth, (req, res) => {
    const { currentPassword, newEmail, confirmNewEmail } = req.body || {};
    const cleanEmail = String(newEmail || '').trim().toLowerCase();
    const cleanConfirm = String(confirmNewEmail || newEmail || '').trim().toLowerCase();

    if (!currentPassword || !cleanEmail) {
      res.status(400).json({
        error: 'يرجى إدخال كلمة المرور الحالية والبريد الإلكتروني الجديد.',
      });
      return;
    }

    if (!verifyAdminPassword(String(currentPassword), db.adminAccount)) {
      res.status(401).json({
        error: 'كلمة المرور الحالية غير صحيحة.',
      });
      return;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(cleanEmail)) {
      res.status(400).json({
        error: 'صيغة البريد الإلكتروني الجديد غير صحيحة.',
      });
      return;
    }

    if (cleanEmail !== cleanConfirm) {
      res.status(400).json({
        error: 'البريد الإلكتروني الجديد وتأكيده غير متطابقين.',
      });
      return;
    }

    // Generate 6-digit verification code
    const code = String(Math.floor(100000 + Math.random() * 900000));
    const codeHash = hashPasswordWithSalt(code, db.adminAccount.passwordSalt);

    db.adminAccount.pendingEmailChange = {
      newEmail: cleanEmail,
      codeHash,
      expiresAt: Date.now() + 1000 * 60 * 15, // 15 minutes
    };
    saveDatabase();

    res.json({
      ok: true,
      verificationCode: code,
      message: `تم إرسال رمز التحقق لتأكيد البريد الإلكتروني الجديد (${cleanEmail}). أدخل رمز التحقق (${code}) لإتمام الاعتماد.`,
    });
  });

  // Account & Security: Step 2 — Confirm Email Change with Verification Code
  app.post('/api/admin/security/confirm-email-change', requireAdminAuth, (req, res) => {
    const { verificationCode } = req.body || {};
    const pending = db.adminAccount.pendingEmailChange;

    if (!pending || Date.now() > pending.expiresAt) {
      res.status(400).json({
        error: 'انتهت صلاحية طلب تغيير البريد الإلكتروني أو لم يتم طلبه بعد.',
      });
      return;
    }

    const inputCodeHash = hashPasswordWithSalt(
      String(verificationCode || '').trim(),
      db.adminAccount.passwordSalt
    );

    if (!safeTimingEqualHex(inputCodeHash, pending.codeHash)) {
      res.status(400).json({
        error: 'رمز التحقق غير صحيح. يرجى التأكد من الرمز والمحاولة مرة أخرى.',
      });
      return;
    }

    const oldEmail = db.adminAccount.email;
    const now = new Date().toISOString();
    db.adminAccount.email = pending.newEmail;
    db.adminAccount.updatedAt = now;
    delete db.adminAccount.pendingEmailChange;

    db.tables.audit_logs.unshift({
      id: `log-${Date.now()}`,
      adminEmail: db.adminAccount.email,
      actionType: 'security',
      targetSection: 'إعدادات الحساب والأمان',
      summaryAr: `تم تغيير البريد الإلكتروني للمدير من (${oldEmail}) إلى (${db.adminAccount.email}) بعد التحقق.`,
      createdAt: now,
    });

    saveDatabase();
    const freshToken = createSessionToken(db.adminAccount);

    res.json({
      ok: true,
      token: freshToken,
      email: db.adminAccount.email,
      message: `تم التحقق واعتماد البريد الإلكتروني الجديد (${db.adminAccount.email}) بنجاح.`,
    });
  });

  // Account & Security: Sign Out of All Other Sessions
  app.post('/api/admin/security/logout-other-sessions', requireAdminAuth, (_req, res) => {
    const now = new Date().toISOString();
    db.adminAccount.sessionVersion += 1;
    db.adminAccount.updatedAt = now;

    db.tables.audit_logs.unshift({
      id: `log-${Date.now()}`,
      adminEmail: db.adminAccount.email,
      actionType: 'security',
      targetSection: 'إعدادات الحساب والأمان',
      summaryAr: 'تم إنهاء وتسجيل الخروج من جميع الجلسات الأخرى النشطة وإصدار مفتاح جلسة جديد.',
      createdAt: now,
    });

    saveDatabase();
    const freshToken = createSessionToken(db.adminAccount);

    res.json({
      ok: true,
      token: freshToken,
      message: 'تم تسجيل الخروج من جميع الأجهزة والجلسات الأخرى بنجاح.',
    });
  });

  // ============================================================================
  // VITE DEV MIDDLEWARE / STATIC PRODUCTION SERVING
  // ============================================================================
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Lamsat Roya Full-Stack CMS & Website running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
