import type { PrismaClient } from '@tradejournal/db';
import { betterAuth } from 'better-auth';
import { prismaAdapter } from 'better-auth/adapters/prisma';
import type { Mailer } from './mailer.js';

export interface OAuthCredentials {
  clientId: string;
  clientSecret: string;
}

export interface AuthOptions {
  prisma: PrismaClient;
  secret: string;
  /** Public web origin; the auth API is reachable at `${appUrl}/api/auth` via the web proxy. */
  appUrl: string;
  trustedOrigins: string[];
  mailer: Mailer;
  github?: OAuthCredentials | undefined;
  google?: OAuthCredentials | undefined;
  rateLimit: boolean;
}

export const AUTH_BASE_PATH = '/api/auth';
const DAY = 60 * 60 * 24;

export function createAuth(opts: AuthOptions) {
  const socialProviders = {
    ...(opts.github ? { github: opts.github } : {}),
    ...(opts.google ? { google: opts.google } : {}),
  };

  return betterAuth({
    appName: 'TradeJournal',
    baseURL: opts.appUrl,
    basePath: AUTH_BASE_PATH,
    secret: opts.secret,
    trustedOrigins: opts.trustedOrigins,
    database: prismaAdapter(opts.prisma, { provider: 'postgresql' }),
    // Better Auth's "account" is an OAuth/credential link; ours is a trading account (ADR-012).
    account: { modelName: 'authAccount' },
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      maxPasswordLength: 128,
      autoSignIn: true,
      resetPasswordTokenExpiresIn: 60 * 60,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, url }) => {
        await opts.mailer.send({
          to: user.email,
          subject: 'Reset your TradeJournal password',
          text:
            `Hi ${user.name},\n\nUse this link to choose a new password (valid for 1 hour):\n` +
            `${url}\n\nIf you didn't ask for this, you can ignore this email.`,
        });
      },
    },
    socialProviders,
    session: { expiresIn: 30 * DAY, updateAge: DAY },
    rateLimit: { enabled: opts.rateLimit },
    telemetry: { enabled: false },
  });
}

export type Auth = ReturnType<typeof createAuth>;

/** Provider ids the UI should offer, e.g. ["github"]. */
export function enabledOAuthProviders(opts: Pick<AuthOptions, 'github' | 'google'>): string[] {
  return [opts.github && 'github', opts.google && 'google'].filter((p): p is string => !!p);
}
