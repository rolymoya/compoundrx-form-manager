# Project State

## Project Reference

See: .planning/PROJECT.md (updated 2026-02-19)

**Core value:** Prescribers can fill out pharmacy-specific forms online and have the data arrive in PioneerRx without any manual operator intervention.
**Current focus:** Phase 2 — Authentication

## Current Position

Phase: 2 of 6 (Authentication)
Plan: 4 of 4 in current phase (4 complete)
Status: Phase Complete
Last activity: 2026-03-09 — Completed 02-04-PLAN.md (Role-Based Middleware Routing)

Progress: [██████████] 100% (Phase 2)

## Performance Metrics

**Velocity:**
- Total plans completed: 6
- Average duration: 5min
- Total execution time: 0.6 hours

**By Phase:**

| Phase | Plans | Total | Avg/Plan |
|-------|-------|-------|----------|
| 01-foundation | 2 | 11min | 5.5min |
| 02-authentication | 4 | 24min | 6min |

**Recent Trend:**
- Last 5 plans: 01-02 (7min), 02-01 (4min), 02-02 (4min), 02-03 (4min), 02-04 (12min)
- Trend: stable

*Updated after each plan completion*

## Accumulated Context

### Decisions

Decisions are logged in PROJECT.md Key Decisions table.
Recent decisions affecting current work:

- [Init]: No submission data stored in Supabase — PioneerRx is system of record; pass-through architecture only
- [Init]: PioneerRx write API credentials not yet available — stub mode required through Phase 5; do not begin Phase 6 until credentials confirmed
- [Init]: Supabase BAA must be signed before real prescriber data is collected — verify plan tier before Phase 1 is marked complete
- [01-01]: All source artifacts pre-existed in initial commit; plan execution verified correctness and installed runtime dependencies
- [01-01]: Placeholder Supabase keys in .env.local (http://127.0.0.1:54321); Plan 02 will replace with real local values from supabase start
- [01-02]: Local Supabase demo JWTs used for development; real keys only in production
- [01-02]: RLS initPlan caching pattern established: wrap auth.uid() and current_user_role() in (SELECT ...) subqueries
- [02-01]: Used Zod 4 .issues (not .errors) for validation error extraction -- API change from Zod 3
- [02-01]: NPI validation uses regex for digits-only plus exact length(10) constraint
- [02-02]: Used useActionState (React 19) for server action integration in auth pages
- [02-02]: Auth confirm route uses verifyOtp (not exchangeCodeForSession) for invite token handling
- [02-03]: Edge function uses fetch() to Resend REST API (no npm package) since Deno runtime
- [02-03]: Notification failure is non-blocking -- console.error only, registration still succeeds
- [02-03]: Excluded supabase/functions from tsconfig.json for Deno/Node type isolation
- [02-04]: Role read from user_metadata (no DB query per request); RLS provides real security
- [02-04]: Custom invite email template to bypass Supabase verify endpoint and send token_hash directly to app

### Pending Todos

None yet.

### Blockers/Concerns

- [Research]: PioneerRx write endpoint unconfirmed — Enterprise API v1.8.3 is documented as read-only. Contact PioneerRxDataPrograms@PioneerRx.com before Phase 6 planning. The submit-to-pioneerrx adapter interface must be defined in Phase 5 so the stub-to-real swap in Phase 6 is clean.
- [Research]: Supabase BAA required before production use — available on paid plans; confirm project plan tier during Phase 1.

## Session Continuity

Last session: 2026-03-09
Stopped at: Completed 02-04-PLAN.md (Role-Based Middleware Routing) — Phase 2 complete, ready for Phase 3
Resume file: None
