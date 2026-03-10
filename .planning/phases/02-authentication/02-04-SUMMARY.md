---
phase: 02-authentication
plan: 04
subsystem: auth
tags: [middleware, role-based-routing, next-route-groups, supabase-auth]

# Dependency graph
requires:
  - phase: 02-authentication (plans 01-03)
    provides: auth actions, signup/login pages, invite flow, registration page
provides:
  - Role-based middleware routing (owner vs prescriber)
  - Protected route group layouts for (owner) and (prescriber)
  - Placeholder dashboard and forms pages
  - Complete end-to-end auth flow verification
affects: [03-form-builder, 04-form-rendering]

# Tech tracking
tech-stack:
  added: []
  patterns: [route-group-layouts, middleware-role-routing, user-metadata-role-check]

key-files:
  created:
    - src/app/(owner)/layout.tsx
    - src/app/(owner)/dashboard/page.tsx
    - src/app/(prescriber)/layout.tsx
    - src/app/(prescriber)/forms/page.tsx
    - supabase/templates/invite.html
  modified:
    - src/lib/supabase/middleware.ts
    - supabase/config.toml

key-decisions:
  - "Role read from user_metadata (no DB query per request); RLS provides real security"
  - "Custom invite email template to bypass Supabase verify endpoint and send token_hash directly to app"

patterns-established:
  - "Route groups (owner)/(prescriber) for organizational separation; middleware handles access control"
  - "Middleware role routing: read user_metadata.role, redirect cross-role access to role home"

requirements-completed: [AUTH-04]

# Metrics
duration: 12min
completed: 2026-03-09
---

# Phase 2 Plan 4: Role-Based Middleware Routing Summary

**Middleware role-based routing with owner/prescriber route groups, verified end-to-end across full auth flow**

## Performance

- **Duration:** 12 min
- **Tasks:** 2
- **Files modified:** 7

## Accomplishments
- Updated middleware to enforce role-based routing using user_metadata.role
- Created owner route group with /dashboard placeholder page (includes invite form and sign out)
- Created prescriber route group with /forms placeholder page (includes sign out)
- Full end-to-end auth flow verified: signup, login, invite, registration, role enforcement, session persistence

## Task Commits

Each task was committed atomically:

1. **Task 1: Role-based middleware and route group layouts** - `5f026df` (feat)
2. **Task 2: Verify full auth flow end-to-end** - human-verified (checkpoint, no code changes)

**Additional fix during verification:** `9a764e8` (fix) - custom invite email template

## Files Created/Modified
- `src/lib/supabase/middleware.ts` - Role-based route enforcement via user_metadata.role
- `src/app/(owner)/layout.tsx` - Owner route group pass-through layout
- `src/app/(owner)/dashboard/page.tsx` - Owner dashboard with sign out and invite form
- `src/app/(prescriber)/layout.tsx` - Prescriber route group pass-through layout
- `src/app/(prescriber)/forms/page.tsx` - Prescriber forms placeholder with sign out
- `supabase/templates/invite.html` - Custom invite email template sending token_hash directly to app
- `supabase/config.toml` - Updated site_url, redirect URLs, custom email template path

## Decisions Made
- Role read from user_metadata (no DB query per request); RLS provides real security
- Custom invite email template to bypass Supabase verify endpoint and send token_hash directly to app

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Custom invite email template to bypass Supabase verify endpoint**
- **Found during:** Task 2 verification (invite flow testing)
- **Issue:** Default Supabase invite email routed through /auth/v1/verify which did not correctly redirect to the app's /auth/confirm route
- **Fix:** Created custom invite.html template that sends token_hash directly to the app's /auth/confirm endpoint, bypassing Supabase's verify endpoint. Updated supabase/config.toml with site_url, redirect URLs, and custom template path.
- **Files modified:** supabase/templates/invite.html, supabase/config.toml
- **Verification:** Invite link now correctly routes through app's auth confirm handler
- **Committed in:** 9a764e8

---

**Total deviations:** 1 auto-fixed (1 blocking)
**Impact on plan:** Fix was necessary for invite flow to work correctly. No scope creep.

## Issues Encountered
None beyond the invite template deviation documented above.

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- Full authentication system complete: signup, login, invite, registration, role-based routing
- Owner and prescriber placeholder pages ready to be replaced with real features
- Phase 3 (Form Builder) can begin -- owner dashboard ready for form management UI
- Phase 4 (Form Rendering) can begin -- prescriber forms page ready for form display

## Self-Check: PASSED

All 7 files verified present. Both commits (5f026df, 9a764e8) verified in git history.

---
*Phase: 02-authentication*
*Completed: 2026-03-09*
