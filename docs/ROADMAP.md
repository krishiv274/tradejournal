# Roadmap

Status key: [ ] not started · [~] in progress · [x] done (merged + tagged)

- [x] Phase 0 — Foundations (monorepo, CI, Docker, app shell)
- [x] Phase 1 — Auth, accounts, data model
- [x] Phase 2 — Trade engine & metrics core
- [x] Phase 3 — Trade import & broker sync
- [x] Phase 4 — Dashboard
- [ ] Phase 5 — Trade log & trade detail
- [ ] Phase 6 — Daily journal
- [ ] Phase 7 — Reports & analytics
- [ ] Phase 8 — Strategies (playbooks) & Progress Tracker
- [ ] Phase 9 — Notebook
- [ ] Phase 10 — Trade Replay
- [ ] Phase 11 — Backtesting
- [ ] Phase 12 — AI assistant
- [ ] Phase 13 — Prop firm tracking
- [ ] Phase 14 — Spaces, learning hub, community
- [ ] Phase 15 — Plans, billing, admin, hardening (v1.0.0)

## Known gaps

- **OAuth (GitHub/Google)** is implemented and tested up to the provider redirect, but not
  against live providers (needs real client credentials).
- **Email verification** is not enforced; users can sign in right after sign-up.
- **Email change** is not supported in settings yet.
- **Seed fees** are flat approximations; the real Indian charges engine (STT, GST, stamp
  duty, exchange fees) arrives with the trade engine and importers (Phases 2–3).
- **Exchange calendars** (holidays, session times) are stored per account but not yet used;
  daily buckets use calendar dates in the account time zone.
- **MAE/MFE** are computed from price bars by core, but no market-data source exists yet
  (Phase 10). Seed values are synthetic.
- **Indian charges** cover NSE/BSE equity, F&O; currency and commodity segments are not modelled.
- **Rebuild** after manual edits runs inside the request (imports and syncs already run as jobs).
- **Broker file layouts** come from representative exports, not real user files. Importers match
  headers by alias and need validating with real Zerodha/Upstox/Angel/Dhan/MT/NinjaTrader/
  Tradovate/IBKR/thinkorswim exports; Generic mapping is the fallback.
- **Not yet supported:** Fyers, ICICI Direct, Webull and cTrader importers; MT5 HTML
  reports (export XLSX instead); multi-sheet workbooks (first sheet only).
- **API sync** exists for Zerodha and Upstox only. It is tested against recorded API shapes with a
  stubbed fetch, not live accounts (needs registered developer apps). Dhan, Angel SmartAPI and
  Fyers connectors are not built.
- **Brokerage plans** are one generic discount-broker schedule; per-broker plans (e.g. Groww
  charging on delivery) are not modelled, so estimated charges can differ from contract notes.
- **MetaTrader:** MT5 pairs quoted outside the account currency need a multiplier override; swap
  credits are dropped.
- **Dashboard** loads every in-scope trade per request; fine at journal scale, paging and
  caching come with the Phase 15 performance pass. The **Progress Tracker** widget shows
  adherence from existing checks; creating rules and checking them off arrives in Phase 8.
  **Ticks** use a static tick-size table (INR 0.05, US equities 0.01, common CME roots); other
  contracts show no tick value. Recent trades are not links yet (trade detail is Phase 5).
