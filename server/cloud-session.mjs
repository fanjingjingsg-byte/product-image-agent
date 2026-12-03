import { isPages } from './pages-origin.mjs';
import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes, timingSafeEqual } from 'node:crypto';

function key() {
  const master = Buffer.from(process.env.STUDIO_MASTER_KEY || '', 'base64');
  if (master.length !== 32) throw new Error('服务端尚未配置');
  return hkdfSync('sha256', master, '', 'still-studio/cloud-tickets/v1', 32);
}

export function seal(payload, ttl) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  const data = Buffer.concat([cipher.update(JSON.stringify({...payload, until: Date.now() + ttl})), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64url');
}

export function unseal(token, type) {
  if (!token || token.length > 16000) return null;
  try {
    const bytes = Buffer.from(token, 'base64url');
    const decipher = createDecipheriv('aes-256-gcm', key(), bytes.subarray(0, 12));
    decipher.setAuthTag(bytes.subarray(12, 28));
    const value = JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString());
    return value.type === type && value.until > Date.now() ? value : null;
  } catch { return null; }
}

export function session(request) {
  if (isPages(request)) return unseal(request.headers.get('x-studio-session'), 'pages-user')?.user;
  const cookie = (request.headers.get('cookie') || '').match(/(?:^|;\s*)__Host-studio=([A-Za-z0-9_-]+)/);
  return unseal(cookie?.[1], 'user')?.user;
}

export function authorized(request) {
  const code = process.env.STUDIO_ACCESS_CODE;
  const input = request.headers.get('x-studio-access') || '';
  const digest = value => createHash('sha256').update(value).digest();
  return Boolean(code && input) && timingSafeEqual(digest(code), digest(input));
}
