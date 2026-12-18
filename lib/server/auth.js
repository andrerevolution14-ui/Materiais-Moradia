import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const COOKIE = 'atelier_admin';
const TTL = 12 * 60 * 60;
const mac = (key, value) => createHmac('sha256', key).update(value).digest();
export const adminConfigured = () => !!process.env.ADMIN_PASSWORD;

export function checkPassword(value) {
  if (!adminConfigured() || typeof value !== 'string') return false;
  const key = process.env.SESSION_SECRET || 'atelier/password';
  return timingSafeEqual(mac(key, value), mac(key, process.env.ADMIN_PASSWORD));
}

// Rotating either credential invalidates all existing consultant cookies.
function signature(payload) {
  const key = mac(process.env.SESSION_SECRET || 'atelier/session', process.env.ADMIN_PASSWORD);
  return mac(key, 'consultant/v1:' + payload).toString('base64url');
}

function cookie(value, seconds) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return COOKIE + '=' + value + '; Path=/; HttpOnly; SameSite=Strict; Max-Age=' + seconds + secure;
}

export function makeCookie() {
  if (!adminConfigured()) throw new Error('Consultant access is not configured');
  const expires = Math.floor(Date.now() / 1000) + TTL;
  const payload = expires + '.' + randomBytes(18).toString('base64url');
  return cookie(payload + '.' + signature(payload), TTL);
}

export const clearCookie = () => cookie('', 0);

export function isAdmin(request) {
  if (!adminConfigured()) return false;
  const pair = request.headers
    .get('cookie')
    ?.split(';')
    .map((x) => x.trim())
    .find((x) => x.startsWith(COOKIE + '='));
  const value = pair?.slice(COOKIE.length + 1);
  if (!value || !/^\d{10}\.[\w-]{24}\.[\w-]{43}$/.test(value)) return false;
  const [expires, nonce, tag] = value.split('.');
  const now = Math.floor(Date.now() / 1000);
  return (
    Number(expires) > now &&
    Number(expires) <= now + TTL &&
    timingSafeEqual(Buffer.from(tag), Buffer.from(signature(expires + '.' + nonce)))
  );
}
