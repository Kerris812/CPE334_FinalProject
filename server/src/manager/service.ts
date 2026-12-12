import { Prisma, type AccountAction, type PrismaClient, type Session } from '@prisma/client';
import { activeAccount, lockAccount } from '../auth/session.js';
import { MAX_ACCOUNT_VERSION } from '../auth/account-validation.js';
import { hashPassword } from '../auth/password.js';
import { ApiError } from '../http/errors.js';
import { accountDetails, bodyFields, createInput, expectedVersion, invalid, usersCursor, usersQuery, validId } from './input.js';

const accountSelect = {
  id: true, displayName: true, email: true, role: true, isActive: true, deletedAt: true, createdAt: true, accountVersion: true,
  assignments: { select: { queue: { select: { id: true, code: true } } }, orderBy: { queue: { code: 'asc' as const } } },
} satisfies Prisma.UserSelect;
type Account = Prisma.UserGetPayload<{ select: typeof accountSelect }>;
const missing = () => new ApiError(404, 'USER_NOT_FOUND', 'Account not found.');
const unauthenticated = () => new ApiError(401, 'UNAUTHENTICATED', 'Please sign in to continue.');
const safeUser = ({ id, displayName, email, role, isActive, deletedAt, createdAt, accountVersion, assignments }: Account) => ({
  id, displayName, email, role, status: deletedAt ? 'DELETED' : isActive ? 'ACTIVE' : 'INACTIVE', createdAt, deletedAt, accountVersion,
  queues: assignments.map(({ queue }) => queue),
});
const snapshot = (user: Account) => ({
  displayName: user.displayName, email: user.email, role: user.role, isActive: user.isActive,
  deletedAt: user.deletedAt?.toISOString() ?? null, queueIds: user.assignments.map(({ queue }) => queue.id),
});
async function manager(tx: Prisma.TransactionClient, session: Session, now: () => Date) {
  // Manager targets never include Managers, so shared actor -> exclusive target
  // cannot introduce reciprocal Manager editing or queue/customer lock cycles.
  await tx.$queryRaw`SELECT id FROM users WHERE id = ${session.userId}::uuid FOR SHARE`;
  const actor = await tx.user.findUnique({ where: { id: session.userId } });
  const live = await tx.session.findFirst({ where: { id: session.id, userId: session.userId, revokedAt: null, expiresAt: { gt: now() } }, select: { id: true } });
  if (!actor || !activeAccount(actor) || !live) throw unauthenticated();
  if (actor.role !== 'MANAGER') throw new ApiError(403, 'FORBIDDEN', 'You do not have permission to perform this action.');
  return actor;
}
async function target(tx: Prisma.TransactionClient, id: string, version: number) {
  const row = await lockAccount(tx, id);
  if (!row || row.role === 'MANAGER' || row.deletedAt) throw missing();
  if (row.accountVersion !== version) throw new ApiError(409, 'ACCOUNT_CHANGED', 'The account changed. Refresh before trying again.');
  return tx.user.findUniqueOrThrow({ where: { id }, select: accountSelect });
}
function nextVersion(user: Account) {
  if (user.accountVersion === MAX_ACCOUNT_VERSION) throw new ApiError(409, 'ACCOUNT_VERSION_EXHAUSTED', 'The account version cannot be advanced.');
  return user.accountVersion + 1;
}
async function noActiveEntry(tx: Prisma.TransactionClient, user: Account) {
  // Join and own cancellation already take this same customer row FOR UPDATE.
  // Do not lock queues here or change any queue entry/counter.
  if (user.role === 'CUSTOMER' && await tx.queueEntry.findFirst({ where: { customerId: user.id, status: { in: ['WAITING', 'CALLED', 'SERVING'] } }, select: { id: true } })) {
    throw new ApiError(409, 'CUSTOMER_HAS_ACTIVE_ENTRY', "Resolve this customer's active queue entry before deactivating or deleting the account.");
  }
}
async function record(tx: Prisma.TransactionClient, actor: { id: string; displayName: string; email: string }, before: Account | null, after: Account, action: AccountAction, at: Date) {
  await tx.accountActivity.create({ data: {
    actorId: actor.id, targetUserId: after.id, action, occurredAt: at,
    actorDisplayName: actor.displayName, actorEmail: actor.email, targetDisplayName: after.displayName, targetEmail: after.email,
    before: before ? snapshot(before) : Prisma.JsonNull, after: snapshot(after),
  } });
}
async function emailConflict<T>(work: () => Promise<T>): Promise<T> {
  try { return await work(); }
  catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002' &&
        Array.isArray(error.meta?.target) && error.meta.target.includes('email')) {
      throw new ApiError(409, 'EMAIL_UNAVAILABLE', 'This email address is unavailable.', { fields: { email: 'This email address is unavailable.' } });
    }
    throw error;
  }
}
export async function readManagedUser(db: PrismaClient, id: unknown) {
  if (!validId(id)) throw missing();
  const user = await db.user.findFirst({ where: { id, role: { in: ['CUSTOMER', 'OPERATOR'] }, deletedAt: null }, select: accountSelect });
  if (!user) throw missing();
  return safeUser(user);
}
export function availableQueues(db: PrismaClient) {
  return db.queue.findMany({ where: { code: { in: ['R', 'S'] } }, select: { id: true, code: true, name: true }, orderBy: { code: 'asc' } });
}
export async function listManagedUsers(db: PrismaClient, managerId: string, query: Record<string, unknown>, now: Date) {
  const { filters, filtersHash, limit, cursor } = usersQuery(query, managerId);
  const pattern = filters.q === null ? null : `%${filters.q.replace(/[\\%_]/g, '\\$&')}%`;
  return db.$transaction(async tx => {
    await tx.$executeRaw`SET TRANSACTION READ ONLY`;
    const rows = await tx.$queryRaw<{ id: string; createdAtExact: string }[]>`
      SELECT id, to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "createdAtExact"
      FROM users WHERE role IN ('CUSTOMER', 'OPERATOR')
      ${filters.role ? Prisma.sql`AND role = ${filters.role}::"Role"` : Prisma.empty}
      ${filters.status === 'DELETED' ? Prisma.sql`AND deleted_at IS NOT NULL` : Prisma.sql`AND deleted_at IS NULL`}
      ${filters.status === 'ACTIVE' ? Prisma.sql`AND is_active = true` : filters.status === 'INACTIVE' ? Prisma.sql`AND is_active = false` : Prisma.empty}
      ${pattern === null ? Prisma.empty : Prisma.sql`AND (display_name ILIKE ${pattern} OR email ILIKE ${pattern})`}
      ${cursor ? Prisma.sql`AND (created_at,id) < (${cursor.lastAt}::timestamptz,${cursor.lastId}::uuid)` : Prisma.empty}
      ORDER BY created_at DESC,id DESC LIMIT ${limit + 1}`;
    const hasMore = rows.length > limit;
    const selected = rows.slice(0, limit);
    const users = await tx.user.findMany({ where: { id: { in: selected.map(row => row.id) } }, select: accountSelect });
    const byId = new Map(users.map(user => [user.id, user]));
    const last = selected.at(-1);
    return { asOf: now.toISOString(), filters, items: selected.map(row => safeUser(byId.get(row.id)!)),
      page: { limit, hasMore, nextCursor: hasMore && last ? usersCursor(filtersHash, last.createdAtExact, last.id) : null } };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
}
export async function createManagedUser(db: PrismaClient, session: Session, input: unknown, now: () => Date) {
  const values = createInput(input);
  const passwordHash = await hashPassword(values.password);
  return emailConflict(() => db.$transaction(async tx => {
    const actor = await manager(tx, session, now);
    if (values.role === 'OPERATOR') {
      const queues = await tx.queue.findMany({ where: { id: { in: values.queueIds }, code: { in: ['R', 'S'] } }, select: { id: true } });
      if (queues.length !== values.queueIds.length) throw invalid({ queueIds: 'Select only existing restaurant queues R and S.' });
    }
    const user = await tx.user.create({ data: {
      displayName: values.displayName, email: values.email, role: values.role, passwordHash, isActive: true,
      assignments: values.role === 'OPERATOR' ? { create: values.queueIds.map(queueId => ({ queueId })) } : undefined,
    }, select: accountSelect });
    await record(tx, actor, null, user, 'ACCOUNT_CREATED', now());
    return safeUser(user);
  }));
}
export async function mutateManagedUser(db: PrismaClient, session: Session, id: unknown, action: 'update' | 'status' | 'delete', input: unknown, now: () => Date) {
  if (!validId(id)) throw missing();
  const body = bodyFields(input, action === 'update' ? ['displayName', 'email', 'expectedVersion'] : action === 'status' ? ['isActive', 'expectedVersion'] : ['expectedVersion']);
  const version = expectedVersion(body);
  const details = action === 'update' ? accountDetails(body) : null;
  if (action === 'status' && typeof body.isActive !== 'boolean') throw invalid({ isActive: 'Choose an active or inactive status.' });
  return emailConflict(() => db.$transaction(async tx => {
    const actor = await manager(tx, session, now);
    const before = await target(tx, id, version);
    if (action === 'delete' || (action === 'status' && body.isActive === false)) await noActiveEntry(tx, before);
    const changed = action === 'delete' || (details ? details.displayName !== before.displayName || details.email !== before.email : body.isActive !== before.isActive);
    if (!changed) return { user: safeUser(before), changed: false };
    const at = now();
    const after = await tx.user.update({ where: { id }, data: {
      ...(details ?? {}), ...(action === 'status' ? { isActive: body.isActive as boolean } : {}),
      ...(action === 'delete' ? { deletedAt: at, isActive: false } : {}), accountVersion: nextVersion(before),
    }, select: accountSelect });
    if (action === 'delete' || (action === 'status' && !after.isActive) || (details && details.email !== before.email)) {
      await tx.session.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: at } });
    }
    const event: AccountAction = action === 'delete' ? 'ACCOUNT_DELETED' : action === 'update' ? 'PROFILE_UPDATED' : after.isActive ? 'ACCOUNT_ACTIVATED' : 'ACCOUNT_DEACTIVATED';
    await record(tx, actor, before, after, event, at);
    return { user: safeUser(after), changed: true };
  }));
}
