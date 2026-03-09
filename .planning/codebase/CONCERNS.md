# Codebase Concerns

**Analysis Date:** 2026-02-19

## Overview

This is a pre-implementation project (architecture and planning phase complete, source code not yet written). Concerns reflect **planned architectural risks**, **edge case handling gaps**, and **operational dependencies** identified in the design document.

---

## Tech Debt & Design Gaps

### 1. PioneerRx Integration Stubbed Until Credentials Available

**Issue:** The entire PioneerRx submission flow (`submit-to-pioneerrx` edge function) is currently stubbed with mock responses.

**Files affected:**
- `supabase/functions/submit-to-pioneerrx/index.ts` (planned)

**Current state:**
- Edge function returns mock success without actual delivery verification
- No retry logic when credentials become available
- Prescribers may not realize submissions are not reaching the pharmacy system
- Since form data is not persisted, failed submissions cannot be retried from server side

**Impact:**
- Data loss if form data sent to stub but never actually transmitted (prescriber believes it succeeded)
- Testing and validation delayed until real API credentials obtained
- No error handling for API failures that will need to be built later

**Fix approach:**
1. Implement credential validation in edge function startup
2. Add a "status check" endpoint to verify delivery for stuck submissions
3. Create migration script to retry failed submissions once real credentials loaded
4. Implement exponential backoff + persistent queue for failed sends
5. Add monitoring/alerting for submission status mismatches

---

### 2. Role Synchronization Between JWT Metadata and profiles Table

**Issue:** Role is stored in two places: JWT `user_metadata.role` and `profiles.role` table. Inconsistencies possible if not carefully maintained.

**Files affected:**
- `supabase/migrations/00001_initial_schema.sql` (handle_new_user trigger)
- `src/middleware.ts` (reads from JWT)
- RLS policies (read from profiles table)

**Current behavior:**
- Middleware trusts JWT role without verifying against profiles table
- If user_metadata corrupted or tampered, role bypass possible
- Prescriber with owner role in JWT could access owner routes if middleware trusts it blindly

**Impact:**
- Potential privilege escalation if JWT role differs from profiles table
- Silent authorization failures if sync breaks during user creation
- Debugging difficult when roles diverge

**Fix approach:**
1. Always use `profiles.role` as authoritative source (not JWT)
2. Middleware should validate JWT role matches profiles table on each request (or cache with TTL)
3. Add constraint: require profiles row to exist before allowing any authenticated access
4. Create audit log for role changes
5. Add periodic sync check to detect divergence

---

### 3. PDF Extraction Quality Not Validated Before Publishing

**Issue:** Claude-extracted PDF fields are stored and can be published without validation that extraction was accurate.

**Files affected:**
- `supabase/functions/extract-pdf-fields/index.ts` (planned)
- `src/components/forms/upload/FieldReviewEditor.tsx` (planned)
- `src/actions/forms.ts` (planned)

**Current design:**
- Owner reviews extracted fields visually, but no automated validation
- Malformed JSON or missing required fields could slip through if owner misses error
- No comparison with original PDF to detect extraction failures

**Impact:**
- Invalid forms published with incomplete fields
- Prescribers see broken forms, creating support burden
- No way to retroactively fix published forms with bad extraction

**Fix approach:**
1. Run Zod validation on extracted schema before showing preview (already planned, but add error boundaries)
2. Add extraction quality score from Claude (confidence level per field)
3. Flag low-confidence fields in FieldReviewEditor with visual warning
4. Require owner confirmation for "publish despite warnings"
5. Create test form submission in background to validate field types work
6. Store extraction confidence in pdf_extractions for auditing

---

### 4. No Rate Limiting on PDF Upload and Edge Function Invocation

**Issue:** No rate limiting on PDF uploads or Claude API calls through edge functions.

**Files affected:**
- `src/components/forms/upload/PdfUploader.tsx` (planned)
- `supabase/functions/extract-pdf-fields/index.ts` (planned)

**Risk:**
- Owner could spam PDF uploads, exhausting Claude API quota
- Each PDF → expensive Claude API call (document blocks: $0.80/1M input tokens)
- No per-owner or per-form quotas
- Cost could spiral quickly with malicious or accidental spam

**Impact:**
- Uncontrolled API spend (Claude extraction is expensive)
- Service degradation if quotas hit mid-month
- No audit trail for who consumed quota

**Fix approach:**
1. Implement rate limiting: max 10 PDFs/hour per owner
2. Validate PDF size before upload (max 10MB)
3. Add extraction quota per owner (e.g., 100/month)
4. Log all extractions with user ID, file size, token count
5. Implement soft quota warning before hitting limit
6. Add admin dashboard showing extraction spend by owner

---

### 5. Form Schema Version Management Incomplete

**Issue:** Forms have a `version` field but versioning/rollback strategy not defined.

**Files affected:**
- `forms.schema` (JSONB) and `forms.version` (INTEGER)

**Current behavior:**
- When owner edits form, old version lost (overwrite)
- No history/audit trail of form changes

**Impact:**
- Accidental form edits cannot be undone
- Compliance issues: pharmacy regulations may require form history

**Fix approach:**
1. Create `form_versions` table: `id, form_id, version_num, schema, created_at, created_by`
2. On form update, insert row into form_versions instead of overwriting
3. Implement form rollback: owner can select historical version to reactivate
4. Add form history view in owner dashboard

---

### 6. No Idempotency Protection for PioneerRx Submission

**Issue:** `submit-to-pioneerrx` edge function lacks idempotency protection.

**Files affected:**
- `supabase/functions/submit-to-pioneerrx/index.ts` (planned)

**Risk:**
- If edge function retries or prescriber double-clicks submit, data sent to PioneerRx twice
- PioneerRx may create duplicate prescriptions
- No way to guarantee exactly-once delivery

**Impact:**
- Duplicate records in pharmacy system
- Prescribers confused by multiple submissions
- PioneerRx may reject duplicates, failing valid submission

**Fix approach:**
1. Generate client-side idempotency key (UUID) on form submit, include in edge function request
2. Include idempotency key in PioneerRx request headers
3. Disable submit button after first click to prevent double-submission
4. Edge function checks PioneerRx response for duplicate indicators
5. Document that PioneerRx API must support idempotency key handling

---

## Known Gaps & Risks

### 7. Realtime Subscription Reconnection Handling Unclear

**Issue:** ExtractionProgress uses Supabase Realtime to poll extraction status, but reconnection/timeout handling not specified.

**Files affected:**
- `src/components/forms/upload/ExtractionProgress.tsx` (planned)
- `src/hooks/useExtractionPoller.ts` (planned)

**Gaps:**
- What happens if Realtime disconnects during long extraction?
- Does component auto-reconnect or show error?
- Can prescriber proceed before extraction completes?

**Impact:**
- User left waiting indefinitely without feedback
- Unclear if extraction actually failed or just connection dropped

**Fix approach:**
1. Implement exponential backoff reconnection with max retries (3)
2. Show "Connection lost, retrying..." message after 2 seconds of no status update
3. Add 5-minute timeout: if extraction not completed, fail with error
4. Add fallback polling via REST API if Realtime drops
5. Log connection errors for debugging

---

### 8. (Removed — no longer applicable with stateless submission model)

---

### 9. PDF Upload Storage Not Cleaned Up After Extraction

**Issue:** PDF files uploaded to `pdf-uploads` storage are never deleted.

**Files affected:**
- `src/components/forms/upload/PdfUploader.tsx` (planned)
- Storage bucket cleanup policy (none planned)

**Risk:**
- Storage usage grows unbounded with each uploaded PDF
- Supabase charges for storage; costs accumulate
- Old PDFs may contain sensitive info; retention not managed

**Impact:**
- Unnecessary storage costs
- Data retention/privacy compliance issue
- Difficult audit trail if PDFs not cleaned up per policy

**Fix approach:**
1. Add deletion policy: delete PDF after extraction completes (success or failure)
2. If owner needs to re-extract, keep original PDF for N days (e.g., 30)
3. Add storage usage dashboard to owner dashboard
4. Implement automatic cleanup function: delete PDFs older than 30 days
5. Allow owner to manually delete specific PDFs

---

### 10. No Audit Trail for Form Changes

**Issue:** No record of who changed what and when in forms.

**Files affected:**
- Database schema (no audit tables planned)
- Server actions don't log changes

**Impact:**
- Cannot debug form modification issues
- Compliance (pharmacy likely requires audit logs)
- Impossible to answer "who removed this field from the form?"

**Note:** Form submission data is intentionally not stored (security decision). Audit trail for submissions relies on PioneerRx's own logging. Only form configuration changes need local audit tracking.

**Fix approach:**
1. Create `form_changes` table: `id, form_id, changed_by, change_type, old_value, new_value, created_at`
2. Add audit logging trigger in Supabase for form updates
3. Store user ID in `created_by` / `updated_by` columns
4. Add audit log viewer in owner dashboard

---

## Security Considerations

### 11. PDF File Type Validation Missing

**Issue:** PDF uploader accepts any file; no validation that uploaded file is actually a PDF.

**Files affected:**
- `src/components/forms/upload/PdfUploader.tsx` (planned)

**Risk:**
- Attacker uploads malicious file (not a PDF)
- Claude API receives non-PDF, fails or returns garbage
- Malformed file could cause DoS or resource exhaustion

**Impact:**
- Service disruption
- API quota wasted on invalid files
- Potential for exploit

**Fix approach:**
1. Client-side: validate file extension (.pdf only)
2. Server-side: validate MIME type (application/pdf)
3. Server-side: validate PDF magic bytes (first 4 bytes: `%PDF`)
4. Reject files >50MB to prevent DoS
5. Log rejected uploads for monitoring

---

### 12. Pioneer Field Mapping Not Validated Against Real Schema

**Issue:** Owner configures `pioneer_mapping` without validation against actual PioneerRx field schema.

**Files affected:**
- `src/components/forms/builder/PioneerRxMapper.tsx` (planned)
- `src/lib/pioneerrx/field-map.ts` (hardcoded enum)

**Current design:**
- `field-map.ts` contains manually-maintained list of valid PioneerRx fields
- Owner can map to non-existent field
- No validation until submission sent to PioneerRx

**Impact:**
- Form published with invalid mappings
- Submission fails silently or with cryptic PioneerRx error
- Support burden debugging mapping errors

**Fix approach:**
1. Fetch PioneerRx field schema at startup (or cache with TTL)
2. Validate `pioneer_mapping.field_key` against actual schema
3. Show validation error in UI if mapping invalid
4. Test submission before publishing (dry-run against PioneerRx)
5. Store PioneerRx schema version used at form publish time

---

### 13. No Rate Limiting on Prescriber Form Submission

**Issue:** Prescriber can invoke `submit-to-pioneerrx` edge function unlimited times.

**Files affected:**
- `supabase/functions/submit-to-pioneerrx/index.ts` (planned)

**Risk:**
- Spammy submissions to PioneerRx (no submissions table to deduplicate against)
- Duplicate prescriptions sent to pharmacy
- No DoS protection on edge function

**Impact:**
- Pharmacy system flooded with duplicates
- No local record to detect duplicates (stateless model)

**Fix approach:**
1. Client-side: disable submit button after click, show confirmation dialog before submit
2. Edge function: implement rate limiting per authenticated user (e.g., 1 per form per 5 minutes)
3. Include client-generated idempotency key in request (see #6)
4. Edge function logs submission attempts for monitoring (without storing patient data)

---

### 14. Prescriber Invite Email Not Validated

**Issue:** Owner can invite anyone by email; no email validation.

**Files affected:**
- `src/actions/prescribers.ts` (invitePrescriber, planned)

**Risk:**
- Owner typos email, prescriber invitation lost
- Owner invites wrong person by accident
- No mechanism to correct invite or resend

**Impact:**
- Prescriber access blocked due to typo
- Support burden to re-invite

**Fix approach:**
1. Validate email format with regex
2. Check if email already invited/registered (show warning)
3. Add invite resend logic: owner can resend to same email
4. Add invite expiration: magic-link valid for 7 days
5. Log all invites for audit

---

## Performance Bottlenecks

### 15. (Removed — no submissions table; form data is not persisted)

---

### 16. No Database Indexes for Common Queries

**Issue:** Schema defines no indexes; common queries likely slow.

**Files affected:**
- `supabase/migrations/00001_initial_schema.sql` (planned)

**Likely slow queries:**
- `SELECT * FROM forms WHERE owner_id = ?` (owner listing forms)
- `SELECT * FROM forms WHERE status = 'active'` (prescriber browsing forms)

**Impact:**
- Full table scans on forms (slow as data grows)
- UI hangs on form list pages
- Database CPU spikes

**Fix approach:**
1. Add indexes:
   - `forms(owner_id)` for owner form list
   - `forms(status)` for prescriber browse
   - `pdf_extractions(form_id)` for extraction lookup
2. Monitor slow query logs post-launch

---

## Operational Risks

### 17. No Error Boundary for Form Submission Failures

**Issue:** If `submit-to-pioneerrx` edge function fails, prescriber has no clear error message or recovery path. Since form data is not persisted, the prescriber's entered data could be lost.

**Files affected:**
- `supabase/functions/submit-to-pioneerrx/index.ts` (planned)
- `src/components/forms/renderer/SubmitBar.tsx` (planned)

**Risk:**
- Network error during submit: prescriber sees generic error, form data only in client memory
- PioneerRx API unreachable: form data not delivered and not saved anywhere
- Timeout: prescriber retries, but if they navigated away, data is gone

**Impact:**
- Data loss (prescriber must re-enter entire form if submission fails and they navigate away)
- No retry mechanism (stateless model means no server-side queue)
- No audit trail of what went wrong

**Fix approach:**
1. Add explicit error types: NetworkError, ValidationError, PioneerRxError, etc.
2. On failure, keep form data in client state so prescriber can retry without re-entering
3. Show specific error message: "Submission failed. Your data is preserved — click Submit to retry."
4. Add client-side retry with exponential backoff (3 attempts)
5. Edge function logs submission attempts (metadata only, no patient data) for monitoring
6. Show "Contact support" link with error code for debugging

---

### 18. Prescriber Invite Magic-Link Not Scoped

**Issue:** Supabase magic-link can be used for any action, not scoped to prescriber creation.

**Files affected:**
- `src/actions/prescribers.ts` (invitePrescriber, planned)
- Auth flow

**Risk:**
- Magic-link could be intercepted and used for privilege escalation
- No indication that invite is for "prescriber role" — could be confused with regular login

**Impact:**
- Prescriber unsure if they're logging in or signing up
- Potential social engineering if invite link shared

**Fix approach:**
1. Use Supabase invite flow (`inviteUserByEmail` with `data: { role: 'prescriber' }`)
2. Ensure magic-link sets role in user_metadata
3. Middleware should redirect first-time prescriber to onboarding (NPI/DEA entry)
4. Log all invite acceptance for audit

---

### 19. No Monitoring/Observability for Edge Functions

**Issue:** Edge functions (`extract-pdf-fields`, `submit-to-pioneerrx`) have no logging, monitoring, or error alerting.

**Files affected:**
- `supabase/functions/extract-pdf-fields/index.ts` (planned)
- `supabase/functions/submit-to-pioneerrx/index.ts` (planned)

**Risk:**
- Silent failures: extraction completes but schema broken
- No visibility into API call success/failure
- Debugging production issues impossible without access to edge function logs

**Impact:**
- Data loss if extraction fails silently
- Submissions sent to PioneerRx but response lost (no audit)
- No SLA visibility

**Fix approach:**
1. Add structured logging to both edge functions (JSON format)
2. Log: function start, input params, API call response, errors, execution time
3. Implement error alerting: email/Slack on repeated failures
4. Add metrics: extraction success rate, avg execution time, cost per extraction
5. Store logs in Supabase `audit_logs` table for visibility

---

## Fragile Areas

### 20. Form Builder State Lost on Navigation

**Issue:** FormBuilder uses local state (`useFormBuilder` hook); if owner navigates away, unsaved changes lost.

**Files affected:**
- `src/components/forms/builder/FormBuilder.tsx` (planned)
- `src/hooks/useFormBuilder.ts` (planned)

**Current behavior:**
- No auto-save in form builder (unlike form submission which has `useFormDraft`)
- Owner must manually click "Save Draft" or "Publish"

**Risk:**
- User accidentally closes tab or clicks back: all changes lost
- No warning on unsaved changes

**Impact:**
- Frustration for form designers
- Lost work if complex form built

**Fix approach:**
1. Add auto-save to form builder: debounced 3s save to `forms` table as draft
2. Show "unsaved changes" indicator
3. Warn on navigation away if dirty: "You have unsaved changes. Continue?"
4. Persist draft to localStorage as backup
5. Add "Undo" / "Redo" stack (optional)

---

### 21. Dynamic Zod Schema Generation for Form Validation

**Issue:** Zod schema built dynamically at runtime from FormSchema JSON.

**Files affected:**
- `src/lib/validations/submission.ts` (planned)
- `src/components/forms/renderer/FormRenderer.tsx` (planned)

**Risk:**
- If FormSchema malformed, Zod schema generation could crash
- Invalid schema accepted at form publish time, fails at validation time
- Difficult to debug validation errors

**Impact:**
- Prescriber form submission crashes
- Unclear error message ("schema generation failed")
- No way to recover

**Fix approach:**
1. Add strict Zod validation for FormSchema at form creation/publish time
2. Test Zod schema generation on publish (generate for each field type)
3. Add try-catch in FormRenderer with explicit error boundary
4. Log validation errors with form ID + user ID for debugging
5. Show user-friendly error: "Form has a configuration error. Contact support."

---

### 22. PioneerRx Payload Mapping Not Tested

**Issue:** Dot-notation key expansion for PioneerRx payload not fully specified.

**Files affected:**
- `supabase/functions/submit-to-pioneerrx/index.ts` (planned)

**Example:**
- Field mapped to `patient.firstName` → how is this converted to nested object?
- Does it handle arrays or complex types?
- What if path doesn't exist?

**Risk:**
- Payload sent to PioneerRx malformed
- Submission fails with unclear error

**Impact:**
- Prescriptions not created in pharmacy
- Support burden debugging payload format

**Fix approach:**
1. Write unit tests for dot-notation expansion
2. Document with examples: `patient.firstName` → `{ patient: { firstName: value } }`
3. Add validation: reject mapping paths that don't match PioneerRx schema
4. Implement type-safe path builder (TypeScript)
5. Log full payload before sending for debugging

---

## Missing Critical Features

### 23. No Backup/Disaster Recovery Plan

**Issue:** No documented backup strategy for Supabase database.

**Files affected:**
- Infrastructure (not in code)

**Risk:**
- Database corruption or accidental deletion: all forms + submissions lost
- PioneerRx integration could have unrecoverable state
- No way to recover to previous point-in-time

**Impact:**
- Total data loss
- Business-critical system unavailable
- No recourse

**Fix approach:**
1. Enable Supabase automated daily backups (enabled by default, but verify)
2. Test restoration process quarterly
3. Document restoration procedure
4. Consider point-in-time recovery (if available in Supabase plan)
5. Store critical forms (schema) in version control or external backup

---

## Test Coverage Gaps

### 24. No E2E Tests Planned for PDF Extraction

**Issue:** PDF extraction workflow (upload → Claude → review → publish) not covered by tests.

**Files affected:**
- `supabase/functions/extract-pdf-fields/index.ts` (planned)
- `src/components/forms/upload/` (planned)

**Risk:**
- Claude API integration could be broken
- Extraction could fail silently
- Edge case PDFs (scanned, forms with images) untested

**Impact:**
- PDF upload feature broken in production
- Users cannot upload PDFs; only manual form creation available

**Fix approach:**
1. Add E2E test: upload sample PDF → mock Claude response → verify extracted fields
2. Add unit tests for Claude response parsing + Zod validation
3. Test with real PDFs: scanned, multi-page, complex layout
4. Test error cases: invalid PDF, corrupted file, Claude timeout
5. Add performance test: measure extraction time for large PDFs

---

### 25. No Integration Tests for PioneerRx Submission

**Issue:** `submit-to-pioneerrx` edge function and payload mapping untested. Especially critical since form data is not persisted — if the edge function mangles the payload, there's no stored copy to retry from.

**Files affected:**
- `supabase/functions/submit-to-pioneerrx/index.ts` (planned)
- Payload structure not validated against real API

**Risk:**
- Payload format wrong when real API credentials added
- Integration fails in production with no stored data to retry

**Impact:**
- Prescriptions not sent to pharmacy
- Business model broken (pharmacy receives no data)
- No recovery path (data only existed in client memory)

**Fix approach:**
1. Add integration test with mock PioneerRx API
2. Test payload structure against documented API schema
3. Test all field transforms: uppercase, lowercase, date_iso
4. Test error cases: invalid API key, server error, timeout
5. Add contract test: compare against PioneerRx OpenAPI spec (if available)

---

### 26. No Tests for Role-Based Authorization

**Issue:** Owner vs. Prescriber access control not explicitly tested.

**Files affected:**
- Middleware (planned)
- RLS policies (planned)
- Route handlers (planned)

**Risk:**
- Authorization bypass: prescriber accesses owner routes
- Silent failures: authorization checked but errors not shown

**Impact:**
- Security breach
- Data exposure to unauthorized users

**Fix approach:**
1. Add security tests: verify prescriber cannot access `/owner/*` routes
2. Test RLS policies: verify SELECT/UPDATE/DELETE blocked per role
3. Test role transition: verify privilege escalation impossible
4. Add fuzz testing: random role + route combinations
5. Add automated audit: scan code for missing auth checks

---

---

## Recommendation Priority

**Critical (implement before launch):**
- #2 (Role sync)
- #11 (PDF validation)
- #17 (Error boundaries — especially important since form data not persisted)
- #26 (Auth tests)
- #6 (Idempotency — no server-side dedup without submissions table)
- #13 (Rate limiting on edge function — no server-side dedup)

**High (implement in Phase 1):**
- #1 (PioneerRx real integration)
- #4 (Rate limiting on PDF uploads)
- #16 (Database indexes)
- #24 (PDF E2E tests)
- #25 (PioneerRx integration tests — critical since no stored data to retry)

**Medium (implement in Phase 2):**
- #3 (Extraction quality)
- #10 (Form audit logs)
- #20 (Form builder auto-save)

**Low (implement post-MVP):**
- #5 (Version management)
- #7 (Realtime reconnection)
- #9 (PDF cleanup)
- #19 (Monitoring)
- #23 (Backup)

**Removed (no longer applicable):**
- #8 (Auto-save conflicts — no draft persistence)
- #15 (Large schema in submissions — no submissions table)

---

*Concerns audit: 2026-02-19*
