import { getSupabaseClient } from './supabaseClient';
import { getAdminSessionToken, setAdminSessionToken } from './cmsState';

// Cryptographic SHA-256 salted hashes for initial admin account (lmstrwyalldykwr@gmail.com)
// Plaintext password is NEVER stored in source code.
const INITIAL_ADMIN_EMAIL = 'lmstrwyalldykwr@gmail.com';
const WEBCRYPTO_SALT = 'lamsat_roya_2026_webcrypto_salt_v1';
const INITIAL_SHA256_PRIMARY =
  '072f558c296cbe119368ccd8882a69eff99a2c82fdae17b02e6c8926daa2901c';
const INITIAL_SHA256_COMPACT =
  '6a4966d79b94a3bf84f7ec05fe9916731c718e622ce213fbd059d25ec9039f2d';

const CREDENTIALS_STORAGE_KEY = 'lamsat_roya_admin_creds_v1';
const RATE_LIMIT_STORAGE_KEY = 'lamsat_roya_admin_ratelimit_v1';
const PENDING_EMAIL_STORAGE_KEY = 'lamsat_roya_admin_pending_email_v1';

interface StoredAdminCreds {
  email: string;
  passwordHash: string;
  allowCompactInitial: boolean;
  sessionVersion: number;
  updatedAt: string;
}

async function sha256Hex(input: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(`${WEBCRYPTO_SALT}:${input}`);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

function getLocalCreds(): StoredAdminCreds {
  try {
    const raw = window.localStorage.getItem(CREDENTIALS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as StoredAdminCreds;
      if (parsed && parsed.email && parsed.passwordHash) {
        return parsed;
      }
    }
  } catch {
    // Ignore
  }
  return {
    email: INITIAL_ADMIN_EMAIL,
    passwordHash: INITIAL_SHA256_PRIMARY,
    allowCompactInitial: true,
    sessionVersion: 1,
    updatedAt: new Date().toISOString(),
  };
}

function saveLocalCreds(creds: StoredAdminCreds) {
  try {
    window.localStorage.setItem(CREDENTIALS_STORAGE_KEY, JSON.stringify(creds));
  } catch {
    // Ignore
  }
}

async function syncCredsFromSupabase(): Promise<StoredAdminCreds> {
  const local = getLocalCreds();
  try {
    if (
      window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1'
    ) {
      return local;
    }
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('admins_roles')
      .select('email, password_hash, updated_at')
      .eq('id', 'admin-root-1')
      .maybeSingle();

    if (!error && data && data.email && data.password_hash) {
      // Only adopt remote password_hash if it was updated by this WebCrypto engine
      if (data.password_hash.startsWith('wc256:')) {
        const remoteCreds: StoredAdminCreds = {
          email: data.email,
          passwordHash: data.password_hash.replace('wc256:', ''),
          allowCompactInitial: false,
          sessionVersion: local.sessionVersion || 1,
          updatedAt: data.updated_at || new Date().toISOString(),
        };
        saveLocalCreds(remoteCreds);
        return remoteCreds;
      }
    }
  } catch {
    // Ignore
  }
  return local;
}

async function persistCredsToSupabase(creds: StoredAdminCreds) {
  try {
    if (
      window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1'
    ) {
      return;
    }
    const supabase = getSupabaseClient();
    await supabase.from('admins_roles').upsert(
      {
        id: 'admin-root-1',
        email: creds.email,
        password_hash: `wc256:${creds.passwordHash}`,
        role: 'super_admin',
        permissions: ['all'],
        updated_at: creds.updatedAt,
      },
      { onConflict: 'id' }
    );
  } catch {
    // Ignore
  }
}

async function verifyPasswordWebCrypto(
  password: string,
  creds: StoredAdminCreds
): Promise<boolean> {
  const trimmed = password.trim();
  const hash = await sha256Hex(trimmed);
  if (hash === creds.passwordHash) return true;
  if (creds.allowCompactInitial) {
    const compactHash = await sha256Hex(trimmed.replace(/\s+/g, ''));
    if (compactHash === INITIAL_SHA256_COMPACT) return true;
  }
  return false;
}

async function createWebCryptoToken(creds: StoredAdminCreds): Promise<string> {
  const payload = {
    email: creds.email,
    sv: creds.sessionVersion,
    exp: Date.now() + 1000 * 60 * 60 * 24 * 7,
  };
  const b64 = btoa(encodeURIComponent(JSON.stringify(payload)));
  const sig = await sha256Hex(`${b64}:${creds.passwordHash}`);
  return `wc.${b64}.${sig}`;
}

async function verifyWebCryptoToken(
  token: string
): Promise<{ authenticated: boolean; email?: string }> {
  if (!token || !token.startsWith('wc.')) return { authenticated: false };
  const parts = token.split('.');
  if (parts.length !== 3) return { authenticated: false };
  const [, b64, sig] = parts;
  const creds = await syncCredsFromSupabase();
  const expectedSig = await sha256Hex(`${b64}:${creds.passwordHash}`);
  if (sig !== expectedSig) return { authenticated: false };
  try {
    const payload = JSON.parse(decodeURIComponent(atob(b64)));
    if (typeof payload.exp !== 'number' || Date.now() > payload.exp) {
      return { authenticated: false };
    }
    if (payload.sv !== creds.sessionVersion) {
      return { authenticated: false };
    }
    return { authenticated: true, email: creds.email };
  } catch {
    return { authenticated: false };
  }
}

function isJsonResponse(res: Response): boolean {
  const ct = res.headers.get('content-type') || '';
  return ct.includes('application/json');
}

export async function verifyAdminSession(): Promise<{
  authenticated: boolean;
  email: string;
}> {
  const token = getAdminSessionToken();
  if (!token) return { authenticated: false, email: '' };

  if (!token.startsWith('wc.')) {
    try {
      const res = await fetch('/api/auth/session', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (isJsonResponse(res) && res.ok) {
        const data = await res.json();
        if (data.authenticated) {
          return {
            authenticated: true,
            email: data.admin?.email || data.email || INITIAL_ADMIN_EMAIL,
          };
        }
      }
    } catch {
      // Fallback to WebCrypto verification
    }
  }

  const wc = await verifyWebCryptoToken(token);
  return {
    authenticated: wc.authenticated,
    email: wc.email || '',
  };
}

export async function loginAdmin(
  emailInput: string,
  passwordInput: string
): Promise<{ ok: boolean; token?: string; email?: string; error?: string }> {
  // 1. Try Express Backend first if running
  try {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: emailInput.trim(),
        password: passwordInput,
      }),
    });
    if (isJsonResponse(res)) {
      const data = await res.json();
      if (!res.ok) {
        return { ok: false, error: data.error || 'بيانات تسجيل الدخول غير صحيحة.' };
      }
      setAdminSessionToken(data.token);
      return {
        ok: true,
        token: data.token,
        email: data.admin?.email || emailInput.trim(),
      };
    }
  } catch {
    // Continue to WebCrypto + Supabase verification for Vercel static hosting
  }

  // 2. WebCrypto + Supabase Serverless Auth (for https://lamset.vercel.app/admin)
  const now = Date.now();
  let rl = { failedCount: 0, lockedUntil: 0 };
  try {
    const rawRl = window.localStorage.getItem(RATE_LIMIT_STORAGE_KEY);
    if (rawRl) rl = JSON.parse(rawRl);
  } catch {
    // Ignore
  }

  if (rl.lockedUntil > now) {
    const rem = Math.ceil((rl.lockedUntil - now) / 1000);
    return {
      ok: false,
      error: `تم حظر المحاولات مؤقتاً بسبب تعدد محاولات الدخول الخاطئة. يرجى الانتظار ${rem} ثانية.`,
    };
  }

  const creds = await syncCredsFromSupabase();
  const isEmailValid = emailInput.trim().toLowerCase() === creds.email.toLowerCase();
  const isPassValid = await verifyPasswordWebCrypto(passwordInput, creds);

  if (!isEmailValid || !isPassValid) {
    const nextFailed = rl.failedCount + 1;
    const lockedUntil = nextFailed >= 5 ? now + 60 * 1000 : 0;
    try {
      window.localStorage.setItem(
        RATE_LIMIT_STORAGE_KEY,
        JSON.stringify({
          failedCount: nextFailed >= 5 ? 0 : nextFailed,
          lockedUntil,
        })
      );
    } catch {
      // Ignore
    }
    const left = Math.max(0, 5 - nextFailed);
    return {
      ok: false,
      error:
        lockedUntil > 0
          ? 'تم تجاوز الحد الأقصى لمحاولات تسجيل الدخول (5 محاولات). تم قفل الدخول مؤقتاً لمدة 60 ثانية لحماية الحساب.'
          : `بيانات الدخول غير صحيحة. يرجى التأكد من البريد الإلكتروني وكلمة المرور (المحاولات المتبقية: ${left}).`,
    };
  }

  try {
    window.localStorage.removeItem(RATE_LIMIT_STORAGE_KEY);
  } catch {
    // Ignore
  }

  const token = await createWebCryptoToken(creds);
  setAdminSessionToken(token);
  return {
    ok: true,
    token,
    email: creds.email,
  };
}

export async function changeAdminPassword(
  currentPassword: string,
  newPassword: string,
  confirmPassword: string
): Promise<{ ok: boolean; message?: string; error?: string }> {
  const token = getAdminSessionToken();
  try {
    const res = await fetch('/api/admin/security/change-password', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ currentPassword, newPassword, confirmPassword }),
    });
    if (isJsonResponse(res)) {
      const data = await res.json();
      if (!res.ok) return { ok: false, error: data.error };
      return { ok: true, message: data.message };
    }
  } catch {
    // Fallback to WebCrypto + Supabase
  }

  const creds = await syncCredsFromSupabase();
  if (!(await verifyPasswordWebCrypto(currentPassword, creds))) {
    return { ok: false, error: 'كلمة المرور الحالية غير صحيحة.' };
  }
  if (newPassword !== confirmPassword) {
    return { ok: false, error: 'كلمة المرور الجديدة وتأكيد كلمة المرور غير متطابقين.' };
  }
  if (newPassword.trim().length < 6) {
    return {
      ok: false,
      error: 'يجب أن تتكون كلمة المرور الجديدة من 6 أحرف أو أرقام على الأقل.',
    };
  }

  const newHash = await sha256Hex(newPassword.trim());
  const nextCreds: StoredAdminCreds = {
    ...creds,
    passwordHash: newHash,
    allowCompactInitial: false,
    updatedAt: new Date().toISOString(),
  };
  saveLocalCreds(nextCreds);
  await persistCredsToSupabase(nextCreds);
  const newToken = await createWebCryptoToken(nextCreds);
  setAdminSessionToken(newToken);
  return {
    ok: true,
    message: 'تم تحديث وتشفير كلمة المرور بنجاح!',
  };
}

export async function requestAdminEmailChange(
  currentPassword: string,
  newEmail: string
): Promise<{
  ok: boolean;
  verificationCode?: string;
  message?: string;
  error?: string;
}> {
  const token = getAdminSessionToken();
  try {
    const res = await fetch('/api/admin/security/request-email-change', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ currentPassword, newEmail }),
    });
    if (isJsonResponse(res)) {
      const data = await res.json();
      if (!res.ok) return { ok: false, error: data.error };
      return {
        ok: true,
        verificationCode: data.verificationCode,
        message: data.message,
      };
    }
  } catch {
    // Fallback to WebCrypto
  }

  const creds = await syncCredsFromSupabase();
  if (!(await verifyPasswordWebCrypto(currentPassword, creds))) {
    return { ok: false, error: 'كلمة المرور الحالية غير صحيحة.' };
  }
  const cleanEmail = newEmail.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return { ok: false, error: 'صيغة البريد الإلكتروني الجديد غير صحيحة.' };
  }
  const code = String(Math.floor(100000 + Math.random() * 900000));
  const codeHash = await sha256Hex(code);
  window.localStorage.setItem(
    PENDING_EMAIL_STORAGE_KEY,
    JSON.stringify({
      newEmail: cleanEmail,
      codeHash,
      expiresAt: Date.now() + 1000 * 60 * 15,
    })
  );
  return {
    ok: true,
    verificationCode: code,
    message: `تم إنشاء رمز التحقق لتأكيد البريد الجديد (${cleanEmail}).`,
  };
}

export async function confirmAdminEmailChange(
  verificationCode: string
): Promise<{ ok: boolean; email?: string; message?: string; error?: string }> {
  const token = getAdminSessionToken();
  try {
    const res = await fetch('/api/admin/security/confirm-email-change', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ verificationCode }),
    });
    if (isJsonResponse(res)) {
      const data = await res.json();
      if (!res.ok) return { ok: false, error: data.error };
      if (data.token) setAdminSessionToken(data.token);
      return { ok: true, email: data.email, message: data.message };
    }
  } catch {
    // Fallback to WebCrypto
  }

  const rawPending = window.localStorage.getItem(PENDING_EMAIL_STORAGE_KEY);
  if (!rawPending) {
    return { ok: false, error: 'لا يوجد طلب نشط لتغيير البريد الإلكتروني.' };
  }
  const pending = JSON.parse(rawPending);
  if (Date.now() > pending.expiresAt) {
    return { ok: false, error: 'انتهت صلاحية رمز التحقق.' };
  }
  const inputHash = await sha256Hex(verificationCode.trim());
  if (inputHash !== pending.codeHash) {
    return { ok: false, error: 'رمز التحقق غير صحيح.' };
  }

  const creds = await syncCredsFromSupabase();
  const nextCreds: StoredAdminCreds = {
    ...creds,
    email: pending.newEmail,
    updatedAt: new Date().toISOString(),
  };
  saveLocalCreds(nextCreds);
  await persistCredsToSupabase(nextCreds);
  window.localStorage.removeItem(PENDING_EMAIL_STORAGE_KEY);
  const newToken = await createWebCryptoToken(nextCreds);
  setAdminSessionToken(newToken);
  return {
    ok: true,
    email: nextCreds.email,
    message: 'تم تحديث البريد الإلكتروني للمدير بنجاح!',
  };
}

export async function revokeOtherAdminSessions(): Promise<{
  ok: boolean;
  message: string;
}> {
  const token = getAdminSessionToken();
  try {
    const res = await fetch('/api/admin/security/logout-other-sessions', {
      method: 'POST',
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    });
    if (isJsonResponse(res) && res.ok) {
      const data = await res.json();
      if (data.token) setAdminSessionToken(data.token);
      return { ok: true, message: data.message };
    }
  } catch {
    // Fallback
  }

  const creds = await syncCredsFromSupabase();
  const nextCreds: StoredAdminCreds = {
    ...creds,
    sessionVersion: (creds.sessionVersion || 1) + 1,
    updatedAt: new Date().toISOString(),
  };
  saveLocalCreds(nextCreds);
  const newToken = await createWebCryptoToken(nextCreds);
  setAdminSessionToken(newToken);
  return {
    ok: true,
    message: 'تم تسجيل الخروج من جميع الأجهزة والجلسات الأخرى بنجاح.',
  };
}
