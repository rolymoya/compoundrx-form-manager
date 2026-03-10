# Roadmap: Compound Form Manager

## Overview

Six phases that progress from infrastructure to a fully integrated prescriber portal. Foundation and auth must exist before any feature is built. The form builder gates prescriber access. PDF extraction wraps the builder. Prescriber fill closes the core loop using a stubbed PioneerRx adapter. The final phase swaps the stub for the live API, adds the owner dashboard, and polishes the experience for production. Every sensitive external call — Claude and PioneerRx — lives in Supabase Edge Functions throughout.

## Phases

**Phase Numbering:**
- Integer phases (1, 2, 3): Planned milestone work
- Decimal phases (2.1, 2.2): Urgent insertions (marked with INSERTED)

Decimal phases appear between their surrounding integers in numeric order.

- [x] **Phase 1: Foundation** - Supabase schema, RLS, storage bucket, and project bootstrap *(completed 2026-03-09)*
- [x] **Phase 2: Authentication** - Owner and prescriber auth with role-based access control (completed 2026-03-10)
- [ ] **Phase 3: Form Builder** - Drag-and-drop form builder with PioneerRx field mapping and publish gate
- [ ] **Phase 4: PDF Extraction** - Claude-powered PDF-to-form extraction with mandatory owner review
- [ ] **Phase 5: Prescriber Form Fill** - Prescriber fills and submits forms; PioneerRx submission stubbed
- [ ] **Phase 6: PioneerRx Live + Dashboard + Polish** - Live PioneerRx integration, owner dashboard, and production hardening

## Phase Details

### Phase 1: Foundation
**Goal**: The project is running with a properly secured database, storage, and configuration that makes all feature work safe to build on.
**Depends on**: Nothing (first phase)
**Requirements**: FOUND-01, FOUND-02, FOUND-03, FOUND-04
**Success Criteria** (what must be TRUE):
  1. The Next.js 15 app boots locally and all dependencies install without errors or version conflicts
  2. Supabase migrations run cleanly and the `profiles`, `forms`, and `pdf_extractions` tables exist (no `submissions` table)
  3. Row-Level Security policies are active — a logged-in owner cannot read another owner's forms, and a prescriber cannot see draft forms
  4. The PDF storage bucket exists and rejects unauthenticated upload attempts
**Plans:** 2 plans
Plans:
- [ ] 01-01-PLAN.md — Bootstrap Next.js 15 project with dependencies, Supabase client helpers, and middleware
- [ ] 01-02-PLAN.md — Supabase migrations (schema, RLS, storage bucket) and TypeScript type generation

### Phase 2: Authentication
**Goal**: Owners can sign up and log in, prescribers can register via magic-link invite (creating a password and providing pharmacy info), and every route enforces role-based access. Company is notified by email on new prescriber registration.
**Depends on**: Phase 1
**Requirements**: AUTH-01, AUTH-02, AUTH-03, AUTH-04, AUTH-05, AUTH-06, AUTH-07
**Success Criteria** (what must be TRUE):
  1. Owner can create an account with email and password and immediately access the owner area
  2. Owner can invite a prescriber by entering their email, and the prescriber receives a working magic-link
  3. Prescriber clicks the magic-link and lands on a registration page where they create a password and enter pharmacy info (name, address, phone, NPI)
  4. Visiting an owner-only route as a prescriber (or logged-out user) redirects to the correct page
  5. Refreshing the browser does not log the user out
  6. Company receives an email notification with prescriber and pharmacy details upon registration
**Plans:** 4/4 plans complete
Plans:
- [ ] 02-01-PLAN.md — Auth foundation: migration, admin client, validation schemas, auth actions
- [ ] 02-02-PLAN.md — Login/signup pages, auth confirm route, prescriber invite action
- [ ] 02-03-PLAN.md — Prescriber registration page and company notification edge function
- [ ] 02-04-PLAN.md — Role-based middleware and route group layouts with verification

### Phase 3: Form Builder
**Goal**: Owners can create, configure, and publish forms using a drag-and-drop builder with field mapping to PioneerRx, gated by a publish validation check.
**Depends on**: Phase 2
**Requirements**: BLDR-01, BLDR-02, BLDR-03, BLDR-04, BLDR-05, BLDR-06, BLDR-07, BLDR-08, BLDR-09
**Success Criteria** (what must be TRUE):
  1. Owner can create a blank form, add fields from a palette by dragging, and reorder them on the canvas
  2. Owner can configure each field (label, required, placeholder, type-specific options) and map it to an enum-restricted PioneerRx parameter name
  3. Owner can apply a transform (uppercase, lowercase, date_iso) to any mapped field
  4. Attempting to publish a form without all required PioneerRx fields mapped shows a blocking validation error (the Publish button does not proceed)
  5. Owner can publish a form (making it visible to prescribers) and unpublish/archive it afterward
**Plans**: TBD

### Phase 4: PDF Extraction
**Goal**: Owners can upload an existing pharmacy PDF and have Claude extract its fields into the form builder for review and editing before publishing.
**Depends on**: Phase 3
**Requirements**: PDF-01, PDF-02, PDF-03, PDF-04, PDF-05
**Success Criteria** (what must be TRUE):
  1. Owner can upload a PDF (file validated client-side: .pdf extension, application/pdf MIME, correct magic bytes, max 10 MB) and invalid files are rejected with a clear error
  2. After upload, the owner sees real-time extraction progress without polling or page refresh
  3. Extracted fields populate the form builder canvas for the owner to review and edit
  4. The owner cannot publish a form that came from PDF extraction without explicitly confirming the extracted fields (no auto-publish path exists)
**Plans**: TBD

### Phase 5: Prescriber Form Fill
**Goal**: Prescribers can browse published forms, fill them out with validation, and submit — with form data sent to PioneerRx (stubbed) and no submission data persisted in the application database.
**Depends on**: Phase 3
**Requirements**: FILL-01, FILL-02, FILL-03, FILL-04, FILL-05, FILL-06, PRX-07, INFR-01, INFR-02, INFR-03, INFR-04
**Success Criteria** (what must be TRUE):
  1. Prescriber sees a list of active published forms and can select one to fill out
  2. Submitting a form with missing required fields shows inline validation errors without server round-trips
  3. Completing and submitting the form triggers the edge function, and no submission row is written to the Supabase database
  4. On successful submission, prescriber sees a confirmation screen with a timestamp (stub mode returns a mock rxID)
  5. On submission failure, the filled-in form data is preserved so the prescriber can retry without re-entering anything
  6. The prescriber form renders and is usable on a mobile phone screen
**Plans**: TBD

### Phase 6: PioneerRx Live + Dashboard + Polish
**Goal**: The live PioneerRx API is connected, owners have a dashboard to manage forms and prescribers, and the application is production-hardened with error handling and loading states.
**Depends on**: Phase 5
**Requirements**: PRX-01, PRX-02, PRX-03, PRX-04, PRX-05, PRX-06, PRX-08, DASH-01, DASH-02, DASH-03
**Success Criteria** (what must be TRUE):
  1. A completed form submission reaches PioneerRx using SHA512 HMAC authentication and returns a real rxID to the confirmation screen
  2. The prescriber confirmation screen shows the actual rxID returned from PioneerRx (not a stub mock)
  3. Owner can view all forms with their current status (draft / active / archived) in a single dashboard view
  4. Owner can view all invited prescribers and configure pharmacy-level settings (RequestedByEmployeeID, API credentials)
  5. Any unhandled error in the application shows a graceful error boundary page rather than a crash
**Plans**: TBD

## Progress

**Execution Order:**
Phases execute in numeric order: 1 → 2 → 3 → 4 → 5 → 6

| Phase | Plans Complete | Status | Completed |
|-------|----------------|--------|-----------|
| 1. Foundation | 2/2 | Complete | 2026-03-09 |
| 2. Authentication | 4/4 | Complete   | 2026-03-10 |
| 3. Form Builder | 0/TBD | Not started | - |
| 4. PDF Extraction | 0/TBD | Not started | - |
| 5. Prescriber Form Fill | 0/TBD | Not started | - |
| 6. PioneerRx Live + Dashboard + Polish | 0/TBD | Not started | - |

---
*Roadmap created: 2026-02-19*
*Coverage: 45/45 v1 requirements mapped*
