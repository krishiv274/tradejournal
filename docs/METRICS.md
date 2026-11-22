# Metrics reference

Every metric TradeJournal reports is defined here with its formula and a hand-computed
worked example. Each worked example is mirrored by a unit test in `packages/core`
(test name in brackets; `describe › it`).

## Conventions

- **Money is Decimal.** All amounts are `decimal.js` values (Postgres `numeric` in the DB).
  Inputs are strings; JS `number` is never used for money or P&L.
- **Sign.** Positive = profit, negative = loss. Fees are stored as positive costs and
  subtracted: `net = gross − fees`.
- **Precision.** Core uses a 40-significant-digit Decimal. Values are stored as `numeric(28,10)`;
  the only internal rounding is to 10 dp when a fee or WAVG cost is split. Display rounds to the
  currency minor unit (USD 2, INR 2, JPY 0).

## Summing amounts

`total = Σ amountᵢ` computed in Decimal; the empty set sums to `0`.

**Worked example (INR).** Fills of ₹1234.55, −₹200.05 and ₹0.50:
`1234.55 − 200.05 + 0.50 = 1035.00`.
[`money › sums INR amounts with paise precision`]

**Why Decimal.** In binary floats `0.1 + 0.2 = 0.30000000000000004`; in Decimal it is
exactly `0.3`. [`money › avoids binary float error (0.1 + 0.2 === 0.3)`]

## Round-trip P&L (single entry → exit)

`roundTripPnl` in `packages/core/src/pnl.ts`. Used by the seed script in Phase 1; the
multi-fill engine below generalises it.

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

## Trade aggregation (executions → trades)

`buildTrades` in `packages/core/src/aggregate.ts`.

- A **trade** is one position lifecycle per symbol: it opens when the position leaves zero
  and closes when it returns to zero. Executions are processed by time; equal timestamps
  keep input order.
- **Scale in** — a fill in the position's direction adds a lot. **Scale out** — an opposite
  fill closes part of the position.
- **Flip** — an opposite fill larger than the position closes the trade and opens a new one
  in the other direction with the remainder. Its fee is split pro rata by quantity: the
  closing part gets `round₁₀(fee × closingQty ÷ fillQty)`, the opening part the exact rest.
- `quantity` = Σ entry quantities; `avgEntry` = Σ(qty × price) ÷ Σ qty over entries;
  `avgExit` likewise over exits; `fees` = Σ allocated fees; `net = gross − fees`.
- Each exit realizes `(exitPrice × q − cost(q)) × multiplier × direction`, where `cost(q)` is
  the cost of the lots it closes:
  - **FIFO** closes the oldest lots first; **LIFO** the newest first.
  - **WAVG** pools all open lots; a partial exit takes `round₁₀(poolCost × q ÷ poolQty)`
    and the final exit takes whatever cost remains.
- For a **closed** trade, gross = Σ exit proceeds − Σ entry cost, so it is the same under
  every method. The method changes only how P&L is spread across the individual exits, and
  therefore the realized P&L of a position that is still open.
- An **open** trade has `closedAt = null`, `openQuantity > 0`, and gross/net equal to what
  its partial exits realized so far, minus every fee charged so far.

**Worked example 1 — scale in, scale out (₹).** Buy 100 @ 10 (fee 1), buy 100 @ 12 (fee 1),
sell 150 @ 13 (fee 1.5), sell 50 @ 11 (fee 0.5):
`avgEntry = (1000 + 1200) ÷ 200 = 11`; `avgExit = (1950 + 550) ÷ 200 = 12.5`;
`gross = 2500 − 2200 = 300`; `fees = 4`; `net = 296` under every method.
[`buildTrades: scale in / scale out › a closed trade has the same totals under %s (METRICS worked example)`]

How each method spreads that 300 across the two exits:

| Method | Exit 1 (150 @ 13)                      | Exit 2 (50 @ 11)       |
| ------ | -------------------------------------- | ---------------------- |
| FIFO   | 100 × (13−10) + 50 × (13−12) = **350** | 50 × (11−12) = **−50** |
| LIFO   | 100 × (13−12) + 50 × (13−10) = **250** | 50 × (11−10) = **50**  |
| WAVG   | 150 × (13−11) = **300**                | 50 × (11−11) = **0**   |

[`buildTrades: scale in / scale out › %s matches each exit to lots differently (METRICS worked example)`]
Before the last fill the position is open with 50 left and realized 350 / 250 / 300.
[`buildTrades: scale in / scale out › an open position reports %s realized P&L so far`]

**Worked example 2 — short, then flip (NIFTY, ×75).** Sell 2 @ 24510 (fee 40), buy 3 @
24480.50 (fee 60), sell 1 @ 24500 (fee 20). The buy closes 2 and opens 1 long; its fee splits
40 / 20.
Short: `gross = (24480.50 × 2 − 24510 × 2) × 75 × (−1) = 4425`, `fees = 40 + 40 = 80`,
`net = 4345`. Long: `gross = (24500 − 24480.50) × 75 = 1462.50`, `fees = 20 + 20 = 40`,
`net = 1422.50`.
[`buildTrades: shorts and flips › flips a short into a long and splits the flip fee pro rata (METRICS worked example)`]

**Properties** (fast-check, 300 random books each, flips included):
`Σ net of trades == cash-flow P&L` (Σ sell proceeds − Σ buy cost − Σ fees, × multiplier) for
a flat book under FIFO, LIFO and WAVG; closed-trade gross is identical across methods;
every execution's quantity and fee is allocated exactly once; open trades hold exactly the
net position. [`trade engine properties › *`]

## Multi-leg positions

`groupLegs` in `multileg.ts`. Trades whose opening execution carried the same `legGroup`
form one position: `gross`, `fees`, `net` are sums over legs; it opens with the first leg
and closes with the last, and is open while any leg is.

**Worked example — bull call spread (×75).** Buy 24500CE @ 180, sell 24600CE @ 130; later
sell 24500CE @ 230, buy back 24600CE @ 160; ₹20 per fill.
`gross = (230 − 180) × 75 + (130 − 160) × 75 = 3750 − 2250 = 1500`; `fees = 80`;
`net = 1420`. [`groupLegs (METRICS worked example) › sums a bull call spread into one position`]

## Summary statistics

`summarize` in `metrics.ts`, over closed trades ordered by close time.

| Metric                 | Definition                                                                  |
| ---------------------- | --------------------------------------------------------------------------- |
| Net / Gross P&L, fees  | Σ net, Σ gross, Σ fees. Gross defaults to net + fees.                       |
| Winners / losers / BE  | net > 0 / net < 0 / net = 0                                                 |
| Gross profit / loss    | Σ net of winners / \|Σ net of losers\|                                      |
| **Win %**              | winners ÷ (winners + losers): break-even trades are excluded (ADR-017)      |
| **Profit factor**      | gross profit ÷ gross loss (null when there are no losses)                   |
| Avg win / avg loss     | gross profit ÷ winners / gross loss ÷ losers (loss as a positive magnitude) |
| Avg win/loss ratio     | avg win ÷ avg loss                                                          |
| Largest win / loss     | max net / min net                                                           |
| Consecutive W / L      | longest run of winners / losers by close time; a break-even trade ends both |
| **Expectancy**         | net P&L ÷ all trades (average result per trade, break-evens included)       |
| Total / avg R          | Σ R and mean R over trades that have an R-multiple                          |
| Volume                 | Σ quantity                                                                  |
| Avg MAE / MFE          | mean over trades that have them                                             |
| Avg hold time          | mean (close − open)                                                         |
| Trading / winning days | days with ≥ 1 closed trade / days with positive net (account time zone)     |
| **Consistency**        | winning days ÷ trading days (ADR-017)                                       |
| Recovery factor        | net P&L ÷ max drawdown (null when there is no drawdown)                     |

**Worked example (8 trades, UTC).** Closed in this order, two per day, Nov 2–5:
`+100, +200 | −50, −150 | 0, +60 | +150, −30`, each with ₹2 fees and quantity 10; R-multiples
1, 2, −0.5, −1.5 on the first four; MAE −20/−10 and MFE 150/250 on the first two.

- totals: net **280**, fees 16, gross 296, gross profit 510, gross loss 230, volume 80
- 4 winners, 3 losers, 1 break-even → win % = 4 ÷ 7 = **57.14%**
- profit factor = 510 ÷ 230 = **2.2174**; avg win = 510 ÷ 4 = 127.5; avg loss = 230 ÷ 3 =
  76.6667; ratio = **1.6630**; largest win 200, largest loss −150
- streaks W W L L (BE) W W L → max 2 wins, 2 losses
- expectancy = 280 ÷ 8 = **35**; total R = 1, avg R = 0.25; avg MAE −15, avg MFE 200
- days: +300, −200, +60, +120 → 4 trading days, 3 winning → consistency **0.75**

[`summarize (METRICS worked example) › *`]

## Drawdown

`drawdown` in `series.ts`, applied to the equity curve
`equityₖ = initialBalance + Σᵢ≤ₖ netᵢ` (trades in close order).

```
peak  = running max of equity (starting at initialBalance)
ddₖ   = peak − equityₖ                    (≥ 0)
max   = max ddₖ;   max %  = max ÷ peak at that point × 100 (null if that peak ≤ 0)
episode = a run from the first point below a peak until equity regains that peak
average = mean of episode depths (an unfinished episode counts);   current = dd of last point
```

**Worked example.** Equity for the 8 trades above (start 0): 100, 300, 250, 100, 100, 160,
310, 280 → dd 0, 0, 50, 200, 200, 140, 0, 30. Max **200** (66.67% of the 300 peak). Episodes:
200 (recovered at 310) and 30 (open) → average **115**; current **30**. Recovery factor =
280 ÷ 200 = **1.4**. [`summarize (METRICS worked example) › drawdown and recovery factor`]

## Edge Score (0–100)

`edgeScore` in `edge-score.ts`. A weighted mean of six 0–100 sub-scores. Each ratio is scaled
linearly from 0 and capped at 100; values ≤ 0 score 0.

| Component          | Weight | Sub-score                                                            |
| ------------------ | -----: | -------------------------------------------------------------------- |
| Profit factor      |    25% | PF ÷ 3 × 100 (100 if no losses and a profit)                         |
| Avg win/loss ratio |    20% | ratio ÷ 2.5 × 100 (100 if no losses and a profit)                    |
| Max drawdown       |    20% | 100 − max DD ÷ gross profit × 100, clamped to 0–100 (0 if no profit) |
| Win %              |    15% | win % ÷ 60% × 100                                                    |
| Recovery factor    |    10% | RF ÷ 3 × 100 (100 if no drawdown and net > 0)                        |
| Consistency        |    10% | consistency × 100                                                    |

`score = Σ weight × sub-score ÷ 100`, rounded to 1 dp; an empty book scores 0.

**Worked example (the 8 trades above).**
PF 2.2174 ÷ 3 → 73.91 · ratio 1.6630 ÷ 2.5 → 66.52 · DD 100 − 200 ÷ 510 × 100 → 60.78 ·
win % 57.14 ÷ 60 → 95.24 · RF 1.4 ÷ 3 → 46.67 · consistency → 75.00.
`0.25 × 73.91 + 0.20 × 66.52 + 0.20 × 60.78 + 0.15 × 95.24 + 0.10 × 46.67 + 0.10 × 75 =`
**70.4**. [`edgeScore › scores the worked example 70.4 (METRICS worked example)`]

## Equity curve, daily and cumulative P&L

- `equityCurve(trades, initialBalance)`: one point per closed trade at its close time.
- `dailyPnl(trades, timeZone)`: each trade counts on the **local calendar date of its close**
  in the account's time zone (ADR-017), using `Intl` so DST transitions are handled; each
  day carries trades, wins, losses and the running cumulative total.

**Worked example.** The 8 trades above give 2026-11-02 **+300** (cum 300), 11-03 **−200**
(100), 11-04 **+60** (160), 11-05 **+120** (280).
[`equityCurve / dailyPnl › groups by close date with a running total (METRICS worked example)`]

**Time-zone edge cases** [`localParts — DST and offset edge cases › *`]:
New York spring-forward (01:59 EST is followed by 03:00 EDT); fall-back (01:30 occurs
twice on the same date); a 23:59 New York close stays on that local date although it is
the next UTC day; Kolkata (+05:30) rolls over at 18:30 UTC; midnight is hour 0.

## Time buckets and distributions

`buckets.ts`. Every bucket reports trades, wins, losses, net P&L and win % (break-evens
excluded; null if all break-even).

- **Hour of day / day of week** — by the trade's _open_ time in the account time zone
  (ISO weekday 1 = Monday … 7 = Sunday).
- **Holding time** — `< 1m, 1–5m, 5–15m, 15–60m, 1–4h, 4h–1d, 1d+` (upper bound exclusive).
- **Histogram** — fixed width `w`: value `v` lands in `[k·w, (k+1)·w)`, `k = ⌊v ÷ w⌋`.
  P&L uses a chosen currency width; R uses 0.5R by default.

**Worked example (IST).** Trades opened Mon 09:20 (+100, 4 min), Mon 09:40 (−40, 20 min),
Tue 14:10 (+60, 90 min), Tue 09:16 (0, 30 s): hour 9 → 3 trades, net 60; hour 14 → 1 trade,
net 60. Monday win % 50%, Tuesday 100% (break-even excluded). Holding: `< 1m` 1, `1–5m` 1,
`15–60m` 1, `1–4h` 1. ₹50 bins: −40 → [−50, 0), 0 → [0, 50), 60 → [50, 100), 100 → [100, 150).
[`time buckets (METRICS worked example) › *`, `distributions (METRICS worked example) › *`]

## MAE / MFE and exit efficiency

`excursions` and `exitEfficiency` in `excursion.ts`, from the bars the trade was open for.

```
size = quantity × multiplier
LONG:  MFE = max(highestHigh − entry, 0) × size     MAE = min(lowestLow − entry, 0) × size
SHORT: MFE = max(entry − lowestLow, 0) × size       MAE = min(entry − highestHigh, 0) × size
efficiency    = gross ÷ MFE   (null when MFE ≤ 0)
left on table = MFE − gross
```

**Worked example.** Long 10 @ 100; bars (102/99), (106/98.5), (104/101): MFE = 6 × 10 =
**60**, MAE = −1.5 × 10 = **−15**. Exiting for +40 gross: efficiency 40 ÷ 60 = **0.6667**,
₹20 left on the table. [`excursions and exit efficiency (METRICS worked example) › *`]

## Display units

`toUnits` in `units.ts`.

```
points  = (exit − entry) × direction
ticks   = points ÷ tick size          pips = points ÷ pip size
R       = net ÷ initial risk          %    = net ÷ account balance × 100
pip size: 0.01 if the quote currency is JPY, otherwise 0.0001
```

Units with no (or a non-positive) reference value are null.

**Worked example.** The NIFTY short from worked example 2 of round-trip P&L (net ₹2092.15),
₹1500 risk, ₹5,00,000 balance, 0.05 tick: points **29.5**, ticks **590**, R **1.3948**,
% **0.4184**. EURUSD 1.08420 → 1.08435 = **1.5 pips**.
[`display units (METRICS worked example) › *`]

## Indian charges

`indianCharges` in `charges.ts`, for one buy order and one sell order. Rates are data
(`INDIAN_RATES`, effective 2024-10-01) and can be overridden; results are an estimate for
journaling, not tax advice. Each component is rounded to paise.

| Component        | Intraday equity                                            | Delivery equity | Futures         | Options (on premium) |
| ---------------- | ---------------------------------------------------------- | --------------- | --------------- | -------------------- |
| Brokerage/order  | min(0.03%, ₹20)                                            | 0               | min(0.03%, ₹20) | ₹20 flat             |
| STT              | 0.025% sell                                                | 0.1% buy + sell | 0.02% sell      | 0.1% sell            |
| Exchange (NSE)   | 0.00297%                                                   | 0.00297%        | 0.00173%        | 0.03503%             |
| Exchange (BSE)   | 0.00375%                                                   | 0.00375%        | —               | 0.0325%              |
| SEBI             | ₹10 / crore (0.0001%) of turnover, all segments            |
| Stamp duty (buy) | 0.003%                                                     | 0.015%          | 0.002%          | 0.003%               |
| GST              | 18% of (brokerage + exchange + SEBI), each already rounded |

**Worked example — intraday.** Buy 10 RELIANCE @ 2450.50 (₹24,505), sell @ 2475.25
(₹24,752.50), turnover ₹49,257.50: brokerage 7.35 + 7.43 = **14.78**; STT 0.025% × 24,752.50
= **6.19**; exchange 0.00297% × 49,257.50 = **1.46**; SEBI **0.05**; stamp 0.003% × 24,505 =
**0.74**; GST 18% × (14.78 + 1.46 + 0.05) = **2.93**; total **₹26.15**.
[`indianCharges (METRICS worked examples) › equity intraday: 10 RELIANCE 2450.50 → 2475.25`]
Delivery (₹1,00,000 → ₹1,01,000) totals **₹223.28**, one NIFTY futures lot (24510 → 24480.50)
**₹530.52**, 75 options at premium 120 → 150 **₹67.11**.
[`indianCharges (METRICS worked examples) › *`]

**Generic commissions.** `perUnitCommission = clamp(qty × rate, min, max)`;
`percentCommission = clamp(notional × rate, min, max)`. Example: $0.005/share with a $1
minimum is $1 for 100 shares and $5 for 1,000.
[`generic commissions › per unit with minimum and maximum (METRICS worked example)`]

## Dashboard

`packages/core/src/dashboard/`. The dashboard adds no new formulas. It filters trades, converts
them to a display unit, and runs the functions above.

- **Filters** (`filterTrades`): the date range is inclusive and compares each trade's **local
  close date** in the reporting time zone, the same day the calendar uses. Every list filter
  (accounts, symbols (case-insensitive), strategies (`none` = no strategy), tags, results) is
  "any of", and an empty list matches everything. Tags match when the trade has at least one.
- **Display units** (`inUnit`): each trade's net P&L is replaced by its value in the unit, and
  the series, buckets and `summarize` then run unchanged. R uses the stored R-multiple, else
  net ÷ initial risk. % is net ÷ the account's initial balance × 100, summed across trades.
  Ticks use a tick-size table (INR ₹0.05, US equities/options 0.01, common CME roots), and pips
  apply to FOREX only. A trade with no value in the unit is left out and counted
  (`excludedFromUnit`).
- **KPIs** (`kpiValues`): results (net P&L, expectancy, avg/largest win and loss, max
  drawdown) follow the unit. Ratios and counts (win %, profit factor, avg win/loss, day win %,
  streaks, Edge Score) always come from the currency summary, so the units toggle never
  changes which trades count as winners.
- **Equity curve**: in currency it starts at the in-scope accounts' Σ initial balance. In other
  units it starts at 0. Drawdown is measured on that curve.
- **P&L histogram width** (`niceBinWidth`): span ÷ 12 rounded up to 1, 2, 2.5 or 5 × 10ᵏ.
- **Calendar** (`calendarDays`, `monthGrid`): days carry Σ result, trades, win % (break-evens
  excluded) and Σ R. A month is laid out as full weeks (Monday start by default). Cells from
  the neighbouring months carry no stats, so weekly totals never mix months.

**Worked example (the 8 trades above; t1–t4 on account A, t5–t8 on B).** Account B alone nets
0 + 60 + 150 − 30 = **180**. With all trades the KPIs equal the summary: net **280**, win %
**57.14%**, PF **2.2174**, day win % **75%**, Edge Score **70.4**. In R only t1–t4 have a
value (4 left out): net **1R**, equity 1, 3, 2.5, 1, and win % stays 57.14%. The span
−150…200 = 350 ÷ 12 = 29.2 → **₹50 bins**. November 2026 with a Monday start has 6 weeks;
week 2 (Nov 2–8) nets **280** over 4 trading days. ES long 5000 → 5010 = 10 points = **40
ticks**. With a ₹1,000 starting balance the max drawdown is 200 from the 1,300 peak =
**15.38%**.
[`dashboard filters (METRICS worked example) › *`, `dashboard units (METRICS worked example) › *`,
`dashboard KPIs (METRICS worked example) › *`, `P&L calendar (METRICS worked example) › *`,
`buildDashboard (METRICS worked example) › *`]
