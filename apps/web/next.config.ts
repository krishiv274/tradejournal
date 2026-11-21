import type { NextConfig } from 'next';

/**
 * The browser only ever talks to the web origin. `/api/*` is proxied to the
 * Fastify service so auth cookies are first-party and OAuth callbacks land on
 * the public URL (ADR-011). API_URL is read at build/start time.
 */
const API_URL = (process.env.API_URL ?? 'http://localhost:4000').replace(/\/$/, '');

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  async rewrites() {
    return [
      { source: '/api/health', destination: `${API_URL}/health` },
      { source: '/api/:path*', destination: `${API_URL}/api/:path*` },
    ];
  },
};

export default nextConfig;
