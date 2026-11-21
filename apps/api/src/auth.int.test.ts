import { meSchema } from '@tradejournal/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  APP_URL,
  PASSWORD,
  as,
  cookieFrom,
  createHarness,
  signUp,
  uniqueEmail,
  type Harness,
} from '../test/harness.js';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(async () => {
  await h.close();
});

function signIn(email: string, password: string) {
  return h.app.inject({
    method: 'POST',
    url: '/api/auth/sign-in/email',
    headers: { origin: APP_URL },
    payload: { email, password },
  });
}

describe('email + password auth', () => {
  it('sign-up creates a user with default preferences and a session', async () => {
    const user = await signUp(h.app, 'signup');
    expect(user.cookie).toMatch(/session_token=/);

    const res = await as(h.app, user).get('/api/me');
    expect(res.statusCode).toBe(200);
    const me = meSchema.parse(res.json());
    expect(me).toMatchObject({
      email: user.email,
      timezone: 'UTC',
      currency: 'USD',
      defaultPnlMethod: 'FIFO',
      theme: 'DARK',
    });
  });

  it('stores a hash, never the plaintext password', async () => {
    const user = await signUp(h.app, 'hash');
    const link = await h.prisma.authAccount.findFirstOrThrow({
      where: { userId: user.id, providerId: 'credential' },
    });
    expect(link.password).toBeTruthy();
    expect(link.password).not.toContain(PASSWORD);
  });

  it('rejects a duplicate email', async () => {
    const user = await signUp(h.app, 'dup');
    const res = await h.app.inject({
      method: 'POST',
      url: '/api/auth/sign-up/email',
      headers: { origin: APP_URL },
      payload: { name: 'Again', email: user.email, password: PASSWORD },
    });
    expect(res.statusCode).toBeGreaterThanOrEqual(400);
    expect(await h.prisma.user.count({ where: { email: user.email } })).toBe(1);
  });

  it('login fails with a wrong password and succeeds with the right one', async () => {
    const user = await signUp(h.app, 'login');
    expect((await signIn(user.email, 'not-the-password')).statusCode).toBe(401);

    const ok = await signIn(user.email, PASSWORD);
    expect(ok.statusCode).toBe(200);
    const res = await as(h.app, { ...user, cookie: cookieFrom(ok) }).get('/api/me');
    expect(res.statusCode).toBe(200);
  });

  it('logout revokes the session', async () => {
    const user = await signUp(h.app, 'logout');
    const out = await as(h.app, user).post('/api/auth/sign-out', {});
    expect(out.statusCode).toBe(200);
    expect((await as(h.app, user).get('/api/me')).statusCode).toBe(401);
  });

  it('protected routes return 401 without a session', async () => {
    for (const url of ['/api/me', '/api/accounts', '/api/trades/summary']) {
      const res = await h.app.inject({ method: 'GET', url });
      expect(res.statusCode, url).toBe(401);
    }
  });
});

describe('password reset', () => {
  it('emails a link, sets a new password and revokes old sessions', async () => {
    const user = await signUp(h.app, 'reset');
    h.mailer.outbox.length = 0;

    const req = await h.app.inject({
      method: 'POST',
      url: '/api/auth/request-password-reset',
      headers: { origin: APP_URL },
      payload: { email: user.email, redirectTo: `${APP_URL}/reset-password` },
    });
    expect(req.statusCode).toBe(200);
    expect(h.mailer.outbox).toHaveLength(1);
    const mail = h.mailer.outbox[0]!;
    expect(mail.to).toBe(user.email);

    // The emailed link points at the public web origin and redirects back with a token.
    const link = mail.text.match(/https?:\/\/\S+/)?.[0];
    expect(link?.startsWith(`${APP_URL}/api/auth/reset-password/`)).toBe(true);
    const follow = await h.app.inject({
      method: 'GET',
      url: new URL(link!).pathname + new URL(link!).search,
    });
    expect(follow.statusCode).toBe(302);
    const redirect = new URL(String(follow.headers.location));
    expect(redirect.pathname).toBe('/reset-password');
    const token = redirect.searchParams.get('token');
    expect(token).toBeTruthy();

    const reset = await h.app.inject({
      method: 'POST',
      url: '/api/auth/reset-password',
      headers: { origin: APP_URL },
      payload: { token, newPassword: 'a-brand-new-password' },
    });
    expect(reset.statusCode).toBe(200);

    expect((await signIn(user.email, PASSWORD)).statusCode).toBe(401);
    expect((await signIn(user.email, 'a-brand-new-password')).statusCode).toBe(200);
    expect((await as(h.app, user).get('/api/me')).statusCode).toBe(401);
  });

  it('does not reveal whether an email is registered', async () => {
    h.mailer.outbox.length = 0;
    const res = await h.app.inject({
      method: 'POST',
      url: '/api/auth/request-password-reset',
      headers: { origin: APP_URL },
      payload: { email: uniqueEmail('ghost'), redirectTo: `${APP_URL}/reset-password` },
    });
    expect(res.statusCode).toBe(200);
    expect(h.mailer.outbox).toHaveLength(0);
  });

  it('rejects an invalid token', async () => {
    const res = await h.app.inject({
      method: 'POST',
      url: '/api/auth/reset-password',
      headers: { origin: APP_URL },
      payload: { token: 'bogus', newPassword: 'whatever-password' },
    });
    expect(res.statusCode).toBe(400);
  });
});

describe('OAuth', () => {
  it('lists only configured providers', async () => {
    const res = await h.app.inject({ method: 'GET', url: '/api/auth/providers' });
    expect(res.json()).toEqual({ providers: ['github'] });
  });

  it('starts the GitHub flow with a callback on the public web origin', async () => {
    const res = await h.app.inject({
      method: 'POST',
      url: '/api/auth/sign-in/social',
      headers: { origin: APP_URL },
      payload: { provider: 'github', callbackURL: '/dashboard' },
    });
    expect(res.statusCode).toBe(200);
    const url = new URL(res.json<{ url: string }>().url);
    expect(url.origin + url.pathname).toBe('https://github.com/login/oauth/authorize');
    expect(url.searchParams.get('client_id')).toBe('test-github-id');
    expect(url.searchParams.get('redirect_uri')).toBe(`${APP_URL}/api/auth/callback/github`);
  });

  it('refuses an unconfigured provider', async () => {
    const res = await h.app.inject({
      method: 'POST',
      url: '/api/auth/sign-in/social',
      headers: { origin: APP_URL },
      payload: { provider: 'google', callbackURL: '/dashboard' },
    });
    expect(res.statusCode).toBeGreaterThanOrEqual(400);
  });
});
