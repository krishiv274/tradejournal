import { expect, test } from '@playwright/test';
import { signUpViaApi } from './helpers';

test.describe('app shell (signed in)', () => {
  test.beforeEach(async ({ page }) => {
    await signUpViaApi(page);
  });

  test('root redirects to the dashboard and renders the shell', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('E2E');
    await expect(page.getByTestId('topbar')).toBeVisible();
    await expect(page.getByTestId('coming-soon')).toContainText('Phase 4');
    await expect(page).toHaveTitle(/Dashboard · TradeJournal/);
  });

  test('defaults to the OLED dark theme; toggle persists across reloads', async ({ page }) => {
    await page.goto('/dashboard');
    await expect(page.locator('html')).toHaveClass(/dark/);
    const toggle = page.getByTestId('theme-toggle');
    await expect(toggle).toHaveAttribute('data-theme-choice', 'dark');

    const saved = page.waitForResponse(
      (r) => r.url().endsWith('/api/me') && r.request().method() === 'PATCH',
    );
    await toggle.click(); // dark -> light
    await saved;
    await expect(page.locator('html')).not.toHaveClass(/dark/);

    await page.reload();
    await expect(page.locator('html')).not.toHaveClass(/dark/);
    await expect(page.getByTestId('theme-toggle')).toHaveAttribute('data-theme-choice', 'light');
  });

  test('unknown sections return 404', async ({ page }) => {
    const res = await page.goto('/does-not-exist');
    expect(res?.status()).toBe(404);
    await expect(page.getByText('Page not found')).toBeVisible();
  });

  test('placeholder sections name their phase', async ({ page }) => {
    await page.goto('/reports');
    await expect(page.getByTestId('coming-soon')).toContainText('Coming in Phase 7');
  });
});

test.describe('desktop navigation', () => {
  test.skip(({ isMobile }) => isMobile, 'desktop sidebar only');
  test.beforeEach(async ({ page }) => {
    await signUpViaApi(page);
  });

  test('sidebar links navigate and mark the active page', async ({ page }) => {
    await page.goto('/dashboard');
    const sidebar = page.getByTestId('sidebar');
    await sidebar.getByRole('link', { name: 'Reports' }).click();
    await expect(page).toHaveURL(/\/reports$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Reports' })).toBeVisible();
    await expect(sidebar.getByRole('link', { name: 'Reports' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  test('sidebar collapse persists across reloads', async ({ page }) => {
    await page.goto('/dashboard');
    const sidebar = page.getByTestId('sidebar');
    await expect(sidebar).toHaveAttribute('data-collapsed', 'false');
    await page.getByTestId('sidebar-toggle').click();
    await expect(sidebar).toHaveAttribute('data-collapsed', 'true');
    await page.reload();
    await expect(page.getByTestId('sidebar')).toHaveAttribute('data-collapsed', 'true');
  });
});

test.describe('mobile navigation', () => {
  test.skip(({ isMobile }) => !isMobile, 'mobile drawer only');
  test.beforeEach(async ({ page }) => {
    await signUpViaApi(page);
  });

  test('drawer opens, navigates and closes', async ({ page }) => {
    await page.goto('/dashboard');
    await expect(page.getByTestId('sidebar')).toBeHidden();
    await page.getByRole('button', { name: 'Open navigation' }).click();
    const drawer = page.getByTestId('mobile-drawer');
    await drawer.getByRole('link', { name: 'Trades' }).click();
    await expect(page).toHaveURL(/\/trades$/);
    await expect(drawer).toBeHidden();
  });
});
