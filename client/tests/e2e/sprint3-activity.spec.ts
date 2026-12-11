import { randomUUID } from 'node:crypto';
import { PrismaClient, Prisma } from '../../../server/node_modules/@prisma/client/index.js';
import { hashPassword } from '../../../server/src/auth/password.js';
import { testDatabaseUrl } from '../../../server/src/infrastructure/test-database.js';
import { expect, test, type Page } from '@playwright/test';

const db = new PrismaClient({ datasourceUrl: testDatabaseUrl(process.env.TEST_DATABASE_URL, process.env.DATABASE_URL) });
const ids: string[] = []; const password = 'Activity browser password 2026';
async function actor(role: 'MANAGER' | 'CUSTOMER', displayName: string) {
  const user = await db.user.create({ data: { role, displayName, email: `${randomUUID()}@example.test`, passwordHash: await hashPassword(password) } }); ids.push(user.id); return user;
}
async function signIn(page: Page, email: string) {
  await page.goto('/login'); await page.getByLabel('Email').fill(email); await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
}
test.afterEach(async () => {
  await db.accountActivity.deleteMany({ where: { OR: [{ actorId: { in: ids } }, { targetUserId: { in: ids } }] } });
  await db.operatorQueueAssignment.deleteMany({ where: { operatorId: { in: ids } } });
  await db.session.deleteMany({ where: { userId: { in: ids } } }); await db.user.deleteMany({ where: { id: { in: ids.splice(0) } } });
});
test.afterAll(() => db.$disconnect());

test('TEST-35/37/40 real Manager changes remain readable after soft deletion, with filters and safe history', async ({ page, browser, baseURL }, info) => {
  const a = await actor('MANAGER', 'Original Manager A'); const b = await actor('MANAGER', 'Manager B');
  await signIn(page, a.email); await expect(page).toHaveURL(/\/manager\/users$/);
  const queues = await db.queue.findMany({ where: { code: { in: ['R', 'S'] } }, orderBy: { code: 'asc' } });
  const email = `${randomUUID()}@example.test`;
  const created = await page.request.post('/api/v1/manager/users', { headers: { Origin: baseURL! }, data: { displayName: 'Original Operator', email, role: 'OPERATOR', password, confirmPassword: password, queueIds: queues.map(queue => queue.id) } });
  expect(created.status()).toBe(201); const targetId = (await created.json()).data.id; ids.push(targetId);
  expect((await page.request.patch(`/api/v1/manager/users/${targetId}`, { headers: { Origin: baseURL! }, data: { displayName: 'Later Operator', email, expectedVersion: 0 } })).status()).toBe(200);
  const other = await browser.newContext({ baseURL });
  try {
    const second = await other.newPage(); await signIn(second, b.email); await expect(second).toHaveURL(/\/manager\/users$/);
    for (const [isActive, expectedVersion] of [[false, 1], [true, 2]] as const) expect((await second.request.post(`/api/v1/manager/users/${targetId}/status`, { headers: { Origin: baseURL! }, data: { isActive, expectedVersion } })).status()).toBe(200);
    expect((await second.request.delete(`/api/v1/manager/users/${targetId}`, { headers: { Origin: baseURL! }, data: { expectedVersion: 3 } })).status()).toBe(204);
  } finally { await other.close(); }
  expect((await page.request.patch('/api/v1/account/profile', { headers: { Origin: baseURL! }, data: { displayName: 'Later Manager A', expectedVersion: 0 } })).status()).toBe(200);
  await page.reload();
  await page.getByLabel('Name or email').fill(email); await page.getByLabel('Status', { exact: true }).selectOption('DELETED');
  await page.getByRole('button', { name: /^Actions for / }).first().click();
  await page.getByRole('link', { name: 'View account activity', exact: true }).click(); await expect(page).toHaveURL(new RegExp(`/manager/activity\\?targetUserId=${targetId}`));
  const list = page.getByRole('table', { name: 'Account activity' }); await expect(list.locator('tbody > tr.activity-record-row')).toHaveCount(5);
  const creation = list.locator('tbody > tr.activity-record-row').filter({ has: page.getByRole('heading', { name: 'Account created', exact: true }) });
  await expect(creation.getByText('Original Manager A', { exact: true })).toBeVisible();
  await expect(creation.getByText('Original Operator', { exact: true })).toBeVisible();
  const details = creation.getByRole('button', { name: 'View changes', exact: true });
  await details.click();
  const panel = page.locator('#' + await details.getAttribute('aria-controls'));
  await expect(panel.getByText('New account. No previous values.')).toBeVisible();
  await expect(panel.locator('dd').filter({ hasText: 'After: R, S' })).toBeVisible();
  expect(await page.content()).not.toContain(password);
  for (const width of [320, 360, 768, 1024, 1280, 1440]) {
    await page.setViewportSize({ width, height: 1000 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    for (const control of await page.locator('main input,main select,main button').all()) expect((await control.boundingBox())?.height).toBeGreaterThanOrEqual(40);
  }
  await page.screenshot({ path: info.outputPath('activity-desktop.png'), fullPage: true });
  await page.setViewportSize({ width: 360, height: 1000 }); await page.screenshot({ path: info.outputPath('activity-mobile.png'), fullPage: true });
  await page.getByLabel('Manager', { exact: true }).selectOption('mine'); await page.getByRole('button', { name: 'Apply filters', exact: true }).click();
  await expect(list.locator('tbody > tr.activity-record-row')).toHaveCount(2);
  await page.getByLabel('Manager', { exact: true }).selectOption('specific'); await page.getByLabel('Manager account ID').fill(b.id);
  await page.getByLabel('Action', { exact: true }).selectOption('ACCOUNT_DELETED');
  const today = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
  await page.getByLabel('From date').fill(today); await page.getByLabel('To date').fill(today); await page.getByRole('button', { name: 'Apply filters', exact: true }).click();
  await expect(list.locator('tbody > tr.activity-record-row')).toHaveCount(1); await expect(page.getByRole('heading', { name: 'Account deleted', exact: true })).toBeVisible();
  const events = await db.accountActivity.findMany({ where: { targetUserId: targetId }, orderBy: { id: 'asc' } });
  await page.getByRole('button', { name: 'Refresh latest', exact: true }).click(); await expect(list.locator('tbody > tr.activity-record-row')).toHaveCount(1);
  expect(await db.accountActivity.findMany({ where: { targetUserId: targetId }, orderBy: { id: 'asc' } })).toEqual(events);
});

test('TEST-39/40 live pages, reload/fresh-login persistence, empty/error states and Customer denial', async ({ page, browser, baseURL }) => {
  const manager = await actor('MANAGER', 'Paging Manager'); const target = await actor('CUSTOMER', 'Paging target');
  const after = { displayName: target.displayName, email: target.email, role: 'CUSTOMER', isActive: true, deletedAt: null, queueIds: [] };
  await db.accountActivity.createMany({ data: Array.from({ length: 27 }, () => ({ actorId: manager.id, targetUserId: target.id, actorDisplayName: manager.displayName, actorEmail: manager.email,
    targetDisplayName: target.displayName, targetEmail: target.email, action: 'ACCOUNT_CREATED' as const, occurredAt: new Date('2026-12-01T01:00:00Z'), before: Prisma.JsonNull, after })) });
  await signIn(page, manager.email); await expect(page).toHaveURL(/\/manager\/users$/);
  await page.goto(`/manager/activity?targetUserId=${target.id}`); const list = page.getByRole('table', { name: 'Account activity' });
  await expect(list.locator('tbody > tr.activity-record-row')).toHaveCount(25); await page.getByRole('button', { name: 'Next page', exact: true }).click(); await expect(list.locator('tbody > tr.activity-record-row')).toHaveCount(2);
  await page.getByRole('button', { name: 'Back to first page', exact: true }).click(); await expect(list.locator('tbody > tr.activity-record-row')).toHaveCount(25);
  await page.reload(); await expect(list.locator('tbody > tr.activity-record-row')).toHaveCount(25);
  await page.getByLabel('Action', { exact: true }).selectOption('ACCOUNT_DELETED'); await page.getByRole('button', { name: 'Apply filters', exact: true }).click(); await expect(page.getByText('No activity matches these filters')).toBeVisible();
  await page.route('**/api/v1/manager/activity*', route => route.fulfill({ status: 503, contentType: 'application/json', body: '{}' }));
  await page.getByRole('button', { name: 'Refresh latest', exact: true }).click(); await expect(page.getByText('Unable to load activity.')).toBeVisible();
  await page.unroute('**/api/v1/manager/activity*'); await page.getByRole('button', { name: 'Retry', exact: true }).click(); await expect(page.getByText('No activity matches these filters')).toBeVisible();
  await page.getByRole('button', { name: /^Account:/ }).click(); await page.getByRole('button', { name: 'Log out', exact: true }).click(); await expect(page).toHaveURL(/\/login$/);
  await signIn(page, manager.email); await expect(page).toHaveURL(/\/manager\/users$/); await page.goto(`/manager/activity?targetUserId=${target.id}`); await expect(list.locator('tbody > tr.activity-record-row')).toHaveCount(25);
  const context = await browser.newContext({ baseURL });
  try {
    const customer = await context.newPage(); await signIn(customer, target.email); await expect(customer).toHaveURL(/\/queues$/);
    await customer.goto('/manager/activity'); await expect(customer.getByRole('heading', { name: 'Access denied' })).toBeVisible();
    expect((await customer.request.get('/api/v1/manager/activity')).status()).toBe(403);
  } finally { await context.close(); }
});
