# Metrics reference

Every metric TradeJournal reports is defined here with its formula and a hand-computed
worked example. Each worked example is mirrored by a unit test in `packages/core`
(test name in brackets). The full metric set lands in Phase 2.

## Conventions

- **Money is Decimal.** All amounts are `decimal.js` values (Postgres `numeric` in the DB).
  Inputs are strings; JS `number` is never used for money or P&L.
- **Sign.** Positive = profit, negative = loss. Fees are stored as positive costs and
  subtracted: `net = gross − fees`.
- **Rounding.** Full precision is kept internally; rounding happens only for display,
  using the account currency's minor unit (USD 2, INR 2, JPY 0).

## Summing amounts

`total = Σ amountᵢ` computed in Decimal; the empty set sums to `0`.

**Worked example (INR).** Fills of ₹1234.55, −₹200.05 and ₹0.50:
`1234.55 − 200.05 + 0.50 = 1035.00`.
[`money › sums INR amounts with paise precision`]

**Why Decimal.** In binary floats `0.1 + 0.2 = 0.30000000000000004`; in Decimal it is
exactly `0.3`. [`money › avoids binary float error`]

## Round-trip P&L (single entry → exit)

`roundTripPnl` in `packages/core/src/pnl.ts`. Used by the seed script in Phase 1; the
multi-fill FIFO/LIFO/WAVG engine in Phase 2 is built on it.

```
direction = +1 for LONG, −1 for SHORT
gross     = (exit − entry) × quantity × multiplier × direction
net       = gross − fees
```

`multiplier` is the contract multiplier / lot size (1 for cash equity, 75 for a NIFTY lot,
100 000 for a standard forex lot). `fees` is the total for both legs (brokerage, STT,
exchange charges, GST, stamp duty, SEBI fees) as a positive cost. Quantity and multiplier
must be positive; prices and fees must not be negative.

**Worked example 1 — long equity (INR).** Buy 10 RELIANCE at ₹2450.50, sell at ₹2475.25,
total charges ₹23.60:
`gross = (2475.25 − 2450.50) × 10 × 1 × (+1) = 24.75 × 10 = ₹247.50`;
`net = 247.50 − 23.60 = ₹223.90`.
[`roundTripPnl › long equity in INR (METRICS worked example)`]

**Worked example 2 — short index future (INR).** Short 1 NIFTY lot (multiplier 75) at
24510.00, cover at 24480.50, charges ₹120.35:
`gross = (24480.50 − 24510.00) × 1 × 75 × (−1) = −29.50 × 75 × −1 = ₹2212.50`;
`net = 2212.50 − 120.35 = ₹2092.15`.
[`roundTripPnl › short index future with a lot multiplier (METRICS worked example)`]

## R-multiple

`R = net ÷ initialRisk`, where `initialRisk` is the planned loss at the stop, in account
currency. Undefined (`null`) when no positive risk was recorded.

**Worked example.** Worked example 1 above with ₹100 planned risk:
`R = 223.90 ÷ 100 = 2.239R`. A ₹50 loss on the same risk is `−0.5R`.
[`rMultiple › divides net P&L by planned risk (METRICS worked example)`]

## Planned (Phase 2)

Net/Gross P&L · Win % · Profit Factor · Avg Win / Avg Loss · Largest Win / Loss ·
Consecutive W/L · Expectancy · R-Multiple · Max / Avg Drawdown · Recovery Factor ·
Total trades · Volume · MAE / MFE · Edge Score · Exit efficiency · equity curve,
cumulative/daily P&L, distributions, time-of-day / day-of-week buckets.
