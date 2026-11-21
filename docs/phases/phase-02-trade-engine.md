# Phase 2 — Trade engine & metrics core

Branch: `phase/02-trade-engine` · Target tag: `v0.3.0-phase02`

## Goal

`packages/core` turns raw executions into trades and trades into every metric the product
reports. It is pure TypeScript with no I/O, uses Decimal only, is documented formula by
formula in `docs/METRICS.md`, and is covered by worked-example and property tests. The API
uses the engine to rebuild an account's trades from its executions.

## Modules (`packages/core/src`)

| Module          | Responsibility                                                                   |
| --------------- | -------------------------------------------------------------------------------- |
| `money.ts`      | Decimal clone with 40-digit precision (division-safe for numeric(28,10) values)  |
| `aggregate.ts`  | executions → trades: position lifecycle, scale in/out, partial fills, flips,     |
|                 | shorts, open positions, fee allocation, FIFO / LIFO / weighted-average costing   |
| `multileg.ts`   | groups legs sharing a `legGroup` (spreads, straddles, condors) into one position |
| `charges.ts`    | Indian charges (brokerage, STT, exchange, SEBI, GST, stamp duty) per segment;    |
|                 | generic per-unit / percent commission models                                     |
| `metrics.ts`    | summary stats: net/gross, win %, PF, avg win/loss, largest, streaks, expectancy, |
|                 | R, drawdown (max/avg/%), recovery factor, volume, MAE/MFE, consistency           |
| `edge-score.ts` | composite 0–100 "Edge Score" (PF 25, avg W/L 20, max DD 20, win % 15, RF 10,     |
|                 | consistency 10)                                                                  |
| `series.ts`     | equity curve, drawdown series, daily + cumulative P&L in the account time zone   |
| `buckets.ts`    | hour-of-day, day-of-week, duration buckets; P&L and R distributions              |
| `time.ts`       | DST-safe local date/hour/weekday via `Intl` for any IANA zone                    |
| `excursion.ts`  | MAE/MFE from price bars; exit efficiency (actual vs potential)                   |
| `units.ts`      | display units: currency, %, R, points, ticks, pips                               |

## Data model changes (migration 2, with `down.sql`)

- `Execution.legGroup`, `Trade.legGroup` (multi-leg grouping), `Trade.openQuantity`.
- New `TradeFill (tradeId, executionId, quantity, role)` join table replaces
  `Execution.tradeId`: a flip execution belongs to two trades (closes one, opens the next).

## API

- `services/trade-builder.ts`: rebuild an account's trades from its executions with the
  account's costing method, preserving user annotations (notes, tags, strategy, rating,
  initial risk, screenshots) keyed by the trade's first execution.
- Changing an account's P&L method triggers a rebuild.
- The seed generates executions (scale-ins, partial exits, flips, an options spread) and
  builds trades through the engine.

## Definitions that need a decision (ADRs)

- Win % excludes break-even trades; expectancy = net P&L ÷ all trades.
- Daily P&L buckets a trade by its close date in the account's time zone.
- Consistency = profitable days ÷ trading days.
- Edge Score sub-score scaling (caps) documented in METRICS.md.

## Risks

- Charge rates change over time; the schedule is data with an `effectiveFrom` date and is
  labelled an estimate, not tax advice.
- Rebuild must not lose annotations; covered by an integration test.

## Acceptance criteria

- [ ] ≥95% coverage (lines, branches, functions, statements) on `packages/core`
- [ ] Every formula in `docs/METRICS.md` has a worked example mirrored by a named test
- [ ] Property tests: Σ trade P&L == cash-flow P&L; closed-trade P&L independent of costing
      method; quantities and fees fully allocated; daily sum == total
- [ ] DST and timezone edge cases tested (New York spring/fall, Kolkata +5:30, midnight)
- [ ] API rebuild uses the engine; annotations survive a rebuild
- [ ] Lint, typecheck, unit, integration and e2e green locally and in CI
