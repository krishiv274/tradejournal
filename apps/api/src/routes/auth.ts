import type { FastifyInstance } from 'fastify';
import { AUTH_BASE_PATH, type Auth } from '../auth.js';
import { sendWebResponse, toWebHeaders } from '../http.js';

/**
 * Bridges Fastify to Better Auth's fetch-style handler. Runs in its own
 * encapsulated scope so the raw-body parser below only applies to auth routes:
 * Better Auth must see the exact request body (and tolerate empty ones).
 */
export async function authRoutes(
  app: FastifyInstance,
  opts: { auth: Auth; appUrl: string; oauthProviders: string[] },
) {
  app.removeAllContentTypeParsers();
  app.addContentTypeParser('*', { parseAs: 'buffer' }, (_req, body, done) => done(null, body));

  // Lets the login page show only the OAuth buttons that are configured.
  app.get(`${AUTH_BASE_PATH}/providers`, async () => ({ providers: opts.oauthProviders }));

  app.route({
    method: ['GET', 'POST'],
    url: `${AUTH_BASE_PATH}/*`,
    async handler(request, reply) {
      // Better Auth matches against its public baseURL (the web origin behind the proxy).
      const url = new URL(request.url, opts.appUrl);
      const raw = request.body as Buffer | undefined;
      const req = new Request(url, {
        method: request.method,
        headers: toWebHeaders(request.headers),
        body: request.method === 'GET' || !raw?.length ? undefined : new Uint8Array(raw),
      });
      const res = await opts.auth.handler(req);
      const body = res.body ? Buffer.from(await res.arrayBuffer()) : null;
      return sendWebResponse(reply, res, body);
    },
  });
}
