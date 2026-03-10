---
phase: 02-authentication
plan: 01
subsystem: auth
tags: [supabase, zod, server-actions, migration, validation]

# Dependency graph
requires:
  - phase: 01-foundation
    provides: "Supabase client helpers (server.ts), database schema (profiles table), middleware"
provides:
  - "pharmacy_name and pharmacy_address columns on profiles table"
  - "Admin client with service-role key for admin auth operations"
  - "Zod validation schemas for login, signup, invite, and registration forms"
  - "Server Actions: signUp, signIn, signOut with role-based routing"
affects: [02-authentication, 03-forms]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Admin client pattern: server-only guard + service_role key for admin operations"
    - "Server Action validation: parse FormData with Zod safeParse before Supabase calls"
    - "Role metadata: pass role in signUp options.data for handle_new_user trigger"

key-files:
  created:
    - supabase/migrations/00004_pharmacy_columns.sql
    - src/lib/supabase/admin.ts
    - src/lib/validations/auth.ts
    - src/lib/validations/registration.ts
    - src/actions/auth.ts
  modified:
    - src/types/database.ts

key-decisions:
  - "Used Zod .issues (not .errors) for error extraction -- Zod 4 API change from Zod 3"
  - "NPI validation uses regex for digits-only plus exact length(10) constraint"

patterns-established:
  - "Admin client: import 'server-only' + createClient with SERVICE_ROLE_KEY and no session persistence"
  - "Auth Server Actions: FormData -> Zod safeParse -> Supabase auth call -> revalidatePath -> redirect"

requirements-completed: [AUTH-01, AUTH-05, AUTH-06]

# Metrics
duration: 4min
completed: 2026-03-09
---

# Phase 2 Plan 1: Auth Foundation Summary

**Database migration for pharmacy columns, admin client with server-only guard, Zod validation schemas, and owner auth server actions (signUp/signIn/signOut)**

## Performance

- **Duration:** 4 min
- **Started:** 2026-03-10T02:11:41Z
- **Completed:** 2026-03-10T02:15:18Z
- **Tasks:** 2
- **Files modified:** 6

## Accomplishments
- Added pharmacy_name and pharmacy_address columns to profiles table with role index
- Created admin client isolated with server-only import guard for service-role operations
- Built Zod validation schemas for all auth forms (login, signup, invite, registration)
- Implemented signUp, signIn, signOut server actions with role-based redirect routing

## Task Commits

Each task was committed atomically:

1. **Task 1: Database migration and admin client** - `0d0d2f1` (feat)
2. **Task 2: Validation schemas and auth server actions** - `365b96a` (feat)

## Files Created/Modified
- `supabase/migrations/00004_pharmacy_columns.sql` - Adds pharmacy_name, pharmacy_address columns and role index
- `src/lib/supabase/admin.ts` - Service-role admin client with server-only guard
- `src/lib/validations/auth.ts` - Zod schemas: loginSchema, signupSchema, inviteSchema with types
- `src/lib/validations/registration.ts` - Zod schema: registrationSchema with password confirmation refine
- `src/actions/auth.ts` - Server Actions: signUp (owner), signIn (role-based redirect), signOut
- `src/types/database.ts` - Regenerated with pharmacy columns

## Decisions Made
- Used Zod 4's `.issues` property (not `.errors`) for validation error extraction -- Zod 4 renamed this from Zod 3
- NPI number validation uses both `.length(10)` and `.regex(/^\d{10}$/)` for strict 10-digit enforcement

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Fixed Zod 4 error property name**
- **Found during:** Task 2 (Validation schemas and auth server actions)
- **Issue:** Plan used `parsed.error.errors[0].message` but Zod 4 renamed `errors` to `issues`
- **Fix:** Changed to `parsed.error.issues[0].message` in both signUp and signIn actions
- **Files modified:** src/actions/auth.ts
- **Verification:** `npx tsc --noEmit` passes with zero errors
- **Committed in:** 365b96a (Task 2 commit)

---

**Total deviations:** 1 auto-fixed (1 bug fix)
**Impact on plan:** Necessary for TypeScript compilation. No scope creep.

## Issues Encountered
None

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- Auth foundation complete: migration, admin client, schemas, and server actions ready
- Plan 02 can build invite flow using admin client and validation schemas
- Plan 03 can build login/signup UI pages consuming the server actions
- SUPABASE_SERVICE_ROLE_KEY env var must be set when admin client is first used (already available from local Supabase)

## Self-Check: PASSED

All 6 created files verified present. Both task commits (0d0d2f1, 365b96a) verified in git log.

---
*Phase: 02-authentication*
*Completed: 2026-03-09*
