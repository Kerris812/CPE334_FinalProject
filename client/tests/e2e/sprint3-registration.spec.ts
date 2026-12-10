import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { PrismaClient } from '../../../server/node_modules/@prisma/client/index.js';
import { testDatabaseUrl } from '../../../server/src/infrastructure/test-database';
import { assertPublicBoard } from './public-board-assertions';
import { expect, test, type Page } from '@playwright/test';

const widths = [320, 360, 768, 1024, 1280, 1440];

test('S3-ACC-TEST-06 registration keyboard, labels, contrast and targets at six widths', async ({ page }, testInfo) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/register');
  const card = page.getByRole('region', { name: 'Create account' });
  await expect(card).toBeVisible();
  const labels = ['Display name', 'Email', 'Password', 'Confirm password'];
  for (const label of labels) await expect(card.getByLabel(label, { exact: true })).toBeVisible();

  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect((await card.boundingBox())!.width).toBeLessThanOrEqual(420);
    for (const control of await page.locator('main a, main button, main input').all()) {
      const box = (await control.boundingBox())!;
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
    }
    const contrast = await card.evaluate(element => {
      const luminance = (rgb: string) => {
        const channels = rgb.match(/[\d.]+/g)!.slice(0, 3).map(value => {
          const channel = Number(value) / 255;
          return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
        });
        return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
      };
      const ratio = (a: string, b: string) => {
        const values = [luminance(a), luminance(b)].sort((left, right) => right - left);
        return (values[0] + 0.05) / (values[1] + 0.05);
      };
      const background = (node: Element) => {
        let parent: Element | null = node;
        while (parent) {
          const color = getComputedStyle(parent).backgroundColor;
          if (color !== 'rgba(0, 0, 0, 0)' && color !== 'transparent') return color;
          parent = parent.parentElement;
        }
        return 'rgb(255, 255, 255)';
      };
      const text = [...element.querySelectorAll('h2, label, p, a, button, input')].map(node => {
        const style = getComputedStyle(node);
        return { ratio: ratio(style.color, background(node)), size: parseFloat(style.fontSize) };
      });
      const controls = [...element.querySelectorAll('button, input')].map(node =>
        ratio(getComputedStyle(node).borderTopColor, background(node.parentElement!)));
      return { text, controls };
    });
    for (const item of contrast.text) {
      expect(item.size).toBeGreaterThanOrEqual(14);
      expect(item.ratio).toBeGreaterThanOrEqual(4.5);
    }
    for (const ratio of contrast.controls) expect(ratio).toBeGreaterThanOrEqual(3);
    await page.screenshot({ path: testInfo.outputPath(`register-${width}.png`), fullPage: true, animations: 'disabled' });
  }

  await page.setViewportSize({ width: 320, height: 900 });
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'View public board' })).toBeFocused();
  await page.keyboard.press('Tab');
  const name = card.getByLabel('Display name');
  await expect(name).toBeFocused();
  expect(await name.evaluate(node => getComputedStyle(node).outlineStyle)).toBe('solid');
  expect(await name.evaluate(node => parseFloat(getComputedStyle(node).outlineWidth))).toBeGreaterThanOrEqual(2);
  await page.keyboard.press('Tab');
  await expect(card.getByLabel('Email')).toBeFocused();
  await card.getByRole('button', { name: 'Create account' }).click();
  await expect(name).toBeFocused();
  await expect(name).toHaveAccessibleDescription(/display name/i);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('register-validation-320.png'), fullPage: true, animations: 'disabled' });
  await page.getByRole('link', { name: 'View public board' }).click();
  await expect(page).toHaveURL(/\/board$/);
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(page).toHaveURL(/\/register$/);
  await expect(card).toBeVisible();
});

test('S3-ACC-TEST-06 signs up through the real limited API and displays one-time confirmation', async ({ page, context }, testInfo) => {
  await page.goto('/login');
  await page.getByRole('link', { name: 'Create account' }).click();
  await expect(page).toHaveURL(/\/register$/);
  const input = ` ${randomUUID()} 🐱 `;
  const email = `${randomUUID()}@example.test`;
  await page.getByLabel('Display name').fill('Browser Registration Customer');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(input);
  await page.getByLabel('Confirm password').fill(input);
  const result = page.waitForResponse(response => response.url().endsWith('/api/v1/auth/register'));
  await page.getByRole('button', { name: 'Create account' }).click();
  expect((await result).status()).toBe(201);
  await expect(page).toHaveURL(/\/login$/);
  const notice = page.getByText('Account created. Please sign in.', { exact: true });
  await expect(notice).toBeVisible();
  await expect(page.getByLabel('Password', { exact: true })).toHaveValue('');
  expect((await context.cookies()).some(cookie => cookie.name === 'qs_session')).toBe(false);
  expect(await page.evaluate(() => localStorage.length + sessionStorage.length)).toBe(0);
  await page.screenshot({ path: testInfo.outputPath('register-confirmation.png'), fullPage: true, animations: 'disabled' });
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await expect(notice).toHaveCount(0);

  await page.getByRole('link', { name: 'Create account' }).click();
  await page.getByLabel('Display name').fill('Browser Registration Customer');
  await page.getByLabel('Email').fill(email.toUpperCase());
  await page.getByLabel('Password', { exact: true }).fill(input);
  await page.getByLabel('Confirm password').fill(input);
  const duplicate = page.waitForResponse(response => response.url().endsWith('/api/v1/auth/register'));
  await page.getByRole('button', { name: 'Create account' }).click();
  expect((await duplicate).status()).toBe(409);
  await expect(page.getByLabel('Email')).toBeFocused();
  await expect(page.getByLabel('Email')).toHaveValue(email.toUpperCase());
  await expect(page.getByLabel('Password', { exact: true })).toHaveValue('');
  await expect(page.getByLabel('Confirm password')).toHaveValue('');
});

test('S3-ACC-TEST-07 a newly registered Customer completes R service and cancels and rejoins S', async ({ page, browser, baseURL }, testInfo) => {
  const db = new PrismaClient({ datasourceUrl: testDatabaseUrl(process.env.TEST_DATABASE_URL, process.env.DATABASE_URL) });
  const origin = new URL(baseURL!).origin;
  const headers = { Origin: origin };
  const hostContext = await browser.newContext({ baseURL, viewport: { width: 1280, height: 900 } });
  const otherContext = await browser.newContext({ baseURL });
  const boardContext = await browser.newContext({ baseURL, viewport: { width: 1280, height: 900 } });
  const email = `${randomUUID()}@example.test`;
  const password = ` ${randomUUID()} 🐱 `;
  const displayName = 'Registration Journey Customer';
  const [queueR, queueS] = await db.queue.findMany({ where: { code: { in: ['R', 'S'] } }, orderBy: { code: 'asc' } });
  const save = (target: Page, name: string) =>
    target.screenshot({ path: testInfo.outputPath(`journey-${name}.png`), fullPage: true, animations: 'disabled' });

  async function privateEntry(id: string, status: string, number: string) {
    const result = await page.request.get(`/api/v1/customer/entries/${id}`);
    expect(result.status()).toBe(200);
    expect((await result.json()).data).toMatchObject({ id, status, displayNumber: number });
  }

  async function signIn(target: Page, address: string, secret: string) {
    await target.getByLabel('Email').fill(address);
    await target.getByLabel('Password', { exact: true }).fill(secret);
    const pending = target.waitForResponse(response => response.url().endsWith('/auth/login') && response.request().method() === 'POST');
    await target.getByRole('button', { name: 'Sign in', exact: true }).click();
    expect((await pending).status()).toBe(200);
  }

  async function join(queue: typeof queueR, partySize: number, sequence: bigint) {
    await page.getByLabel('Party size').fill(String(partySize));
    await expect(page.getByText(`Queue ${queue.code} · OPEN`, { exact: true })).toBeVisible();
    const pending = page.waitForResponse(result => result.url().endsWith(`/queues/${queue.id}/entries`) && result.request().method() === 'POST');
    await page.getByRole('button', { name: 'Join queue', exact: true }).click();
    const response = await pending;
    expect(response.status()).toBe(201);
    const number = `${queue.code}-${sequence.toString().padStart(4, '0')}`;
    const { data } = await response.json();
    expect(data).toMatchObject({ queueId: queue.id, partySize, status: 'WAITING', displayNumber: number, sequence: Number(sequence) });
    await page.getByRole('link', { name: 'View my queue' }).click();
    await expect(page.getByText(number, { exact: true })).toBeVisible();
    await expect(page.getByText('WAITING', { exact: true })).toBeVisible();
    await privateEntry(data.id, 'WAITING', number);
    return { id: data.id as string, number, partySize };
  }

  try {
    expect([queueR.code, queueS.code]).toEqual(['R', 'S']);
    expect(await db.queueEntry.count({ where: { status: { in: ['WAITING', 'CALLED', 'SERVING'] } } })).toBe(0);
    await page.setViewportSize({ width: 360, height: 900 });
    await page.goto('/register');
    await expect(page.getByRole('heading', { name: 'Create account' })).toBeVisible();
    await save(page, '01-register');
    const beforeBudget = await db.accountRateBucket.aggregate({ _sum: { count: true } });
    await page.getByLabel('Display name').fill(displayName);
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password', { exact: true }).fill(password);
    await page.getByLabel('Confirm password').fill(password);
    const registrationPending = page.waitForResponse(response => response.url().endsWith('/auth/register'));
    await page.getByRole('button', { name: 'Create account' }).click();
    const registration = await registrationPending;
    expect(registration.status()).toBe(201);
    expect((await db.accountRateBucket.aggregate({ _sum: { count: true } }))._sum.count).toBe((beforeBudget._sum.count ?? 0) + 1);
    const { id: customerId } = (await registration.json()).data.user;
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByText('Account created. Please sign in.')).toBeVisible();
    expect((await page.request.get('/api/v1/auth/me')).status()).toBe(401);
    await save(page, '02-confirmation');

    await signIn(page, email, password);
    await expect(page).toHaveURL(/\/queues$/);
    await expect(page.getByText(displayName, { exact: true })).toBeVisible();
    expect((await (await page.request.get('/api/v1/auth/me')).json()).data.user).toEqual({ id: customerId, displayName, role: 'CUSTOMER' });
    await save(page, '03-dashboard');
    const wrongQueue = await page.request.post(`/api/v1/queues/${queueR.id}/entries`, { headers, data: { partySize: 5 } });
    expect(wrongQueue.status()).toBe(422);

    const r = await join(queueR, 4, queueR.lastSequence + 1n);
    await save(page, '04-r-private');
    const duplicate = await page.request.post(`/api/v1/queues/${queueS.id}/entries`, { headers, data: { partySize: 5 } });
    const duplicateCode = (await duplicate.json()).error.code;
    expect(duplicate.status()).toBe(409);
    expect(duplicateCode).toBe('DUPLICATE_ACTIVE_ENTRY');
    expect(await db.queueEntry.count({ where: { customerId } })).toBe(1);

    const host = await hostContext.newPage();
    await host.goto('/login');
    await signIn(host, 'operator.a@example.test', process.env.DEMO_OPERATOR_PASSWORD!);
    const { id: operatorId } = (await (await host.request.get('/api/v1/auth/me')).json()).data.user;
    const panel = host.getByRole('region', { name: /^R —/ });
    const rBoard = await boardContext.newPage();
    const steps = [
      { button: 'Call Next', path: `/queues/${queueR.id}/call-next`, status: 'CALLED', screenshot: '05-operator-called' },
      { button: 'Start Service', path: `/entries/${r.id}/start-service`, status: 'SERVING', screenshot: '06-operator-serving' },
      { button: 'Complete Service', path: `/entries/${r.id}/complete`, status: 'COMPLETED', screenshot: '07-operator-completed' },
    ];
    const lifecycle = [];
    for (const step of steps) {
      const action = host.waitForResponse(response => response.url().endsWith(`/operator${step.path}`) && response.request().method() === 'POST');
      await panel.getByRole('button', { name: step.button, exact: true }).click();
      const response = await action;
      expect(response.status()).toBe(200);
      await expect(host.getByText(step.status === 'COMPLETED' ? 'Service completed.' : step.status, { exact: true }).first()).toBeVisible();
      await save(host, step.screenshot);
      await page.getByRole('button', { name: 'Refresh status' }).click();
      await expect(page.getByText(step.status, { exact: true })).toBeVisible();
      await privateEntry(r.id, step.status, r.number);
      lifecycle.push({ status: step.status, http: response.status() });
    }
    await page.reload();
    await expect(page.getByText('COMPLETED', { exact: true })).toBeVisible();
    await save(page, '08-r-completed');
    await page.getByRole('button', { name: /^Account:/ }).click();
    await page.getByRole('link', { name: 'My History' }).click();
    const history = page.getByRole('list', { name: 'History entries' });
    await expect(history.getByRole('heading', { name: r.number })).toBeVisible();
    await expect(history.getByText('Completed', { exact: true })).toBeVisible();
    await page.getByLabel('Status').selectOption('CANCELLED');
    await page.getByRole('button', { name: 'Apply filters' }).click();
    await expect(page.getByText('No visits match these filters')).toBeVisible();
    await page.getByRole('button', { name: 'Clear filters' }).click();
    await expect(history.getByRole('heading', { name: r.number })).toBeVisible();
    const refreshed = page.waitForResponse(reply => new URL(reply.url()).pathname === '/api/v1/customer/history' && reply.status() === 200);
    await page.getByRole('button', { name: 'Refresh latest' }).click();
    await refreshed;
    await expect(history.getByRole('listitem')).toHaveCount(1);
    await page.getByRole('link', { name: 'Back to My Queue' }).click();
    await expect(page.getByText(r.number, { exact: true })).toBeVisible();
    await expect(page.getByText('COMPLETED', { exact: true })).toBeVisible();
    const publicResult = await rBoard.request.get('/api/v1/public/queues/R/board');
    expect(publicResult.status()).toBe(200);
    const publicBody = await publicResult.json();
    assertPublicBoard(publicBody);
    expect(publicBody.data).toEqual({ queueCode: 'R', calledNumber: null, serviceState: null, waitingCount: 0, activeEntries: [] });

    await page.getByRole('link', { name: 'Join a queue' }).click();
    await expect(page).toHaveURL(/\/queues$/);
    const s = await join(queueS, 5, queueS.lastSequence + 1n);
    await save(page, '09-s-waiting');
    const other = await otherContext.newPage();
    await other.goto('/login');
    await signIn(other, 'customer.b@example.test', process.env.DEMO_CUSTOMER_PASSWORD!);
    const foreign = await other.request.get(`/api/v1/customer/entries/${s.id}`);
    const foreignBody = await foreign.json();
    expect(foreign.status()).toBe(404);
    expect(foreignBody.error.code).toBe('ENTRY_NOT_FOUND');
    const absent = await other.request.get(`/api/v1/customer/entries/${randomUUID()}`);
    expect(absent.status()).toBe(404);
    expect((await absent.json()).error.code).toBe(foreignBody.error.code);

    const customerCall = await page.request.post(`/api/v1/operator/queues/${queueS.id}/call-next`, { headers, data: {} });
    expect(customerCall.status()).toBe(403);
    const publicS = await rBoard.request.get('/api/v1/public/queues/S/board');
    expect(publicS.status()).toBe(200);
    const publicSBody = await publicS.json();
    assertPublicBoard(publicSBody);
    expect(publicSBody.data).toEqual({ queueCode: 'S', calledNumber: null, serviceState: null, waitingCount: 1, activeEntries: [] });
    expect([email, displayName, customerId, s.id, s.number].every(value => !JSON.stringify(publicSBody).includes(value))).toBe(true);

    await page.getByRole('button', { name: 'Cancel Queue' }).click();
    const cancellationPending = page.waitForResponse(response => response.url().endsWith(`/entries/${s.id}/cancel`) && response.request().method() === 'POST');
    await page.getByRole('dialog').getByRole('button', { name: 'Confirm cancellation' }).click();
    const cancellation = await cancellationPending;
    expect(cancellation.status()).toBe(200);
    await expect(page.getByText('CANCELLED', { exact: true })).toBeVisible();
    await privateEntry(s.id, 'CANCELLED', s.number);
    await save(page, '10-s-cancelled');
    await page.getByRole('link', { name: 'Join a queue' }).click();
    const rejoined = await join(queueS, 8, queueS.lastSequence + 2n);
    expect(rejoined.number).not.toBe(s.number);
    await save(page, '11-s-rejoin');

    const savedAccount = await db.user.findUniqueOrThrow({ where: { id: customerId }, select: { role: true, isActive: true, accountVersion: true } });
    expect(savedAccount).toEqual({ role: 'CUSTOMER', isActive: true, accountVersion: 0 });
    const states = await db.queueEntry.findMany({ where: { customerId }, orderBy: { joinedAt: 'asc' }, select: { displayNumber: true, status: true, queueId: true } });
    expect(states).toEqual([
      { displayNumber: r.number, status: 'COMPLETED', queueId: queueR.id },
      { displayNumber: s.number, status: 'CANCELLED', queueId: queueS.id },
      { displayNumber: rejoined.number, status: 'WAITING', queueId: queueS.id },
    ]);
    const audit = await db.queueEvent.findMany({
      where: { entry: { customerId } }, orderBy: { occurredAt: 'asc' },
      select: { eventType: true, actorId: true },
    });
    expect(audit.map(({ eventType, actorId }) => [eventType, actorId])).toEqual([
      ['JOINED', customerId], ['CALLED', operatorId], ['STARTED', operatorId], ['COMPLETED', operatorId],
      ['JOINED', customerId], ['CANCELLED', customerId], ['JOINED', customerId],
    ]);
    writeFileSync(testInfo.outputPath('journey-http.json'), JSON.stringify({
      registration: { http: registration.status(), confirmation: true, databaseLimiterCharged: true },
      account: savedAccount, wrongQueue: wrongQueue.status(),
      r: { number: r.number, partySize: r.partySize, lifecycle },
      s: { cancelledNumber: s.number, partySize: s.partySize, cancellation: cancellation.status(), freshNumber: rejoined.number, rejoinPartySize: rejoined.partySize },
      duplicate: { http: duplicate.status(), code: duplicateCode },
      foreign: { http: foreign.status(), code: foreignBody.error.code }, customerOperatorAction: customerCall.status(),
      publicBoards: [publicBody, publicSBody], persistedStatuses: states.map(state => state.status),
      audit: audit.map(event => ({ event: event.eventType, actor: event.actorId === customerId ? 'CUSTOMER' : 'OPERATOR' })),
    }, null, 2) + '\n');
    await host.request.post('/api/v1/auth/logout', { headers, data: {} });
    await other.request.post('/api/v1/auth/logout', { headers, data: {} });
  } finally {
    await Promise.all([hostContext.close(), otherContext.close(), boardContext.close()]);
    try {
      const customer = await db.user.findUnique({ where: { email }, select: { id: true } });
      if (customer) {
        await db.$transaction([
          db.queueEvent.deleteMany({ where: { entry: { customerId: customer.id } } }),
          db.queueEntry.deleteMany({ where: { customerId: customer.id } }),
          db.session.deleteMany({ where: { userId: customer.id } }),
          db.user.delete({ where: { id: customer.id } }),
          db.queue.update({ where: { id: queueR.id }, data: { lastSequence: queueR.lastSequence } }),
          db.queue.update({ where: { id: queueS.id }, data: { lastSequence: queueS.lastSequence } }),
        ]);
      }
    } finally {
      await db.$disconnect();
    }
  }
});
