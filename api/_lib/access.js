import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const COOKIE = '__Host-adventure_admin';
const WEEK = 7 * 24 * 3600;

export function secureHeaders(res) {
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
}

export function sameOrigin(req) {
  const { host, origin } = req.headers;
  const local = process.env.VERCEL !== '1' && /^(localhost|127\.0\.0\.1):\d+$/.test(host);
  return Boolean(host && (origin === 'https://' + host || (local && origin === 'http://' + host)));
}

function equal(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || !b) return false;
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export function configured() {
  return (process.env.STATS_ADMIN_KEY?.length || 0) >= 32 && /^\d{4}$/.test(process.env.TEACHER_PIN || '');
}

export function validKey(value) {
  return configured() && equal(value, process.env.TEACHER_PIN);
}

function signature(payload) {
  // 会话用独立的长密钥签名，修改教师密码后旧会话自动失效。
  return createHmac('sha256', process.env.STATS_ADMIN_KEY)
    .update('teacher:' + process.env.TEACHER_PIN + ':' + payload).digest('base64url');
}

export function setLogin(res, loggedIn, now = Date.now()) {
  const payload = (Math.floor(now / 1000) + WEEK) + '.' + randomBytes(16).toString('hex');
  const value = loggedIn ? payload + '.' + signature(payload) : '';
  res.setHeader('Set-Cookie', COOKIE + '=' + value + '; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=' + (loggedIn ? WEEK : 0));
}

export function signedIn(req, now = Date.now()) {
  if (!configured()) return false;
  const token = (req.headers.cookie || '').split(/;\s*/).find(c => c.startsWith(COOKIE + '='))?.slice(COOKIE.length + 1);
  if (!token || !/^\d{10}\.[a-f0-9]{32}\.[a-zA-Z0-9_-]{43}$/.test(token)) return false;
  const [expiry, nonce, mac] = token.split('.');
  return Number(expiry) > now / 1000 && equal(mac, signature(expiry + '.' + nonce));
}
