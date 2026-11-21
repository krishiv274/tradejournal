import type { PrismaClient } from '@tradejournal/db';
import type { ApiEnv } from '@tradejournal/shared';
import type { AppServices } from './app.js';
import { createAuth, enabledOAuthProviders, type OAuthCredentials } from './auth.js';
import type { Mailer } from './mailer.js';

function credentials(id?: string, secret?: string): OAuthCredentials | undefined {
  return id && secret ? { clientId: id, clientSecret: secret } : undefined;
}

/** Origins allowed to make credentialed writes: the public app URL plus CORS_ORIGIN entries. */
export function trustedOriginsFor(env: Pick<ApiEnv, 'APP_URL' | 'CORS_ORIGIN'>): string[] {
  const list = [env.APP_URL, ...env.CORS_ORIGIN.split(',')]
    .map((o) => o.trim().replace(/\/$/, ''))
    .filter(Boolean);
  return [...new Set(list)];
}

export function createServices(
  env: ApiEnv,
  deps: { prisma: PrismaClient; mailer: Mailer },
): AppServices {
  const oauth = {
    github: credentials(env.GITHUB_CLIENT_ID, env.GITHUB_CLIENT_SECRET),
    google: credentials(env.GOOGLE_CLIENT_ID, env.GOOGLE_CLIENT_SECRET),
  };
  const trustedOrigins = trustedOriginsFor(env);
  const appUrl = env.APP_URL.replace(/\/$/, '');
  const auth = createAuth({
    prisma: deps.prisma,
    secret: env.BETTER_AUTH_SECRET,
    appUrl,
    trustedOrigins,
    mailer: deps.mailer,
    rateLimit: env.NODE_ENV === 'production',
    ...oauth,
  });
  return {
    prisma: deps.prisma,
    auth,
    appUrl,
    trustedOrigins,
    oauthProviders: enabledOAuthProviders(oauth),
  };
}
