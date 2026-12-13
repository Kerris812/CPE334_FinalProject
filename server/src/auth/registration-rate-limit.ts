import { isIP, SocketAddress } from 'node:net';
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import type { Request, RequestHandler } from 'express';
import { ApiError } from '../http/errors.js';
import { configuredAccountRateLimiter } from './account-rate-limiter.js';
import { nativeRegistrationIdentity, reserveRegistrationAssertion } from './native-registration-identity.js';

function normalizeAddress(value: string): string | undefined {
  if (value.includes('%')) return undefined;
  const version = isIP(value);
  if (version === 4) return value;
  if (version !== 6) return undefined;
  const address = new SocketAddress({ address: value, family: 'ipv6' }).address;
  return address.startsWith('::ffff:') ? address.slice('::ffff:'.length) : address;
}

/** Domain-separated edge credential; never send the rate-limiter key to a proxy. */
export function registrationIngressToken(secret: string): string | undefined {
  if (!/^[0-9a-f]{64}$/i.test(secret)) return undefined;
  return createHmac('sha256', Buffer.from(secret, 'hex'))
    .update('queue-registration-ingress-v1').digest('hex');
}

function sourceResolver(env: NodeJS.ProcessEnv): ((req: Request) => string | undefined) | undefined {
  if (env.ACCOUNT_RATE_IP_MODE === 'direct') {
    return req => normalizeAddress(req.socket.remoteAddress ?? '');
  }
  if (env.ACCOUNT_RATE_IP_MODE === 'cloud-run-lb') {
    const expected = registrationIngressToken(env.ACCOUNT_RATE_SECRET ?? '');
    if (!expected) return undefined;
    return req => {
      // Both headers must be REPLACED by the registration-only LB backend.
      // Public run.app calls and Nginx fallback requests have no edge credential.
      // X-Forwarded-For is deliberately not consulted in this mode.
      const token = req.get('X-Queue-Ingress-Token') ?? '';
      if (!/^[0-9a-f]{64}$/.test(token)
        || !timingSafeEqual(Buffer.from(token, 'hex'), Buffer.from(expected, 'hex'))) return undefined;
      return normalizeAddress(req.get('X-Queue-Client-IP') ?? '');
    };
  }
  if (env.ACCOUNT_RATE_IP_MODE !== 'proxy') return undefined;

  const addresses = (env.ACCOUNT_RATE_TRUSTED_PROXIES ?? '').split(',').map(value => normalizeAddress(value.trim()));
  if (addresses.some(address => address === undefined)) return undefined;
  const trusted = new Set(addresses);
  return req => {
    const peer = normalizeAddress(req.socket.remoteAddress ?? '');
    if (!peer || !trusted.has(peer)) return undefined;

    // Trust only the suffix vouched for by known peers. Ignore values left of the first client.
    const forwarded = (req.get('X-Forwarded-For') ?? '').split(',');
    for (let index = forwarded.length - 1; index >= 0; index--) {
      const address = normalizeAddress(forwarded[index].trim());
      if (!address) return undefined;
      if (!trusted.has(address)) return address;
    }
    return undefined;
  };
}

function unavailable() {
  return new ApiError(503, 'SERVICE_UNAVAILABLE', 'Registration is temporarily unavailable. Please try again later.');
}

export function registrationRateLimit(db: PrismaClient, env: NodeJS.ProcessEnv = process.env): RequestHandler {
  const source = sourceResolver(env);
  const native = env.ACCOUNT_RATE_IP_MODE === 'cloud-run-native' ? nativeRegistrationIdentity(env) : undefined;
  const consume = configuredAccountRateLimiter(db, env);

  return async (req, res, next) => {
    let retryAfter: number | null;
    try {
      const identity = env.ACCOUNT_RATE_IP_MODE === 'cloud-run-native' ? await native?.(req) : undefined;
      const address = env.ACCOUNT_RATE_IP_MODE === 'cloud-run-native' ? identity?.ip : source?.(req);
      if (!consume || !address) throw unavailable();
      retryAfter = await consume('registration', address);
      if (retryAfter === null && identity && 'nonce' in identity && identity.nonce && identity.issuedAt !== undefined) {
        if (!await reserveRegistrationAssertion(db, env.ACCOUNT_RATE_SECRET!, identity.nonce, identity.issuedAt)) throw unavailable();
      }
    } catch {
      throw unavailable();
    }
    if (retryAfter !== null) {
      res.set('Retry-After', String(retryAfter));
      throw new ApiError(429, 'RATE_LIMITED', 'Too many registration attempts. Please try again later.');
    }
    next();
  };
}
