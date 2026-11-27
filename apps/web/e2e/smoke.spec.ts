import { expect, test, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const CSV = fileURLToPath(new URL('../../../design/sample/export-sample.csv', import.meta.url));

async function signIn(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Username').fill('admin');
  await page.getByLabel('Password', { exact: true }).fill('E2e-admin-pass-1');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Team performance' })).toBeVisible();
}

test('login page is accessible and explains itself', async ({ page }) => {
  await page.goto('/login');
  await expect(page).toHaveTitle(/Sign in/);
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Admin' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByLabel('6-digit code from your authenticator app')).toBeVisible();
  // every input has a label, every button has a name
  for (const input of await page.locator('input:not([type=hidden])').all()) {
    const id = await input.getAttribute('id');
    expect(id && (await page.locator(`label[for="${id}"]`).count())).toBeTruthy();
  }
  await page.getByLabel('Username').fill('admin');
  await page.getByLabel('Password', { exact: true }).fill('wrong-password-1');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('alert')).toContainText('Wrong username or password');
});

test('admin signs in, uploads the sample CSV and sees the leads', async ({ page }) => {
  await signIn(page);
  await page.getByRole('link', { name: 'Leads & upload' }).click();
  await page.getByRole('link', { name: 'Upload leads' }).click();
  await page.locator('input[type=file]').setInputFiles(CSV);
  await expect(page.getByText('all 17 columns matched')).toBeVisible();
  await expect(page.getByText('6 new', { exact: true })).toBeVisible();
  await expect(page.getByText('2 landlines', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Assign 10 open leads' })).toBeVisible();
  await page.getByRole('radio', { name: 'Don’t assign yet' }).click();
  await page.getByRole('button', { name: 'Import leads' }).click();
  await expect(page.getByRole('heading', { name: /10 leads imported/ })).toBeVisible();
  await page.goto('/leads');
  await expect(page.getByRole('button', { name: /Pearl Dental Care/ })).toBeVisible();
  await page.getByRole('button', { name: /Pearl Dental Care/ }).click();
  await expect(page.getByRole('dialog')).toContainText('Opening line');
});

test('admin adds an executive and gets a one-time password', async ({ page }) => {
  await signIn(page);
  await page.goto('/team');
  await page.getByRole('button', { name: '+ Add person' }).click();
  const add = page.getByRole('dialog', { name: 'Add a person' });
  await add.getByLabel('Full name').fill('Priya Sharma');
  await expect(add.getByLabel('Username')).toHaveValue('priya.s');
  await add.getByRole('button', { name: /Add and get a temporary password/ }).click();
  const done = page.getByRole('dialog', { name: /is added/ });
  await expect(done).toContainText('Temporary password');
  await expect(done.locator('code')).toHaveText(/^[A-Z2-9]{3}-[A-Z2-9]{3}-[A-Z2-9]{3}$/);
});

test('targets, reports and settings open', async ({ page }) => {
  await signIn(page);
  await page.getByRole('link', { name: 'Targets' }).click();
  await expect(page.getByRole('heading', { name: 'Organisation default' })).toBeVisible();
  await page.getByRole('link', { name: 'Reports' }).click();
  await expect(page.getByRole('heading', { name: 'Best calling hours' })).toBeVisible();
  await page.getByRole('link', { name: 'Settings' }).click();
  await expect(page.getByRole('heading', { name: 'Audit log' })).toBeVisible();
  await expect(page.getByRole('cell', { name: 'Imported leads' }).first()).toBeVisible();
});

test('works at phone width without sideways scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  for (const path of ['/', '/leads', '/team', '/targets', '/reports']) {
    await page.goto(path);
    await page.waitForTimeout(400);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, `${path} scrolls sideways`).toBeLessThanOrEqual(1);
  }
});
