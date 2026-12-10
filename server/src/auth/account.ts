import { verify } from 'argon2';
import type { Prisma, PrismaClient, Session, User } from '@prisma/client';
import { Router, type Request, type Response } from 'express';
import { ApiError } from '../http/errors.js';
import { configuredAccountRateLimiter } from './account-rate-limiter.js';
import {
  MAX_ACCOUNT_VERSION, displayNameMessage, newPasswordMessage, validDisplayName, validExistingPassword, validNewPassword,
} from './account-validation.js';
import { hashPassword } from './password.js';
import { activeAccount, lockAccount } from './session.js';

type CurrentSession = Session & { user: User };

function validation(fields: Record<string, string>) {
  return new ApiError(422, 'VALIDATION_ERROR', 'Check the submitted fields.', { fields });
}

function bodyFields(req: Request, allowed: string[]) {
  const body = req.body;
  if (Object.keys(req.query).length || !body || typeof body !== 'object' || Array.isArray(body) ||
    Object.keys(body).some(key => !allowed.includes(key))) {
    throw validation({ form: 'Send only the supported fields without query parameters.' });
  }
  return body as Record<string, unknown>;
}

function profile({ id, displayName, email, role, accountVersion }: User) {
  return { id, displayName, email, role, accountVersion };
}

async function lockOwnAccount(tx: Prisma.TransactionClient, session: CurrentSession, now: () => Date) {
  const user = await lockAccount(tx, session.userId);
  const live = await tx.session.findFirst({
    where: { id: session.id, userId: session.userId, revokedAt: null, expiresAt: { gt: now() } },
    select: { id: true },
  });
  if (!user || !activeAccount(user) || user.role !== session.user.role || !live) {
    throw new ApiError(401, 'UNAUTHENTICATED', 'Please sign in to continue.');
  }
  return user;
}

function advanceVersion(user: User) {
  if (user.accountVersion === MAX_ACCOUNT_VERSION) {
    throw new ApiError(409, 'ACCOUNT_VERSION_EXHAUSTED', 'The account version cannot be advanced.');
  }
  return user.accountVersion + 1;
}

function parseProfile(req: Request) {
  const body = bodyFields(req, ['displayName', 'expectedVersion']);
  const displayName = typeof body.displayName === 'string' ? body.displayName.trim() : '';
  const expectedVersion = body.expectedVersion;
  const fields: Record<string, string> = {};
  if (!validDisplayName(displayName)) fields.displayName = displayNameMessage;
  if (typeof expectedVersion !== 'number' || !Number.isInteger(expectedVersion) || expectedVersion < 0 || expectedVersion > MAX_ACCOUNT_VERSION) {
    fields.expectedVersion = 'Provide a valid account version.';
  }
  if (Object.keys(fields).length) throw validation(fields);
  return { displayName, expectedVersion };
}

function parsePasswordChange(req: Request) {
  const body = bodyFields(req, ['currentPassword', 'newPassword', 'confirmPassword']);
  const currentPassword = body.currentPassword;
  const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
  const fields: Record<string, string> = {};
  if (!validNewPassword(newPassword)) fields.newPassword = newPasswordMessage;
  if (typeof body.confirmPassword !== 'string' || body.confirmPassword !== newPassword) fields.confirmPassword = 'Enter the same password again.';
  if (!validExistingPassword(currentPassword)) {
    fields.currentPassword = 'Enter your current password (up to 256 characters).';
    throw validation(fields);
  }
  if (Object.keys(fields).length) throw validation(fields);
  return { currentPassword, newPassword };
}

export function accountRoutes(db: PrismaClient, now: () => Date, clearSession: (res: Response) => void) {
  const router = Router();
  const consume = configuredAccountRateLimiter(db);

  router.get('/profile', (req, res) => {
    if (Object.keys(req.query).length) throw validation({ form: 'This route does not accept query parameters.' });
    const session: CurrentSession = res.locals.session;
    res.json({ data: profile(session.user) });
  });

  router.patch('/profile', async (req, res) => {
    const { displayName, expectedVersion } = parseProfile(req);
    const data = await db.$transaction(async tx => {
      const user = await lockOwnAccount(tx, res.locals.session, now);
      if (user.accountVersion !== expectedVersion) {
        throw new ApiError(409, 'ACCOUNT_CHANGED', 'Your profile has changed. Refresh it before saving.');
      }
      if (user.displayName === displayName) return { profile: profile(user), changed: false };
      const updated = await tx.user.update({
        where: { id: user.id }, data: { displayName, accountVersion: advanceVersion(user) },
      });
      return { profile: profile(updated), changed: true };
    });
    res.json({ data });
  });

  router.post('/password', async (req, res) => {
    const session: CurrentSession = res.locals.session;
    let retryAfter: number | null;
    try {
      if (!consume) throw new Error('Account rate limiter unavailable');
      retryAfter = await consume('password-change', session.userId);
    } catch {
      throw new ApiError(503, 'SERVICE_UNAVAILABLE', 'Password change is temporarily unavailable. Please try again later.');
    }
    if (retryAfter !== null) {
      res.set('Retry-After', String(retryAfter));
      throw new ApiError(429, 'RATE_LIMITED', 'Too many password change attempts.');
    }
    const { currentPassword, newPassword } = parsePasswordChange(req);
    await db.$transaction(async tx => {
      const user = await lockOwnAccount(tx, session, now);
      if (!user.passwordHash.startsWith('$argon2id$') || !await verify(user.passwordHash, currentPassword)) {
        const message = 'The current password is incorrect.';
        throw new ApiError(422, 'CURRENT_PASSWORD_INVALID', message, { fields: { currentPassword: message } });
      }
      if (Buffer.from(currentPassword).equals(Buffer.from(newPassword))) {
        throw validation({ newPassword: 'Choose a password different from your current password.' });
      }
      const accountVersion = advanceVersion(user);
      const passwordHash = await hashPassword(newPassword);
      await tx.user.update({ where: { id: user.id }, data: { passwordHash, accountVersion } });
      await tx.session.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: now() } });
    });
    clearSession(res);
    res.status(204).end();
  });

  return router;
}
