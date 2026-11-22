# Phase 4 — Dashboard

Branch: `phase/04-dashboard` · Target tag: `v0.5.0-phase04`

## Goal

Make the dashboard where traders land each day. It should be customizable: up to five KPI
widgets picked from every KPI, a grid of widgets the user can rearrange and resize, global
filters, a units toggle and privacy mode. Every number comes from `packages/core`, so the
dashboard and later reports always agree.

## Design

### Core (`packages/core/src/dashboard/`, pure)

- `filters.ts`: the `DashboardFilters` model (date range in the reporting time zone,
  accounts, symbols, side, strategies, tags (any-of), result win/loss/break-even) and
  `filterTrades`.
- `kpis.ts`: the KPI catalog (key, label, format kind: money/percent/ratio/count/duration/R)
  and `kpiValues(summary, edge)`, which maps every catalog key to a value. It reuses
  `summarize` and `edgeScore` and computes nothing new.
- `units.ts`: `tradeValue(trade, unit)` gives one trade's result in currency / % / R /
  points / ticks / pips through `toUnits`. It finds tick sizes in a small table (NSE/BSE
  0.05, US equities 0.01, common CME roots) and pip sizes for FOREX. A trade with no value
  in the chosen unit is left out of that unit's series, and the response counts how many
  were left out.
- `calendar.ts`: `monthGrid(daily, year, month, weekStart)` returns weeks × 7 cells, each
  week with a total. `advancedDay` adds win %, trade count and R per day.
- `series.ts` additions: drawdown points aligned with the equity curve, and daily series in
  the chosen unit.

### Shared (`packages/shared/src/dashboard.ts`)

- zod schemas for the filter query string, the dashboard response and the **layout**:
  `{ kpis: KpiKey[] (≤ 5), widgets: { id, type, w: 4|6|8|12, h: 1|2 }[] }`. Widget types:
  `calendar`, `calendar-advanced`, `equity-curve`, `cumulative-pnl`, `daily-pnl`,
  `distribution`, `drawdown`, `win-loss`, `edge-score`, `progress`, `trades`.
- `DEFAULT_LAYOUT`.

### API

- `GET /api/dashboard?…filters&unit=` loads the user's closed trades in scope (archived
  accounts excluded) and filters, summarises and buckets them with core. One response feeds
  every widget. Money values are decimal strings.
- **Currency rule:** amounts are never summed across currencies. When the accounts in scope
  hold more than one currency, the response uses `currency` (query), else the user's
  currency if present, else the currency with the most trades. It also lists the other
  currencies so the UI can switch between them.
- Time zone: the user's time zone for calendar days and date filters.
- `GET /api/dashboard/options`: accounts, symbols, strategies and tags for the filter bar.
- `GET/POST /api/dashboard/templates`, `PATCH/DELETE /api/dashboard/templates/:id`. The
  first GET creates a "Default" template. Exactly one template per user is the default; the
  server keeps it that way, and deleting the last template is rejected.

### Web

- Filter bar (date presets + custom range, multi-selects, side, result), units toggle, a
  privacy toggle (masks money and balances, keeps percentages and ratios, saved per browser)
  and a template switcher (new / rename / duplicate / delete / set default).
- KPI row: up to five cards, picked in edit mode.
- Widget grid on a 12-column CSS grid. Edit mode: drag-and-drop through `@dnd-kit/sortable`
  (pointer and keyboard), width/height steps, remove/add widgets. Saving PATCHes the template
  layout.
- Charts use Recharts with theme tokens. Decimal strings become numbers only for pixel
  positions. Labels and tooltips format the original strings.
- Widgets: standard and advanced P&L calendar (month navigation, weekly totals), equity
  curve, cumulative P&L, daily P&L bars, distribution (P&L / R histogram, day of week, hour,
  holding time), drawdown, win vs loss, Edge Score radar with components, Progress Tracker
  (rule adherence heatmap from `ProgressCheck`; rule editing arrives in Phase 8) and a recent
  trades table.

### Data model

No migration: `DashboardTemplate.layout` (JSON) already exists, and the layout is validated by
the shared schema.

## Risks

- Decimal → number for chart geometry: display only, never used for math (ADR).
- Loading every in-scope trade per request is fine at journal scale (thousands of trades).
  Pagination, indexes and caching come in the Phase 15 performance pass.
- Tick sizes from a static table can be wrong for unusual contracts. Those trades show no
  tick value instead of a wrong one.

## Acceptance criteria

- [x] Widget values equal `packages/core` outputs on fixtures (API integration test on the
      METRICS worked-example trades, plus core unit tests)
- [x] Layout persistence: templates saved, reloaded, default switching (integration + e2e)
- [x] e2e: filters change KPI values; privacy mode masks money; layout edit persists
- [x] User isolation on dashboard and template routes
- [x] Lint, typecheck, unit, integration and e2e green locally

## Outcome

Built as planned. Core `buildDashboard` feeds one API response; the web app formats and
charts it. API parity test: every KPI, the equity and drawdown series, daily and calendar
buckets equal core's output on the METRICS 8-trade book. Deviations: recharts pinned to 3.10.1
(3.11.0 was under two weeks old); the e2e suite needed a 4-worker local cap (ADR-028). CI
results are not available yet (pushing is up to you).
