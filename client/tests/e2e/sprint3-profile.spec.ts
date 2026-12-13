import { cleanupFixture } from '../../../server/tests/support/fixture-cleanup';
import { randomUUID } from 'node:crypto';
import { PrismaClient } from '../../../server/node_modules/@prisma/client/index.js';
import { hashPassword } from '../../../server/src/auth/password.js';
import { testDatabaseUrl } from '../../../server/src/infrastructure/test-database.js';
import { expect, test, type Page } from './fixtures';

const db = new PrismaClient({ datasourceUrl: testDatabaseUrl(process.env.TEST_DATABASE_URL, process.env.DATABASE_URL) });
const ids: string[] = [];
async function actor(role: 'CUSTOMER' | 'MANAGER') {
  const password = randomUUID();
  const user = await db.user.create({ data: {
    email: `${randomUUID()}@example.test`, passwordHash: await hashPassword(password), role, displayName: 'Browser Profile Fixture',
  } });
  ids.push(user.id);
  return { user, password };
}
async function signIn(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
}

test.afterEach(async ({ quiesce }) => {
  await quiesce();
  await cleanupFixture(db, { userIds: ids.splice(0) });
});
test.afterAll(() => db.$disconnect());

test('S3-ACC-TEST-09/12 updates the header and revokes both real browser sessions', async ({ browser, page, baseURL, quiesce }, info) => {
  const account = await actor('CUSTOMER');
  const other = await browser.newContext({ baseURL });
  try {
    const second = await other.newPage();
    for (const device of [page, second]) {
      await signIn(device, account.user.email, account.password);
      await expect(device).toHaveURL(/\/queues$/);
    }
    const trigger = page.getByRole('button', { name: /^Account:/ });
    await trigger.focus();
    await page.keyboard.press('ArrowDown');
    const homeLink = page.getByRole('link', { name: 'Home', exact: true });
    await expect(homeLink).toBeFocused();
    await expect(homeLink).toHaveAttribute('aria-current', 'page');
    await page.keyboard.press('ArrowDown');
    const profileLink = page.getByRole('link', { name: 'My Profile', exact: true });
    await expect(profileLink).toBeFocused();
    await expect(profileLink).not.toHaveAttribute('aria-current', 'page');
    await page.keyboard.press('ArrowDown');
    await expect(page.getByRole('link', { name: 'My History' })).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(page.getByRole('button', { name: 'Log out' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(trigger).toBeFocused();
    await trigger.click();
    await profileLink.click();
    await expect(page.getByRole('heading', { name: 'My Profile' })).toBeVisible();
    await expect(page.getByText(account.user.email, { exact: true })).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Email' })).toHaveCount(0);
    for (const width of [320, 360, 768, 1024, 1280, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      for (const element of await page.locator('main form input, main form button').all()) {
        const box = await element.boundingBox();
        expect(box?.height).toBeGreaterThanOrEqual(44);
        expect(box?.width).toBeGreaterThanOrEqual(44);
      }
      const capture = (name: string) => page.screenshot({
        path: info.outputPath(name), fullPage: true, animations: 'disabled',
        mask: [page.getByText(account.user.email, { exact: true })], maskColor: '#e4d5bf',
      });
      await capture(`profile-${width}.png`);
      await trigger.click();
      await expect(profileLink).toHaveAttribute('aria-current', 'page');
      await expect(homeLink).not.toHaveAttribute('aria-current', 'page');
      await expect(profileLink).toHaveCSS('background-color', 'rgb(244, 228, 231)');
      const triggerBox = (await trigger.boundingBox())!;
      const panel = page.locator('.account-dropdown');
      const panelBox = (await panel.boundingBox())!;
      expect(panelBox.x).toBeGreaterThanOrEqual(0);
      expect(panelBox.x + panelBox.width).toBeLessThanOrEqual(width);
      expect(panelBox.x + panelBox.width).toBeCloseTo(triggerBox.x + triggerBox.width);
      for (const item of await panel.locator('a,button').all()) {
        await expect(item).toHaveCSS('white-space', 'nowrap');
      }
      for (const value of await page.locator('.profile-identity dd').all()) {
        await expect(value).toHaveCSS('border-top-width', '1px');
      }
      const fields = await page.locator('.profile-identity > div').all();
      const boxes = await Promise.all(fields.map(field => field.boundingBox()));
      expect(boxes[0]!.height).toBeCloseTo(boxes[1]!.height);
      await expect(panel.getByRole('button', { name: 'Log out' })).toHaveCSS('border-top-width', '1px');
      if (width >= 600) {
        const input = (await page.getByLabel('Display name').boundingBox())!;
        const save = (await page.getByRole('button', { name: 'Save changes' }).boundingBox())!;
        expect(save.x + save.width).toBeCloseTo(input.x + input.width);
      }
      const logoutBox = (await page.getByRole('button', { name: 'Log out' }).boundingBox())!;
      expect(logoutBox.x).toBeGreaterThanOrEqual(0);
      expect(logoutBox.x + logoutBox.width).toBeLessThanOrEqual(width);
      if (width === 360 || width === 1440) await capture(`account-dropdown-${width}.png`);
      await page.keyboard.press('Escape');
      const disclosure = page.getByRole('button', { name: /^Change password/ });
      await disclosure.click();
      for (const control of await page.locator('.profile-password-form input, .profile-password-form button').all()) {
        const box = (await control.boundingBox())!;
        expect(box.width).toBeGreaterThanOrEqual(44);
        expect(box.height).toBeGreaterThanOrEqual(44);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      if (width === 320) await capture('profile-security-expanded-320.png');
      await page.getByRole('button', { name: 'Cancel' }).click();
    }
    await page.getByLabel('Display name').fill('Updated Browser Fixture');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.locator('.app-header').getByText('Updated Browser Fixture')).toBeVisible();
    await expect(page.getByText('Profile saved.')).toBeVisible();
    const security = page.getByRole('button', { name: /^Change password/ });
    await expect(security).toHaveAttribute('aria-expanded', 'false');
    await security.click();
    await page.getByLabel('New password', { exact: true }).fill('Disposable cancellation fixture');
    await page.getByRole('button', { name: 'Show new password' }).click();
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(security).toBeFocused();
    await security.click();
    await expect(page.getByLabel('New password', { exact: true })).toHaveValue('');
    await expect(page.getByLabel('New password', { exact: true })).toHaveAttribute('type', 'password');
    await page.screenshot({ path: info.outputPath('profile-security-expanded.png'), fullPage: true, animations: 'disabled',
      mask: [page.getByText(account.user.email, { exact: true })], maskColor: '#e4d5bf' });
    const changed = ` ${randomUUID()} 🐱 `;
    await page.getByLabel('Current password', { exact: true }).fill('Wrong fixture');
    await page.getByLabel('New password', { exact: true }).fill(changed);
    await page.getByLabel('Confirm new password', { exact: true }).fill(changed);
    await page.getByRole('button', { name: 'Update password' }).click();
    await expect(page.getByText('The current password is incorrect.')).toBeVisible();
    await expect(page.getByLabel('New password', { exact: true })).toHaveValue('');
    await page.getByLabel('Current password', { exact: true }).fill(account.password);
    await page.getByLabel('New password', { exact: true }).fill(changed);
    await page.getByLabel('Confirm new password', { exact: true }).fill(changed);
    await page.getByRole('button', { name: 'Update password' }).click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByText('Password changed. Please sign in again.')).toBeVisible();
    await expect(page.getByLabel('Password', { exact: true })).toHaveValue('');
    expect((await page.request.get('/api/v1/auth/me')).status()).toBe(401);
    expect((await second.request.get('/api/v1/account/profile')).status()).toBe(401);
    expect(await db.session.count({ where: { userId: account.user.id, revokedAt: { not: null } } })).toBe(2);
    await page.screenshot({ path: info.outputPath('password-changed.png'), fullPage: true, animations: 'disabled' });
    await signIn(page, account.user.email, account.password);
    await expect(page.getByText('Invalid email or password.')).toBeVisible();
    await signIn(page, account.user.email, changed);
    await expect(page).toHaveURL(/\/queues$/);
    await page.goto('/account/profile');
    await trigger.click();
    await homeLink.click();
    await expect(page).toHaveURL(/\/queues$/);
    await page.goto('/account/profile');
    await page.getByRole('link', { name: /Nai Cha Restaurant Queue/ }).click();
    await expect(page).toHaveURL(/\/queues$/);
  } finally {
    await other.close();
  }
});

test('S3-ACC-TEST-08 a provisioned Manager lands on Accounts, keeps own profile access and gets no queue access', async ({ page, quiesce }) => {
  const account = await actor('MANAGER');
  await signIn(page, account.user.email, account.password);
  await expect(page).toHaveURL(/\/manager\/users$/);
  await page.goto('/account/profile');
  await expect(page.getByText(account.user.email, { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /^Account:/ }).click();
  await expect(page.getByRole('link', { name: 'My Profile' })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('link', { name: 'Home', exact: true })).toHaveAttribute('href', '/manager/users');
  await expect(page.getByRole('link', { name: /Nai Cha Restaurant Queue/ })).toHaveAttribute('href', '/manager/users');
  expect((await page.request.get('/api/v1/queues')).status()).toBe(403);
  expect((await page.request.get('/api/v1/operator/dashboard')).status()).toBe(403);
  await page.goto('/operator/desk');
  await expect(page.getByRole('heading', { name: 'Access denied' })).toBeVisible();
});
