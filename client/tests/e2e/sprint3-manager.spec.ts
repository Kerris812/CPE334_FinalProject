import { randomUUID } from 'node:crypto';
import { PrismaClient } from '../../../server/node_modules/@prisma/client/index.js';
import { hashPassword } from '../../../server/src/auth/password.js';
import { testDatabaseUrl } from '../../../server/src/infrastructure/test-database.js';
import { expect, test, type Page } from '@playwright/test';

const db = new PrismaClient({ datasourceUrl: testDatabaseUrl(process.env.TEST_DATABASE_URL, process.env.DATABASE_URL) });
const ids: string[] = [];
const password = 'Browser Manager fixture 2026';
let queueSnapshot: { id: string; lastSequence: bigint }[] = [];
async function actor(role: 'MANAGER' | 'CUSTOMER') {
  const user = await db.user.create({ data: { displayName: `Browser ${role}`, email: `${randomUUID()}@example.test`, role, passwordHash: await hashPassword(password) } });
  ids.push(user.id); return user;
}
async function signIn(page: Page, email: string) {
  await page.goto('/login'); await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
}
async function find(page: Page, email: string) {
  const filtered = page.waitForResponse(reply => new URL(reply.url()).pathname.endsWith('/manager/users') && new URL(reply.url()).searchParams.get('q') === email);
  await page.getByLabel('Name or email').fill(email);
  await filtered;
  await expect(page.getByText('Loading accounts…')).not.toBeVisible();
}
async function accountAction(page: Page, name: string) {
  const menu = page.getByRole('button', { name: /^Actions for / }).first();
  if (await menu.getAttribute('aria-expanded') !== 'true') await menu.click();
  return page.getByRole('group', { name: /^Actions for / }).getByRole('button', { name, exact: true });
}
test.beforeEach(async () => { queueSnapshot = await db.queue.findMany({ where: { code: { in: ['R', 'S'] } }, select: { id: true, lastSequence: true } }); });
test.afterEach(async () => {
  await db.accountActivity.deleteMany({ where: { OR: [{ actorId: { in: ids } }, { targetUserId: { in: ids } }] } });
  await db.queueEvent.deleteMany({ where: { entry: { customerId: { in: ids } } } });
  await db.queueEntry.deleteMany({ where: { customerId: { in: ids } } });
  await db.operatorQueueAssignment.deleteMany({ where: { operatorId: { in: ids } } });
  await db.session.deleteMany({ where: { userId: { in: ids } } });
  await db.user.deleteMany({ where: { id: { in: ids.splice(0) } } });
  for (const queue of queueSnapshot) await db.queue.update({ where: { id: queue.id }, data: { lastSequence: queue.lastSequence } });
});
test.afterAll(() => db.$disconnect());

test('TEST-33 creates an assigned Operator, edits/deactivates/reactivates/deletes it and preserves audit', async ({ page, browser, baseURL }, info) => {
  const manager = await actor('MANAGER'); await signIn(page, manager.email);
  await expect(page).toHaveURL(/\/manager\/users$/);
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  const dialog = page.getByRole('dialog'); const email = `${randomUUID()}@example.test`;
  await dialog.getByLabel('Display name').fill('Browser Operator'); await dialog.getByLabel('Email').fill(email);
  await dialog.getByLabel('Role', { exact: true }).selectOption('OPERATOR'); await dialog.getByLabel('Queue R').uncheck();
  await dialog.getByLabel('Password', { exact: true }).fill(password); await dialog.getByLabel('Confirm password', { exact: true }).fill(password);
  await dialog.getByRole('button', { name: 'Create account', exact: true }).click(); await expect(dialog).not.toBeVisible();
  const operator = await db.user.findUniqueOrThrow({ where: { email } }); ids.push(operator.id);
  expect(await db.operatorQueueAssignment.count({ where: { operatorId: operator.id } })).toBe(1);
  const context = await browser.newContext({ baseURL });
  try {
    const second = await context.newPage(); await signIn(second, email); await expect(second).toHaveURL(/\/operator\/desk$/);
    expect((await (await second.request.get('/api/v1/operator/queues')).json()).data.map((q: {code: string}) => q.code)).toEqual(['S']);
    await find(page, email); await (await accountAction(page, 'Edit')).click(); await dialog.getByLabel('Display name').fill('Updated Operator');
    for (const width of [320, 360, 768, 1024, 1280, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      for (const control of await dialog.locator('input,select,button').all()) {
        if (await control.isVisible()) expect((await control.boundingBox())?.height).toBeGreaterThanOrEqual(await control.evaluate(element => element.tagName === 'BUTTON' ? 40 : 44));
      }
    }
    await page.screenshot({ path: info.outputPath('manager-edit-desktop.png'), fullPage: true });
    await page.setViewportSize({ width: 360, height: 900 });
    await page.screenshot({ path: info.outputPath('manager-edit-mobile.png'), fullPage: true });
    await dialog.getByRole('button', { name: 'Edit account', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Updated Operator' })).toBeVisible();
    await (await accountAction(page, 'Deactivate')).click(); await dialog.getByRole('button', { name: 'Deactivate account', exact: true }).click();
    await expect(await accountAction(page, 'Reactivate')).toBeVisible();
    expect((await second.request.get('/api/v1/operator/queues')).status()).toBe(401);
    await (await accountAction(page, 'Reactivate')).click(); await dialog.getByRole('button', { name: 'Activate account', exact: true }).click();
    await expect(await accountAction(page, 'Deactivate')).toBeVisible();
    expect((await second.request.get('/api/v1/operator/queues')).status()).toBe(401);
    await (await accountAction(page, 'Delete')).click(); await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    expect((await db.user.findUniqueOrThrow({ where: { id: operator.id } })).deletedAt).toBeNull();
    await (await accountAction(page, 'Delete')).click(); await dialog.getByRole('button', { name: 'Delete account', exact: true }).click();
    await expect(page.getByText('No accounts match these filters')).toBeVisible();
    await page.getByLabel('Status', { exact: true }).selectOption('DELETED');
    await expect(page.getByRole('heading', { name: 'Updated Operator' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Delete', exact: true })).toHaveCount(0);
    expect(await db.accountActivity.count({ where: { actorId: manager.id, targetUserId: operator.id } })).toBe(5);
    expect(await db.operatorQueueAssignment.count({ where: { operatorId: operator.id } })).toBe(1);
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.screenshot({ path: info.outputPath('manager-deleted-desktop.png'), fullPage: true });
  } finally { await context.close(); }
});

test('TEST-34 paging and active-Customer guard preserve customer cancellation/history and email change revokes access', async ({ page, browser, baseURL }) => {
  const manager = await actor('MANAGER'); const customer = await actor('CUSTOMER');
  const queue = await db.queue.update({ where: { code: 'R' }, data: { lastSequence: { increment: 1 } } });
  const entry = await db.queueEntry.create({ data: { customerId: customer.id, queueId: queue.id, partySize: 2, sequence: queue.lastSequence, displayNumber: `R-${queue.lastSequence.toString().padStart(4, '0')}`, status: 'WAITING' } });
  const context = await browser.newContext({ baseURL });
  try {
    const second = await context.newPage(); await signIn(second, customer.email); await expect(second).toHaveURL(/\/queues$/);
    await second.goto('/manager/users'); await expect(second.getByRole('heading', { name: 'Access denied' })).toBeVisible();
    await signIn(page, manager.email); await expect(page).toHaveURL(/\/manager\/users$/);
    await find(page, customer.email); await (await accountAction(page, 'Deactivate')).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Deactivate account', exact: true }).click();
    await expect(page.getByText(/Resolve this customer’s active queue entry/)).toBeVisible();
    expect((await db.user.findUniqueOrThrow({ where: { id: customer.id } })).isActive).toBe(true);
    expect((await db.queueEntry.findUniqueOrThrow({ where: { id: entry.id } })).status).toBe('WAITING');
    expect((await second.request.post(`/api/v1/customer/entries/${entry.id}/cancel`, { headers: { Origin: baseURL! }, data: {} })).status()).toBe(200);
    const changed = `${randomUUID()}@example.test`;
    await (await accountAction(page, 'Edit')).click(); await page.getByRole('dialog').getByLabel('Email').fill(changed);
    await page.getByRole('dialog').getByRole('button', { name: 'Edit account', exact: true }).click(); await expect(page.getByText('No accounts match these filters')).toBeVisible();
    expect((await second.request.get('/api/v1/account/profile')).status()).toBe(401);
    await signIn(second, changed); await expect(second).toHaveURL(/\/queues$/);
    await second.goto('/customer/history'); await expect(second.getByText(entry.displayNumber, { exact: true })).toBeVisible();
    const prefix = randomUUID(); const extra = Array.from({ length: 27 }, (_, i) => ({ id: randomUUID(), displayName: `${prefix} ${i}`, email: `${randomUUID()}@example.test`, passwordHash: 'unused', role: 'CUSTOMER' as const }));
    await db.user.createMany({ data: extra }); ids.push(...extra.map(u => u.id));
    await find(page, prefix); await page.getByRole('button', { name: 'Next page', exact: true }).click();
    await expect(page.getByRole('table', { name: 'Managed accounts' }).locator('tbody > tr')).toHaveCount(2);
    await page.getByRole('button', { name: 'Back to first page', exact: true }).click();
    await expect(page.getByRole('table', { name: 'Managed accounts' }).locator('tbody > tr')).toHaveCount(25);
  } finally { await context.close(); }
});
