import { money, roundTo } from '../../money.js';
import {
  defineImporter,
  fileError,
  runRows,
  type AssetClassCode,
  type BrokerImporter,
  type ImportOptions,
} from '../importer.js';
import {
  parseDateTime,
  parseDecimal,
  parsePositive,
  parsePrice,
  parseSide,
  ValueError,
} from '../parse.js';
import { normalizeHeader, toTable } from '../table.js';

/**
 * Contract size for a MetaTrader symbol (volume is in lots). Overrides win; then
 * metals; then 6-letter FX pairs (100 000); anything else (indices, CFDs) is 1.
 */
export function metaTraderContract(
  symbol: string,
  opts: ImportOptions,
): { multiplier: string; assetClass: AssetClassCode } {
  const s = symbol.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const override = opts.multipliers?.[s];
  const base = s.replace(/(PRO|ECN|RAW|M|I)$/, '');
  if (/^XAU/.test(base)) return { multiplier: override ?? '100', assetClass: 'CFD' };
  if (/^XAG/.test(base)) return { multiplier: override ?? '5000', assetClass: 'CFD' };
  if (/^[A-Z]{6}$/.test(base)) return { multiplier: override ?? '100000', assetClass: 'FOREX' };
  return { multiplier: override ?? '1', assetClass: 'CFD' };
}

/**
 * Commission, fee and swap are signed cash flows (negative = cost). The engine
 * takes a non-negative cost, so net costs become the fee and net credits are
 * dropped (ROADMAP known gap: swap credits).
 */
function costFrom(...cells: string[]): string {
  const total = cells
    .filter((c) => c.trim() !== '')
    .reduce((sum, c) => sum.plus(parseDecimal(c, 'commission')), money('0'));
  return total.isNeg() ? total.neg().toString() : '0';
}

/**
 * An FX pair quoted in a currency other than the account's (USDJPY on a USD account)
 * yields P&L in the quote currency. When the statement gives the round trip's
 * profit in account currency, the effective multiplier is
 * |profit| ÷ (|close − open| × lots), rounded to 10 dp, so the engine reproduces
 * the broker's figure. Otherwise the contract size is kept.
 */
function accountCurrencyMultiplier(
  symbol: string,
  contract: { multiplier: string; assetClass: AssetClassCode },
  trip: { open: string; close: string; size: string; profit: string },
  opts: ImportOptions,
): string {
  const quote = symbol
    .replace(/[^A-Z]/gi, '')
    .toUpperCase()
    .slice(3, 6);
  if (
    contract.assetClass !== 'FOREX' ||
    !opts.accountCurrency ||
    quote === opts.accountCurrency.toUpperCase()
  ) {
    return contract.multiplier;
  }
  const move = money(trip.close).minus(trip.open).abs().times(trip.size);
  if (!trip.profit.trim() || move.isZero()) return contract.multiplier;
  const profit = money(parseDecimal(trip.profit, 'profit')).abs();
  return profit.isZero() ? contract.multiplier : roundTo(profit.dividedBy(move), 10).toString();
}

/** MT5 → History → Report → "Deals" table (exported to XLSX/CSV). */
export const mt5 = defineImporter({
  id: 'mt5',
  label: 'MetaTrader 5 (deals report)',
  hint: 'History tab → right-click → Report → XLSX; uses the Deals table.',
  columns: {
    time: ['time'],
    deal: ['deal'],
    symbol: ['symbol'],
    type: ['type'],
    direction: ['direction'],
    volume: ['volume'],
    price: ['price'],
    commission: ['commission'],
    fee: ['fee'],
    swap: ['swap'],
  },
  required: ['time', 'deal', 'symbol', 'type', 'direction', 'volume', 'price'],
  row: ({ get, opts }) => {
    const type = get('type').toLowerCase();
    if (type !== 'buy' && type !== 'sell') return null; // balance, credit, deposit rows
    const contract = metaTraderContract(get('symbol'), opts);
    return {
      id: get('deal'),
      symbol: get('symbol').toUpperCase(),
      side: parseSide(type),
      quantity: parsePositive(get('volume'), 'volume'),
      price: parsePrice(get('price')),
      fees: costFrom(get('commission'), get('fee'), get('swap')),
      executedAt: parseDateTime(get('time'), opts),
      ...contract,
    };
  },
});

const MT4_HEADER = ['ticket', 'opentime', 'type', 'size', 'item', 'price', 'closetime'];

/**
 * MT4 → Account History → Save as Report. Each closed row is a round trip and
 * becomes two executions; the file has two "Price" columns (open, close).
 */
export const mt4: BrokerImporter = {
  id: 'mt4',
  label: 'MetaTrader 4 (account statement)',
  hint: 'Account History → right-click → Save as Report; closed transactions table.',
  matches: (h) => MT4_HEADER.every((c) => h.includes(c)),
  parse(sheet, opts) {
    const table = toTable(sheet, mt4.matches);
    const h = table.header.map(normalizeHeader);
    if (!mt4.matches(h))
      return fileError(
        'mt4',
        'Not a MetaTrader 4 statement: missing Ticket/Open Time/Item columns',
      );
    /** Index of the nth column with this normalised name (MT4 repeats "Price"). */
    const idx = (name: string, nth = 0) => {
      let seen = 0;
      for (let i = 0; i < h.length; i++) if (h[i] === name && seen++ === nth) return i;
      return -1;
    };
    const col = {
      ticket: idx('ticket'),
      openTime: idx('opentime'),
      type: idx('type'),
      size: idx('size'),
      item: idx('item'),
      openPrice: idx('price', 0),
      closeTime: idx('closetime'),
      closePrice: idx('price', 1),
      profit: idx('profit'),
      commission: idx('commission'),
      taxes: idx('taxes'),
      swap: idx('swap'),
    };
    return runRows(
      'mt4',
      table,
      opts,
      (cells, c) => cells[col[c as keyof typeof col]] ?? '',
      ({ get }) => {
        const type = get('type').toLowerCase();
        if (type !== 'buy' && type !== 'sell') return null; // balance rows, cancelled pending orders
        const symbol = get('item').toUpperCase();
        const contract = metaTraderContract(symbol, opts);
        const quantity = parsePositive(get('size'), 'size');
        const open = {
          id: `${get('ticket')}-open`,
          symbol,
          side: parseSide(type),
          quantity,
          price: parsePrice(get('openPrice')),
          executedAt: parseDateTime(get('openTime'), opts),
          ...contract,
        };
        if (!get('closeTime')) return open; // still open
        if (col.closePrice < 0) throw new ValueError('missing close price column');
        const closePrice = parsePrice(get('closePrice'));
        const multiplier = accountCurrencyMultiplier(
          symbol,
          contract,
          { open: open.price, close: closePrice, size: quantity, profit: get('profit') },
          opts,
        );
        return [
          { ...open, multiplier },
          {
            id: `${get('ticket')}-close`,
            symbol,
            side: open.side === 'BUY' ? 'SELL' : 'BUY',
            quantity,
            price: closePrice,
            fees: costFrom(get('commission'), get('taxes'), get('swap')),
            executedAt: parseDateTime(get('closeTime'), opts),
            assetClass: contract.assetClass,
            multiplier,
          },
        ];
      },
    );
  },
};
