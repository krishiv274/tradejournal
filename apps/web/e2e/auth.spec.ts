import { expect, test } from '@playwright/test';
import { PASSWORD, uniqueEmail } from './helpers';

test('signed-out visitors are sent to login', async ({ page }) => {
  await page.goto('/settings/accounts');
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
});

test('wrong password shows an inline error', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email').fill(uniqueEmail('nobody'));
  await page.getByLabel('Password').fill('not-a-real-password');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByTestId('form-error')).toContainText('Incorrect email or password');
});

test('forgot password confirms without revealing whether the email exists', async ({ page }) => {
  await page.goto('/forgot-password');
  await page.getByLabel('Email').fill(uniqueEmail('forgot'));
  await page.getByRole('button', { name: 'Send reset link' }).click();
  await expect(page.getByTestId('reset-sent')).toContainText('Check your email');
});

/**
 * Phase 1 happy path: sign up → create an account → change preferences →
 * archive → log out → log back in.
 */
test('sign up, manage accounts and settings, log out and back in', async ({ page }) => {
  const email = uniqueEmail('journey');

  // Sign up lands in account setup with the create dialog open.
  await page.goto('/signup');
  await page.getByLabel('Name').fill('Asha Rao');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page).toHaveURL(/\/settings\/accounts\?new=1$/);

  const form = page.getByTestId('account-form');
  await form.getByLabel('Account name', { exact: true }).fill('Zerodha F&O');
  await form.getByLabel('Broker', { exact: true }).fill('Zerodha');
  await form.getByText('Prop firm').click();
  await form.getByLabel('Currency', { exact: true }).selectOption('INR');
  await form.getByLabel('Time zone', { exact: true }).selectOption('Asia/Kolkata');
  await form.getByLabel('Starting balance', { exact: true }).fill('500000');
  await form.getByRole('button', { name: 'Create account' }).click();

  const card = page.getByTestId('account-card').filter({ hasText: 'Zerodha F&O' });
  await expect(card).toBeVisible();
  await expect(card).toContainText('Prop');
  await expect(card).toContainText('₹5,00,000.00');
  await expect(page).toHaveURL(/\/settings\/accounts$/);

  // Preferences save instantly.
  await page.getByRole('link', { name: 'Preferences' }).click();
  await page.getByLabel('Reporting currency').selectOption('INR');
  await expect(page.getByTestId('toast').filter({ hasText: 'Currency saved' })).toBeVisible();
  await page.getByText('Weighted average').click();
  await expect(page.getByTestId('toast').filter({ hasText: 'P&L method saved' })).toBeVisible();

  // Archive hides it from the active list; "Show archived" brings it back.
  await page.getByRole('link', { name: 'Accounts' }).click();
  await page.getByRole('button', { name: 'Actions for Zerodha F&O' }).click();
  await page.getByRole('menuitem', { name: 'Archive' }).click();
  await expect(page.getByTestId('account-card')).toHaveCount(0);
  await page.getByText('Show archived').click();
  await expect(card).toHaveAttribute('data-archived', 'true');

  // Log out, then back in; settings survived.
  await page.getByTestId('user-menu').click();
  await page.getByRole('menuitem', { name: 'Log out' }).click();
  await expect(page).toHaveURL(/\/login$/);

  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Asha');

  await page.goto('/settings/preferences');
  await expect(page.getByLabel('Reporting currency')).toHaveValue('INR');
  await expect(page.getByRole('radio', { name: /Weighted average/ })).toBeChecked();
});
