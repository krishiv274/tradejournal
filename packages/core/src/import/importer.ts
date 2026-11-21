import { applyIndianCharges, type IndianChargeMeta } from './india-charges.js';
import { ValueError, type DayMonthOrder } from './parse.js';
import { columnIndex, normalizeHeader, toTable, type Table } from './table.js';

export type AssetClassCode =
  'EQUITY' | 'FUTURE' | 'OPTION' | 'FOREX' | 'CRYPTO' | 'CFD' | 'INDEX' | 'OTHER';

/** One normalised fill, ready to store. Decimals are strings; times are UTC instants. */
export interface ImportedExecution {
  /** Dedupe key, unique per account: `${importer}:${broker id or generated key}`. */
  externalId: string;
  symbol: string;
  side: 'BUY' | 'SELL';
  quantity: string;
  price: string;
  fees: string;
  executedAt: Date;
  assetClass: AssetClassCode;
  multiplier: string;
  legGroup: string | null;
}

/** A row that could not be imported. `line` is 1-based in the sheet; 0 = whole file. */
export interface RowError {
  line: number;
  message: string;
  raw: Record<string, string>;
}

export interface ImportResult {
  importer: string;
  executions: ImportedExecution[];
  errors: RowError[];
  /** Data rows seen (header excluded). */
  rowCount: number;
  /** Rows intentionally ignored (summaries, deposits, cancelled orders). */
  skipped: number;
}

export interface ImportOptions {
  /** Zone the export's local times are in (usually the account time zone). */
  timeZone: string;
  order?: DayMonthOrder;
  /**
   * Indian equity product for the charges estimate (tradebooks don't say).
   * AUTO (default): same-day round trips are intraday, anything held is delivery.
   */
  equityProduct?: 'AUTO' | 'INTRADAY' | 'DELIVERY';
  /** Contract size overrides by symbol or root, e.g. { XAUUSD: '100', ES: '50' }. */
  multipliers?: Record<string, string>;
  /** The account's currency; FX pairs quoted in another currency need converting. */
  accountCurrency?: string;
}

export interface BrokerImporter {
  id: string;
  label: string;
  /** Short description of the expected file, shown in the UI. */
  hint: string;
  /** True when a (normalised) header row looks like this importer's format. */
  matches(normalizedHeader: string[]): boolean;
  parse(sheet: string[][], opts: ImportOptions): ImportResult;
}

/** What a row parser returns for one fill; the framework adds the dedupe key. */
export interface ParsedFill {
  /** Broker's unique fill/trade id, if the export has one. */
  id?: string | undefined;
  symbol: string;
  side: 'BUY' | 'SELL';
  quantity: string;
  price: string;
  fees?: string | undefined;
  executedAt: Date;
  assetClass?: AssetClassCode | undefined;
  multiplier?: string | undefined;
  legGroup?: string | null | undefined;
  /** Indian fill without charges: estimated after the whole file is read. */
  indianCharges?: IndianChargeMeta | undefined;
}

export interface RowContext {
  /** Cell for a declared column ('' if the column is absent). */
  get(column: string): string;
  /** Cell by raw index, for exports with duplicate header names. */
  cell(index: number): string;
  header: string[];
  opts: ImportOptions;
  /** Per-file scratch space, e.g. to carry a value down from the previous row. */
  state: Record<string, string>;
}

export interface ImporterSpec<C extends string> {
  id: string;
  label: string;
  hint: string;
  /** Column → accepted header aliases. */
  columns: Record<C, readonly string[]>;
  /** Columns that must all be present for detection and parsing. */
  required: readonly NoInfer<C>[];
  /** Returns fills for the row, or null to skip it. Throw ValueError for bad data. */
  row(ctx: RowContext): ParsedFill | ParsedFill[] | null;
}

/**
 * Deterministic key for fills without a broker id: the normalised values plus the
 * occurrence count of identical fills in the file, so re-importing the same file
 * reproduces the same keys and two genuinely identical fills stay distinct.
 */
function generatedKey(f: ParsedFill, seen: Map<string, number>): string {
  const base = [f.executedAt.toISOString(), f.symbol, f.side, f.quantity, f.price].join('|');
  const n = (seen.get(base) ?? 0) + 1;
  seen.set(base, n);
  return `g:${base}#${n}`;
}

export function rawRecord(header: string[], cells: string[]): Record<string, string> {
  const raw: Record<string, string> = {};
  header.forEach((h, i) => {
    const key = h || `column ${i + 1}`;
    raw[raw[key] === undefined ? key : `${key} (${i + 1})`] = cells[i] ?? '';
  });
  return raw;
}

/** Runs a row parser over a table, collecting fills and per-row errors. */
export function runRows(
  importer: string,
  table: Table,
  opts: ImportOptions,
  get: (cells: string[], column: string) => string,
  row: (ctx: RowContext) => ParsedFill | ParsedFill[] | null,
): ImportResult {
  const result: ImportResult = {
    importer,
    executions: [],
    errors: [],
    rowCount: table.rows.length,
    skipped: 0,
  };
  const seen = new Map<string, number>();
  const state: Record<string, string> = {};
  const indian: { index: number; meta: IndianChargeMeta }[] = [];
  for (const { line, cells } of table.rows) {
    try {
      const out = row({
        get: (column) => get(cells, column),
        cell: (index) => cells[index] ?? '',
        header: table.header,
        opts,
        state,
      });
      if (out === null) {
        result.skipped++;
        continue;
      }
      for (const f of Array.isArray(out) ? out : [out]) {
        if (!f.symbol) throw new ValueError('missing symbol');
        const key = f.id ? `id:${f.id}` : generatedKey(f, seen);
        if (f.indianCharges)
          indian.push({ index: result.executions.length, meta: f.indianCharges });
        result.executions.push({
          externalId: `${importer}:${key}`,
          symbol: f.symbol,
          side: f.side,
          quantity: f.quantity,
          price: f.price,
          fees: f.fees ?? '0',
          executedAt: f.executedAt,
          assetClass: f.assetClass ?? 'EQUITY',
          multiplier: f.multiplier ?? '1',
          legGroup: f.legGroup ?? null,
        });
      }
    } catch (err) {
      if (!(err instanceof ValueError) && !(err instanceof RangeError)) throw err;
      result.errors.push({ line, message: err.message, raw: rawRecord(table.header, cells) });
    }
  }
  // Needs every fill of the file to tell intraday from delivery.
  if (indian.length) applyIndianCharges(result.executions, indian, opts);
  return result;
}

export function fileError(importer: string, message: string): ImportResult {
  return {
    importer,
    executions: [],
    errors: [{ line: 0, message, raw: {} }],
    rowCount: 0,
    skipped: 0,
  };
}

/** Builds a header-alias based importer from a declarative spec. */
export function defineImporter<C extends string>(spec: ImporterSpec<C>): BrokerImporter {
  const has = (normalized: string[], column: C) =>
    spec.columns[column].some((alias) => normalized.includes(normalizeHeader(alias)));
  const matches = (normalized: string[]) => spec.required.every((c) => has(normalized, c));

  return {
    id: spec.id,
    label: spec.label,
    hint: spec.hint,
    matches,
    parse(sheet, opts) {
      const table = toTable(sheet, matches);
      if (!matches(table.header.map(normalizeHeader))) {
        const missing = spec.required.filter((c) => !has(table.header.map(normalizeHeader), c));
        return fileError(
          spec.id,
          `Not a ${spec.label} file: missing column(s) ${missing.join(', ')}`,
        );
      }
      const index = Object.fromEntries(
        (Object.keys(spec.columns) as C[]).map((c) => [
          c,
          columnIndex(table.header, spec.columns[c]),
        ]),
      ) as Record<string, number>;
      return runRows(
        spec.id,
        table,
        opts,
        (cells, column) => {
          const i = index[column];
          return i === undefined || i < 0 ? '' : (cells[i] ?? '');
        },
        spec.row,
      );
    },
  };
}
