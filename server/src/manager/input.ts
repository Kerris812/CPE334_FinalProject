import { createHash } from 'node:crypto';
import { ApiError } from '../http/errors.js';
import { MAX_ACCOUNT_VERSION, displayNameMessage, newPasswordMessage, normalizeEmail, validDisplayName, validEmail, validNewPassword } from '../auth/account-validation.js';

export const validId = (value: unknown): value is string => typeof value === 'string' && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(value);
export const invalid = (fields: Record<string, string>) => new ApiError(422, 'VALIDATION_ERROR', 'Check the submitted fields.', { fields });
export function bodyFields(input: unknown, allowed: string[]) {
  if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some(key => !allowed.includes(key))) {
    throw invalid({ form: 'Send only the supported account fields.' });
  }
  return input as Record<string, unknown>;
}
export function expectedVersion(body: Record<string, unknown>) {
  const value = body.expectedVersion;
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > MAX_ACCOUNT_VERSION) {
    throw invalid({ expectedVersion: 'Provide a valid account version.' });
  }
  return value;
}
export function accountDetails(body: Record<string, unknown>) {
  const displayName = typeof body.displayName === 'string' ? body.displayName.trim() : '';
  const email = normalizeEmail(body.email);
  const fields: Record<string, string> = {};
  if (!validDisplayName(displayName)) fields.displayName = displayNameMessage;
  if (!validEmail(email) || /[\p{Cc}\p{Cs}]/u.test(email)) fields.email = 'Enter a valid email address (up to 254 characters).';
  if (Object.keys(fields).length) throw invalid(fields);
  return { displayName, email };
}
export function createInput(input: unknown) {
  const body = bodyFields(input, ['displayName', 'email', 'role', 'password', 'confirmPassword', 'queueIds']);
  const details = accountDetails(body);
  const fields: Record<string, string> = {};
  const password = typeof body.password === 'string' ? body.password : '';
  if (!validNewPassword(password)) fields.password = newPasswordMessage;
  if (body.confirmPassword !== password) fields.confirmPassword = 'Enter the same password again.';
  if (body.role !== 'CUSTOMER' && body.role !== 'OPERATOR') fields.role = 'Choose Customer or Operator.';
  let queueIds: string[] = [];
  if (body.role === 'OPERATOR') {
    if (!Array.isArray(body.queueIds) || !body.queueIds.length || body.queueIds.length > 2 || !body.queueIds.every(validId)) {
      fields.queueIds = 'Select one or both restaurant queues.';
    } else {
      queueIds = body.queueIds.map(id => id.toLowerCase());
      if (new Set(queueIds).size !== queueIds.length) fields.queueIds = 'Select each queue only once.';
    }
  } else if ('queueIds' in body) fields.queueIds = 'Customer accounts cannot have operator assignments.';
  if (Object.keys(fields).length) throw invalid(fields);
  return { ...details, password, role: body.role as 'CUSTOMER' | 'OPERATOR', queueIds };
}

const kind = 'managed-users';
interface Cursor { v: 1; kind: typeof kind; filtersHash: string; lastAt: string; lastId: string }
export function usersQuery(query: Record<string, unknown>, managerId: string) {
  const fields: Record<string, string> = Object.create(null);
  for (const [key, value] of Object.entries(query)) {
    if (!['q', 'role', 'status', 'limit', 'cursor'].includes(key)) fields[key] = 'Unknown query parameter.';
    else if (typeof value !== 'string') fields[key] = 'Supply this parameter only once.';
  }
  if (Object.keys(fields).length) throw invalid(fields);
  const { q: rawQ, role = null, status = 'NON_DELETED', limit = '25', cursor: rawCursor } = query as Record<string, string | undefined>;
  const q = rawQ === undefined ? null : rawQ.trim().toLowerCase();
  if (q !== null && (!q || [...q].length > 100 || /[\p{Cc}\p{Cs}]/u.test(q))) fields.q = 'Enter a name or email of 1–100 characters.';
  if (role !== null && !['CUSTOMER', 'OPERATOR'].includes(role)) fields.role = 'Choose Customer or Operator.';
  if ('status' in query && !['ACTIVE', 'INACTIVE', 'DELETED'].includes(status)) fields.status = 'Choose Active, Inactive or Deleted.';
  if (!/^(?:[1-9]\d?|100)$/.test(limit)) fields.limit = 'Use an integer from 1 to 100.';
  if (Object.keys(fields).length) throw invalid(fields);
  const filters = { q, role: role as 'CUSTOMER' | 'OPERATOR' | null, status };
  const filtersHash = createHash('sha256').update(JSON.stringify({ managerId, ...filters })).digest('hex');
  let cursor: Cursor | null = null;
  if (rawCursor !== undefined) {
    try {
      if (!/^[A-Za-z0-9_-]{1,2048}$/.test(rawCursor)) throw new Error();
      const bytes = Buffer.from(rawCursor, 'base64url');
      if (bytes.toString('base64url') !== rawCursor) throw new Error();
      const value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
      if (!value || Object.keys(value).sort().join(',') !== 'filtersHash,kind,lastAt,lastId,v' ||
          value.v !== 1 || value.kind !== kind || value.filtersHash !== filtersHash || !validId(value.lastId) ||
          typeof value.lastAt !== 'string' || !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,6})?Z$/.test(value.lastAt) ||
          value.lastAt.startsWith('0000') || !Number.isFinite(Date.parse(value.lastAt)) || new Date(value.lastAt).toISOString().slice(0, 10) !== value.lastAt.slice(0, 10)) throw new Error();
      cursor = value;
    } catch { throw invalid({ cursor: 'Use a valid cursor for these account filters.' }); }
  }
  return { filters, filtersHash, limit: Number(limit), cursor };
}
export function usersCursor(filtersHash: string, lastAt: string, lastId: string) {
  const cursor: Cursor = { v: 1, kind, filtersHash, lastAt, lastId };
  return Buffer.from(JSON.stringify(cursor)).toString('base64url');
}
