import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { cp, mkdtemp, readFile, realpath, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { isDeepStrictEqual } from 'node:util';
import { PrismaClient } from '@prisma/client';
import { hash, argon2id } from 'argon2';
import { testDatabaseUrl } from '../dist/infrastructure/test-database.js';

// Run from the server directory against a migrated, seeded local disposable database.
const mode = process.argv[2];
assert.ok(mode === 'restart' || mode === 'load', 'Use restart or load.');
const databaseUrl = testDatabaseUrl(process.env.TEST_DATABASE_URL, process.env.DATABASE_URL);
assert.ok(new URL(databaseUrl).hostname === '127.0.0.1', 'Use an isolated loopback PostgreSQL database.');
assert.ok(process.env.ACCOUNT_RATE_IP_MODE === 'direct' && /^[a-f0-9]{64}$/i.test(process.env.ACCOUNT_RATE_SECRET ?? ''),
  'Supply a synthetic limiter secret and direct IP mode.');
const port = mode === 'restart' ? 5306 : 5307;
const origin = `http://127.0.0.1:${port}`;
const db = new PrismaClient({ datasourceUrl: databaseUrl });

async function start(entry) {
  const child = spawn(process.execPath, [entry], {
    env: { ...process.env, DATABASE_URL: databaseUrl, PORT: String(port), WEB_ORIGIN: origin, NODE_ENV: 'test', COOKIE_SECURE: 'false' },
    stdio: 'ignore',
  });
  try {
    for (let attempt = 0; attempt < 100; attempt++) {
      if (child.exitCode !== null) throw new Error('Built server exited before it became healthy.');
      try {
        if ((await fetch(`${origin}/health`, { signal: AbortSignal.timeout(500) })).ok) return child;
      } catch { /* Wait for the listener. */ }
      await delay(40);
    }
    throw new Error('Built server health check timed out.');
  } catch (error) {
    child.kill('SIGTERM');
    throw error;
  }
}

async function stop(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  const exited = once(child, 'exit');
  child.kill('SIGTERM');
  await exited;
}

async function request(path, { cookie, body, observe } = {}) {
  const start = performance.now();
  const response = await fetch(`${origin}/api/v1${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { ...(cookie ? { Cookie: cookie } : {}), ...(body === undefined ? {} : { Origin: origin, 'Content-Type': 'application/json' }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(10000),
  });
  const json = await response.json();
  observe?.(performance.now() - start, response.status);
  return { status: response.status, data: json.data, error: json.error?.code, cookie: response.headers.get('set-cookie')?.split(';')[0] };
}

async function login(email, password, role) {
  const result = await request('/auth/login', { body: { email, password } });
  assert.equal(result.status, 200);
  assert.equal(result.data.user.role, role);
  assert.ok(result.cookie, 'Login must issue a session.');
  return { cookie: result.cookie, id: result.data.user.id };
}

async function signup() {
  const email = `${randomUUID()}@example.test`;
  const password = randomUUID();
  const result = await request('/auth/register', { body: { displayName: 'Phase 4 Fixture', email, password, confirmPassword: password } });
  assert.equal(result.status, 201);
  assert.equal(result.cookie, undefined);
  return { email, password, id: result.data.user.id };
}

const entryFile = resolve('dist/index.js');
const queues = () => db.queue.findMany({ where: { code: { in: ['R', 'S'] } }, orderBy: { code: 'asc' }, include: { counters: true } });

async function restart() {
  assert.ok(process.argv[3], 'Supply the disposable PostgreSQL cluster data directory.');
  const pgDirectory = await realpath(process.argv[3]);
  const [instance] = await db.$queryRaw`SELECT current_setting('data_directory') AS directory`;
  assert.ok(await realpath(instance.directory) === pgDirectory, 'The database must belong to the supplied disposable cluster.');
  assert.equal(await db.queueEntry.count(), 0);
  const deployment = await mkdtemp(resolve('phase4-redeploy-'));
  // Use an independent artifact directory from the same verified local build.
  const copiedEntry = resolve(deployment, 'index.js');
  await cp(resolve('dist'), deployment, { recursive: true }).catch(async error => {
    await rm(deployment, { recursive: true, force: true });
    throw error;
  });
  let child;
  try {
    child = await start(entryFile);
    const account = await signup();
    const session = await login(account.email, account.password, 'CUSTOMER');
    assert.equal(session.id === account.id, true);
    const [queue] = await queues();
    const join = await request(`/queues/${queue.id}/entries`, { cookie: session.cookie, body: { partySize: 4 } });
    assert.equal(join.status, 201);
    const snapshot = async () => ({
      account: await db.user.findUniqueOrThrow({ where: { id: account.id }, select: { role: true, isActive: true, accountVersion: true } }),
      sessions: await db.session.count({ where: { userId: account.id } }),
      entries: await db.queueEntry.findMany({ where: { customerId: account.id }, select: { status: true, displayNumber: true, sequence: true } }),
      joins: await db.queueEvent.count({ where: { entryId: join.data.id, eventType: 'JOINED' } }),
      buckets: await db.accountRateBucket.findMany({ select: { windowStart: true, count: true }, orderBy: { windowStart: 'asc' } }),
    });
    const before = await snapshot();
    assert.equal(before.buckets.length, 1);
    assert.equal(before.buckets[0].count, 1);
    assert.equal(before.sessions, 1);
    assert.equal(before.joins, 1);
    await stop(child);
    child = undefined;
    await db.$disconnect();
    execFileSync('pg_ctl', ['-D', pgDirectory, '-m', 'fast', '-w', 'restart'], { stdio: 'ignore' });
    const artifact = createHash('sha256').update(await readFile(entryFile)).digest('hex');
    assert.equal(createHash('sha256').update(await readFile(copiedEntry)).digest('hex'), artifact);
    child = await start(copiedEntry);
    const sameSession = await request('/auth/me', { cookie: session.cookie });
    assert.equal(sameSession.status, 200);
    assert.equal(sameSession.data.user.id === account.id, true);
    const entry = await request(`/customer/entries/${join.data.id}`, { cookie: session.cookie });
    assert.equal(entry.status, 200);
    assert.equal(entry.data.status, 'WAITING');
    assert.equal(entry.data.displayNumber, join.data.displayNumber);
    assert.ok(isDeepStrictEqual(await snapshot(), before), 'Account, session, entry, audit and limiter storage must survive restart.');
    console.log(JSON.stringify({
      rehearsal: 'built API process stopped, PostgreSQL restarted, API started from separate local artifact directory',
      serverEntrySha256: artifact, signup: 201, join: 201,
      sameSessionAfterRestart: sameSession.status, entryAfterRestart: { http: entry.status, state: entry.data.status, number: entry.data.displayNumber },
      persisted: { account: before.account, sessions: before.sessions, entries: before.entries.length, joinEvents: before.joins, rateBuckets: before.buckets.length },
    }, null, 2));
  } finally {
    await stop(child);
    await rm(deployment, { recursive: true, force: true });
  }
}

function summarize(samples) {
  const sorted = [...samples].sort((a, b) => a - b);
  assert.ok(sorted.length > 0);
  return { samples: sorted.length, p95Ms: Number(sorted[Math.ceil(sorted.length * 0.95) - 1].toFixed(2)), maxMs: Number(sorted.at(-1).toFixed(2)) };
}

async function load() {
  assert.equal(await db.queueEntry.count(), 0);
  const fixtureSecret = randomUUID();
  const fixtureHash = await hash(fixtureSecret, { type: argon2id });
  const customers = Array.from({ length: 18 }, (_, index) => ({
    email: `${randomUUID()}@load.example.test`,
    displayName: `Load Customer ${index + 1}`,
    role: 'CUSTOMER',
    passwordHash: fixtureHash,
  }));
  await db.user.createMany({ data: customers });
  const historyActor = await db.user.findUniqueOrThrow({ where: { email: customers[0].email }, select: { id: true } });
  const queueRows = await queues();
  assert.deepEqual(queueRows.map(queue => queue.code), ['R', 'S']);

  for (const queue of queueRows) {
    assert.equal(queue.counters.length, 1);
    const partySize = queue.code === 'R' ? 4 : 5;
    await db.$executeRaw`
      INSERT INTO queue_entries (id, queue_id, customer_id, counter_id, sequence, display_number, party_size, status,
        joined_at, called_at, serving_at, completed_at, updated_at)
      SELECT gen_random_uuid(), ${queue.id}::uuid, ${historyActor.id}::uuid, ${queue.counters[0].id}::uuid,
        n, ${queue.code} || '-' || lpad(n::text, 4, '0'), ${partySize}, 'COMPLETED',
        now() - (n + 10) * interval '1 minute', now() - (n + 9) * interval '1 minute',
        now() - (n + 8) * interval '1 minute', now() - n * interval '1 minute', now()
      FROM generate_series(1, 500) AS n
    `;
    await db.queue.update({ where: { id: queue.id }, data: { lastSequence: 500n } });
  }
  assert.equal(await db.queueEntry.count({ where: { status: 'COMPLETED' } }), 1000);
  const child = await start(entryFile);
  try {
    const customerSessions = [];
    for (const customer of customers) customerSessions.push(await login(customer.email, fixtureSecret, 'CUSTOMER'));
    const operatorSessions = [];
    for (const letter of ['a', 'b']) operatorSessions.push(await login(`operator.${letter}@example.test`, process.env.DEMO_OPERATOR_PASSWORD, 'OPERATOR'));

    const rounds = 8;
    const perQueue = customers.length / 2 * rounds;
    const served = [[], []];
    const measurements = { join: [], read: [], call: [], callIncludingEmpty: [], registration: [] };
    const deadline = Date.now() + 45000;
    let emptyCalls = 0;
    const inTime = () => assert.ok(Date.now() < deadline, 'Load workload did not finish in time.');
    const customerWorkers = customerSessions.map(async ({ cookie }, index) => {
      const queue = queueRows[index % 2];
      for (let round = 0; round < rounds; round++) {
        inTime();
        const joined = await request(`/queues/${queue.id}/entries`, {
          cookie, body: { partySize: queue.code === 'R' ? 4 : 5 },
          observe: elapsed => measurements.join.push(elapsed),
        });
        assert.equal(joined.status, 201);
        while (true) {
          inTime();
          const entry = await request(`/customer/entries/${joined.data.id}`, { cookie, observe: elapsed => measurements.read.push(elapsed) });
          assert.equal(entry.status, 200);
          assert.equal(entry.data.id === joined.data.id, true);
          assert.equal(entry.data.queueCode, queue.code);
          assert.ok(['WAITING', 'CALLED', 'SERVING', 'COMPLETED'].includes(entry.data.status));
          if (entry.data.status === 'COMPLETED') break;
          await delay(30);
        }
      }
    });

    const operatorWorkers = operatorSessions.map(async ({ cookie }, index) => {
      const queue = queueRows[index];
      while (served[index].length < perQueue) {
        inTime();
        const called = await request(`/operator/queues/${queue.id}/call-next`, {
          cookie, body: {}, observe: (elapsed, status) => {
            measurements.callIncludingEmpty.push(elapsed);
            if (status === 200) measurements.call.push(elapsed);
          },
        });
        if (called.status === 409 && called.error === 'QUEUE_EMPTY') {
          emptyCalls++;
          await delay(20);
          continue;
        }
        assert.equal(called.status, 200);
        assert.equal(called.data.status, 'CALLED');
        assert.equal(called.data.counterId === queue.counters[0].id, true);
        const started = await request(`/operator/entries/${called.data.id}/start-service`, { cookie, body: {} });
        assert.equal(started.status, 200);
        assert.equal(started.data.status, 'SERVING');
        const completed = await request(`/operator/entries/${called.data.id}/complete`, { cookie, body: {} });
        assert.equal(completed.status, 200);
        assert.equal(completed.data.status, 'COMPLETED');
        served[index].push(called.data.id);
      }
    });

    let queueActive = true;
    const queueWork = Promise.all([...customerWorkers, ...operatorWorkers]).finally(() => { queueActive = false; });
    let registrationProbesStartedDuringQueueWork = 0;
    const registrations = (async () => {
      for (let i = 0; i < 5; i++) {
        await delay(50);
        const began = performance.now();
        if (queueActive) registrationProbesStartedDuringQueueWork++;
        await signup();
        measurements.registration.push(performance.now() - began);
      }
    })();

    await Promise.all([queueWork, registrations]);
    assert.ok(registrationProbesStartedDuringQueueWork > 0, 'The registration probes must overlap queue traffic.');
    for (const [index, queue] of queueRows.entries()) {
      const entries = await db.queueEntry.findMany({
        where: { queueId: queue.id, sequence: { gt: 500n } }, orderBy: { sequence: 'asc' },
        select: { id: true, status: true, sequence: true, counterId: true, _count: { select: { events: true } } },
      });
      assert.equal(entries.length, perQueue);
      assert.ok(isDeepStrictEqual(entries.map(entry => entry.id), served[index]), 'Calls must serve entries in queue sequence order.');
      entries.forEach((entry, offset) => {
        assert.equal(entry.sequence, BigInt(501 + offset));
        assert.equal(entry.status, 'COMPLETED');
        assert.equal(entry.counterId === queue.counters[0].id, true);
        assert.equal(entry._count.events, 4);
      });
    }
    assert.equal(await db.queueEntry.count({ where: { status: { in: ['WAITING', 'CALLED', 'SERVING'] } } }), 0);
    const results = Object.fromEntries(Object.entries(measurements).map(([operation, samples]) => [operation, summarize(samples)]));
    console.log(JSON.stringify({
      queueUsers: { customers: 18, operators: 2 }, additionalRegistrationProbes: 5, historicalEntries: 1000,
      registrationProbesStartedDuringQueueWork, completedNewEntries: perQueue * 2, operations: results, expectedEmptyCallConflicts: emptyCalls,
      percentile: 'nearest rank; full HTTP response and JSON parse on loopback',
      targetP95Ms: 800, localTargetMet: ['join', 'read', 'call'].every(operation => results[operation].p95Ms <= 800),
    }, null, 2));
  } finally {
    await stop(child);
  }
}

try {
  if (mode === 'restart') await restart();
  else await load();
} finally {
  await db.$disconnect();
}
