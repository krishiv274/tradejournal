import {
  detectImporter,
  importSheet,
  parseCsv,
  type ImportOptions,
  type ImportRequest,
  type ImportResult,
  type ImportedExecution,
  type RowError,
} from '@tradejournal/core';
import type { Prisma, PrismaClient } from '@tradejournal/db';
import type { ColumnMappingInput, ImportOptionsInput } from '@tradejournal/shared';
import { readSheet } from 'read-excel-file/node';
import { rebuildAccountTrades } from './trade-builder.js';

/** Row errors kept on the job; the counts stay exact beyond this. */
export const MAX_STORED_ERRORS = 500;

export class UnreadableFileError extends Error {}

const pad = (n: number) => String(n).padStart(2, '0');

/** Excel cells → strings. Dates come back as UTC wall times; keep them as wall times. */
function cellText(cell: unknown): string {
  if (cell === null || cell === undefined) return '';
  if (cell instanceof Date) {
    // Excel stores times as fractions of a day; 14:31:02 can come back as 14:31:01.9999.
    const d = new Date(Math.round(cell.getTime() / 1000) * 1000);
    return (
      `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ` +
      `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`
    );
  }
  return String(cell);
}

/** CSV (any delimiter) or XLSX → rows of strings. XLSX numbers stay exact strings. */
export async function readUpload(file: Buffer): Promise<string[][]> {
  const isZip = file.length > 4 && file[0] === 0x50 && file[1] === 0x4b; // "PK": XLSX
  if (isZip) {
    try {
      const data = await readSheet(file, { parseNumber: (n: string) => n });
      return data.map((row) => row.map(cellText));
    } catch {
      throw new UnreadableFileError(
        'Could not read this Excel file. Save it as .xlsx or CSV and retry.',
      );
    }
  }
  const text = file.toString('utf8');
  if (text.includes('\u0000')) throw new UnreadableFileError('This is not a CSV or Excel file.');
  return parseCsv(text);
}

export interface ImportRequestInput {
  importer: string;
  mapping?: ColumnMappingInput | undefined;
  options?: ImportOptionsInput | undefined;
}

export function toImportRequest(input: ImportRequestInput): ImportRequest {
  if (input.importer === 'generic' && input.mapping)
    return { importer: 'generic', mapping: input.mapping };
  return { importer: input.importer };
}

export function toImportOptions(
  account: { timezone: string; currency: string },
  options: ImportOptionsInput | undefined,
): ImportOptions {
  return {
    timeZone: options?.timeZone ?? account.timezone,
    accountCurrency: account.currency,
    ...(options?.order ? { order: options.order } : {}),
    ...(options?.equityProduct ? { equityProduct: options.equityProduct } : {}),
    ...(options?.multipliers ? { multipliers: options.multipliers } : {}),
  };
}

export function parseSheetFor(
  sheet: string[][],
  request: ImportRequestInput,
  account: { timezone: string; currency: string },
): ImportResult {
  return importSheet(sheet, toImportRequest(request), toImportOptions(account, request.options));
}

export { detectImporter };

/**
 * Inserts executions for an account, skipping ones it already has (same
 * `externalId`), then rebuilds its trades. Returns how many were new.
 */
export async function insertExecutions(
  prisma: PrismaClient,
  target: {
    userId: string;
    accountId: string;
    importJobId?: string;
    source: 'IMPORT' | 'SYNC' | 'MANUAL';
  },
  executions: ImportedExecution[],
): Promise<{ inserted: number; duplicates: number }> {
  if (executions.length === 0) return { inserted: 0, duplicates: 0 };
  const data: Prisma.ExecutionCreateManyInput[] = executions.map((e) => ({
    userId: target.userId,
    accountId: target.accountId,
    importJobId: target.importJobId ?? null,
    source: target.source,
    externalId: e.externalId,
    symbol: e.symbol,
    side: e.side,
    quantity: e.quantity,
    price: e.price,
    fees: e.fees,
    executedAt: e.executedAt,
    multiplier: e.multiplier,
    assetClass: e.assetClass,
    legGroup: e.legGroup,
  }));
  const { count } = await prisma.execution.createMany({ data, skipDuplicates: true });
  if (count > 0) {
    await rebuildAccountTrades(prisma, { userId: target.userId, accountId: target.accountId });
  }
  return { inserted: count, duplicates: executions.length - count };
}

function storedErrors(errors: RowError[]): Prisma.InputJsonValue {
  return errors.slice(0, MAX_STORED_ERRORS) as unknown as Prisma.InputJsonValue;
}

/**
 * Background step for one import job: parse → insert (idempotent) → rebuild →
 * record counts and the row error report. Row problems never fail the job;
 * only an unreadable file or a file-level mismatch with nothing importable does.
 */
export async function runImportJob(
  prisma: PrismaClient,
  importJobId: string,
  file: Buffer,
): Promise<void> {
  const job = await prisma.importJob.findUnique({
    where: { id: importJobId },
    include: { account: { select: { timezone: true, currency: true } } },
  });
  if (!job || job.status === 'SUCCEEDED') return; // deleted, or a retry after success

  await prisma.importJob.update({
    where: { id: job.id },
    data: { status: 'RUNNING', error: null },
  });
  try {
    const sheet = await readUpload(file);
    const result = parseSheetFor(
      sheet,
      {
        importer: job.source,
        mapping: (job.mapping ?? undefined) as ColumnMappingInput | undefined,
        options: (job.options ?? undefined) as ImportOptionsInput | undefined,
      },
      job.account,
    );
    const fileLevel = result.errors.find((e) => e.line === 0);
    const { inserted, duplicates } = await insertExecutions(
      prisma,
      { userId: job.userId, accountId: job.accountId, importJobId: job.id, source: 'IMPORT' },
      result.executions,
    );
    await prisma.importJob.update({
      where: { id: job.id },
      data: {
        status: fileLevel && result.executions.length === 0 ? 'FAILED' : 'SUCCEEDED',
        error: fileLevel?.message ?? null,
        source: result.importer,
        rowCount: result.rowCount,
        importedCount: inserted,
        duplicateCount: duplicates,
        skippedCount: result.skipped,
        errorCount: result.errors.filter((e) => e.line > 0).length,
        errors: storedErrors(result.errors.filter((e) => e.line > 0)),
        finishedAt: new Date(),
      },
    });
  } catch (err) {
    await prisma.importJob.update({
      where: { id: job.id },
      data: {
        status: 'FAILED',
        error:
          err instanceof UnreadableFileError
            ? err.message
            : 'The import failed unexpectedly. Please retry.',
        finishedAt: new Date(),
      },
    });
    if (!(err instanceof UnreadableFileError)) throw err; // let the queue log/retry it
  }
}
