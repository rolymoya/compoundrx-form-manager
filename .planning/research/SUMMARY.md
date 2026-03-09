re# Project Research Summary

**Project:** Compound Form Manager
**Domain:** Pharmacy form management with AI PDF extraction and PioneerRx PMS integration
**Researched:** 2026-02-19
**Confidence:** MEDIUM-HIGH (stack and architecture HIGH; features and PioneerRx write API MEDIUM due to missing live credentials)

## Executive Summary

Compound Form Manager is a HIPAA-adjacent prescriber portal that eliminates manual re-keying of pharmacy intake forms by combining Claude AI PDF extraction, a drag-and-drop form builder, and direct submission to the PioneerRx pharmacy management system. Experts building this class of product use a Next.js 15 App Router with Supabase as the single platform (auth, DB, storage, edge functions) — this architecture allows all external API secrets (Anthropic, PioneerRx) to remain confined to Supabase Edge Functions, which is both a security and a compliance win. The recommended stack is mature and internally consistent: react-hook-form + Zod for the dynamic prescriber-facing forms, @dnd-kit for the owner-facing builder canvas, and Supabase Realtime for async extraction progress. There are no meaningful alternatives to evaluate — the choices are well-motivated and have no credible substitutes on the current library landscape.

The biggest differentiator in the product — and the biggest risk — is the pass-through architecture: form submission data is forwarded to PioneerRx and never becomes the system of record in this application. This is a compelling compliance story (narrow breach surface) but it has a hidden complexity: the draft auto-save feature *does* persist PHI in Supabase's PostgreSQL during the fill-and-submit window, which means a Supabase HIPAA Business Associate Agreement is non-negotiable before any real prescriber data is collected. The PHI doesn't disappear; it just doesn't linger. That distinction must be documented and governed.

The single project-level blocker is PioneerRx's write API. The documented PioneerRx Enterprise API v1.8.3 is read-only (GetPatient, SearchPatient). No submission or write endpoint is publicly documented. The MTM Action API and Patient Data Exchange API may carry the write path, but this requires direct contact with PioneerRx (`PioneerRxDataPrograms@PioneerRx.com`) and live credentials before the integration architecture can be finalized. Everything else in the stack can be built and tested with stubs — but the adapter interface for PioneerRx submission should be defined in TypeScript from day one so the stub-to-real swap is clean rather than a rewrite.

## Key Findings

### Recommended Stack

See `.planning/research/STACK.md` for full version table and rationale.

The full-stack is Next.js 15 (App Router) + Supabase + shadcn/ui, with no separate API server. Server Components handle data fetching, Server Actions handle mutations, and Supabase Edge Functions (Deno runtime) handle all calls to external APIs. This layering keeps secrets out of the Next.js process entirely. The form layer is react-hook-form 7.71 + Zod 4.3 + @dnd-kit 6.3. PDF extraction uses the `@anthropic-ai/sdk` with `zodOutputFormat()` for structured output — this is production-ready (GA on Claude Opus 4.6 and Sonnet 4.6) and is the only credible approach for arbitrary pharmacy PDF layouts.

**Core technologies:**
- **Next.js 15.1.x (App Router):** Full-stack framework; Server Actions eliminate a separate API server; pin to `^15.1.8` (v16.x is unstable)
- **Supabase:** Replaces Auth0 + RDS + S3 + serverless; magic-link auth, RLS, Edge Functions, Realtime in one platform; HIPAA BAA available on paid plans
- **`@supabase/ssr` 0.8.x:** Required for cookie-based sessions in App Router — do NOT use the deprecated `auth-helpers-nextjs`
- **react-hook-form 7.71 + Zod 4.3:** Uncontrolled form state (minimal re-renders for dynamic schemas) + fast schema validation; Zod v4 is GA — never use v3 on greenfield
- **@dnd-kit/core 6.3 + @dnd-kit/sortable 10.x:** Only maintained drag-and-drop library for React; react-beautiful-dnd is archived
- **`@anthropic-ai/sdk` 0.77.x:** Official Claude SDK with `zodOutputFormat()` for structured PDF extraction
- **shadcn/ui:** Component system copied into codebase; wraps Radix UI; native Form component built on react-hook-form

**Critical version constraints:**
- Zod v4 requires `@hookform/resolvers` v5.x; mixing with resolvers v4.x is broken
- `@dnd-kit/core` and `@dnd-kit/sortable` versions must move together
- `react-pdf` v10+ required for React 19 compatibility; use dynamic import with `ssr: false`

### Expected Features

See `.planning/research/FEATURES.md` for full prioritization matrix and competitor analysis.

**Must have (table stakes — v1):**
- Drag-and-drop form builder — every form tool does this; absence makes the product feel unfinished
- PDF-to-form extraction via Claude — core onboarding path; manual re-entry defeats the purpose
- Form field validation (Zod) — non-negotiable for any form product
- HIPAA-compliant data transit + Supabase BAA — pharmacies are covered entities
- Role-based access (owner vs prescriber) + prescriber invite via magic-link
- Form publish/unpublish gate
- Field mapping to PioneerRx keys — without this, submissions are meaningless
- Pass-through submission to PioneerRx (stub initially)
- Submission confirmation screen (timestamp only, no payload)
- Mobile-responsive prescriber form rendering

**Should have (differentiators that ship v1):**
- Claude PDF extraction with mandatory owner review before publish — competitors require hours of manual entry; this takes minutes
- Zero submission storage (pass-through) — compelling security story for compliance officers
- Field-level transform pipeline (uppercase, date_iso) — prevents bad data in PioneerRx without prescriber involvement
- Per-pharmacy form library (single-tenant) — simpler data model, easier compliance audit

**Explicitly defer (v2+):**
- Submission history / analytics — conflicts with pass-through security decision; PioneerRx is the record
- Draft auto-save with persistence beyond the submit window — reintroduces PHI storage risk
- Multi-tenant / multi-pharmacy — premature; changes auth model, billing, and support complexity
- Native mobile app — responsive web + PWA covers 95% of the use case
- E-prescribing / NCPDP SCRIPT — a completely different regulatory category; out of scope forever

**Hard anti-features (never build):**
- Submission history inbox — conflicts with pass-through design
- Signature capture — invokes DEA EPCS regulations; authenticated magic-link is the legal equivalent

### Architecture Approach

See `.planning/research/ARCHITECTURE.md` for component diagram, data flows, and anti-pattern catalogue.

The architecture is a clean three-layer system: Next.js App Router (rendering and mutations) → Supabase Platform (auth, DB, storage, realtime) → External APIs via Edge Functions (Claude, PioneerRx). All external API calls are isolated in Supabase Edge Functions, keeping ANTHROPIC_API_KEY and PIONEERRX_API_KEY out of the Next.js runtime entirely. Role enforcement is dual-layer: JWT `user_metadata.role` in middleware (no DB query per request) + RLS `current_user_role()` SQL function at the database layer. There is no global state library — per-page hooks (`useFormBuilder`, `useFormDraft`, `useExtractionPoller`) handle client state and communicate with Server Actions.

**Major components:**
1. **Form Builder (Client Component + `useFormBuilder`)** — dnd-kit drag canvas, field settings panel, PioneerRx field mapper; state held in memory, saved to DB on explicit Save/Publish only
2. **Form Renderer (Client Component + `useFormDraft`)** — dynamic react-hook-form instance built from saved schema, debounced auto-save, final submit via Server Action → Edge Function
3. **PDF Upload Wizard (Client Component + `useExtractionPoller`)** — file drop, Storage upload, async extraction trigger, Realtime progress subscription
4. **`extract-pdf-fields` Edge Function** — downloads PDF from Storage, sends to Claude API with structured output format, validates with Zod, writes extracted schema back to DB
5. **`submit-to-pioneerrx` Edge Function** — loads submission + schema snapshot, applies field mappings and transforms, builds dot-notation nested payload, POSTs to PioneerRx with SHA512 HMAC auth
6. **Next.js Middleware** — session refresh, role-based route guard using JWT claims (no DB query)
7. **Supabase RLS** — second enforcement layer; owner sees their own forms; prescribers see published forms + their own submissions only

**Key patterns to follow:**
- Server Component fetches initial data → passes as props to Client Component (eliminates client-side waterfalls)
- Every Server Action independently verifies session and role (middleware does NOT guard Server Actions)
- `getUser()` not `getSession()` in server code — `getSession()` does not re-validate JWT signature
- `import 'server-only'` in `lib/supabase/server.ts` — prevents admin client from leaking into client bundle
- Submission detail views always render from `form_schema_snapshot`, never from the current live schema
- Supabase Realtime channels scoped to individual extraction IDs; always cleaned up in `useEffect` return

### Critical Pitfalls

See `.planning/research/PITFALLS.md` for full details, warning signs, and recovery costs.

1. **PioneerRx auth complexity masked by stub** — SHA512 HMAC requires UTF-16-LE encoding (not UTF-8); PioneerRx uses a self-signed certificate that rejects default TLS verification. Define the full TypeScript adapter interface and implement signing logic from Phase 7 even while the stub is active — never retrofit. Contact PioneerRx before committing to write endpoint architecture.

2. **Claude PDF extraction semantic errors reach production without a review gate** — Claude produces structurally valid Zod schemas that are semantically wrong (wrong field types, misidentified header text). The `FieldReviewEditor` must make skipping owner review impossible, not merely inconvenient. Also: PDFs >32MB or password-protected PDFs cause hard Claude API failures; validate client-side before upload.

3. **Form schema mutation breaks historical submission interpretability** — Field IDs must be stable for the lifetime of a field (generated once on creation, never on edit). If `useFormBuilder` regenerates UUIDs during `updateField`, historical `submissions.data` keys become unresolvable. Enforce in Phase 4; verify before any submissions are taken.

4. **PioneerRx dot-notation field mapping silently drops data** — PioneerRx returns HTTP 200 for payloads with unrecognized field paths. Owner typos or invented field keys pass all local validation but cause silent data loss in the PMS. `PioneerRxMapper` must restrict owners to a verified enum from official API docs — no free-text field key entry.

5. **PHI in `submissions.data` without a Supabase BAA** — Draft auto-save persists prescriber-entered patient data to Supabase PostgreSQL. The "no local storage" project constraint is accurate but incomplete: PHI does transit through and temporarily reside in Supabase. A signed BAA with Supabase on a paid plan is required before any real prescriber data is collected. Document the retention policy (how long do `status='draft'` rows persist?).

## Implications for Roadmap

The existing 10-phase implementation plan in `IMPLEMENTATION_PLAN.md` is structurally correct. The phase ordering is driven by the dependency graph: schema before types, types before auth, auth before features. The recommendations below align with that order but add clarity on what must be verified before each phase is considered complete, and where the critical gaps sit.

### Phase 1: Foundation — Infrastructure, Schema, and Compliance Prerequisites
**Rationale:** All subsequent work depends on the database schema and RLS policies. The Supabase BAA and PHI residency decision must be resolved before any real data is collected — deferring this to a later phase is a compliance violation, not a technical shortcut.
**Delivers:** Supabase project with migrations applied, RLS policies verified with client SDK (not SQL Editor), storage bucket configured, `import 'server-only'` enforced, Supabase BAA signed, data retention policy documented.
**Addresses:** HIPAA-compliant data transit, role-based access prerequisites.
**Avoids:** PHI-without-BAA pitfall (Pitfall 7), service role key exposure (Pitfall 5).
**Research flag:** Standard pattern — no research-phase needed. Official Supabase RLS and Next.js security docs are definitive.

### Phase 2: Auth and Role Guard
**Rationale:** Feature development cannot begin without working auth. The owner/prescriber role split must be enforced at both the middleware and RLS layers before any route-protected UI is built.
**Delivers:** Magic-link login, PKCE callback, Next.js middleware session refresh + role-based redirect, `current_user_role()` SQL function, RLS policies tested with real user JWTs.
**Addresses:** Prescriber invite (magic-link), role-based access control.
**Uses:** `@supabase/ssr` 0.8.x, Next.js middleware, Supabase Auth admin client.
**Avoids:** `getSession()` anti-pattern (always use `getUser()`), JWT-only RLS (must use `current_user_role()` backed by profiles table, not `user_metadata`).
**Research flag:** Standard pattern — well-documented Supabase + Next.js 15 SSR auth pattern. No research-phase needed.

### Phase 3: Owner Form Builder
**Rationale:** The form builder is the core owner workflow and is a prerequisite for everything prescriber-facing. Published forms must exist before prescribers can fill them. Field ID stability must be locked down here — retrofitting this in Phase 5 after submissions exist is a high-cost failure mode.
**Delivers:** Drag-and-drop form builder canvas (dnd-kit), field palette, field settings panel, PioneerRx field mapper (enum-restricted, not free-text), form publish/unpublish, form schema versioning.
**Addresses:** Drag-and-drop form builder, form field mapping to PioneerRx, form publish/unpublish.
**Implements:** `FormBuilder` client component, `useFormBuilder` hook, `FieldPalette`, `PioneerRxMapper`, `forms.ts` Server Actions (with role checks).
**Avoids:** Field ID regeneration on edit (Pitfall 3), free-text PioneerRx key entry (Pitfall 4), storing builder state on every keystroke (Anti-Pattern 4).
**Research flag:** Standard pattern for dnd-kit + Server Actions. No research-phase needed. Populate `lib/pioneerrx/field-map.ts` from verified PioneerRx docs before PioneerRx mapper UI is built.

### Phase 4: Prescriber Form Fill and Submit (with Stub)
**Rationale:** The prescriber workflow closes the core loop. The PioneerRx submission edge function is stubbed here but the adapter TypeScript interface and SHA512 signing logic must be implemented (behind a stub flag) — not left as `console.log`. This is the phase where `form_schema_snapshot` on submissions must be verified.
**Delivers:** Prescriber invite (magic-link + Resend), prescriber form fill UI (dynamic Zod schema from saved form schema), debounced auto-save, pass-through submission to PioneerRx (stub), submission confirmation screen.
**Addresses:** Prescriber invite, form fill UI, pass-through submission, submission confirmation.
**Implements:** `FormRenderer`, `useFormDraft`, `submit-to-pioneerrx` Edge Function (stub), `submissions.ts` Server Actions, prescriber route group.
**Avoids:** Auto-save without user feedback (UX pitfall), dynamic Zod schema rebuilt on every render without `useMemo` (performance trap), skipping `form_schema_snapshot` write on submission (Pitfall 3).
**Research flag:** PioneerRx write method name is unconfirmed — contact `PioneerRxDataPrograms@PioneerRx.com` before this phase. The stub adapter interface should reflect the confirmed write method signature, not a guess.

### Phase 5: PDF Extraction Wizard
**Rationale:** PDF extraction is the primary onboarding path (owner uploads existing pharmacy PDF → extracted schema → editable → publish). It is parallel with Phase 4 in theory but depends on the form builder (Phase 3) since the `FieldReviewEditor` wraps the `FormBuilder` with an extracted initial schema. Can be executed after Phase 3 is complete, in parallel with Phase 4 if team size allows.
**Delivers:** PDF upload (react-dropzone, client-side validation for size/encryption), Supabase Storage upload, `extract-pdf-fields` Edge Function (Claude API with `zodOutputFormat()`), Realtime extraction progress, `FieldReviewEditor` with mandatory owner review gate.
**Addresses:** PDF-to-form extraction, mandatory owner review before publish.
**Implements:** `PdfUploader`, `ExtractionProgress`, `FieldReviewEditor`, `useExtractionPoller`, `extract-pdf-fields` Edge Function.
**Avoids:** Skipping review gate (Pitfall 2), Realtime subscription memory leak (Pitfall 6), large PDF OOM in Edge Function (enforce 20MB limit in dropzone), cross-runtime Zod import issues (keep schema in `supabase/functions/_shared/`).
**Research flag:** Claude structured output for PDF field extraction is production-ready (GA). The prompt engineering for pharmacy PDFs (multi-column layouts, checkboxes as images, scanned forms) will need iteration — plan for prompt tuning cycles in this phase.

### Phase 6: PioneerRx Live Integration
**Rationale:** This phase swaps the stub adapter for the real PioneerRx API call. It cannot begin until PioneerRx credentials and write endpoint confirmation are in hand. Build everything else first.
**Delivers:** SHA512 HMAC signing (UTF-16-LE encoding), self-signed certificate trust configuration, real PioneerRx write call in `submit-to-pioneerrx` Edge Function, `pioneer_failed` retry mechanism, payload logging (no PHI values in logs), field mapping validation against verified enum.
**Addresses:** PioneerRx direct integration (no re-keying), field-level transforms.
**Avoids:** Stub drift masking auth complexity (Pitfall 1), silent field key mismatch (Pitfall 4), HIPAA-violating debug logging.
**Research flag:** NEEDS RESEARCH-PHASE. PioneerRx write endpoint and method name are unconfirmed. Do not implement this phase until credentials arrive and the write endpoint is tested in isolation. The MTM Action API and Patient Data Exchange API are candidates — confirm with PioneerRx before Phase 6 begins.

### Phase 7: Submission Views, Dashboard, and Polish
**Rationale:** Observability for owners (dashboard, submission status views) and UX hardening across all flows. Error boundaries, loading states, and mobile testing belong here.
**Delivers:** Owner dashboard, form list with status, submission status views (using `form_schema_snapshot` — never live schema), error boundaries (`error.tsx` in all route groups), loading states (`loading.tsx`), mobile layout testing, auto-save failure UX (visible error state + navigation guard).
**Addresses:** Submission confirmation views, mobile-responsive rendering, owner visibility into `pioneer_failed` submissions.
**Avoids:** Missing error boundaries causing unhandled exceptions in production, prescriber losing work silently on auto-save failure.
**Research flag:** Standard pattern. No research-phase needed.

### Phase Ordering Rationale

- **Infrastructure before features:** RLS and BAA must exist before any PHI is collected. This is a compliance requirement, not a preference.
- **Auth before UI:** Both owner and prescriber UIs require working role-based auth. Building UI without auth is wasted iteration.
- **Builder before renderer:** Prescribers fill published forms; forms cannot be published without the builder. This is a hard dependency.
- **PDF extraction after builder:** `FieldReviewEditor` wraps `FormBuilder` — the builder must be complete first.
- **PioneerRx live integration last:** Credentials are a prerequisite. Everything else can be built and tested without them using the stub.
- **Pitfall-first thinking:** Pitfalls 1, 2, 3 are all HIGH recovery cost. They are addressed in phases 4, 5, and 3 respectively — the earliest possible moment given dependencies.

### Research Flags

**Phases needing deeper research during planning:**
- **Phase 6 (PioneerRx Live Integration):** Write endpoint unconfirmed. PioneerRx Enterprise API v1.8.3 is documented as read-only. Contact required before any write implementation. Use `/gsd:research-phase` when credentials arrive to document the confirmed write method, parameter structure, and error response format.
- **Phase 5 (PDF Extraction):** Claude prompt engineering for pharmacy PDFs will need iteration. The structured output format is GA but the prompt design for diverse pharmacy PDF layouts (scanned forms, multi-column, image-only) is not well-documented in the literature. Plan for a prompt tuning sub-task.

**Phases with standard patterns (skip research-phase):**
- **Phase 1 (Foundation):** Supabase RLS setup and Next.js security patterns are exhaustively documented with official sources.
- **Phase 2 (Auth):** `@supabase/ssr` + Next.js 15 App Router auth is a canonical, well-documented pattern.
- **Phase 3 (Form Builder):** dnd-kit sortable + react-hook-form + Server Actions — all standard, verified against official docs.
- **Phase 4 (Prescriber Fill):** Standard pattern with the important caveat of PioneerRx stub interface definition.
- **Phase 7 (Polish):** Standard Next.js error boundaries and loading states.

## Confidence Assessment

| Area | Confidence | Notes |
|------|------------|-------|
| Stack | HIGH | All technologies verified against official docs and npm registry as of 2026-02-19. Version compatibility matrix is explicitly validated. |
| Features | MEDIUM | Competitive landscape surveyed via web search; no direct user interviews. Table stakes and differentiators are well-grounded in the existing product design. Anti-features are well-motivated by the pass-through architecture decision. |
| Architecture | HIGH | Validated against official Next.js 15, Supabase, and PioneerRx docs. Three-layer architecture (Next.js → Supabase → External APIs via Edge Functions) is the canonical pattern. |
| Pitfalls | HIGH | PioneerRx auth requirements (SHA512, UTF-16-LE, self-signed cert) confirmed via official API docs. Claude PDF limits confirmed via official docs. Supabase Edge Function limits confirmed. Security pitfalls confirmed via Next.js official security guidance and CVE-2025-55183. |

**Overall confidence:** MEDIUM-HIGH

### Gaps to Address

1. **PioneerRx write endpoint (CRITICAL):** The Enterprise API v1.8.3 is read-only per official documentation. Whether a write path exists under the MTM Action API, Patient Data Exchange API, or a private/credentialed endpoint is unconfirmed. Resolution: contact `PioneerRxDataPrograms@PioneerRx.com` before Phase 6. Design the `submit-to-pioneerrx` adapter with a pluggable interface from Phase 4 so the stub-to-real swap requires no architectural changes.

2. **PioneerRx field key enumeration (HIGH):** The exact dot-notation field paths accepted by PioneerRx write endpoints are not documented in the public API docs. `lib/pioneerrx/field-map.ts` cannot be populated with verified values until credentials are available and a write endpoint is confirmed. `PioneerRxMapper` must restrict to this enum and must never accept free-text entry. Partially blocking Phase 3 (builder) and fully blocking Phase 6 (live integration).

3. **Supabase BAA and plan tier (HIGH):** PHI transits through Supabase PostgreSQL during the auto-save draft window. A signed BAA is required before any real prescriber data is collected. The BAA is available on Supabase paid plans — confirm the project plan tier before Phase 1 is considered complete.

4. **Cross-runtime Zod schema sharing (LOW):** The `FormSchemaSchema` Zod validator is needed in both the Next.js app and the Supabase Edge Functions (Deno runtime). Direct relative imports from `../../src/` may fail in the hosted Supabase environment. Resolution: keep the canonical schema definition in `supabase/functions/_shared/form-schema.ts` and import from there in both runtimes. Needs testing in Phase 5.

5. **Claude pharmacy PDF prompt quality (LOW):** Structured output (GA) handles the format; the prompt design for correctly identifying field types in diverse pharmacy PDF layouts is not well-documented. Expect prompt iteration during Phase 5. Budget time for this.

## Sources

### Primary (HIGH confidence)
- Context7 `/vercel/next.js/v15.1.8` — Server Actions, form handling, route groups, middleware patterns
- Context7 `/react-hook-form/react-hook-form` — zodResolver, useFieldArray, Controller patterns
- Context7 `/colinhacks/zod` — v4 API, dynamic schema composition, `zodOutputFormat()`
- Context7 `/websites/dndkit` — sortable preset, useSortable, DragOverlay patterns
- Context7 `/supabase/supabase-js` — Edge Function invocation, magic-link auth, Storage upload, Realtime subscriptions
- Context7 `/shadcn-ui/ui` — Next.js 15 + React 19 initialization with `-d` flag
- Anthropic official docs (platform.claude.com) — PDF support limits (32MB, 100 pages), structured outputs GA status, `zodOutputFormat()`
- PioneerRx official API docs (v1.8.3, July 2025) — authentication (SHA512 HMAC, UTF-16-LE, self-signed cert), read-only limitation confirmed
- Supabase official docs — Edge Function limits (150s/400s wall clock, 256MB memory, 2s CPU), Realtime channel limits, `@supabase/ssr` patterns
- Next.js official docs — Server Actions security, data security guide, CVE-2025-55183 security advisory

### Secondary (MEDIUM confidence)
- PioneerRx Patient Data Exchange API v2.2 — potential write path candidate; not fully explored without credentials
- Supabase SSR patterns (community + official corroboration) — Next.js App Router auth
- WebSearch — competitor feature analysis (Datascan, SiCompounding, Lumistry, Formsort, HIPAAtizer, IntakeQ)
- HIPAA compliance requirements for pharmacies — confirmed via HIPAA Journal and official sources

### Tertiary (LOW confidence)
- Supabase GitHub issue tracker — Realtime memory leak behavior confirmed by multiple reporters but not officially documented
- Cross-runtime Deno/Node.js import behavior for `supabase/functions/` — needs empirical testing in Phase 5

---
*Research completed: 2026-02-19*
*Ready for roadmap: yes*
