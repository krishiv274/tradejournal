# Phase 1 — Auth, accounts, data model

Branch: `phase/01-auth-accounts` · Target tag: `v0.2.0-phase01`

## Goal

A user can sign up, log in, log out, reset a forgotten password and (when credentials are
configured) sign in with GitHub or Google. They manage their profile and preferences
(timezone, currency, default P&L method, theme) and any number of trading accounts
(live/demo/prop) with archive/unarchive. The full domain schema exists with a reversible
migration, and a seed script creates a demo user with realistic trades.

UI direction (user request): fluid, animated UI with a **purple and true-black OLED** theme.

## Key decisions (recorded as ADRs in `docs/DECISIONS.md`)

- **Auth: Better Auth** (`better-auth@1.7.20`) mounted in Fastify at `/api/auth/*`, with its
  Prisma adapter. Email+password (scrypt), DB sessions in an httpOnly cookie, password reset
  via a `Mailer` seam, GitHub/Google OAuth enabled only when client id + secret are set.
- **Same-origin API via Next rewrites.** The browser only talks to the web origin;
  `/api/*` is proxied to the Fastify service. No cross-site cookies, no CORS for app calls,
  OAuth callbacks land on the public web origin.
- **Model naming.** The domain `Account` (trading account) keeps its spec name; Better Auth's
  OAuth-link table is renamed `AuthAccount`.
- **Numeric precision.** Quantities/prices/money are Postgres `numeric(28,10)`; R-multiple
  `numeric(12,4)`.
- **Reversible migrations.** Each migration ships a generated `down.sql`; a verify script
  applies up → down → up on a scratch database (run in CI).
- **Mail.** `SMTP_URL` → nodemailer; otherwise a console mailer logs links. Mailpit added to
  docker-compose for local inspection (`http://localhost:8025`).
- **Client data layer.** TanStack Query for caching + optimistic mutations (fluid UI).

## Files to add / change

- `packages/db`: full `schema.prisma` (auth tables + entire domain model from the spec),
  first migration + `down.sql`, `scripts/verify-migrations.ts`.
- `packages/shared`: zod schemas for user settings, account create/update, enums
  (account type/status, P&L method, theme, currencies), timezone validation; env additions
  (`BETTER_AUTH_SECRET`, `APP_URL`, OAuth ids, `SMTP_URL`, `MAIL_FROM`).
- `packages/core`: `roundTripPnl` (gross/net for a single entry+exit), documented in METRICS.
- `apps/api`: `auth.ts`, `mailer.ts`, session plugin (`request.user`), routes `me`,
  `accounts`, `trades/summary`; `seed.ts`; integration tests against real Postgres
  (auth flows, password reset, CRUD, user isolation, archive semantics).
- `apps/web`: auth pages (`/login`, `/signup`, `/forgot-password`, `/reset-password`),
  protected `(app)` layout, user menu + logout, `/settings` (Profile, Preferences, Accounts,
  Security), OLED purple tokens, motion utilities, TanStack Query provider, e2e happy path.
- CI: integration job runs migrations, migration verify, API integration tests and seed;
  e2e job gets Postgres and boots the API.

## Data model changes

New: User, Session, AuthAccount, Verification, Account, Execution, Trade, Tag, TradeTag,
Strategy, StrategyRuleGroup, StrategyRule, TradeRuleCheck, MissedTrade, DailyJournal, Note,
NoteFolder, ProgressRule, ProgressCheck, DashboardTemplate, ReportPreset, ImportJob,
BrokerConnection, PropFirmAccount, PropEvaluation, PropPayout, BacktestSession,
BacktestTrade, ReplaySession, AiConversation, AiMessage, AiCreditLedger, Space,
SpaceMember, SpaceComment, Course, Lesson, AuditLog. Every user-owned row carries `userId`
(indexed) so isolation is a single `where` clause.

## Risks

- Better Auth ↔ Fastify bridging (body/headers/set-cookie). Covered by integration tests.
- OAuth cannot be verified end-to-end without real provider credentials → tested up to the
  provider redirect; noted as a known gap.
- E2E now needs Postgres + API in CI; slower job.

## Acceptance criteria

- [x] Sign-up / login / logout / password reset work (integration + e2e)
- [x] OAuth providers configurable; redirect to provider verified in tests
- [x] User settings (timezone, currency, P&L method, theme) persist and validate
- [x] Multi-account CRUD incl. archive/unarchive
- [x] User isolation tests pass (user A cannot read/modify user B's data)
- [x] Archiving an account hides its data from dashboard queries but retains it
- [x] Full Prisma schema + reversible migration, verified on a fresh DB
- [x] Seed produces a demo user with realistic sample trades
- [x] Lint, typecheck, unit, integration and e2e green locally and in CI

## Outcome

All acceptance criteria verified on 2026-11-21. Local (Windows, Docker): format, lint and
typecheck clean; 70 unit tests (core 100% coverage); 36 API integration tests against
Postgres (auth flows, password reset, OAuth redirect, settings, accounts CRUD, user
isolation, archive retention, seed); `migrate:verify` up → down → up OK; 19 Playwright
tests on desktop + mobile (3 viewport-specific skips), including the full sign-up →
account → settings → archive → logout → login journey. Password-reset email confirmed
delivered through Mailpit over SMTP. CI run 44893708944 green on all three jobs.
OAuth was verified only up to the provider redirect (no live credentials); see ROADMAP gaps.
