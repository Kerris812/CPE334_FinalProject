import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { Prisma, PrismaClient } from '@prisma/client';
import request from 'supertest';
import { afterAll, afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import { testDatabaseUrl } from '../../src/infrastructure/test-database.js';
import * as passwords from '../../src/auth/password.js';

const datasourceUrl = testDatabaseUrl(process.env.TEST_DATABASE_URL, undefined);
const db = new PrismaClient({ datasourceUrl });
const secondDb = new PrismaClient({ datasourceUrl });
const origin = 'http://127.0.0.1:5173';
const path = '/api/v1/auth/register';
const startingTime = '2026-12-10T00:02:01.250Z';
const clientIp = '192.0.2.24';
const otherIp = '192.0.2.40';
const secret = randomBytes(32).toString('hex');
const emails: string[] = [];
let clock: Date;

function app(database = db) {
  return createApp({ db: database, webOrigin: origin });
}

// Run the real SQL against PostgreSQL while controlling its single clock expression
// for exact boundary and retention assertions. The skew test uses the unmodified SQL.
function controlDatabaseClock(database: PrismaClient) {
  const execute = database.$queryRaw.bind(database);
  const substitute: typeof database.$queryRaw = (query, ...values) => {
    if (!Array.isArray(query)) return execute(query, ...values);
    const [first, ...rest] = query;
    const [prefix, suffix] = first.split('pg_catalog.statement_timestamp()');
    if (suffix === undefined) return execute(query, ...values);
    return execute(Prisma.sql([prefix, `::timestamptz${suffix}`, ...rest], clock, ...values));
  };
  vi.spyOn(database, '$queryRaw').mockImplementation(substitute);
}

function input() {
  const email = `${randomUUID()}@example.test`;
  const password = randomUUID();
  emails.push(email);
  return { displayName: 'Rate Limit Customer', email, password, confirmPassword: password };
}

function register(api: ReturnType<typeof app>, body: object, forwarded?: string) {
  const pending = request(api).post(path).set('Origin', origin).send(body);
  return forwarded ? pending.set('X-Forwarded-For', forwarded) : pending;
}

function proxy() {
  vi.stubEnv('ACCOUNT_RATE_IP_MODE', 'proxy');
  vi.stubEnv('ACCOUNT_RATE_TRUSTED_PROXIES', '127.0.0.1,198.51.100.50');
}
beforeEach(async () => {
  clock = new Date(startingTime);
  controlDatabaseClock(db);
  controlDatabaseClock(secondDb);
  vi.stubEnv('ACCOUNT_RATE_SECRET', secret);
  vi.stubEnv('ACCOUNT_RATE_IP_MODE', 'direct');
  vi.stubEnv('ACCOUNT_RATE_TRUSTED_PROXIES', '');
  await db.accountRateBucket.deleteMany();
});
afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  await db.user.deleteMany({ where: { email: { in: emails.splice(0) } } });
  await db.accountRateBucket.deleteMany();
});
afterAll(async () => { await Promise.all([db.$disconnect(), secondDb.$disconnect()]); });

test('S3-ACC-TEST-05 shares five attempts across instances, including duplicate and invalid fields', async () => {
  const first = app();
  const second = app(secondDb);
  const body = input();
  expect((await register(first, body)).status).toBe(201);
  expect((await register(second, body)).status).toBe(409);
  for (const api of [first, second, first]) expect((await register(api, {})).status).toBe(422);
  const rejected = await register(second, input());
  expect(rejected.status).toBe(429);
  expect(rejected.body.error).toMatchObject({ code: 'RATE_LIMITED', requestId: expect.any(String) });
  expect(rejected.headers['retry-after']).toBe('779');
  expect(await db.accountRateBucket.findMany({ select: { count: true, windowStart: true } })).toEqual([
    { count: 5, windowStart: new Date('2026-12-10T00:00:00.000Z') },
  ]);
});

test('S3-ACC-TEST-05 Origin and content checks precede parsing, then quota runs before field validation', async () => {
  const api = app();
  const malformed = () => request(api).post(path).type('json').send('{');
  expect((await malformed()).status).toBe(403);
  expect((await malformed().set('Origin', 'null')).status).toBe(403);
  expect((await request(api).post(path).set('Origin', origin).type('text').send('{')).status).toBe(415);
  expect((await malformed().set('Origin', origin)).status).toBe(400);
  expect((await request(api).post(path).set('Origin', origin).send({ displayName: 'x'.repeat(17_000) })).status).toBe(413);
  expect(await db.accountRateBucket.count()).toBe(0);
  for (let i = 0; i < 5; i++) expect((await register(api, {})).status).toBe(422);
  expect((await malformed().set('Origin', origin)).status).toBe(400);
  expect((await register(api, {})).status).toBe(429);
});

test('S3-ACC-TEST-05 parallel requests across two clients admit exactly five before hashing', async () => {
  const first = app();
  const second = app(secondDb);
  const hash = vi.spyOn(passwords, 'hashPassword');
  const bodies = Array.from({ length: 12 }, input);
  let release!: () => void;
  const barrier = new Promise<void>(resolve => { release = resolve; });
  const pending = bodies.map((body, index) => barrier.then(() => register(index % 2 === 0 ? first : second, body)));
  release();
  const statuses = (await Promise.all(pending)).map(response => response.status);
  expect(statuses.filter(status => status === 201)).toHaveLength(5);
  expect(statuses.filter(status => status === 429)).toHaveLength(7);
  expect(hash).toHaveBeenCalledTimes(5);
  expect(await db.user.count({ where: { email: { in: bodies.map(body => body.email) } } })).toBe(5);
});

test('S3-ACC-TEST-05 retry delay is positive at the boundary and a new UTC window resets the budget', async () => {
  const api = app();
  for (let i = 0; i < 5; i++) expect((await register(api, {})).status).toBe(422);
  clock = new Date('2026-12-10T00:14:59.999Z');
  const rejected = await register(api, {});
  expect(rejected.status).toBe(429);
  expect(rejected.headers['retry-after']).toBe('1');
  clock = new Date('2026-12-10T00:15:00.000Z');
  expect((await register(api, {})).status).toBe(422);
  expect(await db.accountRateBucket.findMany({ orderBy: { windowStart: 'asc' }, select: { count: true } })).toEqual([{ count: 5 }, { count: 1 }]);
});

test('S3-ACC-TEST-05 a direct connection ignores forged forwarding headers', async () => {
  const api = app();
  for (let i = 1; i <= 5; i++) expect((await register(api, {}, `192.0.2.${i}`)).status).toBe(422);
  expect((await register(api, {}, otherIp)).status).toBe(429);
  expect(await db.accountRateBucket.count()).toBe(1);
});

test('S3-ACC-TEST-05 trusts configured proxy peers, ignores forged prefixes, and gives independent IPs independent budgets', async () => {
  proxy();
  const api = app();
  for (let i = 1; i <= 5; i++) {
    expect((await register(api, {}, `203.0.113.${i}, ${clientIp}, 198.51.100.50`)).status).toBe(422);
  }
  expect((await register(api, {}, `203.0.113.100, ::ffff:${clientIp}, 198.51.100.50`)).status).toBe(429);
  expect((await register(api, {}, `${otherIp}, 198.51.100.50`)).status).toBe(422);
  expect(await db.accountRateBucket.findMany({ select: { count: true }, orderBy: { count: 'asc' } })).toEqual([{ count: 1 }, { count: 5 }]);
});

test('S3-ACC-TEST-05 fails closed on missing or invalid source information in proxy mode', async () => {
  proxy();
  const api = app();
  const body = input();
  expect((await register(api, body)).status).toBe(503);
  expect((await register(api, body, 'unknown, 198.51.100.50')).status).toBe(503);
  expect((await register(api, body, '198.51.100.50')).status).toBe(503);
  vi.stubEnv('ACCOUNT_RATE_TRUSTED_PROXIES', '198.51.100.50');
  expect((await register(app(), body, clientIp)).status).toBe(503);
  expect(await db.accountRateBucket.count()).toBe(0);
  expect(await db.user.count({ where: { email: body.email } })).toBe(0);
});

test('S3-ACC-TEST-05 fails closed when configuration is missing or invalid', async () => {
  const body = input();
  const hash = vi.spyOn(passwords, 'hashPassword');
  vi.stubEnv('ACCOUNT_RATE_SECRET', '');
  expect((await register(app(), body)).status).toBe(503);
  vi.stubEnv('ACCOUNT_RATE_SECRET', secret);
  vi.stubEnv('ACCOUNT_RATE_IP_MODE', '');
  expect((await register(app(), body)).status).toBe(503);
  vi.stubEnv('ACCOUNT_RATE_IP_MODE', 'proxy');
  vi.stubEnv('ACCOUNT_RATE_TRUSTED_PROXIES', '*');
  expect((await register(app(), body, clientIp)).status).toBe(503);
  expect(hash).not.toHaveBeenCalled();
  expect(await db.user.count({ where: { email: body.email } })).toBe(0);
});

test('S3-ACC-TEST-05 limiter database failure returns safe 503 without account writes or hashing', async () => {
  const dbFailure = new PrismaClient({ datasourceUrl });
  const passwordHash = vi.spyOn(passwords, 'hashPassword');
  const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
  const body = input();
  const marker = randomUUID();
  const failure = vi.spyOn(dbFailure, '$queryRaw').mockRejectedValue(new Error(marker));
  try {
    const rejected = await register(app(dbFailure), body);
    expect(rejected.status).toBe(503);
    expect(rejected.body.error).toEqual({ code: 'SERVICE_UNAVAILABLE', message: 'Registration is temporarily unavailable. Please try again later.', requestId: expect.any(String) });
    expect(rejected.headers['retry-after']).toBeUndefined();
    expect(failure).toHaveBeenCalled();
    expect(passwordHash).not.toHaveBeenCalled();
    expect(consoleError).not.toHaveBeenCalled();
    expect(await db.user.count({ where: { email: body.email } })).toBe(0);
  } finally {
    await dbFailure.$disconnect();
  }
});

test('S3-ACC-TEST-05 removes expired buckets in bounded batches and retains younger buckets', async () => {
  const old = new Date('2026-12-09T00:00:00.000Z');
  const recent = new Date('2026-12-09T00:15:00.000Z');
  await db.accountRateBucket.createMany({ data: [
    ...Array.from({ length: 101 }, () => ({ keyHash: randomBytes(32).toString('hex'), windowStart: old, count: 5 })),
    { keyHash: randomBytes(32).toString('hex'), windowStart: recent, count: 2 },
  ] });
  const api = app();
  expect((await register(api, {})).status).toBe(422);
  expect(await db.accountRateBucket.count({ where: { windowStart: old } })).toBe(1);
  expect((await register(api, {})).status).toBe(422);
  expect(await db.accountRateBucket.count({ where: { windowStart: old } })).toBe(0);
  expect(await db.accountRateBucket.count({ where: { windowStart: recent, count: 2 } })).toBe(1);
});

test('S3-ACC-TEST-05 bucket storage and captured output contain no source IP or credential material', async () => {
  proxy();
  const logs = (['log', 'info', 'warn', 'error'] as const).map(level => vi.spyOn(console, level).mockImplementation(() => {}));
  const api = app();
  const body = input();
  const responses = [await register(api, body, clientIp)];
  expect(responses[0].status).toBe(201);
  for (let i = 0; i < 5; i++) responses.push(await register(api, body, clientIp));
  expect(responses.at(-1)?.status).toBe(429);
  const bucket = await db.accountRateBucket.findFirstOrThrow();
  expect(/^[a-f0-9]{64}$/.test(bucket.keyHash)).toBe(true);
  const output = JSON.stringify([responses.map(response => [response.body, response.headers]), ...logs.map(log => log.mock.calls)]);
  const account = await db.user.findUniqueOrThrow({ where: { email: body.email } });
  expect([clientIp, secret, body.password, account.passwordHash, bucket.keyHash].every(value => !output.includes(value))).toBe(true);
  const storage = JSON.stringify(bucket);
  expect([clientIp, secret, body.email, body.password, account.passwordHash].every(value => !storage.includes(value))).toBe(true);
});

test('S3-ACC-TEST-05 PostgreSQL selects one budget across skewed application clocks', async () => {
  vi.restoreAllMocks();
  const bucketTime = () => db.$queryRaw<{ windowStart: Date; retryAfter: number }[]>`
    SELECT bucket AS "windowStart",
      ceil(extract(epoch FROM bucket + INTERVAL '15 minutes' - observed_at))::int AS "retryAfter"
    FROM (
      SELECT observed_at, date_bin(INTERVAL '15 minutes', observed_at, TIMESTAMPTZ '1970-01-01 00:00:00+00') AS bucket
      FROM (SELECT pg_catalog.statement_timestamp() AS observed_at) AS clock
    ) AS current_bucket
  `;
  let [before] = await bucketTime();
  if (before.retryAfter <= 2) {
    await new Promise(resolve => setTimeout(resolve, (before.retryAfter + 0.1) * 1000));
    [before] = await bucketTime();
  }
  const slow = createApp({ db, webOrigin: origin, now: () => new Date('2026-01-01T00:00:00Z') });
  const fast = createApp({ db: secondDb, webOrigin: origin, now: () => new Date('2027-01-01T00:00:00Z') });
  for (let attempt = 0; attempt < 5; attempt++) expect((await register(slow, {})).status).toBe(422);
  const rejected = await register(fast, {});
  expect(rejected.status).toBe(429);
  expect(rejected.body.error.code).toBe('RATE_LIMITED');
  const [after] = await bucketTime();
  const retryAfter = Number(rejected.headers['retry-after']);
  expect(retryAfter).toBeGreaterThanOrEqual(after.retryAfter);
  expect(retryAfter).toBeLessThanOrEqual(before.retryAfter);
  expect(await db.accountRateBucket.findMany({ select: { count: true, windowStart: true } })).toEqual([
    { count: 5, windowStart: before.windowStart },
  ]);
});


// Model the documented ALB boundary: observed IP and credential are assigned by
// the edge AFTER replacing client headers, not extracted from client XFF.
function edgeToken(key = secret) {
  return createHmac('sha256', Buffer.from(key, 'hex')).update('queue-registration-ingress-v1').digest('hex');
}
function edgeRegister(api: ReturnType<typeof app>, observedIp: string, body: object = {}, forged: Record<string, string> = {}) {
  return request(api).post(path).set('Origin', origin).set(forged)
    .set('X-Queue-Client-IP', observedIp).set('X-Queue-Ingress-Token', edgeToken()).send(body);
}
function cloudRun() { vi.stubEnv('ACCOUNT_RATE_IP_MODE', 'cloud-run-lb'); }

test('Cloud Run: direct public API calls cannot forge an edge identity or consume its budget', async () => {
  cloudRun();
  const api = app();
  const hash = vi.spyOn(passwords, 'hashPassword');
  for (const headers of [
    {},
    { 'X-Forwarded-For': clientIp, 'X-Real-IP': clientIp },
    { 'X-Queue-Client-IP': clientIp },
    { 'X-Queue-Client-IP': clientIp, 'X-Queue-Ingress-Token': 'f'.repeat(64) },
    { 'X-Queue-Client-IP': clientIp, 'X-Queue-Ingress-Token': secret },
    { 'X-Queue-Client-IP': clientIp, 'X-Queue-Ingress-Token': edgeToken(randomBytes(32).toString('hex')) },
  ]) {
    const response = await request(api).post(path).set('Origin', origin).set(headers).send(input());
    expect(response.status).toBe(503);
    expect(response.body.error.code).toBe('SERVICE_UNAVAILABLE');
    expect(response.headers['retry-after']).toBeUndefined();
  }
  expect(await db.accountRateBucket.count()).toBe(0);
  expect(hash).not.toHaveBeenCalled();
});

test('Cloud Run: verified clients have independent HMAC budgets across two instances despite forged forwarding headers', async () => {
  cloudRun();
  const first = app(); const second = app(secondDb);
  for (let i = 0; i < 5; i++) {
    expect((await edgeRegister(i % 2 ? first : second, clientIp, {}, {
      'X-Forwarded-For': `203.0.113.${i}, 198.51.100.50`,
      'X-Real-IP': otherIp, 'X-Queue-Client-IP': otherIp, 'X-Queue-Ingress-Token': 'forged',
    })).status).toBe(422);
  }
  expect((await edgeRegister(second, clientIp)).status).toBe(429);
  expect((await edgeRegister(first, otherIp)).status).toBe(422);
  const rows = await db.accountRateBucket.findMany();
  expect(rows.map(row => row.count).sort()).toEqual([1, 5]);
  const expected = (ip: string) => createHmac('sha256', Buffer.from(secret, 'hex')).update(JSON.stringify(['registration', ip])).digest('hex');
  expect(rows.map(row => row.keyHash).sort()).toEqual([expected(clientIp), expected(otherIp)].sort());
  expect(JSON.stringify(rows)).not.toContain(clientIp);
  expect(JSON.stringify(rows)).not.toContain(edgeToken());
});

test('Cloud Run: concurrent edge requests share exactly five admissions before hashing across instances', async () => {
  cloudRun();
  const first = app(); const second = app(secondDb);
  const hash = vi.spyOn(passwords, 'hashPassword');
  const statuses = (await Promise.all(Array.from({ length: 12 }, (_, index) =>
    edgeRegister(index % 2 ? first : second, clientIp, input())))).map(response => response.status);
  expect(statuses.filter(status => status === 201)).toHaveLength(5);
  expect(statuses.filter(status => status === 429)).toHaveLength(7);
  expect(hash).toHaveBeenCalledTimes(5);
});

test('Cloud Run: valid edge traffic keeps registration validation, duplicates and no-auto-login unchanged', async () => {
  cloudRun();
  const api = app(); const body = input();
  expect((await edgeRegister(api, clientIp)).status).toBe(422);
  const created = await edgeRegister(api, clientIp, body);
  expect(created.status).toBe(201);
  expect(created.body.data.user.role).toBe('CUSTOMER');
  expect(created.headers['set-cookie']).toBeUndefined();
  expect((await edgeRegister(api, clientIp, body)).status).toBe(409);
});

test('Cloud Run: rejects missing, malformed, chained and duplicate asserted IPs or credentials', async () => {
  cloudRun(); const api = app();
  for (const address of ['', 'unknown', `${clientIp}, ${otherIp}`, '192.0.2.1:1234', 'fe80::1%eth0']) {
    expect((await edgeRegister(api, address)).status).toBe(503);
  }
  for (const token of ['', 'invalid', `${edgeToken()},${edgeToken()}`, edgeToken().toUpperCase()]) {
    expect((await request(api).post(path).set('Origin', origin).set('X-Queue-Client-IP', clientIp)
      .set('X-Queue-Ingress-Token', token).send({})).status).toBe(503);
  }
  expect(await db.accountRateBucket.count()).toBe(0);
});

test('Cloud Run: equivalent IPv6 and IPv4-mapped addresses cannot obtain extra budgets', async () => {
  cloudRun(); const api = app();
  expect((await edgeRegister(api, '::ffff:192.0.2.24')).status).toBe(422);
  expect((await edgeRegister(api, clientIp)).status).toBe(422);
  expect((await edgeRegister(api, '2001:0db8:0:0:0:0:0:1')).status).toBe(422);
  expect((await edgeRegister(api, '2001:db8::1')).status).toBe(422);
  expect((await db.accountRateBucket.findMany()).map(row => row.count)).toEqual([2, 2]);
});

test('Cloud Run: missing secret, unknown mode and Nginx fallback fail closed without account writes', async () => {
  cloudRun(); const body = input();
  for (const key of ['', 'invalid', '0'.repeat(63)]) {
    vi.stubEnv('ACCOUNT_RATE_SECRET', key);
    expect((await edgeRegister(app(), clientIp, body)).status).toBe(503);
  }
  vi.stubEnv('ACCOUNT_RATE_SECRET', secret);
  vi.stubEnv('ACCOUNT_RATE_IP_MODE', 'cloud-run');
  expect((await edgeRegister(app(), clientIp, body)).status).toBe(503);
  cloudRun();
  // Nginx strips both edge headers; it cannot turn its shared egress into a client identity.
  expect((await register(app(), body, `${clientIp}, 198.51.100.50`)).status).toBe(503);
  expect(await db.accountRateBucket.count()).toBe(0);
  expect(await db.user.count({ where: { email: body.email } })).toBe(0);
});
