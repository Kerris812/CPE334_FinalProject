import { createHash } from 'node:crypto';
import { isIP, SocketAddress } from 'node:net';

export const ASSERTION_HEADER = 'x-queue-registration-assertion';
export const TOKEN_HEADER = 'x-queue-registration-token';
export const PATH_HEADER = 'x-queue-registration-path';
export const ASSERTION_MAX_AGE = 60;
export function normalizeIp(value) {
  if (typeof value !== 'string' || value.includes('%')) return undefined;
  if (isIP(value) === 4) return value;
  if (isIP(value) !== 6) return undefined;
  const ip = new SocketAddress({ address: value, family: 'ipv6' }).address;
  return ip.startsWith('::ffff:') ? ip.slice(7) : ip;
}
export function managedIngressIp(value) {
  if (typeof value !== 'string' || value.length > 8192) return undefined;
  return normalizeIp(value.split(',').at(-1)?.trim());
}
export function runOrigin(value) {
  if (typeof value !== 'string' || !/^https:\/\/[a-z0-9][a-z0-9.-]*\.run\.app$/.test(value)) return undefined;
  try { return new URL(value).origin === value ? value : undefined; } catch { return undefined; }
}
export function registrationTarget(target) {
  return typeof target === 'string' && target.length <= 8192
    && /^\/api\/v1\/auth\/register\/?(?:\?[^\r\n]*)?$/i.test(target);
}
export function parseAssertion(encoded, nowSeconds = Math.floor(Date.now() / 1000)) {
  if (typeof encoded !== 'string' || encoded.length > 512 || !/^[A-Za-z0-9_-]+$/.test(encoded)) return undefined;
  try {
    const value = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (!value || Object.keys(value).sort().join(',') !== 'ip,nonce,ts,v' || value.v !== 1
      || normalizeIp(value.ip) !== value.ip || !Number.isInteger(value.ts)
      || value.ts < nowSeconds - ASSERTION_MAX_AGE || value.ts > nowSeconds + 5
      || !/^[a-f0-9]{32}$/.test(value.nonce)) return undefined;
    return value;
  } catch { return undefined; }
}
export function assertionAudience(origin, method, target, body, assertion) {
  const digest = createHash('sha256').update(JSON.stringify([
    'queue-native-registration-v1', method, target,
    createHash('sha256').update(body).digest('hex'),
    assertion.v, assertion.ip, assertion.ts, assertion.nonce,
  ])).digest('hex');
  return origin + '/__queue_registration_assertion/v1/' + digest;
}
