import { isIP, SocketAddress } from 'node:net';
import type { PrismaClient } from '@prisma/client';
import type { Request, RequestHandler } from 'express';
import { ApiError } from '../http/errors.js';
import { createAccountRateLimiter } from './account-rate-limiter.js';

function normalizeAddress(value: string): string | undefined {
  if (value.includes('%')) return undefined;
  const version = isIP(value);
  if (version === 4) return value;
  if (version !== 6) return undefined;
  const address = new SocketAddress({ address: value, family: 'ipv6' }).address;
  return address.startsWith('::ffff:') ? address.slice('::ffff:'.length) : address;
}

function sourceResolver(env: NodeJS.ProcessEnv): ((req: Request) => string | undefined) | undefined {
  if (env.ACCOUNT_RATE_IP_MODE === 'direct') {
    return req => normalizeAddress(req.socket.remoteAddress ?? '');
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
  const secret = env.ACCOUNT_RATE_SECRET ?? '';
  const consume = /^[0-9a-f]{64}$/i.test(secret)
    ? createAccountRateLimiter(db, Buffer.from(secret, 'hex'))
    : undefined;

  return async (req, res, next) => {
    const address = source?.(req);
    if (!consume || !address) throw unavailable();

    let retryAfter: number | null;
    try {
      retryAfter = await consume('registration', address);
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
