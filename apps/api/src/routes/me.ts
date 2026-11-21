import type { PrismaClient } from '@tradejournal/db';
import { userSettingsInputSchema, type Me } from '@tradejournal/shared';
import type { FastifyInstance } from 'fastify';
import { notFound, parseOr400 } from '../http.js';

const ME_SELECT = {
  id: true,
  name: true,
  email: true,
  emailVerified: true,
  image: true,
  timezone: true,
  currency: true,
  defaultPnlMethod: true,
  theme: true,
  createdAt: true,
} as const;

type MeRow = {
  [K in keyof typeof ME_SELECT]: K extends 'createdAt' ? Date : Me[K];
};

const toMe = (u: MeRow): Me => ({ ...u, createdAt: u.createdAt.toISOString() });

export async function meRoutes(app: FastifyInstance, { prisma }: { prisma: PrismaClient }) {
  app.get('/api/me', async (request) => {
    const user = await prisma.user.findUnique({ where: { id: request.userId }, select: ME_SELECT });
    if (!user) throw notFound();
    return toMe(user);
  });

  app.patch('/api/me', async (request) => {
    const input = parseOr400(userSettingsInputSchema, request.body);
    const user = await prisma.user.update({
      where: { id: request.userId },
      data: input,
      select: ME_SELECT,
    });
    return toMe(user);
  });
}
