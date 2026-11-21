import { expect, type Page } from '@playwright/test';

/** Must match playwright.config.ts (WEB_PORT). Better Auth checks the Origin header. */
export const ORIGIN = 'http://localhost:3100';
export const PASSWORD = 'e2e-password-123';

export function uniqueEmail(label: string): string {
  return `${label}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}@e2e.test`;
}

/** Fast path for tests that only need *a* signed-in user: sign up over the API. */
export async function signUpViaApi(page: Page, label = 'shell'): Promise<string> {
  const email = uniqueEmail(label);
  const res = await page.request.post('/api/auth/sign-up/email', {
    data: { name: 'E2E Trader', email, password: PASSWORD },
    headers: { origin: ORIGIN },
  });
  expect(res.ok(), await res.text()).toBe(true);
  return email;
}
