import { createHash } from 'node:crypto';
import type { Prisma, PrismaClient, User } from '@prisma/client';
import type { RequestHandler } from 'express';
import { ApiError } from '../http/errors.js';

export function activeAccount(user: Pick<User, 'isActive' | 'deletedAt'>) {
  return user.isActive && !user.deletedAt;
}

export async function lockAccount(tx: Prisma.TransactionClient, id: string) {
  await tx.$queryRaw`SELECT id FROM users WHERE id = ${id}::uuid FOR UPDATE`;
  return tx.user.findUnique({ where: { id } });
}

/** Resolve identity from the current database session and user, never request claims. */
export function requireAuthentication(db: PrismaClient, now: () => Date = () => new Date()): RequestHandler {
  return async (req, res, next) => {
    const cookie = req.headers.cookie?.split(';').map(part => part.trim()).find(part => part.startsWith('qs_session='));
    const token = cookie?.slice('qs_session='.length);
    if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) throw new ApiError(401, 'UNAUTHENTICATED', 'Please sign in to continue.');
    const tokenHash = createHash('sha256').update(token).digest('hex');
    const session = await db.session.findUnique({ where: { tokenHash }, include: { user: true } });
    if (!session || session.revokedAt || session.expiresAt <= now() || !activeAccount(session.user)) {
      throw new ApiError(401, 'UNAUTHENTICATED', 'Please sign in to continue.');
    }
    // Browser callers may bind a request to the account whose private view is open.
    // This only denies a mismatch. The cookie is the sole authority for identity.
    const expectedAccount = req.get('X-Expected-Account');
    if (expectedAccount !== undefined && expectedAccount !== session.userId) {
      throw new ApiError(401, 'UNAUTHENTICATED', 'Please sign in to continue.');
    }
    res.locals.session = session;
    res.locals.user = { id: session.user.id, displayName: session.user.displayName, role: session.user.role };
    next();
  };
}
