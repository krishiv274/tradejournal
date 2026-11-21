/**
 * Sentry-ready error hook. Phase 0 ships the seam only: when SENTRY_DSN is set,
 * a reporter (e.g. @sentry/node's captureException) can be plugged in here
 * without touching route code. With no reporter, errors are only logged.
 */
export type ErrorReporter = (error: unknown, context: Record<string, unknown>) => void;

export function reportError(
  reporter: ErrorReporter | undefined,
  error: unknown,
  context: Record<string, unknown>,
): void {
  if (!reporter) return;
  try {
    reporter(error, context);
  } catch {
    // A broken reporter must never take down request handling.
  }
}
