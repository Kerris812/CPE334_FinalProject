import type { PrismaClient } from '@prisma/client';
import { accountDetails, bodyFields } from './input.js';
import { validNewPassword } from '../auth/account-validation.js';
import { hashPassword } from '../auth/password.js';

/** Controlled setup only; never mounted in the HTTP application or ordinary seed. */
export async function provisionManager(db: PrismaClient, input: unknown) {
  const body = bodyFields(input, ['displayName', 'email', 'password']);
  const details = accountDetails(body);
  if (typeof body.password !== 'string' || !validNewPassword(body.password)) throw new Error('Set a valid initial Manager password of 15–256 characters.');
  const passwordHash = await hashPassword(body.password);
  return db.$transaction(async tx => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${details.email}, 0))::text`;
    const current = await tx.user.findUnique({ where: { email: details.email } });
    if (current) {
      if (current.role !== 'MANAGER') throw new Error('Manager email conflicts with an existing account. No account was changed.');
      return { id: current.id, created: false, isActive: current.isActive && !current.deletedAt };
    }
    const user = await tx.user.create({ data: { ...details, passwordHash, role: 'MANAGER' } });
    return { id: user.id, created: true, isActive: true };
  });
}
