import { expect, test, type Page } from '@playwright/test';
import { ORIGIN, signUpViaApi } from './helpers';

/** A USD account with three closed trades: AAPL +100, MSFT short −50, AAPL +200 (net +250). */
async function seedTrades(page: Page) {
  const res = await page.request.post('/api/accounts', {
    data: { name: 'Main', currency: 'USD', timezone: 'UTC', initialBalance: '10000' },
    headers: { origin: ORIGIN },
  });
  expect(res.ok()).toBe(true);
  const { id } = (await res.json()) as { id: string };
  const trades = [
    { symbol: 'AAPL', side: 'LONG', entryPrice: '100', exitPrice: '110', day: '02' },
    { symbol: 'MSFT', side: 'SHORT', entryPrice: '200', exitPrice: '205', day: '03' },
    { symbol: 'AAPL', side: 'LONG', entryPrice: '100', exitPrice: '120', day: '04' },
  ];
  for (const t of trades) {
    const r = await page.request.post(`/api/accounts/${id}/trades/manual`, {
      headers: { origin: ORIGIN },
      data: {
        symbol: t.symbol,
        side: t.side,
        quantity: '10',
        entryPrice: t.entryPrice,
        exitPrice: t.exitPrice,
        entryAt: `2026-11-${t.day}T14:30:00Z`,
        exitAt: `2026-11-${t.day}T15:00:00Z`,
      },
    });
    expect(r.ok(), await r.text()).toBe(true);
  }
}

test.describe('dashboard', () => {
  test.beforeEach(async ({ page }) => {
    await signUpViaApi(page, 'dash');
    await seedTrades(page);
  });

  test('filters change the KPIs and persist in the URL', async ({ page }) => {
    await page.goto('/dashboard');
    const net = page.getByTestId('kpi-netPnl');
    await expect(net).toHaveText('+$250.00');
    await expect(page.getByTestId('kpi-winRate')).toHaveText('66.7%');
    await expect(page.getByTestId('widget-calendar')).toContainText('November 2026');

    // Symbol filter → only the MSFT short.
    await page.getByTestId('filter-symbols').click();
    await page.getByRole('menuitemcheckbox', { name: 'MSFT' }).click();
    await page.keyboard.press('Escape');
    await expect(net).toHaveText('-$50.00');
    await expect(page).toHaveURL(/symbols=MSFT/);

    // Swap for a result filter: winners only.
    await page.getByTestId('filter-clear').click();
    await expect(net).toHaveText('+$250.00');
    await page.getByTestId('filter-results').click();
    await page.getByRole('menuitemcheckbox', { name: 'Winners' }).click();
    await page.keyboard.press('Escape');
    await expect(net).toHaveText('+$300.00');
    await expect(page.getByTestId('kpi-winRate')).toHaveText('100.0%');

    // Filters survive a reload (they live in the URL).
    await page.reload();
    await expect(net).toHaveText('+$300.00');
  });

  test('privacy mode masks money, keeps ratios and persists', async ({ page }) => {
    await page.goto('/dashboard?results=win');
    const net = page.getByTestId('kpi-netPnl');
    await expect(net).toHaveText('+$300.00');
    await page.getByTestId('privacy-toggle').click();
    await expect(net).toHaveText('•••••');
    await expect(page.getByTestId('kpi-netPnl-detail')).not.toContainText('$');
    await expect(page.getByTestId('widget-calendar')).not.toContainText('$');
    await expect(page.getByTestId('recent-trades')).not.toContainText('$');
    await expect(page.getByTestId('kpi-winRate')).toHaveText('100.0%');
    await page.reload();
    await expect(net).toHaveText('•••••');
    await page.getByTestId('privacy-toggle').click();
    await expect(net).toHaveText('+$300.00');
  });

  test('units toggle shows results in points', async ({ page }) => {
    await page.goto('/dashboard');
    await page.getByRole('radio', { name: 'Points' }).click();
    // AAPL +10 + MSFT −5 + AAPL +20 points.
    await expect(page.getByTestId('kpi-netPnl')).toHaveText('+25.00 pts');
    await expect(page).toHaveURL(/unit=points/);
  });

  test('customised layout and KPIs persist, templates switch', async ({ page }) => {
    await page.goto('/dashboard');
    await expect(page.getByTestId('widget-edge-score')).toBeVisible();

    await page.getByTestId('customize').click();
    await page.getByRole('button', { name: 'Remove Edge Score' }).click();
    await expect(page.getByTestId('widget-edge-score')).toHaveCount(0);
    // Move the first widget one place later.
    const first = page.getByTestId('widget-grid').locator('[data-widget-id]').first();
    const firstId = await first.getAttribute('data-widget-id');
    await page.getByRole('button', { name: 'Move Cumulative P&L later' }).click();
    await expect(
      page.getByTestId('widget-grid').locator('[data-widget-id]').nth(1),
    ).toHaveAttribute('data-widget-id', firstId!);

    // Swap a KPI: drop profit factor, add total trades.
    await page.getByTestId('pick-kpis').click();
    const dialog = page.getByRole('dialog', { name: 'KPI widgets' });
    await dialog.getByRole('checkbox', { name: 'Profit factor' }).click();
    await dialog.getByRole('checkbox', { name: 'Total trades' }).click();
    await dialog.getByRole('button', { name: 'Done' }).click();
    await page.getByTestId('save-layout').click();
    await expect(page.getByTestId('toast').filter({ hasText: 'Layout saved' })).toBeVisible();

    await page.reload();
    await expect(page.getByTestId('kpi-totalTrades')).toHaveText('3');
    await expect(page.getByTestId('kpi-profitFactor')).toHaveCount(0);
    await expect(page.getByTestId('widget-edge-score')).toHaveCount(0);

    // A second template starts from the default layout and becomes selectable.
    await page.getByRole('button', { name: 'Template actions' }).click();
    await page.getByRole('menuitem', { name: 'New template' }).click();
    await page.getByTestId('template-name').fill('Swing');
    await page.getByTestId('template-name-save').click();
    await expect(page.getByTestId('template-select')).toHaveValue(/.+/);
    await expect(page.getByTestId('widget-edge-score')).toBeVisible();
    await page.getByTestId('template-select').selectOption({ label: 'Default (default)' });
    await expect(page.getByTestId('widget-edge-score')).toHaveCount(0);
  });
});
