import type { AssetClassCode } from '../importer.js';
import { defineImporter } from '../importer.js';
import {
  parseDateTime,
  parseDecimal,
  parseFee,
  parsePositive,
  parsePrice,
  parseSide,
  ValueError,
} from '../parse.js';

const IBKR_CLASS: Record<string, AssetClassCode> = {
  STK: 'EQUITY',
  ETF: 'EQUITY',
  FUT: 'FUTURE',
  OPT: 'OPTION',
  FOP: 'OPTION',
  CASH: 'FOREX',
  CFD: 'CFD',
  CRYPTO: 'CRYPTO',
  IND: 'INDEX',
};

/**
 * Interactive Brokers Flex Query (Trades section, CSV). Quantity is signed;
 * IBCommission is negative. Activity-statement CSV headers are accepted too.
 */
export const ibkr = defineImporter({
  id: 'ibkr',
  label: 'Interactive Brokers (Flex query trades)',
  hint: 'Flex Query with the Trades section (execution level), CSV output.',
  columns: {
    symbol: ['symbol'],
    assetClass: ['assetclass', 'asset category'],
    multiplier: ['multiplier', 'mult'],
    id: ['tradeid', 'trade id', 'ibexecid'],
    dateTime: ['datetime', 'date/time'],
    quantity: ['quantity'],
    price: ['tradeprice', 't. price'],
    commission: ['ibcommission', 'comm/fee'],
    side: ['buy/sell'],
  },
  required: ['symbol', 'dateTime', 'quantity', 'price'],
  row: ({ get, opts }) => {
    const raw = get('symbol');
    if (!raw || /^total/i.test(raw)) return null; // subtotal rows in activity statements
    const qty = parseDecimal(get('quantity'), 'quantity');
    const side = get('side') ? parseSide(get('side')) : qty.startsWith('-') ? 'SELL' : 'BUY';
    const klass = get('assetClass').toUpperCase();
    if (klass && !IBKR_CLASS[klass]) throw new ValueError(`unsupported asset class "${klass}"`);
    return {
      id: get('id') || undefined,
      symbol: raw.toUpperCase(),
      side,
      quantity: parsePositive(qty.replace(/^-/, ''), 'quantity'),
      price: parsePrice(get('price')),
      fees: parseFee(get('commission')),
      // Flex reports in the account's time zone, e.g. 20261120;093105.
      executedAt: parseDateTime(get('dateTime'), { ...opts, order: 'MDY' }),
      assetClass: klass ? IBKR_CLASS[klass] : 'EQUITY',
      multiplier: get('multiplier') ? parsePositive(get('multiplier'), 'multiplier') : '1',
    };
  },
});

/**
 * thinkorswim → Monitor → Account Statement → export; the "Account Trade
 * History" section. Qty is signed; options get an OCC-like symbol and ×100.
 */
export const thinkorswim = defineImporter({
  id: 'thinkorswim',
  label: 'thinkorswim (account trade history)',
  hint: 'Monitor → Account Statement → export CSV; uses Account Trade History.',
  columns: {
    execTime: ['exec time'],
    spread: ['spread'],
    side: ['side'],
    qty: ['qty'],
    posEffect: ['pos effect'],
    symbol: ['symbol'],
    exp: ['exp'],
    strike: ['strike'],
    type: ['type'],
    price: ['price'],
  },
  required: ['execTime', 'side', 'qty', 'posEffect', 'symbol', 'price'],
  row: ({ get, opts, state }) => {
    // Later legs of a spread leave Exec Time and Spread blank: inherit them.
    const execTime = get('execTime') || state.execTime || '';
    const spread = (get('execTime') ? get('spread') : state.spread || get('spread')).toUpperCase();
    state.execTime = execTime;
    state.spread = spread;
    const type = get('type').toUpperCase();
    const option = type === 'CALL' || type === 'PUT';
    const symbol = option
      ? `${get('symbol')} ${get('exp')} ${get('strike')} ${type}`.toUpperCase().replace(/\s+/g, ' ')
      : get('symbol').toUpperCase();
    const qty = parseDecimal(get('qty'), 'qty');
    return {
      symbol,
      side: parseSide(get('side')),
      quantity: parsePositive(qty.replace(/^-/, ''), 'qty'),
      price: parsePrice(get('price')),
      executedAt: parseDateTime(execTime, { ...opts, order: 'MDY' }),
      assetClass: option ? 'OPTION' : type === 'FUTURE' ? 'FUTURE' : 'EQUITY',
      multiplier: option ? '100' : '1',
      legGroup:
        spread && spread !== 'SINGLE' && spread !== 'STOCK' ? `tos:${execTime}:${spread}` : null,
    };
  },
});
