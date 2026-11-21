import { money, roundTo, sumMoney, ZERO, type DecimalInput, type Money } from './money.js';

/**
 * Indian trading charges (docs/METRICS.md › Indian charges). The rates are data,
 * dated by `effectiveFrom`; they are an estimate for journaling, not tax advice,
 * and brokers' own contract notes remain the source of truth.
 */
export type IndianSegment = 'EQUITY_INTRADAY' | 'EQUITY_DELIVERY' | 'FUTURES' | 'OPTIONS';
export type IndianExchange = 'NSE' | 'BSE';

export interface IndianRates {
  effectiveFrom: string;
  /** Rates as fractions of value (0.00025 = 0.025%). */
  stt: Record<IndianSegment, { buy: string; sell: string }>;
  exchange: Record<IndianExchange, Record<IndianSegment, string>>;
  stampBuy: Record<IndianSegment, string>;
  sebi: string;
  gst: string;
}

export const INDIAN_RATES: IndianRates = {
  effectiveFrom: '2024-10-01',
  stt: {
    EQUITY_INTRADAY: { buy: '0', sell: '0.00025' },
    EQUITY_DELIVERY: { buy: '0.001', sell: '0.001' },
    FUTURES: { buy: '0', sell: '0.0002' },
    OPTIONS: { buy: '0', sell: '0.001' },
  },
  exchange: {
    NSE: {
      EQUITY_INTRADAY: '0.0000297',
      EQUITY_DELIVERY: '0.0000297',
      FUTURES: '0.0000173',
      OPTIONS: '0.0003503',
    },
    BSE: {
      EQUITY_INTRADAY: '0.0000375',
      EQUITY_DELIVERY: '0.0000375',
      FUTURES: '0',
      OPTIONS: '0.000325',
    },
  },
  stampBuy: {
    EQUITY_INTRADAY: '0.00003',
    EQUITY_DELIVERY: '0.00015',
    FUTURES: '0.00002',
    OPTIONS: '0.00003',
  },
  sebi: '0.000001', // ₹10 per crore
  gst: '0.18',
};

/** Brokerage per executed order: percent of order value, capped, or a flat fee. */
export interface BrokeragePlan {
  /** Fraction of order value (0.0003 = 0.03%). */
  percent: string;
  /** Maximum per order (₹). */
  cap: string;
  /** Flat fee per order, used instead of percent/cap when set. */
  flat?: string | undefined;
}

/** A typical discount-broker plan: free delivery, 0.03% capped at ₹20, ₹20 flat options. */
export const DISCOUNT_BROKER: Record<IndianSegment, BrokeragePlan> = {
  EQUITY_DELIVERY: { percent: '0', cap: '0' },
  EQUITY_INTRADAY: { percent: '0.0003', cap: '20' },
  FUTURES: { percent: '0.0003', cap: '20' },
  OPTIONS: { percent: '0', cap: '0', flat: '20' },
};

export interface IndianChargesInput {
  segment: IndianSegment;
  exchange?: IndianExchange;
  /** Buy-side value: Σ qty × price × lot multiplier (premium value for options). */
  buyValue: DecimalInput;
  sellValue: DecimalInput;
  brokerage?: BrokeragePlan;
  rates?: IndianRates;
}

export interface ChargeBreakdown {
  brokerage: Money;
  stt: Money;
  exchange: Money;
  sebi: Money;
  stamp: Money;
  gst: Money;
  total: Money;
}

function brokerageFor(value: Money, plan: BrokeragePlan): Money {
  if (value.isZero()) return ZERO;
  if (plan.flat !== undefined) return money(plan.flat);
  const pct = value.times(plan.percent);
  return pct.gt(plan.cap) ? money(plan.cap) : pct;
}

/**
 * Charges for one round trip (one buy order and one sell order). Each component
 * is rounded to paise; GST is 18% of the rounded brokerage + exchange + SEBI fees.
 */
export function indianCharges(input: IndianChargesInput): ChargeBreakdown {
  const rates = input.rates ?? INDIAN_RATES;
  const plan = input.brokerage ?? DISCOUNT_BROKER[input.segment];
  const exchangeId = input.exchange ?? 'NSE';
  const buy = money(input.buyValue);
  const sell = money(input.sellValue);
  if (buy.isNeg() || sell.isNeg()) throw new RangeError('trade values must not be negative');
  const turnover = buy.plus(sell);
  const r2 = (v: Money) => roundTo(v, 2);

  const brokerage = r2(brokerageFor(buy, plan)).plus(r2(brokerageFor(sell, plan)));
  const sttRate = rates.stt[input.segment];
  const stt = r2(buy.times(sttRate.buy).plus(sell.times(sttRate.sell)));
  const exchange = r2(turnover.times(rates.exchange[exchangeId][input.segment]));
  const sebi = r2(turnover.times(rates.sebi));
  const stamp = r2(buy.times(rates.stampBuy[input.segment]));
  const gst = r2(brokerage.plus(exchange).plus(sebi).times(rates.gst));

  return {
    brokerage,
    stt,
    exchange,
    sebi,
    stamp,
    gst,
    total: sumMoney([brokerage, stt, exchange, sebi, stamp, gst]),
  };
}

/** Generic commission models for non-Indian brokers. */
export function perUnitCommission(input: {
  quantity: DecimalInput;
  rate: DecimalInput;
  min?: DecimalInput;
  max?: DecimalInput;
}): Money {
  return clamp(money(input.quantity).times(money(input.rate)), input.min, input.max);
}

export function percentCommission(input: {
  notional: DecimalInput;
  rate: DecimalInput;
  min?: DecimalInput;
  max?: DecimalInput;
}): Money {
  return clamp(money(input.notional).times(money(input.rate)), input.min, input.max);
}

function clamp(v: Money, min?: DecimalInput, max?: DecimalInput): Money {
  if (min !== undefined && v.lt(min)) return money(min);
  if (max !== undefined && v.gt(max)) return money(max);
  return v;
}
