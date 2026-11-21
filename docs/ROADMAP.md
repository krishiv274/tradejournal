# Roadmap

Status key: [ ] not started · [~] in progress · [x] done (merged + tagged)

- [x] Phase 0 — Foundations (monorepo, CI, Docker, app shell)
- [x] Phase 1 — Auth, accounts, data model
- [x] Phase 2 — Trade engine & metrics core
- [ ] Phase 3 — Trade import & broker sync
- [ ] Phase 4 — Dashboard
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
- **Rebuild** runs synchronously inside the request; large accounts will move to a job (Phase 3).
