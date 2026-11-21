# Phase 3 — Trade import & broker sync

Branch: `phase/03-trade-import` · Target tag: `v0.4.0-phase03`

## Goal

Get real executions into TradeJournal four ways (file import, manual entry, editing
individual executions, broker API sync), always idempotently, with every bad row reported
and never fatal, and trades rebuilt by the Phase 2 engine afterwards.

## Design

### Core (`packages/core/src/import/`, pure, no I/O)

- `csv.ts` — RFC 4180 parser (quotes, escaped quotes, CR/LF, BOM, `,` `;` tab detection).
- `table.ts` — locate the header row in a sheet (reports often start with title rows),
  normalise header names for alias matching.
- `parse.ts` — dates in many formats (`YYYY-MM-DD`, `DD-MM-YYYY`, `MM/DD/YYYY`,
  `YYYY.MM.DD`, `20261120;093105`, `21-Nov-2026`, ISO with offset, 12/24 h) and numbers
  (thousand separators, currency symbols, parentheses negatives). Local times are converted
  to UTC in the account time zone, DST-aware (`zonedTimeToUtc` in `time.ts`).
- `importer.ts` — the `BrokerImporter` contract and a declarative `defineImporter` with
  header aliases. Every row either yields an `ImportedExecution` or a `RowError`
  (row number + reason + raw values); a bad row never aborts the file.
- `generic.ts` — the **Generic CSV** importer driven by a user column mapping.
- `brokers/*.ts` — Zerodha, Upstox, Angel One, Dhan (tradebooks; charges estimated per
  fill with the Phase 2 Indian charges engine since tradebooks omit them), MT4, MT5,
  NinjaTrader, Tradovate, IBKR (Flex), thinkorswim. `detectImporter(header)` picks one.
- **Dedupe key** — the broker's trade/fill id when present; otherwise a deterministic key
  from the normalised fields plus the occurrence index within the file, so re-importing
  the same file yields the same keys. `(accountId, externalId)` is unique in the DB.

### API

- `POST /api/imports/preview` (multipart) — detect format, return header, sample rows,
  suggested mapping and sample parse errors (drives the column-mapping UI).
- `POST /api/imports` (multipart) — create an `ImportJob`, enqueue it; the worker parses,
  inserts with `skipDuplicates`, rebuilds trades, stores counts + the row error report.
- `GET /api/imports`, `GET /api/imports/:id` — history and error report.
- Executions CRUD under an account; manual trade entry (creates entry/exit executions).
  Every change rebuilds the account's trades.
- Jobs: BullMQ queue `imports` + repeatable `broker-sync`, worker in the API process.
  An inline queue is used in tests and when Redis is unavailable in dev.
- Broker sync: `BrokerConnector` interface (authorize URL → code exchange → fetch fills),
  connectors for **Zerodha Kite Connect** and **Upstox v2** (official APIs). Tokens are
  encrypted at rest with AES-256-GCM (`ENCRYPTION_KEY`). Sync status and last error are
  stored on the connection and shown in the UI.

### Data model (migration 3, with `down.sql`)

- `Execution.source` (`IMPORT | MANUAL | SYNC`).
- `ImportJob`: `broker`, `rowCount`, `importedCount`, `duplicateCount`, `errorCount`,
  `errors` (JSON row report), `mapping` (JSON).
- `BrokerConnection`: `lastError`, `tokenExpiresAt`, `syncEnabled`, `externalAccountId`.

### Web

- New **Import** section: upload wizard (account → file → detected format or column
  mapping → preview → import → live job status → error report download), import history,
  manual trade entry, executions table with edit/delete.
- Settings → Accounts: connect / sync now / disconnect broker, sync status and errors.

## Risks

- Broker export layouts drift and differ by product/version. Importers match headers by
  alias, the golden files are representative layouts, and the Generic mapping is the
  fallback. Recorded as a known gap until validated with real user files.
- Live broker APIs need paid/registered developer apps: connectors are tested against
  recorded API shapes with a stubbed `fetch`, not live accounts.

## Acceptance criteria

- [x] Golden-file test per importer (fixture → approved normalised output)
- [x] Re-importing the same file creates zero duplicates
- [x] Malformed rows are reported (row, reason) and do not abort the import
- [x] Sync failures are stored and visible in the UI
- [x] Manual entry and execution edit/delete rebuild trades
- [x] Lint, typecheck, unit, integration and e2e green locally and in CI

## Outcome

All acceptance criteria verified on 2026-11-22.

- Golden files for all 10 importers + Generic (11 fixtures), each with valid, skipped and
  malformed rows; outputs reviewed line by line (charges hand-checked, time zones incl. MT
  server time). Review caught an MT4 USDJPY P&L in yen; fixed by deriving the multiplier
  from the statement's profit.
- Re-import: integration + e2e prove the second upload adds 0 fills (6 duplicates), also for
  files without broker ids.
- Malformed rows are reported with line, reason and raw values; never fatal (XLSX, binary
  and unknown files fail the job, not the server).
- Sync failures: rejected token, expired session and broker outage set the connection to
  ERROR with a message; the UI shows it; reconnecting clears it.
- Tests: core 212 (99.4% stmts / 96.5% branches), API 13 unit + 71 integration, web 5,
  e2e 25 (desktop + mobile). Migration 3 verified up → down → up. CI run 44940058155 green.
- Known gaps (ROADMAP): representative rather than real broker files; Fyers/Groww/ICICI/
  Webull/cTrader importers and Dhan/Angel/Fyers connectors not built; live broker APIs
  untested; MT5 cross-currency pairs and swap credits.
