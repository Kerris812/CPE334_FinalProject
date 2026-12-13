import { createHmac } from 'node:crypto';
import type { Request } from 'express';
import type { PrismaClient } from '@prisma/client';
import { ASSERTION_HEADER, TOKEN_HEADER, PATH_HEADER, assertionAudience, managedIngressIp, parseAssertion, runOrigin } from '../../../shared/cloud-run-registration.mjs';
import * as googleIdentity from './google-registration-token.js';

const rawBodies = new WeakMap<object, Buffer>();
export function rememberRegistrationBody(req: object, body: Buffer) { rawBodies.set(req, body); }

function single(req: Request, name: string) {
  const count = req.rawHeaders.filter((_, index) => index % 2 === 0 && req.rawHeaders[index].toLowerCase() === name).length;
  const value = req.get(name);
  return count === 1 && typeof value === 'string' ? value : undefined;
}
export function nativeRegistrationIdentity(env: NodeJS.ProcessEnv) {
  const audienceBase = runOrigin(env.REGISTRATION_API_AUDIENCE);
  const subject = env.REGISTRATION_FRONTEND_SUBJECT;
  const key = env.ACCOUNT_RATE_SECRET ?? '';
  // Explicit deployment opt-in: K_SERVICE alone is not evidence of header trust.
  if (env.REGISTRATION_MANAGED_INGRESS !== 'run-app-v1' || !audienceBase
    || !subject || !/^[0-9]{10,30}$/.test(subject) || !/^[0-9a-f]{64}$/i.test(key)) return undefined;
  return async (req: Request) => {
    const hasAssertion = [ASSERTION_HEADER, TOKEN_HEADER, PATH_HEADER,
      'x-queue-ingress-token', 'x-queue-client-ip'].some(name => req.headers[name] !== undefined);
    if (!hasAssertion) {
      // Only the tested external managed ingress boundary, never a global hop count.
      const ip = managedIngressIp(req.get('X-Forwarded-For'));
      return ip ? { ip } : undefined;
    }
    if (single(req, PATH_HEADER) !== 'frontend') return undefined;
    const assertion = parseAssertion(single(req, ASSERTION_HEADER));
    const token = single(req, TOKEN_HEADER);
    const body = rawBodies.get(req) ?? (req.get('Content-Length') === '0' ? Buffer.alloc(0) : undefined);
    if (!assertion || !token || token.length > 8192 || !body) return undefined;
    const audience = assertionAudience(audienceBase, req.method, req.originalUrl, body, assertion);
    await googleIdentity.verifyRegistrationToken(token, audience, subject);
    return { ip: assertion.ip, nonce: assertion.nonce, issuedAt: assertion.ts };
  };
}

/** After quota admission only: at most five replay markers per IP/window. */
export async function reserveRegistrationAssertion(db: PrismaClient, secret: string, nonce: string, issuedAt: number) {
  const keyHash = createHmac('sha256', Buffer.from(secret, 'hex'))
    .update(JSON.stringify(['registration-assertion-replay-v1', nonce])).digest('hex');
  // Bind reservation to the signed issuance window, so crossing a window cannot
  // make the same still-fresh assertion reusable. Existing bounded cleanup applies.
  const window = new Date(Math.floor(issuedAt / 900) * 900_000);
  const inserted = await db.$queryRaw<{ count: number }[]>`
    INSERT INTO account_rate_buckets (key_hash, window_start, count)
    VALUES (${keyHash}, ${window}, 1)
    ON CONFLICT (key_hash, window_start) DO NOTHING RETURNING count
  `;
  return inserted.length === 1;
}
