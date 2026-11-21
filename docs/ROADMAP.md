# Roadmap

Status key: [ ] not started · [~] in progress · [x] done (merged + tagged)

- [x] Phase 0 — Foundations (monorepo, CI, Docker, app shell)
- [x] Phase 1 — Auth, accounts, data model
- [ ] Phase 2 — Trade engine & metrics core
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
- **Exchange calendar** is stored per account but unused until Phase 2.
