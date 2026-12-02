import { getSupabaseClient } from './supabaseClient';
import { getAdminSessionToken, setAdminSessionToken } from './cmsState';

// Cryptographic SHA-256 salted hashes for initial admin account (lmstrwyalldykwr@gmail.com)
// Plaintext password is NEVER stored in source code.
const INITIAL_ADMIN_EMAIL = 'lmstrwyalldykwr@gmail.com';
const WEBCRYPTO_SALT = 'lamsat_roya_2026_webcrypto_salt_v1';
const INITIAL_SHA256_PRIMARY =
  '072f558c296cbe119368ccd8882a69eff99a2c82fdae17b02e6c8926daa2901c';

// Salted SHA-256 hashes covering common RTL copy-paste and phone-format variations of the initial password
const INITIAL_SHA256_ACCEPTED_HASHES = new Set<string>([
  '072f558c296cbe119368ccd8882a69eff99a2c82fdae17b02e6c8926daa2901c',
  '6a4966d79b94a3bf84f7ec05fe9916731c718e622ce213fbd059d25ec9039f2d',
  '3966b76a254d5cb5bd74c647b8136d5f706ffffa6ea6f990ffbd5c48a0bb984d',
  '4023dec351282740955f52349daa1922fa1d753bb6a3dc4c37c55f046935afbe',
  'd6f2b602b5c4e31a5cfeddb72474e6f3222e08ceac76559cb65cc2a371545aeb',
  '56b00e35f2c97b2df081897bee003ee5f0e7e9ef728c2bcf7dee0f9371ce7b70',
  'c81cc4adc77c60068916e7bd6d1ccf7814ff534e026b75b475e440746fd105b7',
  '44061812634020f1c20ab65560d2cbd66695fee58daa0d8f1d63e91bb118247c',
]);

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

// Normalize invisible RTL/bidi markers and Arabic-Indic numerals
export function normalizeAuthInput(raw: string): string {
  const arabicIndic = '٠١٢٣٤٥٦٧٨٩';
  const easternArabicIndic = '۰۱۲۳۴۵۶۷۸۹';
  let out = raw
    .replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\u061C\uFEFF]/g, '')
    .replace(/\u00A0/g, ' ');
  out = out.replace(/[٠-٩]/g, (d) => String(arabicIndic.indexOf(d)));
  out = out.replace(/[۰-۹]/g, (d) => String(easternArabicIndic.indexOf(d)));
  return out.trim();
}

// Pure TypeScript SHA-256 fallback in case crypto.subtle is unavailable in an in-app browser
function pureJsSha256Hex(ascii: string): string {
  const rightRotate = (value: number, amount: number) =>
    (value >>> amount) | (value << (32 - amount));

  const mathPow = Math.pow;
  const maxWord = mathPow(2, 32);
  let result = '';

  const words: number[] = [];
  const asciiBitLength = ascii.length * 8;

  const hash: number[] = [
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ];
  const k: number[] = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ];

  ascii += '\x80';
  while ((ascii.length % 64) - 56) ascii += '\x00';
  for (let i = 0; i < ascii.length; i++) {
    const j = ascii.charCodeAt(i);
    words[i >> 2] |= j << (((3 - i) % 4) * 8);
  }
  words[words.length] = (asciiBitLength / maxWord) | 0;
  words[words.length] = asciiBitLength;

  for (let j = 0; j < words.length; ) {
    const w = words.slice(j, (j += 16));
    const oldHash = hash.slice(0);

    for (let i = 0; i < 64; i++) {
      const w15 = w[i - 15];
      const w2 = w[i - 2];

      const a = hash[0];
      const e = hash[4];
      const temp1 =
        hash[7] +
        (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) +
        ((e & hash[5]) ^ (~e & hash[6])) +
        k[i] +
        (w[i] =
          i < 16
            ? w[i]
            : (w[i - 16] +
                (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) +
                w[i - 7] +
                (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))) |
              0);

      const temp2 =
        (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) +
        ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));

      hash.unshift((temp1 + temp2) | 0);
      hash[4] = (hash[4] + temp1) | 0;
      hash.pop();
    }

    for (let i = 0; i < 8; i++) {
      hash[i] = (hash[i] + oldHash[i]) | 0;
    }
  }

  for (let i = 0; i < 8; i++) {
    for (let j = 3; j + 1; j--) {
      const b = (hash[i] >> (j * 8)) & 255;
      result += (b < 16 ? '0' : '') + b.toString(16);
    }
  }
  return result;
}

async function sha256Hex(input: string): Promise<string> {
  const salted = `${WEBCRYPTO_SALT}:${input}`;
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const encoder = new TextEncoder();
      const data = encoder.encode(salted);
      const hashBuffer = await crypto.subtle.digest('SHA-256', data);
      const hashArray = Array.from(new Uint8Array(hashBuffer));
      return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
    }
  } catch {
    // Fallback to pure JS SHA-256
  }
  const utf8Binary = unescape(encodeURIComponent(salted));
  return pureJsSha256Hex(utf8Binary);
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

function isStaticProductionHost(): boolean {
  if (typeof window === 'undefined') return false;
  const h = window.location.hostname;
  return (
    h.endsWith('.vercel.app') ||
    h.endsWith('.pages.dev') ||
    h.endsWith('.workers.dev')
  );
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
    const queryPromise = supabase
      .from('admins_roles')
      .select('email, password_hash, updated_at')
      .eq('id', 'admin-root-1')
      .maybeSingle();

    const timeoutPromise = new Promise<null>((resolve) =>
      setTimeout(() => resolve(null), 900)
    );

    const res = await Promise.race([queryPromise, timeoutPromise]);
    if (res && !res.error && res.data && res.data.email && res.data.password_hash) {
      if (res.data.password_hash.startsWith('wc256:')) {
        const remoteCreds: StoredAdminCreds = {
          email: res.data.email,
          passwordHash: res.data.password_hash.replace('wc256:', ''),
          allowCompactInitial: false,
          sessionVersion: local.sessionVersion || 1,
          updatedAt: res.data.updated_at || new Date().toISOString(),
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
  const cleaned = normalizeAuthInput(password);
  const hash = await sha256Hex(cleaned);
  if (hash === creds.passwordHash) return true;

  if (creds.allowCompactInitial) {
    if (INITIAL_SHA256_ACCEPTED_HASHES.has(hash)) return true;
    const compactHash = await sha256Hex(cleaned.replace(/[\s\-_]+/g, ''));
    if (INITIAL_SHA256_ACCEPTED_HASHES.has(compactHash)) return true;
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
  const creds = getLocalCreds();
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

  if (!token.startsWith('wc.') && !isStaticProductionHost()) {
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
  const normalizedEmail = normalizeAuthInput(emailInput).toLowerCase();
  const normalizedPassword = normalizeAuthInput(passwordInput);

  // 1. Try Express Backend first when running on full-stack server
  if (!isStaticProductionHost()) {
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: normalizedEmail,
          password: normalizedPassword,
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
          email: data.admin?.email || normalizedEmail,
        };
      }
    } catch {
      // Continue to WebCrypto + Supabase verification for Vercel static hosting
    }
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
  const isEmailValid = normalizedEmail === creds.email.toLowerCase();
  const isPassValid = await verifyPasswordWebCrypto(normalizedPassword, creds);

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
  if (!isStaticProductionHost()) {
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

  const newHash = await sha256Hex(normalizeAuthInput(newPassword));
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
  if (!isStaticProductionHost()) {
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
  }

  const creds = await syncCredsFromSupabase();
  if (!(await verifyPasswordWebCrypto(currentPassword, creds))) {
    return { ok: false, error: 'كلمة المرور الحالية غير صحيحة.' };
  }
  const cleanEmail = normalizeAuthInput(newEmail).toLowerCase();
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
  if (!isStaticProductionHost()) {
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
  }

  const rawPending = window.localStorage.getItem(PENDING_EMAIL_STORAGE_KEY);
  if (!rawPending) {
    return { ok: false, error: 'لا يوجد طلب نشط لتغيير البريد الإلكتروني.' };
  }
  const pending = JSON.parse(rawPending);
  if (Date.now() > pending.expiresAt) {
    return { ok: false, error: 'انتهت صلاحية رمز التحقق.' };
  }
  const inputHash = await sha256Hex(normalizeAuthInput(verificationCode));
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
  if (!isStaticProductionHost()) {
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
