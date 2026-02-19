# Pitfalls Research

**Domain:** Pharmacy form management with PMS integration (PioneerRx), AI PDF extraction, prescriber-facing online forms
**Researched:** 2026-02-19
**Confidence:** HIGH (PioneerRx API confirmed via official docs; Claude PDF limits confirmed via official docs; Supabase limits confirmed via official docs; security patterns confirmed via Next.js official docs)

---

## Critical Pitfalls

### Pitfall 1: PioneerRx Signature Auth Drift — Stub Masks the Real Authentication Complexity

**What goes wrong:**
The stub returns mock success with a simple `console.log`. When real credentials arrive, the actual PioneerRx Enterprise API requires a SHA512 HMAC signature built from a UTF-16-LE encoded concatenation of a timestamp + shared secret, then Base64 encoded. This is a non-obvious encoding requirement (UTF-16-LE, not UTF-8) that fails silently in many HTTP clients. Additionally, the server uses a **self-issued certificate** that must be explicitly trusted — TLS verification set to the default "strict" will reject every request.

**Why it happens:**
Developers stub the adapter early, build everything else, then only attempt real integration at the last moment. The stub contract doesn't capture auth header shape, certificate handling, or error response formats, so the first real call is also the first test of all of these.

**How to avoid:**
- Define the adapter interface contract up front in TypeScript with the exact header shape (`prx-api-key`, `prx-timestamp`, `prx-signature`) even while the stub ignores them.
- Implement the SHA512 signing function and the certificate-trust workaround (`rejectUnauthorized: false` or a custom CA bundle) in the adapter from the start, behind the stub flag.
- Write a standalone integration smoke test that fires against the real endpoint the day credentials arrive, before any business logic depends on it.

**Warning signs:**
- Stub adapter function signature doesn't accept auth parameters.
- No `prx-api-key`, `prx-timestamp`, `prx-signature` header construction anywhere in the codebase when real credentials arrive.
- Edge function makes outbound HTTPS calls without explicit TLS configuration.

**Phase to address:**
Phase that implements `submit-to-pioneerrx` edge function. The adapter interface and signing logic should be defined even when the body is stubbed — not retrofitted when credentials arrive.

---

### Pitfall 2: Claude PDF Extraction Returns Plausible-But-Wrong Schema — No Validation Gate Before Publish

**What goes wrong:**
Claude extracts pharmacy PDF forms and returns a `FormSchema` JSON. The extraction passes Zod validation (structurally correct) but the field labels, types, or groupings are semantically wrong — e.g., a `date` field extracted as `text`, a multi-select group collapsed into a single `select`, or fields from a header/footer misidentified as form fields. The owner reviews a 30-field form, doesn't notice three wrong field types, publishes, and prescribers submit data that maps incorrectly to PioneerRx.

**Why it happens:**
Claude processes each PDF page as both text and image. Scanned PDFs, low-resolution forms, or forms with visual layout (checkboxes as images, multi-column layouts) lose structure during vision processing. Claude aims to be helpful and will make reasonable guesses rather than refusing, which means errors are confident-looking rather than obvious failures.

Additionally: PDFs containing passwords/encryption cause hard 400 errors; PDFs over 32MB or 100 pages exceed API limits; and base64 encoding a large PDF inside an already large Supabase Edge Function request can push total payload toward the 20MB function size limit.

**How to avoid:**
- Treat the PDF extraction output as a **draft requiring mandatory owner review** — never auto-publish, always route through `FieldReviewEditor`. (Already planned, but the UX must make skipping review impossible, not just inconvenient.)
- Add a confidence/warning annotation to the extracted schema: have Claude include a `_confidence` field per extracted field or a top-level `_warnings` array identifying fields it was uncertain about.
- Validate PDFs client-side before upload: check file size (<32MB), reject password-protected files, warn on files that are likely image-only scans (no selectable text).
- Cap Claude's `max_tokens` at a value that fits the 256MB edge function memory ceiling when combined with the base64-encoded PDF in memory.

**Warning signs:**
- `FieldReviewEditor` has a "Skip Review" or "Auto-Publish" shortcut.
- No user-facing indication of which fields Claude was confident about vs. uncertain.
- Upload flow doesn't validate PDF before invoking edge function.
- Edge function crashes with OOM error on large PDFs.

**Phase to address:**
Phase 6 (PDF upload wizard + `extract-pdf-fields` edge function). The review UX must enforce human-in-the-loop before any extracted schema can be published.

---

### Pitfall 3: Form Schema Mutation After Submissions Exist — Historical Data Becomes Uninterpretable

**What goes wrong:**
An owner publishes a form, receives 50 prescriber submissions, then edits the form — changing a field label, removing a field, or reordering fields. The `submissions.data` JSONB contains `{ field_id: value }` keyed by the original field UUIDs. If field UUIDs are regenerated on save, or if the owner's edits change the meaning of existing field IDs, the 50 historical submissions become uninterpretable: the submission detail view renders the wrong label for a value, or renders nothing because the field ID no longer exists in the current schema.

**Why it happens:**
The architecture stores `form_schema_snapshot` on each submission (correct design), but the form builder's "update field" logic may inadvertently generate a new UUID for a modified field, breaking the snapshot-to-current-schema correspondence used in the submission detail view.

**How to avoid:**
- Field IDs (`field.id`) must be **stable for the lifetime of the field** — generated once on field creation, never on edit. Enforce this in `useFormBuilder`: the `updateField` action receives the existing ID and never replaces it.
- Distinguish **edit** (same ID, new properties) from **delete + add** (new ID). The UI should warn when a field is deleted that has prior submission data.
- The submission detail view must render from `form_schema_snapshot`, never from the current `forms.schema`. This is already in the architecture but must be enforced — never cross-reference the live schema when displaying a historical submission.
- Increment `forms.version` on every publish of an edited schema, and surface the version on the submission detail view so owners know which version was in use.

**Warning signs:**
- `useFormBuilder`'s `addField` function is also called during `updateField`.
- `form_schema_snapshot` is null/undefined on any existing submission row.
- Submission detail view fetches the current form schema instead of the snapshot.

**Phase to address:**
Phase 4 (form builder, manual creation) and Phase 5 (prescriber submission). The `useFormBuilder` hook's field ID stability must be verified before any real submissions are taken.

---

### Pitfall 4: PioneerRx dot-notation Field Mapping Silently Drops Data

**What goes wrong:**
The `pioneer_mapping.field_key` uses dot-notation (e.g. `patient.dateOfBirth`). The `submit-to-pioneerrx` edge function expands these into a nested payload. If an owner sets a field key that doesn't match PioneerRx's exact expected path (wrong case, extra nesting level, plural vs. singular), PioneerRx accepts the request with HTTP 200 but silently ignores the unrecognized field. No data error is returned — the submission status becomes `sent_to_pioneer` but the relevant data is missing in PioneerRx.

**Why it happens:**
PioneerRx's API returns 200 for payloads with unrecognized fields rather than 400 (common API behavior to be forward-compatible). The field map in `lib/pioneerrx/field-map.ts` is a manually maintained enum, and without real API credentials to validate against, owners may configure incorrect mappings that pass all local validation.

**How to avoid:**
- Populate `lib/pioneerrx/field-map.ts` only from the official PioneerRx API documentation — enumerate every accepted field path and its required format. Do not invent paths.
- In `PioneerRxMapper.tsx`, restrict owners to selecting from the known enum — free-text entry for field keys is not safe.
- When real credentials are available, implement a PioneerRx payload validation step: after building the payload, compare all keys against the known field map before sending.
- Log the full payload sent to PioneerRx in the edge function (excluding true PHI values, or behind an explicit debug flag) so discrepancies can be diagnosed.

**Warning signs:**
- `lib/pioneerrx/field-map.ts` contains invented or guessed field paths rather than documentation-verified ones.
- `PioneerRxMapper` allows free-text entry for `field_key`.
- PioneerRx consistently returns 200 but submission-related data is missing in the pharmacy system after integration goes live.

**Phase to address:**
Phase 7 (`submit-to-pioneerrx` edge function). The field map enum must be sourced from verified API docs before the real integration is enabled.

---

### Pitfall 5: Supabase Service Role Key Exposed Through Edge Function or Server Action Misconfiguration

**What goes wrong:**
The `SUPABASE_SERVICE_ROLE_KEY` (which bypasses all RLS) leaks to the client bundle, or is used in a Server Action called from a Client Component in a way that exposes it through CVE-2025-55183-style source code extraction. Alternatively, a developer uses the service role client in a route that doesn't enforce authentication, giving any unauthenticated user full database access.

**Why it happens:**
Next.js App Router's server/client boundary is not obvious. A `lib/supabase/server.ts` file that imports `SUPABASE_SERVICE_ROLE_KEY` without `import 'server-only'` can be inadvertently pulled into the client bundle if a Client Component imports any utility from the same file. The SQL Editor in Supabase also bypasses RLS, giving developers a false sense that queries work when they actually won't under user sessions.

**How to avoid:**
- Add `import 'server-only'` to `lib/supabase/server.ts` immediately. This causes a build error if the admin client is imported in any client-side code.
- Never use the service role client in an unauthenticated context — always verify `session` before any service role operation.
- Test RLS policies using the Supabase client SDK with a real user JWT, not in the SQL Editor (which bypasses RLS entirely).
- Audit: `NEXT_PUBLIC_` prefix must never be applied to `SUPABASE_SERVICE_ROLE_KEY`.
- Verify with Next.js CVE-2025-55183 patch: run on Next.js 15 with the December 2025 security patch applied.

**Warning signs:**
- `lib/supabase/server.ts` lacks `import 'server-only'`.
- RLS testing done exclusively in the Supabase SQL Editor.
- `SUPABASE_SERVICE_ROLE_KEY` referenced in any file under `src/app/` directly (should only be in `src/lib/supabase/server.ts`).

**Phase to address:**
Phase 2 (Supabase migrations: schema, RLS, storage) and Phase 3 (Auth). RLS verification with client SDK should be a prerequisite to any Phase 4+ work.

---

### Pitfall 6: Supabase Realtime Subscription Not Cleaned Up — Memory Leak in Extraction Progress

**What goes wrong:**
`useExtractionPoller` subscribes to `pdf_extractions` row changes via Supabase Realtime. If the subscription is not explicitly removed on component unmount (e.g., owner navigates away before extraction completes), the channel persists. On the free Supabase plan, there is a documented memory leak with long-running realtime connections. With concurrent extractions (multiple browser tabs, or a router navigation that doesn't unmount the component cleanly in React 19's Suspense model), connections accumulate.

**Why it happens:**
Supabase Realtime subscriptions require explicit `supabase.removeChannel(channel)` cleanup. React's `useEffect` cleanup is not always called in fast navigations (especially with Next.js App Router's prefetching). Developers test with a single extraction and miss the multi-tab or navigation-away scenario.

**How to avoid:**
- Always return the cleanup function from `useEffect` in `useExtractionPoller`: `return () => { supabase.removeChannel(channel); }`.
- Use a single, short-lived subscription per extraction (unsubscribe immediately on `status === 'completed'` or `status === 'failed'`).
- Consider polling as a fallback: simpler to reason about than Realtime for a one-time status check. Use Realtime for the real-time UX but add a 30-second polling fallback if the Realtime event is missed.
- Test by navigating away mid-extraction and verifying no orphaned channels in the Supabase dashboard.

**Warning signs:**
- `useExtractionPoller` has no cleanup return from `useEffect`.
- Supabase dashboard shows increasing channel count over time.
- Edge function calls continue completing but the client never transitions out of "processing" state.

**Phase to address:**
Phase 6 (PDF upload wizard + `extract-pdf-fields` edge function). The Realtime subscription lifecycle must be tested before the wizard is considered complete.

---

### Pitfall 7: No PHI Stored Locally — But PHI Transits Through Submission Draft Auto-Save

**What goes wrong:**
The security decision "no form submission data stored locally" is sound, but `submissions.data` (a JSONB column containing prescriber-entered patient data) is persisted to the Supabase database during the auto-save draft flow (every 2 seconds while a prescriber fills out a form). This contradicts the stated no-local-storage intent if the team interprets "local" broadly, and more practically, it means PHI is stored in the `submissions` table — which must be HIPAA-compliant infrastructure, not just the final PioneerRx send.

**Why it happens:**
"No data stored locally" is often initially interpreted as "no localStorage/sessionStorage/cookies containing PHI" — which is correct — but the auto-save draft to Supabase still constitutes PHI storage in a database. This distinction must be clarified early so the infrastructure is sized and audited accordingly.

**How to avoid:**
- Clarify and document the actual data residency decision: PHI in `submissions.data` lives in Supabase's PostgreSQL until `status = 'sent_to_pioneer'`. Define the retention policy: how long are draft submissions kept? When are they purged?
- Verify Supabase's HIPAA compliance status and BAA availability for your plan tier before storing any real PHI. (Supabase offers BAAs on paid plans — confirm this is in place before go-live.)
- Encrypt the `submissions.data` JSONB column at the application layer (before inserting) if the BAA is not in place, or if PHI must be isolated from Supabase staff access.
- Ensure RLS on `submissions` is airtight: prescribers can only read their own rows; owners can read all rows for their forms only.

**Warning signs:**
- No documented data retention policy for `submissions` table rows.
- Supabase plan does not include a BAA.
- `submissions.data` contains identifiable patient fields (name, DOB, allergy list) and is not encrypted at the application layer.

**Phase to address:**
Phase 1 (architecture/infrastructure decisions) and Phase 2 (schema/RLS). Must be resolved before any real prescriber data is collected.

---

## Technical Debt Patterns

| Shortcut | Immediate Benefit | Long-term Cost | When Acceptable |
|----------|-------------------|----------------|-----------------|
| Stub `submit-to-pioneerrx` with `console.log` | Unblocks all other development | Real auth complexity discovered late; stub/real divergence creates rewrite risk | Acceptable in Phase 7 only if the adapter TypeScript interface is fully defined and signing logic is implemented behind a flag |
| Hardcode PioneerRx field paths as strings | Fast to prototype `PioneerRxMapper` | Owner typos create silent data loss; no validation against real API schema | Never in production — use the verified enum from `lib/pioneerrx/field-map.ts` |
| Skip `import 'server-only'` in server utilities | One less dependency | Service role key can leak into client bundle; CVE exposure | Never |
| Allow Claude extraction to auto-publish without owner review | Faster onboarding UX | Semantically wrong form fields reach prescribers; wrong data flows to PioneerRx | Never — human review gate is non-negotiable for a medical data system |
| Use Supabase SQL Editor to test RLS | Convenient for development | RLS bypass in SQL Editor gives false confidence; production users see empty results or wrong data | Development-only, never treat as a correctness test |
| Single global Supabase Realtime channel for all extractions | Simpler code | Channel count grows; free plan limit is 100 channels per connection; memory leak risk | Never — scope channels to individual extraction IDs and clean up immediately |

---

## Integration Gotchas

| Integration | Common Mistake | Correct Approach |
|-------------|----------------|------------------|
| PioneerRx Enterprise API | Assuming default HTTPS verification works — the API uses a self-issued certificate | Configure `NODE_TLS_REJECT_UNAUTHORIZED=0` in the edge function environment (or bundle a custom CA) for PioneerRx calls only; document this explicitly |
| PioneerRx Enterprise API | Using UTF-8 encoding for the SHA512 signature — the spec requires UTF-16-LE | Read the authentication spec precisely: concatenate `timestamp + sharedSecret`, encode as UTF-16-LE bytes, SHA512 hash, Base64 encode |
| PioneerRx Enterprise API | Assuming API methods are universally available — methods are "made available on a per customer basis" | Contact `PioneerRxDataPrograms@PioneerRx.com` before building any integration logic; confirm which Enterprise API methods are available for your customer account |
| Claude PDF API | Sending encrypted/password-protected PDFs — causes HTTP 400 with no useful error message to end users | Validate PDF client-side (attempt to read metadata without password) before upload; surface a clear error to the owner |
| Claude PDF API | Sending PDFs >32MB or >100 pages — hard limit, returns 400 | Enforce limits in `react-dropzone` config and validate in the edge function before calling Claude |
| Supabase Realtime | Not removing channels on component unmount | Always call `supabase.removeChannel(channel)` in `useEffect` cleanup; treat every Realtime subscription as a resource that must be explicitly released |
| Supabase RLS | Testing policies in SQL Editor (runs as superuser, bypasses RLS) | Test all RLS scenarios using the Supabase JS client with a real user session; the SQL Editor is for schema work only |
| Next.js Server Actions | Exporting Server Actions that call the service role client without re-verifying auth inside the action | Every `'use server'` action must independently verify the user session — never assume the caller is authenticated |

---

## Performance Traps

| Trap | Symptoms | Prevention | When It Breaks |
|------|----------|------------|----------------|
| Building dynamic Zod schema from `FormSchema` on every render in `FormRenderer` | UI lag when navigating between fields on large forms (30+ fields) | Memoize the Zod schema construction with `useMemo` keyed on the form schema hash; only rebuild when the schema changes | Forms with 20+ fields, especially on low-end mobile devices prescribers may use |
| Calling `revalidatePath()` on the entire `/forms` tree after every auto-save | Server re-renders the entire form list on every 2-second save tick | Auto-save (`useFormDraft`) should call a Server Action that only updates `submissions.data` without triggering broad cache invalidation; `revalidatePath` is for explicit publish/archive actions only | Visible with 5+ concurrent prescribers filling forms |
| Base64-encoding large PDFs inside the edge function before sending to Claude | Edge function OOM crash for PDFs >10MB (256MB memory limit with base64 overhead ~33% size inflation) | Validate file size before upload; consider streaming or chunked upload for large files; set a hard 20MB upload limit in `react-dropzone` | Any PDF larger than ~15MB after base64 inflation |
| Supabase Realtime with 100+ concurrent extractions | Channel limit reached; new extractions don't get status updates | Enforce one extraction at a time per owner; unsubscribe immediately on completion/failure | More than 100 concurrent PDF extractions across all owner sessions (unlikely at early scale, but design for it) |
| Fetching full `submissions` list without pagination | Dashboard and submission list pages slow to render as submission count grows | Add pagination from day one on `/submissions` and `/forms/[formId]/submissions`; never `SELECT *` without a `LIMIT` | ~500+ submissions |

---

## Security Mistakes

| Mistake | Risk | Prevention |
|---------|------|------------|
| Using `user_metadata.role` in RLS policies instead of a server-side role lookup | An authenticated user can modify their own `user_metadata`, escalating from prescriber to owner role | RLS policies must call `current_user_role()` SQL function that reads from the `profiles` table, not from JWT `user_metadata`; the architecture already defines this correctly — verify the implementation matches |
| Passing full submission JSONB (including PHI) from a Server Component to a Client Component prop | PHI appears in the client-side serialized HTML payload; any analytics scripts or browser extensions can read it | Follow Next.js DAL pattern: Server Components should return minimal DTOs (field labels + masked values) to Client Components; full PHI only in server-rendered display |
| Storing `ANTHROPIC_API_KEY` or `PIONEERRX_API_KEY` in a `NEXT_PUBLIC_` environment variable | Key is embedded in the client JavaScript bundle, exposed to all users | These keys must never use the `NEXT_PUBLIC_` prefix; they are edge-function-only secrets |
| Not validating prescriber-submitted field values server-side before forwarding to PioneerRx | Malicious prescriber injects payload that manipulates PioneerRx fields not present in the form schema | The `submit-to-pioneerrx` edge function must only map fields that exist in `form_schema_snapshot` — never forward arbitrary client-provided keys |
| PDF storage bucket (`pdf-uploads`) accessible without auth | Pharmacy form PDFs (potentially containing PHI if they are completed examples) are publicly readable | Confirm Supabase Storage RLS policy: bucket must be owner-only, not public; never set bucket to public |
| No audit trail for who published, edited, or archived a form | Regulatory/compliance gap; no way to investigate if wrong form version was live during a period | Add `updated_by UUID FK profiles` and log form status transitions; Supabase's built-in audit log extension (`pg_audit`) is available on paid plans |

---

## UX Pitfalls

| Pitfall | User Impact | Better Approach |
|---------|-------------|-----------------|
| Prescriber auto-save silently fails (edge function timeout, network drop) and no feedback is shown | Prescriber believes their progress is saved, navigates away, loses work | `useFormDraft` must surface `isSaving` and `lastSavedAt` prominently; show a visible error state if auto-save fails; block navigation with an "unsaved changes" prompt |
| PDF extraction "processing" state has no timeout/failure recovery in the UI | Owner is stuck on a spinning progress screen if the edge function times out (150s wall clock on free plan) | `ExtractionProgress` must handle `status === 'failed'` from the `pdf_extractions` row and offer a "Try again" action; also implement a client-side timeout that polls for stuck extractions |
| Form builder "Publish" button doesn't explain what publishing means for existing submissions | Owner archives or republishes a form not understanding that in-progress prescriber drafts are now blocked | Show a confirmation dialog on Publish and Archive that explains the impact on active prescribers and in-progress drafts |
| Mobile layout untested for prescriber form fill | Prescribers on mobile see broken layout on multi-column or wide forms | Prescriber form renderer must be mobile-first; test on real devices before go-live; form field width should be 100% on small screens |
| PioneerRx mapping UI shows raw dot-notation keys without human-readable labels | Owners don't know which key maps to what in PioneerRx; make wrong selections | `lib/pioneerrx/field-map.ts` must include both the `field_key` value and a human-readable `label` ("Patient First Name", not "patient.firstName"); `PioneerRxMapper` renders the label |

---

## "Looks Done But Isn't" Checklist

- [ ] **PDF Extraction:** Extraction "completes" in happy path but is not tested with scanned/image-only PDFs, password-protected PDFs, or PDFs >10MB — verify rejection/error path for each.
- [ ] **PioneerRx Adapter:** Stub returns mock success but SHA512 signing, UTF-16-LE encoding, and self-signed certificate trust are not implemented — verify signing logic exists before credentials are requested.
- [ ] **RLS Policies:** Owner can see all submissions, prescribers can only see their own — verified in Supabase client SDK (not SQL Editor) with test users for each role.
- [ ] **Form Schema Snapshots:** Every `submissions` row has a non-null `form_schema_snapshot` — verify with a database assertion or constraint.
- [ ] **Field ID Stability:** Editing a field in the form builder does not generate a new UUID — verify by inspecting `forms.schema` before and after an edit.
- [ ] **Server Action Auth:** Every `'use server'` action verifies the session and role independently — grep for Server Actions that skip auth checks.
- [ ] **Realtime Cleanup:** Navigating away mid-extraction does not leave orphaned Supabase Realtime channels — verify by checking the Supabase dashboard channel count.
- [ ] **Supabase BAA:** A signed Business Associate Agreement with Supabase is in place before any real prescriber data is collected.
- [ ] **Auto-save Failure Handling:** Deliberately disconnect network mid-fill and verify the prescriber sees a clear error, not silent data loss.
- [ ] **PioneerRx Field Map Completeness:** Every `pioneer_mapping.field_key` used in any published form exists in the verified `lib/pioneerrx/field-map.ts` enum — no free-text entries.

---

## Recovery Strategies

| Pitfall | Recovery Cost | Recovery Steps |
|---------|---------------|----------------|
| PioneerRx auth misconfigured at go-live | HIGH | Isolate signing and cert config in a standalone test script; fix the edge function; re-queue all `pioneer_failed` submissions; no data loss if `submissions` table is intact |
| Published form with wrong field types from Claude extraction | MEDIUM | Archive the bad form version; create a corrected form; contact prescribers to re-submit; historical bad submissions are in the database and can be reviewed |
| Field IDs regenerated on edit — historical submission labels broken | HIGH | Write a migration that joins `submissions.form_schema_snapshot` with the current `forms.schema` to reconstruct label mappings; rebuild submission detail view to always use snapshot (retroactively enforce the correct pattern) |
| PHI leaked to client bundle | HIGH | Rotate all secrets immediately; audit logs for unauthorized access; notify affected parties per HIPAA Breach Notification Rule (60-day window); fix Server Component prop drilling |
| Supabase service role key exposed | CRITICAL | Rotate key immediately in Supabase dashboard; redeploy; audit access logs for the exposure window; treat as a HIPAA breach if PHI was accessible |
| PioneerRx field mappings silently wrong (data missing in PMS) | MEDIUM | Cross-reference `submissions.pioneerrx_response` with actual PioneerRx records; identify affected submissions; manually re-enter missing data; fix field map and re-send |

---

## Pitfall-to-Phase Mapping

| Pitfall | Prevention Phase | Verification |
|---------|------------------|--------------|
| PioneerRx auth complexity masked by stub | Phase 7 (`submit-to-pioneerrx` implementation) | Run signing unit test + certificate trust test before claiming Phase 7 complete |
| Claude extraction semantic errors reach production | Phase 6 (PDF wizard + extraction edge function) | UX review: confirm no path exists to publish without owner field review |
| Form schema mutation breaks historical submissions | Phase 4 (form builder) + Phase 5 (prescriber submission) | Database assertion: all `submissions` rows have non-null `form_schema_snapshot`; field ID stability test |
| dot-notation field mapping silent data loss | Phase 7 (PioneerRx edge function) | All `field_key` values in production forms verified against official API docs |
| Service role key exposure | Phase 2 (Supabase setup) + Phase 3 (Auth) | `import 'server-only'` present; grep codebase for `SUPABASE_SERVICE_ROLE_KEY` usage outside `lib/supabase/server.ts` |
| Realtime subscription memory leak | Phase 6 (PDF wizard) | Test: navigate away mid-extraction; confirm channel count in Supabase dashboard returns to zero |
| PHI in `submissions.data` without BAA | Phase 1 (architecture) + Phase 2 (infrastructure) | Supabase BAA signed; data retention policy documented before first prescriber invite |
| Dynamic Zod schema rebuilt on every render | Phase 5 (form renderer) | Performance test with 30-field form on a mid-range mobile device |

---

## Sources

- [PioneerRx Enterprise API Documentation v1.8.3](https://support.pioneerrx.com/apidoc/PioneerRxEnterpriseAPI/) — MEDIUM confidence (official docs, accessed February 2026; credentials required to test)
- [PioneerRx Patient Data Exchange API v2.2](https://support.pioneerrx.com/apidoc/PatientDataExchangeAPI/) — MEDIUM confidence (official docs)
- [Anthropic Claude PDF Support — Official Docs](https://platform.claude.com/docs/en/build-with-claude/pdf-support) — HIGH confidence (official, February 2026)
- [Supabase Edge Functions Limits](https://supabase.com/docs/guides/functions/limits) — HIGH confidence (official docs)
- [Supabase Realtime Limits](https://supabase.com/docs/guides/realtime/limits) — HIGH confidence (official docs)
- [Next.js Data Security Guide](https://nextjs.org/docs/app/guides/data-security) — HIGH confidence (official docs, updated February 2026)
- [Next.js CVE-2025-55183 Security Advisory](https://nextjs.org/blog/security-update-2025-12-11) — HIGH confidence (official)
- [Supabase RLS Common Mistakes](https://designrevision.com/blog/supabase-row-level-security) — MEDIUM confidence (community, multiple sources agree)
- [HIPAA Form Builder Mistakes 2025](https://www.hipaatizer.com/blog/hipaa-form-builder-tips-mistakes-2025/) — MEDIUM confidence (healthcare compliance specialist, verified against HIPAA requirements)
- [Supabase GitHub Issue: Realtime Memory Leak](https://github.com/supabase/supabase-js/issues/1204) — MEDIUM confidence (GitHub issue, confirmed by multiple reporters)
- [API Stubbing and Stub Drift](https://browserstack.com/guide/what-is-api-stubbing) — MEDIUM confidence (industry standard pattern, multiple sources)

---
*Pitfalls research for: Pharmacy form management with PioneerRx integration, Claude PDF extraction, prescriber-facing Next.js forms*
*Researched: 2026-02-19*
