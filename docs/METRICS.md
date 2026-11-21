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

## Planned (Phase 2)

Net/Gross P&L · Win % · Profit Factor · Avg Win / Avg Loss · Largest Win / Loss ·
Consecutive W/L · Expectancy · R-Multiple · Max / Avg Drawdown · Recovery Factor ·
Total trades · Volume · MAE / MFE · Edge Score · Exit efficiency · equity curve,
cumulative/daily P&L, distributions, time-of-day / day-of-week buckets.
