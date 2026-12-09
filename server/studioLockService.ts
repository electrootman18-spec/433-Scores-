import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { IncomingHttpHeaders } from 'node:http';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const HASH_STORE_PATH = path.join(__dirname, '.studio-lock.json');
const ALERTS_STORE_PATH = path.join(__dirname, '.studio-lock-alerts.json');

const MIN_PASSWORD_LENGTH = 4;
const MAX_PASSWORD_LENGTH = 128;
const SCRYPT_KEYLEN = 64;
const SCRYPT_OPTIONS = { N: 16384, r: 8, p: 1 } as const;

const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const RATE_LIMIT_WINDOW_MS = 5 * 60 * 1000; // 5 minutes
export const RATE_LIMIT_MAX_FAILURES = 5;
const MAX_STORED_ALERTS = 50;

// Ephemeral fallback secret per server boot when STUDIO_SESSION_SECRET is not set
const SESSION_SIGNING_SECRET =
  process.env.STUDIO_SESSION_SECRET?.trim() ||
  crypto.randomBytes(32).toString('hex');

interface StoredPasswordRecord {
  version: 1;
  saltHex: string;
  hashHex: string;
  updatedAt: string;
}

interface RateLimitEntry {
  failures: number;
  resetAt: number;
  alertLoggedForWindow: boolean;
}

export interface StudioSecurityAlert {
  id: string;
  timestamp: string;
  attempts: number;
  deviceName: string;
  osName: string;
  browserName: string;
  locationLabel: string;
  isp?: string;
  ip: string;
}

const failedAttemptsByIp = new Map<string, RateLimitEntry>();

function getEnvPassword(): string {
  return process.env.STUDIO_ACCESS_PASSWORD?.trim() || '';
}

function sanitizeHeaderValue(value: unknown, maxLen = 200): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\r\n\t\x00-\x1f\x7f]/g, ' ')
    .replace(/^"+|"+$/g, '')
    .trim()
    .slice(0, maxLen);
}

function readStoredPasswordRecord(): StoredPasswordRecord | null {
  try {
    if (!fs.existsSync(HASH_STORE_PATH)) return null;
    const raw = fs.readFileSync(HASH_STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoredPasswordRecord>;
    if (
      parsed &&
      parsed.version === 1 &&
      typeof parsed.saltHex === 'string' &&
      typeof parsed.hashHex === 'string' &&
      /^[a-f0-9]{32}$/i.test(parsed.saltHex) &&
      /^[a-f0-9]{128}$/i.test(parsed.hashHex)
    ) {
      return {
        version: 1,
        saltHex: parsed.saltHex,
        hashHex: parsed.hashHex,
        updatedAt:
          typeof parsed.updatedAt === 'string'
            ? parsed.updatedAt
            : new Date().toISOString(),
      };
    }
    return null;
  } catch {
    return null;
  }
}

function readStoredAlerts(): StudioSecurityAlert[] {
  try {
    if (!fs.existsSync(ALERTS_STORE_PATH)) return [];
    const raw = fs.readFileSync(ALERTS_STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is StudioSecurityAlert =>
          Boolean(item) &&
          typeof item === 'object' &&
          typeof item.id === 'string' &&
          typeof item.timestamp === 'string' &&
          typeof item.deviceName === 'string' &&
          typeof item.locationLabel === 'string'
      )
      .slice(0, MAX_STORED_ALERTS);
  } catch {
    return [];
  }
}

function writeStoredAlerts(alerts: StudioSecurityAlert[]): void {
  const trimmed = alerts.slice(0, MAX_STORED_ALERTS);
  const tmpPath = `${ALERTS_STORE_PATH}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  try {
    fs.writeFileSync(tmpPath, JSON.stringify(trimmed, null, 2), {
      encoding: 'utf8',
      mode: 0o600,
    });
    fs.renameSync(tmpPath, ALERTS_STORE_PATH);
  } catch {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // Ignore cleanup errors
    }
  }
}

function hashPasswordWithScrypt(password: string): StoredPasswordRecord {
  const salt = crypto.randomBytes(16);
  const derived = crypto.scryptSync(
    password,
    salt,
    SCRYPT_KEYLEN,
    SCRYPT_OPTIONS
  );
  return {
    version: 1,
    saltHex: salt.toString('hex'),
    hashHex: derived.toString('hex'),
    updatedAt: new Date().toISOString(),
  };
}

function sha256Buffer(value: string): Buffer {
  return crypto.createHash('sha256').update(value, 'utf8').digest();
}

function timingSafeEqualBuffers(a: Buffer, b: Buffer): boolean {
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function getActiveCredentialVersion(): string {
  const envPass = getEnvPassword();
  if (envPass) {
    return crypto
      .createHmac('sha256', SESSION_SIGNING_SECRET)
      .update(`env:${envPass}`)
      .digest('hex')
      .slice(0, 16);
  }
  const stored = readStoredPasswordRecord();
  if (stored) {
    return crypto
      .createHmac('sha256', SESSION_SIGNING_SECRET)
      .update(`hash:${stored.saltHex}:${stored.hashHex}`)
      .digest('hex')
      .slice(0, 16);
  }
  return 'none';
}

export function validatePasswordInput(
  raw: unknown
): { ok: true; password: string } | { ok: false; message: string } {
  if (typeof raw !== 'string') {
    return { ok: false, message: 'يرجى إدخال كلمة سر صالحة.' };
  }
  const trimmed = raw.trim();
  if (trimmed.length < MIN_PASSWORD_LENGTH) {
    return {
      ok: false,
      message: `كلمة السر يجب أن تحتوي على ${MIN_PASSWORD_LENGTH} أحرف على الأقل.`,
    };
  }
  if (trimmed.length > MAX_PASSWORD_LENGTH) {
    return {
      ok: false,
      message: `كلمة السر طويلة جداً (الحد الأقصى ${MAX_PASSWORD_LENGTH} حرفاً).`,
    };
  }
  return { ok: true, password: trimmed };
}

export function getStudioLockStatus(authHeader?: string): {
  configured: boolean;
  envManaged: boolean;
  unlocked: boolean;
  alertCount?: number;
} {
  const envManaged = Boolean(getEnvPassword());
  const configured = envManaged || Boolean(readStoredPasswordRecord());
  const unlocked = configured ? verifyStudioAuthHeader(authHeader) : true;
  if (configured && unlocked) {
    return {
      configured,
      envManaged,
      unlocked,
      alertCount: readStoredAlerts().length,
    };
  }
  return { configured, envManaged, unlocked };
}

export function verifyStudioPassword(candidate: string): boolean {
  const envPass = getEnvPassword();
  if (envPass) {
    return timingSafeEqualBuffers(
      sha256Buffer(candidate),
      sha256Buffer(envPass)
    );
  }

  const stored = readStoredPasswordRecord();
  if (!stored) return false;

  const salt = Buffer.from(stored.saltHex, 'hex');
  const expectedHash = Buffer.from(stored.hashHex, 'hex');
  const derived = crypto.scryptSync(
    candidate,
    salt,
    SCRYPT_KEYLEN,
    SCRYPT_OPTIONS
  );
  return timingSafeEqualBuffers(derived, expectedHash);
}

export function setupInitialStudioPassword(
  rawPassword: unknown
):
  | { ok: true }
  | { ok: false; status: number; code: string; message: string } {
  if (getEnvPassword()) {
    return {
      ok: false,
      status: 409,
      code: 'ENV_MANAGED',
      message: 'كلمة السر مُدارة عبر إعدادات الأسرار (STUDIO_ACCESS_PASSWORD).',
    };
  }

  if (readStoredPasswordRecord()) {
    return {
      ok: false,
      status: 409,
      code: 'ALREADY_CONFIGURED',
      message: 'تم تعيين كلمة السر مسبقاً. استخدم خيار تغيير كلمة السر بعد الفتح.',
    };
  }

  const validated = validatePasswordInput(rawPassword);
  if (!validated.ok) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_PASSWORD',
      message: validated.message,
    };
  }

  const record = hashPasswordWithScrypt(validated.password);
  try {
    fs.writeFileSync(HASH_STORE_PATH, JSON.stringify(record, null, 2), {
      encoding: 'utf8',
      mode: 0o600,
      flag: 'wx',
    });
    return { ok: true };
  } catch (err: unknown) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === 'EEXIST') {
      return {
        ok: false,
        status: 409,
        code: 'ALREADY_CONFIGURED',
        message: 'تم تعيين كلمة السر مسبقاً.',
      };
    }
    return {
      ok: false,
      status: 500,
      code: 'STORAGE_ERROR',
      message: 'تعذر حفظ كلمة السر على الخادم. حاول مرة أخرى.',
    };
  }
}

export function changeStudioPassword(
  authHeader: string | undefined,
  rawCurrentPassword: unknown,
  rawNewPassword: unknown
):
  | { ok: true; token: string }
  | { ok: false; status: number; code: string; message: string } {
  if (getEnvPassword()) {
    return {
      ok: false,
      status: 403,
      code: 'ENV_MANAGED',
      message:
        'كلمة السر مُدارة عبر إعدادات الأسرار (STUDIO_ACCESS_PASSWORD) ولا يمكن تغييرها من هنا.',
    };
  }

  if (!verifyStudioAuthHeader(authHeader)) {
    return {
      ok: false,
      status: 401,
      code: 'UNAUTHORIZED',
      message: 'يجب فتح الستوديو أولاً قبل تغيير كلمة السر.',
    };
  }

  if (typeof rawCurrentPassword !== 'string' || !rawCurrentPassword.trim()) {
    return {
      ok: false,
      status: 400,
      code: 'MISSING_CURRENT_PASSWORD',
      message: 'يرجى إدخال كلمة السر الحالية.',
    };
  }

  if (!verifyStudioPassword(rawCurrentPassword.trim())) {
    return {
      ok: false,
      status: 401,
      code: 'WRONG_CURRENT_PASSWORD',
      message: 'كلمة السر الحالية غير صحيحة.',
    };
  }

  const validatedNew = validatePasswordInput(rawNewPassword);
  if (!validatedNew.ok) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_NEW_PASSWORD',
      message: validatedNew.message,
    };
  }

  const record = hashPasswordWithScrypt(validatedNew.password);
  const tmpPath = `${HASH_STORE_PATH}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  try {
    fs.writeFileSync(tmpPath, JSON.stringify(record, null, 2), {
      encoding: 'utf8',
      mode: 0o600,
    });
    fs.renameSync(tmpPath, HASH_STORE_PATH);
    return { ok: true, token: issueStudioToken() };
  } catch {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // Ignore cleanup failure
    }
    return {
      ok: false,
      status: 500,
      code: 'STORAGE_ERROR',
      message: 'تعذر تحديث كلمة السر على الخادم.',
    };
  }
}

export function issueStudioToken(): string {
  const now = Date.now();
  const payload = {
    scope: 'studio',
    iat: now,
    exp: now + SESSION_TTL_MS,
    ver: getActiveCredentialVersion(),
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString(
    'base64url'
  );
  const signature = crypto
    .createHmac('sha256', SESSION_SIGNING_SECRET)
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${signature}`;
}

export function verifyStudioToken(token: string): boolean {
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [encodedPayload, receivedSig] = parts;
  if (!encodedPayload || !receivedSig) return false;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SIGNING_SECRET)
    .update(encodedPayload)
    .digest('base64url');

  const receivedBuf = Buffer.from(receivedSig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (!timingSafeEqualBuffers(receivedBuf, expectedBuf)) {
    return false;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8')
    ) as { scope?: string; exp?: number; ver?: string };
    if (parsed.scope !== 'studio') return false;
    if (typeof parsed.exp !== 'number' || parsed.exp <= Date.now()) {
      return false;
    }
    if (parsed.ver !== getActiveCredentialVersion()) return false;
    return true;
  } catch {
    return false;
  }
}

export function extractBearerToken(authHeader?: string): string | null {
  if (!authHeader || typeof authHeader !== 'string') return null;
  const match = authHeader.match(/^Bearer\s+([A-Za-z0-9._-]+)$/i);
  return match ? match[1] : null;
}

export function verifyStudioAuthHeader(authHeader?: string): boolean {
  const token = extractBearerToken(authHeader);
  if (!token) return false;
  return verifyStudioToken(token);
}

function pruneExpiredRateLimits(now: number): void {
  if (failedAttemptsByIp.size < 200) return;
  for (const [ip, entry] of failedAttemptsByIp.entries()) {
    if (entry.resetAt <= now) {
      failedAttemptsByIp.delete(ip);
    }
  }
}

export function checkUnlockRateLimit(clientKey: string): {
  allowed: boolean;
  retryAfterSeconds: number;
  failures: number;
} {
  const now = Date.now();
  pruneExpiredRateLimits(now);
  const entry = failedAttemptsByIp.get(clientKey);
  if (!entry || entry.resetAt <= now) {
    return { allowed: true, retryAfterSeconds: 0, failures: 0 };
  }
  if (entry.failures >= RATE_LIMIT_MAX_FAILURES) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
      failures: entry.failures,
    };
  }
  return { allowed: true, retryAfterSeconds: 0, failures: entry.failures };
}

function parseDeviceInfo(headers: IncomingHttpHeaders): {
  deviceName: string;
  osName: string;
  browserName: string;
} {
  const ua = sanitizeHeaderValue(headers['user-agent'], 350);
  const chModel = sanitizeHeaderValue(headers['sec-ch-ua-model'], 80);
  const chPlatform = sanitizeHeaderValue(headers['sec-ch-ua-platform'], 40);
  const chPlatformVer = sanitizeHeaderValue(
    headers['sec-ch-ua-platform-version'],
    20
  );

  // Detect browser
  let browserName = 'متصفح غير معروف';
  if (/EdgA?\/|EdgiOS\//i.test(ua)) browserName = 'Edge';
  else if (/OPR\/|Opera/i.test(ua)) browserName = 'Opera';
  else if (/SamsungBrowser\//i.test(ua)) browserName = 'Samsung Internet';
  else if (/Firefox\/|FxiOS\//i.test(ua)) browserName = 'Firefox';
  else if (/Chrome\/|CriOS\//i.test(ua)) browserName = 'Chrome';
  else if (/Safari\//i.test(ua)) browserName = 'Safari';

  // Detect OS
  let osName = chPlatform || 'نظام غير معروف';
  const androidMatch = ua.match(/Android\s+([0-9.]+)/i);
  const iosMatch = ua.match(/(?:iPhone OS|CPU OS)\s+([0-9_]+)/i);
  if (androidMatch) {
    osName = `Android ${androidMatch[1]}`;
  } else if (/iPhone|iPad|iPod/i.test(ua)) {
    const v = iosMatch ? iosMatch[1].replace(/_/g, '.') : '';
    osName = v ? `iOS ${v}` : 'iOS';
  } else if (/Windows NT/i.test(ua)) {
    osName = 'Windows';
  } else if (/Mac OS X/i.test(ua)) {
    osName = 'macOS';
  } else if (/Linux/i.test(ua)) {
    osName = 'Linux';
  } else if (chPlatform && chPlatformVer) {
    osName = `${chPlatform} ${chPlatformVer}`;
  }

  // Detect phone / device model
  let model = chModel;
  if (!model) {
    if (/iPhone/i.test(ua)) {
      model = 'Apple iPhone';
    } else if (/iPad/i.test(ua)) {
      model = 'Apple iPad';
    } else if (/Android/i.test(ua)) {
      // Example: (Linux; Android 13; SM-A525F Build/...) or (Linux; Android 10; K)
      const paren = ua.match(/\(([^)]+)\)/);
      if (paren) {
        const parts = paren[1].split(';').map((s) => s.trim());
        const candidate = parts.find(
          (p) =>
            p &&
            !/^Linux$/i.test(p) &&
            !/^Android/i.test(p) &&
            !/^U$/i.test(p) &&
            !/^[a-z]{2}(?:-[a-z]{2})?$/i.test(p) &&
            !/^wv$/i.test(p)
        );
        if (candidate) {
          const cleaned = candidate.replace(/\s+Build\/.*$/i, '').trim();
          if (cleaned && cleaned !== 'K') {
            model = cleaned;
          }
        }
      }
      if (!model) {
        model = 'هاتف Android';
      }
    } else if (/Macintosh/i.test(ua)) {
      model = 'Mac';
    } else if (/Windows/i.test(ua)) {
      model = 'حاسوب Windows';
    } else {
      model = 'جهاز غير معروف';
    }
  }

  // Friendly brand prefix for common model codes
  if (/^SM-[A-Z0-9]+/i.test(model)) {
    model = `Samsung ${model}`;
  } else if (/^(M2|21|22|23|24)[0-9]{2}[A-Z0-9]+/i.test(model) || /Redmi|POCO|Mi /i.test(model)) {
    if (!/Xiaomi/i.test(model)) model = `Xiaomi ${model}`;
  } else if (/^CPH[0-9]+/i.test(model)) {
    model = `OPPO ${model}`;
  } else if (/^RMX[0-9]+/i.test(model)) {
    model = `Realme ${model}`;
  } else if (/^V[0-9]{4}/i.test(model)) {
    model = `vivo ${model}`;
  } else if (/^Pixel/i.test(model)) {
    model = `Google ${model}`;
  }

  return {
    deviceName: model.slice(0, 80),
    osName: osName.slice(0, 40),
    browserName: browserName.slice(0, 40),
  };
}

function normalizeClientIp(rawIp: string): string {
  const trimmed = rawIp.trim();
  if (trimmed.startsWith('::ffff:')) {
    return trimmed.slice(7);
  }
  return trimmed;
}

function isPrivateOrLocalIp(ip: string): boolean {
  const kind = net.isIP(ip);
  if (kind === 0) return true;
  if (kind === 4) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }
  const lower = ip.toLowerCase();
  return (
    lower === '::1' ||
    lower === '::' ||
    lower.startsWith('fc') ||
    lower.startsWith('fd') ||
    lower.startsWith('fe80')
  );
}

async function resolveApproximateLocation(
  rawIp: string,
  headers: IncomingHttpHeaders
): Promise<{ locationLabel: string; isp?: string }> {
  // 1. Check trusted proxy geo headers first (Cloud Run / GAE / Cloudflare)
  const headerCity = sanitizeHeaderValue(
    headers['x-appengine-city'] || headers['x-vercel-ip-city'] || '',
    60
  );
  const headerRegion = sanitizeHeaderValue(
    headers['x-appengine-region'] || headers['x-vercel-ip-country-region'] || '',
    60
  );
  const headerCountry = sanitizeHeaderValue(
    headers['x-appengine-country'] ||
      headers['cf-ipcountry'] ||
      headers['x-vercel-ip-country'] ||
      '',
    60
  );

  const ip = normalizeClientIp(rawIp);

  // 2. If we have a valid public IP, enrich with ipwho.is (strictly fixed host, 2.5s timeout)
  if (!isPrivateOrLocalIp(ip)) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2500);
      const res = await fetch(`https://ipwho.is/${encodeURIComponent(ip)}`, {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      });
      clearTimeout(timer);
      if (res.ok) {
        const data = (await res.json()) as {
          success?: boolean;
          city?: string;
          region?: string;
          country?: string;
          connection?: { isp?: string; org?: string };
        };
        if (data?.success) {
          const parts = [data.city, data.region, data.country]
            .map((v) => sanitizeHeaderValue(v, 50))
            .filter(Boolean);
          const uniqueParts = Array.from(new Set(parts));
          const isp = sanitizeHeaderValue(
            data.connection?.isp || data.connection?.org || '',
            60
          );
          if (uniqueParts.length > 0) {
            return {
              locationLabel: uniqueParts.join('، '),
              isp: isp || undefined,
            };
          }
        }
      }
    } catch {
      // Fall through to proxy headers / local fallback
    }
  }

  const headerParts = Array.from(
    new Set([headerCity, headerRegion, headerCountry].filter(Boolean))
  );
  if (headerParts.length > 0) {
    return { locationLabel: headerParts.join('، ') };
  }

  if (isPrivateOrLocalIp(ip)) {
    return { locationLabel: 'شبكة محلية (موقع غير متاح)' };
  }
  return { locationLabel: 'موقع غير محدد' };
}

export async function recordUnlockFailureAndMaybeAlert(
  rawIp: string,
  headers: IncomingHttpHeaders
): Promise<{
  failures: number;
  remainingAttempts: number;
  locked: boolean;
  retryAfterSeconds: number;
}> {
  const now = Date.now();
  const clientKey = normalizeClientIp(rawIp) || 'unknown';
  let entry = failedAttemptsByIp.get(clientKey);
  if (!entry || entry.resetAt <= now) {
    entry = {
      failures: 1,
      resetAt: now + RATE_LIMIT_WINDOW_MS,
      alertLoggedForWindow: false,
    };
    failedAttemptsByIp.set(clientKey, entry);
  } else {
    entry.failures += 1;
  }

  const locked = entry.failures >= RATE_LIMIT_MAX_FAILURES;
  const retryAfterSeconds = locked
    ? Math.max(1, Math.ceil((entry.resetAt - now) / 1000))
    : 0;

  if (locked && !entry.alertLoggedForWindow) {
    entry.alertLoggedForWindow = true;
    const device = parseDeviceInfo(headers);
    const geo = await resolveApproximateLocation(clientKey, headers);
    const newAlert: StudioSecurityAlert = {
      id: crypto.randomUUID(),
      timestamp: new Date().toISOString(),
      attempts: entry.failures,
      deviceName: device.deviceName,
      osName: device.osName,
      browserName: device.browserName,
      locationLabel: geo.locationLabel,
      isp: geo.isp,
      ip: clientKey,
    };
    const existing = readStoredAlerts();
    writeStoredAlerts([newAlert, ...existing]);
  }

  return {
    failures: entry.failures,
    remainingAttempts: Math.max(0, RATE_LIMIT_MAX_FAILURES - entry.failures),
    locked,
    retryAfterSeconds,
  };
}

export function clearUnlockFailures(rawIp: string): void {
  const clientKey = normalizeClientIp(rawIp) || 'unknown';
  failedAttemptsByIp.delete(clientKey);
}

export function getStudioSecurityAlerts(
  authHeader: string | undefined
):
  | { ok: true; alerts: StudioSecurityAlert[] }
  | { ok: false; status: number; code: string; message: string } {
  if (!verifyStudioAuthHeader(authHeader)) {
    return {
      ok: false,
      status: 401,
      code: 'UNAUTHORIZED',
      message: 'يجب فتح الستوديو أولاً لعرض سجل المحاولات.',
    };
  }
  return { ok: true, alerts: readStoredAlerts() };
}

export function clearStudioSecurityAlerts(
  authHeader: string | undefined
):
  | { ok: true }
  | { ok: false; status: number; code: string; message: string } {
  if (!verifyStudioAuthHeader(authHeader)) {
    return {
      ok: false,
      status: 401,
      code: 'UNAUTHORIZED',
      message: 'يجب فتح الستوديو أولاً لمسح سجل المحاولات.',
    };
  }
  writeStoredAlerts([]);
  return { ok: true };
}
