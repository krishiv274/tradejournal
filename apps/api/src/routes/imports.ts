import multipart from '@fastify/multipart';
import { IMPORTERS, detectImporter, suggestMapping, toTable } from '@tradejournal/core';
import type { PrismaClient, Prisma } from '@tradejournal/db';
import {
  columnMappingSchema,
  importOptionsSchema,
  type ImportJobDetail,
  type ImportJobDto,
  type ImportPreview,
  type RowErrorDto,
} from '@tradejournal/shared';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { HttpError, notFound, parseOr400 } from '../http.js';
import type { JobQueue } from '../jobs.js';
import { parseSheetFor, readUpload, UnreadableFileError } from '../services/import-runner.js';
import { rebuildAccountTrades } from '../services/trade-builder.js';

type JobRow = Prisma.ImportJobGetPayload<{ include: { account: { select: { name: true } } } }>;

function toJobDto(j: JobRow): ImportJobDto {
  return {
    id: j.id,
    accountId: j.accountId,
    accountName: j.account.name,
    source: j.source,
    fileName: j.fileName,
    status: j.status,
    rowCount: j.rowCount,
    importedCount: j.importedCount,
    duplicateCount: j.duplicateCount,
    skippedCount: j.skippedCount,
    errorCount: j.errorCount,
    error: j.error,
    createdAt: j.createdAt.toISOString(),
    finishedAt: j.finishedAt?.toISOString() ?? null,
  };
}

interface Upload {
  file: Buffer;
  fileName: string;
  fields: Record<string, string>;
}

async function readMultipart(request: FastifyRequest): Promise<Upload> {
  if (!request.isMultipart()) throw new HttpError(415, 'Send the file as multipart/form-data');
  let file: Buffer | undefined;
  let fileName = 'upload';
  const fields: Record<string, string> = {};
  for await (const part of request.parts()) {
    if (part.type === 'file') {
      file = await part.toBuffer();
      fileName = part.filename;
    } else {
      fields[part.fieldname] = String(part.value);
    }
  }
  if (!file || file.length === 0) throw new HttpError(400, 'Choose a file to import');
  return { file, fileName, fields };
}

const jsonField = <S extends z.ZodType>(schema: S, raw: string | undefined, name: string) => {
  if (!raw) return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new HttpError(400, `${name} must be JSON`);
  }
  return parseOr400(schema, parsed);
};

const uploadFields = z.object({
  accountId: z.string().min(1),
  importer: z.string().min(1).default('auto'),
});

export async function importRoutes(
  app: FastifyInstance,
  deps: { prisma: PrismaClient; queue: JobQueue; maxBytes: number },
) {
  const { prisma } = deps;
  await app.register(multipart, { limits: { fileSize: deps.maxBytes, files: 1, fields: 10 } });

  async function ownedAccount(userId: string, id: string) {
    const account = await prisma.account.findFirst({
      where: { id, userId },
      select: { id: true, timezone: true, currency: true },
    });
    if (!account) throw notFound('Account not found');
    return account;
  }

  /** `forImport`: a real import needs a complete mapping; a preview is how you get one. */
  async function parseUploadRequest(request: FastifyRequest, forImport: boolean) {
    const upload = await readMultipart(request);
    const fields = parseOr400(uploadFields, upload.fields);
    const mapping = jsonField(columnMappingSchema, upload.fields.mapping, 'mapping');
    const options = jsonField(importOptionsSchema, upload.fields.options, 'options');
    if (
      fields.importer !== 'auto' &&
      fields.importer !== 'generic' &&
      !IMPORTERS.some((i) => i.id === fields.importer)
    ) {
      throw new HttpError(400, `Unknown importer "${fields.importer}"`);
    }
    if (forImport && fields.importer === 'generic' && !mapping) {
      throw new HttpError(400, 'Generic import needs a column mapping');
    }
    const account = await ownedAccount(request.userId, fields.accountId);
    return { upload, fields, mapping, options, account };
  }

  app.get('/api/imports/importers', async () => [
    ...IMPORTERS.map((i) => ({ id: i.id, label: i.label, hint: i.hint })),
    {
      id: 'generic',
      label: 'Generic CSV / Excel',
      hint: 'Any file with one row per fill. You map the columns.',
    },
  ]);

  // Dry run for the import wizard: detection, columns, sample rows and errors. Nothing is saved.
  app.post('/api/imports/preview', async (request): Promise<ImportPreview> => {
    const { upload, fields, mapping, options, account } = await parseUploadRequest(request, false);
    let sheet: string[][];
    try {
      sheet = await readUpload(upload.file);
    } catch (err) {
      if (err instanceof UnreadableFileError) throw new HttpError(422, err.message);
      throw err;
    }
    const detected = detectImporter(sheet);
    const table = toTable(sheet, detected?.matches);
    const importer = fields.importer === 'auto' ? (detected?.id ?? 'generic') : fields.importer;
    const suggested = suggestMapping(table.header);
    const result =
      importer === 'generic' && !mapping
        ? null
        : parseSheetFor(sheet, { importer, mapping, options }, account);
    const errors: RowErrorDto[] = result?.errors ?? [];
    return {
      detected: detected?.id ?? null,
      importer,
      header: table.header,
      sample: table.rows.slice(0, 15).map((r) => r.cells),
      suggestedMapping: suggested,
      rowCount: result?.rowCount ?? table.rows.length,
      parsedCount: result?.executions.length ?? 0,
      skipped: result?.skipped ?? 0,
      executions: (result?.executions ?? []).slice(0, 25).map((e) => ({
        externalId: e.externalId,
        symbol: e.symbol,
        side: e.side,
        quantity: e.quantity,
        price: e.price,
        fees: e.fees,
        executedAt: e.executedAt.toISOString(),
        assetClass: e.assetClass,
        multiplier: e.multiplier,
      })),
      errors: errors.slice(0, 50),
      errorCount: errors.length,
    };
  });

  app.post('/api/imports', async (request, reply) => {
    const { upload, fields, mapping, options, account } = await parseUploadRequest(request, true);
    const job = await prisma.importJob.create({
      data: {
        userId: request.userId,
        accountId: account.id,
        source: fields.importer,
        fileName: upload.fileName.slice(0, 200),
        mapping: mapping ?? undefined,
        options: options ?? undefined,
      },
    });
    await deps.queue.enqueue({
      kind: 'import',
      importJobId: job.id,
      file: upload.file.toString('base64'),
    });
    const fresh = await prisma.importJob.findUniqueOrThrow({
      where: { id: job.id },
      include: { account: { select: { name: true } } },
    });
    return reply.status(202).send(toJobDto(fresh));
  });

  app.get('/api/imports', async (request) => {
    const { accountId } = parseOr400(z.object({ accountId: z.string().optional() }), request.query);
    const jobs = await prisma.importJob.findMany({
      where: { userId: request.userId, ...(accountId ? { accountId } : {}) },
      include: { account: { select: { name: true } } },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    return jobs.map(toJobDto);
  });

  app.get('/api/imports/:id', async (request): Promise<ImportJobDetail> => {
    const { id } = parseOr400(z.object({ id: z.string() }), request.params);
    const job = await prisma.importJob.findFirst({
      where: { id, userId: request.userId },
      include: { account: { select: { name: true } } },
    });
    if (!job) throw notFound('Import not found');
    return { ...toJobDto(job), errors: (job.errors ?? []) as unknown as RowErrorDto[] };
  });

  // Undo an import: remove the executions it added (and the job), then rebuild trades.
  app.delete('/api/imports/:id', async (request, reply) => {
    const { id } = parseOr400(z.object({ id: z.string() }), request.params);
    const job = await prisma.importJob.findFirst({ where: { id, userId: request.userId } });
    if (!job) throw notFound('Import not found');
    if (job.status === 'PENDING' || job.status === 'RUNNING') {
      throw new HttpError(409, 'This import is still running');
    }
    await prisma.execution.deleteMany({ where: { importJobId: job.id, userId: request.userId } });
    await prisma.importJob.delete({ where: { id: job.id } });
    await rebuildAccountTrades(prisma, { userId: request.userId, accountId: job.accountId });
    return reply.status(204).send();
  });
}
