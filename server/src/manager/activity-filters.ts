import { createHash } from 'node:crypto';
import type { AccountAction } from '@prisma/client';
import { invalid, validId } from './input.js';

export const activityActions: AccountAction[] = ['ACCOUNT_CREATED', 'PROFILE_UPDATED', 'ACCOUNT_ACTIVATED', 'ACCOUNT_DEACTIVATED', 'ACCOUNT_DELETED'];
const day = 86400000;
const bangkok = 7 * 3600000;
const kind = 'account-activity';
interface Cursor { v: 1; kind: typeof kind; filtersHash: string; lastAt: string; lastId: string }
function dateValue(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return NaN;
  const time = new Date(value + 'T00:00:00Z');
  return Number.isFinite(+time) && time.toISOString().slice(0, 10) === value ? +time : NaN;
}
export function activityFilters(query: Record<string, unknown>, managerId: string, now: Date) {
  const fields: Record<string, string> = Object.create(null);
  for (const [key, value] of Object.entries(query)) {
    if (!['actorId', 'targetUserId', 'action', 'fromDate', 'toDate', 'limit', 'cursor'].includes(key)) fields[key] = 'Unknown query parameter.';
    else if (typeof value !== 'string') fields[key] = 'Supply this parameter only once.';
  }
  if (Object.keys(fields).length) throw invalid(fields);
  const { actorId: rawActor = null, targetUserId: rawTarget = null, action = null, fromDate = null, toDate = null, limit = '25', cursor: rawCursor } = query as Record<string, string | undefined>;
  for (const [key, value] of [['actorId', rawActor], ['targetUserId', rawTarget]] as const) {
    if (value !== null && !validId(value)) fields[key] = 'Enter a valid account ID.';
  }
  if (action !== null && !activityActions.includes(action as AccountAction)) fields.action = 'Choose a supported account action.';
  if (!/^(?:[1-9]\d?|100)$/.test(limit)) fields.limit = 'Use an integer from 1 to 100.';
  const from = fromDate === null ? NaN : dateValue(fromDate);
  const to = toDate === null ? NaN : dateValue(toDate);
  const today = new Date(+now + bangkok).toISOString().slice(0, 10);
  if (fromDate === null && toDate !== null) fields.fromDate = 'Enter a start date.';
  if (toDate === null && fromDate !== null) fields.toDate = 'Enter an end date.';
  for (const [key, value, time] of [['fromDate', fromDate, from], ['toDate', toDate, to]] as const) {
    if (value === null) continue;
    if (!/^20\d\d-\d\d-\d\d$/.test(value) || !Number.isFinite(time)) fields[key] = 'Enter a valid date from 2000 to 2099.';
    else if (value > today) fields[key] = 'Enter a date no later than today in Bangkok.';
  }
  if (from > to) fields.toDate ??= 'End date must be on or after start date.';
  if (to - from >= 366 * day) fields.toDate ??= 'Choose at most 366 calendar days.';
  if (Object.keys(fields).length) throw invalid(fields);
  const actorId = rawActor?.toLowerCase() ?? null;
  const targetUserId = rawTarget?.toLowerCase() ?? null;
  const filtersHash = createHash('sha256').update(JSON.stringify({ managerId, actorId, targetUserId, action, fromDate, toDate })).digest('hex');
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
          !Number.isFinite(dateValue(value.lastAt.slice(0, 10)))) throw new Error();
      cursor = value;
    } catch { throw invalid({ cursor: 'Use a valid cursor for these activity filters.' }); }
  }
  return {
    filters: { actorId, targetUserId, action: action as AccountAction | null, fromDate, toDate, timezone: 'Asia/Bangkok',
      startInclusive: fromDate === null ? null : new Date(from - bangkok).toISOString(),
      endExclusive: toDate === null ? null : new Date(to + day - bangkok).toISOString() },
    filtersHash, cursor, limit: Number(limit),
  };
}
export function activityCursor(filtersHash: string, lastAt: string, lastId: string) {
  const cursor: Cursor = { v: 1, kind, filtersHash, lastAt, lastId };
  return Buffer.from(JSON.stringify(cursor)).toString('base64url');
}
