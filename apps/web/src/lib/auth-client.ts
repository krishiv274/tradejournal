'use client';

import { createAuthClient } from 'better-auth/react';

/** Better Auth browser client; talks to `/api/auth/*` on the current origin. */
export const authClient = createAuthClient({ basePath: '/api/auth' });

/** Better Auth returns `{ error: { message } }` instead of throwing. */
export function authErrorMessage(error: { message?: string | undefined } | null | undefined) {
  return error?.message || 'Something went wrong. Please try again.';
}
