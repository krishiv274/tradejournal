import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { ORIGIN, signUpViaApi } from './helpers';

const fixture = (name: string) =>
  fileURLToPath(new URL(`../../../packages/core/src/import/__fixtures__/${name}`, import.meta.url));

async function createAccount(page: Page, body: object) {
  const res = await page.request.post('/api/accounts', { data: body, headers: { origin: ORIGIN } });
  expect(res.ok()).toBe(true);
}

test.describe('import', () => {
  test.beforeEach(async ({ page }) => {
    await signUpViaApi(page, 'importer');
  });

  test('detects a broker file, previews problems, imports once and dedupes the second time', async ({
    page,
  }) => {
    await createAccount(page, { name: 'Zerodha', currency: 'INR', timezone: 'Asia/Kolkata' });
    await page.goto('/import');
    await expect(page.getByRole('heading', { level: 1, name: 'Import' })).toBeVisible();

    await page.getByTestId('file-input').setInputFiles(fixture('zerodha.csv'));
    await expect(page.getByTestId('detection')).toContainText('Recognised: Zerodha');
    await expect(page.getByTestId('preview-table').locator('tbody tr')).toHaveCount(6);
    await expect(page.getByTestId('row-errors')).toContainText('line 7');
    await expect(page.getByTestId('row-errors')).toContainText('invalid quantity "abc"');

    await page.getByTestId('start-import').click();
    const result = page.getByTestId('import-result');
    await expect(result).toHaveAttribute('data-status', 'SUCCEEDED');
    await expect(page.getByTestId('stat-Imported')).toHaveText('6');
    await expect(page.getByTestId('stat-Problems')).toHaveText('1');

    // Same file again: nothing new.
    await page.getByRole('button', { name: 'Import another file' }).click();
    await page.getByTestId('file-input').setInputFiles(fixture('zerodha.csv'));
    await page.getByTestId('start-import').click();
    await expect(page.getByTestId('stat-Imported')).toHaveText('0');
    await expect(page.getByTestId('stat-Already there')).toHaveText('6');

    // Both runs are in the history; the executions tab lists the fills.
    await page.getByRole('link', { name: 'History' }).click();
    await expect(page.getByTestId('import-history').locator('tbody tr')).toHaveCount(2);
    await page.getByRole('link', { name: 'Executions' }).click();
    await expect(page.getByTestId('executions-table').locator('tbody tr')).toHaveCount(6);
  });

  test('Groww order history: recognised, priced from Value, dashboard shows gross and net', async ({
    page,
  }) => {
    await createAccount(page, { name: 'Groww', currency: 'INR', timezone: 'Asia/Kolkata' });
    await page.goto('/import');
    await page.getByTestId('file-input').setInputFiles(fixture('groww.csv'));
    await expect(page.getByTestId('detection')).toContainText('Recognised: Groww');
    // ASHOKA: Value 22800 for 200 shares → ₹114 a share, not ₹22,800.
    await expect(page.getByTestId('preview-table')).toContainText('114');
    await page.getByTestId('start-import').click();
    await expect(page.getByTestId('stat-Imported')).toHaveText('7');
    await expect(page.getByTestId('stat-Skipped')).toHaveText('1');

    await page.goto('/dashboard');
    await expect(page.getByTestId('stat-detail').first()).toContainText('Gross +₹6,388.58');
  });

  test('warns when an order total is mapped as the price', async ({ page }) => {
    await createAccount(page, { name: 'Generic', currency: 'INR', timezone: 'Asia/Kolkata' });
    await page.goto('/import');
    await page.getByTestId('importer-select').selectOption('generic');
    await page.getByTestId('file-input').setInputFiles(fixture('groww.csv'));
    const form = page.getByTestId('mapping-form');
    // Suggested as a total, not a price.
    await expect(form.getByLabel('Total value (qty × price)')).toHaveValue('Value');
    await form.getByLabel('Price (per unit)').selectOption('Value');
    await expect(page.getByTestId('total-as-price')).toBeVisible();
    await page.getByTestId('total-as-price').getByRole('button', { name: 'Total value' }).click();
    await expect(page.getByTestId('total-as-price')).toBeHidden();
    await expect(form.getByLabel('Price (per unit)')).toHaveValue('');
  });

  test('maps columns for an unknown format', async ({ page }) => {
    await createAccount(page, { name: 'Crypto', currency: 'USD', timezone: 'UTC' });
    await page.goto('/import');
    await page.getByTestId('file-input').setInputFiles(fixture('generic.csv'));
    await expect(page.getByTestId('detection')).toContainText('Map your columns');
    const form = page.getByTestId('mapping-form');
    // Pre-filled from the headers; the user can still change any of them.
    await expect(form.getByLabel('Symbol *')).toHaveValue('Pair');
    await expect(form.getByLabel('Quantity *')).toHaveValue('Executed');
    await form.getByLabel('Fill / trade id').selectOption('Trade ID');
    await form.getByRole('button', { name: 'Preview with this mapping' }).click();
    await expect(page.getByTestId('preview-table').locator('tbody tr')).toHaveCount(5);
    await page.getByTestId('start-import').click();
    await expect(page.getByTestId('stat-Imported')).toHaveText('5');
  });

  test('adds a trade by hand and edits a fill', async ({ page }) => {
    await createAccount(page, { name: 'Manual', currency: 'USD', timezone: 'America/New_York' });
    await page.goto('/import?tab=manual');
    const form = page.getByTestId('manual-form');
    await form.getByLabel('Symbol').fill('aapl');
    await form.getByLabel('Quantity').fill('100');
    await form.getByLabel('Entry price').fill('187.40');
    await form.getByLabel(/Entry time/).fill('2026-11-20T09:35:00');
    await form.getByLabel('Exit price').fill('189.10');
    await form.getByLabel(/Exit time/).fill('2026-11-20T10:05:00');
    await form.getByLabel('Total fees').fill('2');
    await form.getByRole('button', { name: 'Add trade' }).click();
    await expect(page.getByTestId('toast').filter({ hasText: 'AAPL trade added' })).toBeVisible();

    await page.getByRole('link', { name: 'Executions' }).click();
    const rows = page.getByTestId('executions-table').locator('tbody tr');
    await expect(rows).toHaveCount(2);
    // Times show in the account's zone (New York), as entered.
    await expect(rows.first()).toContainText('10:05:00');

    await page.getByRole('button', { name: 'Edit AAPL fill' }).first().click();
    const dialog = page.getByTestId('execution-form');
    await dialog.getByLabel('Price').fill('190.00');
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByTestId('toast').filter({ hasText: 'Fill updated' })).toBeVisible();
    await expect(rows.first()).toContainText('190');
  });
});
