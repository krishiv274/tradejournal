import type { FastifyInstance } from 'fastify';
import type { AppServices } from '../app.js';
import { HttpError, toWebHeaders } from '../http.js';
import { accountRoutes } from './accounts.js';
import { connectionRoutes } from './connections.js';
import { dashboardRoutes } from './dashboard.js';
import { executionRoutes } from './executions.js';
import { importRoutes } from './imports.js';
import { meRoutes } from './me.js';
import { tradeRoutes } from './trades.js';

declare module 'fastify' {
  interface FastifyRequest {
    /** Authenticated user id. Set by the session guard on every protected route. */
    userId: string;
  }
}

const UNSAFE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export type ProtectedDeps = AppServices;

/**
 * Every route registered here requires a valid session and receives
 * `request.userId`. All queries below must filter by it (user isolation).
 */
export async function protectedRoutes(app: FastifyInstance, deps: ProtectedDeps) {
  app.decorateRequest('userId', '');

  app.addHook('preHandler', async (request) => {
    // Defense in depth on top of SameSite=Lax cookies: reject cross-site writes.
    const origin = request.headers.origin;
    if (UNSAFE_METHODS.has(request.method) && origin && !deps.trustedOrigins.includes(origin)) {
      throw new HttpError(403, 'Origin not allowed');
    }
    const session = await deps.auth.api.getSession({ headers: toWebHeaders(request.headers) });
    if (!session) throw new HttpError(401, 'Unauthorized');
    request.userId = session.user.id;
  });

  await app.register(meRoutes, { prisma: deps.prisma });
  await app.register(accountRoutes, { prisma: deps.prisma });
  await app.register(tradeRoutes, { prisma: deps.prisma });
  await app.register(dashboardRoutes, { prisma: deps.prisma });
  await app.register(executionRoutes, { prisma: deps.prisma });
  await app.register(importRoutes, {
    prisma: deps.prisma,
    queue: deps.queue,
    maxBytes: deps.maxImportBytes,
  });
  await app.register(connectionRoutes, deps);
}
