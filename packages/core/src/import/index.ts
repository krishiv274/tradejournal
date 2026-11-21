import { angelOne, dhan, groww, upstox, zerodha } from './brokers/india.js';
import { mt4, mt5 } from './brokers/metatrader.js';
import { ninjaTrader, tradovate } from './brokers/futures.js';
import { ibkr, thinkorswim } from './brokers/us.js';
import { genericImporter, type ColumnMapping } from './generic.js';
import type { BrokerImporter, ImportOptions, ImportResult } from './importer.js';
import { normalizeHeader } from './table.js';

export * from './csv.js';
export * from './table.js';
export * from './parse.js';
export * from './importer.js';
export * from './generic.js';
export { FUTURES_POINT_VALUE, futuresRoot } from './brokers/futures.js';
export { metaTraderContract } from './brokers/metatrader.js';
export { indianFillFromApi, priceFromValue } from './brokers/india.js';
export * from './india-charges.js';

/** Registered importers, most specific header signature first (detection order). */
export const IMPORTERS: readonly BrokerImporter[] = [
  zerodha,
  upstox,
  angelOne,
  dhan,
  groww,
  mt5,
  mt4,
  ninjaTrader,
  tradovate,
  thinkorswim,
  ibkr,
];

export function findImporter(id: string): BrokerImporter | undefined {
  return IMPORTERS.find((i) => i.id === id);
}

/** Picks the importer whose header signature appears in the first 30 rows. */
export function detectImporter(sheet: string[][]): BrokerImporter | null {
  const rows = sheet.slice(0, 30).map((r) => r.map(normalizeHeader));
  for (const importer of IMPORTERS) {
    if (rows.some((r) => importer.matches(r))) return importer;
  }
  return null;
}

export type ImportRequest =
  { importer: 'auto' } | { importer: string } | { importer: 'generic'; mapping: ColumnMapping };

/** Parses a sheet with a named importer, auto-detection, or a generic mapping. */
export function importSheet(
  sheet: string[][],
  request: ImportRequest,
  opts: ImportOptions,
): ImportResult {
  if (request.importer === 'generic') {
    if (!('mapping' in request)) {
      return {
        importer: 'generic',
        executions: [],
        errors: [{ line: 0, message: 'Generic import needs a column mapping', raw: {} }],
        rowCount: 0,
        skipped: 0,
      };
    }
    return genericImporter(request.mapping).parse(sheet, opts);
  }
  const importer =
    request.importer === 'auto' ? detectImporter(sheet) : findImporter(request.importer);
  if (!importer) {
    return {
      importer: request.importer,
      executions: [],
      errors: [
        {
          line: 0,
          message:
            request.importer === 'auto'
              ? 'Could not recognise this file. Choose the broker, or use Generic CSV and map the columns.'
              : `Unknown importer "${request.importer}"`,
          raw: {},
        },
      ],
      rowCount: 0,
      skipped: 0,
    };
  }
  return importer.parse(sheet, opts);
}
