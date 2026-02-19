# Architecture Research

**Domain:** Pharmacy form management with AI extraction and EHR submission
**Researched:** 2026-02-19
**Confidence:** HIGH (architecture validated against official Next.js, Supabase, and PioneerRx docs)

---

## Standard Architecture for This Domain

### System Overview

```
┌──────────────────────────────────────────────────────────────────────┐
│                        Browser (Client)                              │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────────────────┐   │
│  │ Form Builder │  │ Form Renderer│  │  PDF Upload Wizard       │   │
│  │ (dnd-kit +   │  │ (react-hook- │  │  (react-dropzone +       │   │
│  │  useFormBld) │  │  form + Zod) │  │   useExtractionPoller)   │   │
│  └──────┬───────┘  └──────┬───────┘  └───────────┬──────────────┘   │
│         │ Server Actions  │ Server Actions         │ Realtime sub     │
└─────────┼─────────────────┼───────────────────────┼──────────────────┘
          │                 │                         │
┌─────────┼─────────────────┼───────────────────────┼──────────────────┐
│         ▼                 ▼                         ▼                 │
│  ┌──────────────────────────────────────────────────────────────┐    │
│  │                   Next.js 15 App Router                       │    │
│  │   Server Components (data fetch)  │  Server Actions (mutate) │    │
│  │   Middleware (auth/role guard)     │  Route Handlers (OAuth)  │    │
│  └────────────────────────┬─────────────────────────────────────┘    │
│                           │ Supabase JS SDK (@supabase/ssr)           │
└───────────────────────────┼──────────────────────────────────────────┘
                            │
┌───────────────────────────┼──────────────────────────────────────────┐
│                    Supabase Platform                                  │
│  ┌──────────┐  ┌────────┐  ┌─────────┐  ┌──────────────────────┐    │
│  │   Auth   │  │  DB    │  │ Storage │  │  Edge Functions      │    │
│  │ (cookie- │  │ (RLS-  │  │ (pdf-   │  │  extract-pdf-fields  │    │
│  │  based)  │  │  gated)│  │ uploads)│  │  submit-to-pioneerrx │    │
│  └──────────┘  └────────┘  └─────────┘  └──────────┬───────────┘    │
│                                                      │                │
└──────────────────────────────────────────────────────┼───────────────┘
                                                        │
                             ┌──────────────────────────┼───────────┐
                             │     External Services     │           │
                             │  ┌───────────┐  ┌────────▼────────┐  │
                             │  │ Claude AI │  │   PioneerRx     │  │
                             │  │ (PDF→JSON)│  │ Enterprise API  │  │
                             │  └───────────┘  └─────────────────┘  │
                             └──────────────────────────────────────┘
```

### Component Responsibilities

| Component | Responsibility | Communicates With |
|-----------|----------------|-------------------|
| Next.js Middleware | Session refresh, role-based route guard | Supabase Auth (cookie read) |
| Server Components | Data fetching for initial page renders | Supabase DB (server client) |
| Server Actions | All mutations (create/update/publish/submit) | Supabase DB, Edge Functions |
| `useFormBuilder` hook | In-memory form schema state during builder session | Server Actions (on save) |
| `FormBuilder` (client) | Drag-and-drop canvas, field settings, PioneerRx mapper | `useFormBuilder`, dnd-kit |
| `FormRenderer` (client) | Dynamic form rendering, validation, auto-save | react-hook-form, `useFormDraft` |
| `useFormDraft` hook | Debounced auto-save of prescriber draft | Server Actions (saveSubmission) |
| `PdfUploader` (client) | File drop, Storage upload, extraction trigger | Supabase Storage, Edge Functions |
| `useExtractionPoller` hook | Real-time extraction progress | Supabase Realtime |
| `extract-pdf-fields` Edge Fn | PDF download → Claude API → schema parse → DB update | Supabase Storage, Claude API |
| `submit-to-pioneerrx` Edge Fn | Submission load → field mapping → PioneerRx POST | Supabase DB, PioneerRx API |
| Supabase RLS | Authorization at database layer (owner vs prescriber) | PostgreSQL auth.uid() |

---

## Recommended Project Structure

The existing structure is well-designed. This is the canonical layout:

```
compound-form-manager/
├── src/
│   ├── app/
│   │   ├── layout.tsx                     # Root layout (font, Toaster)
│   │   ├── page.tsx                       # Role-based redirect
│   │   ├── (auth)/                        # Public auth routes
│   │   │   ├── login/page.tsx
│   │   │   └── auth/callback/route.ts     # PKCE code exchange
│   │   ├── (owner)/                       # Role group: middleware enforced
│   │   │   ├── layout.tsx                 # Owner sidebar
│   │   │   ├── dashboard/page.tsx
│   │   │   ├── forms/...
│   │   │   ├── submissions/page.tsx
│   │   │   └── prescribers/...
│   │   └── (prescriber)/                  # Role group: middleware enforced
│   │       ├── layout.tsx                 # Prescriber top nav
│   │       ├── forms/...
│   │       └── submissions/...
│   ├── components/
│   │   ├── ui/                            # shadcn/ui (never modify directly)
│   │   ├── layout/                        # OwnerSidebar, PrescriberNav
│   │   └── forms/
│   │       ├── builder/                   # FormBuilder, FieldPalette, FormCanvas,
│   │       │                              # FieldSettingsPanel, PioneerRxMapper
│   │       ├── renderer/                  # FormRenderer, FieldRenderer, fields/*
│   │       └── upload/                    # PdfUploader, ExtractionProgress,
│   │                                      # FieldReviewEditor
│   ├── actions/                           # Server Actions only ('use server')
│   │   ├── forms.ts
│   │   ├── submissions.ts
│   │   └── prescribers.ts
│   ├── hooks/                             # Client-side stateful logic
│   │   ├── useFormBuilder.ts
│   │   ├── useFormDraft.ts
│   │   └── useExtractionPoller.ts
│   ├── lib/
│   │   ├── supabase/
│   │   │   ├── client.ts                  # Browser singleton
│   │   │   ├── server.ts                  # Server + Admin client factory
│   │   │   └── middleware.ts              # Session refresh helper
│   │   ├── pioneerrx/
│   │   │   └── field-map.ts               # PioneerRx field key enum
│   │   ├── validations/
│   │   │   ├── form-schema.ts             # Zod: FormSchema validator
│   │   │   └── submission.ts              # Zod: dynamic schema builder
│   │   └── utils.ts
│   ├── types/
│   │   ├── database.ts                    # supabase gen types output
│   │   ├── form-schema.ts                 # FormField, FormSchema
│   │   └── pioneerrx.ts                   # PioneerRx payload types
│   └── middleware.ts
├── supabase/
│   ├── migrations/                        # Applied in sequence
│   └── functions/
│       ├── extract-pdf-fields/index.ts
│       ├── submit-to-pioneerrx/index.ts
│       └── _shared/                       # cors.ts, supabase-admin.ts
└── package.json
```

### Structure Rationale

- **`(owner)/` and `(prescriber)/` route groups:** Next.js App Router route groups apply role-specific layouts (sidebar vs top nav) without adding a URL segment. Route guards are enforced in `middleware.ts` — the groups make intent explicit to developers. (HIGH confidence — official Next.js docs)
- **`actions/`:** All Server Actions in a flat directory makes it easy to audit for auth/authorization completeness. Each file corresponds to a resource domain. Treating every Server Action as a public POST endpoint (which they are) is critical — each must verify role before mutating. (HIGH confidence — Next.js security guidance)
- **`hooks/`:** Custom hooks isolate client-side stateful concerns (builder state, draft auto-save, realtime polling) from rendering. Hooks talk to Server Actions or Supabase directly, not to each other. This prevents tangled state.
- **`lib/supabase/`:** Three client types are required — browser singleton (Client Components), per-request server client (Server Components/Actions), and admin client (service-role operations). Mixing these is the most common Supabase + Next.js error.
- **`supabase/functions/`:** Edge Functions live alongside database migrations in the `supabase/` directory. Shared utilities in `_shared/` avoid duplication across functions.

---

## Architectural Patterns

### Pattern 1: Server Component → Client Component Handoff

**What:** Server Components fetch all initial data (no loading state, no client round-trip) and pass it as serializable props to Client Components that own interactive state.

**When to use:** Every page in this app. The page.tsx fetches the form schema from Supabase; the FormBuilder or FormRenderer Client Component receives it as `initialSchema`.

**Trade-offs:** Eliminates client-side data fetching waterfalls. Props must be serializable (no functions, no class instances). Server Components cannot use hooks or browser APIs.

**Example:**
```typescript
// app/(owner)/forms/[formId]/edit/page.tsx — Server Component
export default async function EditPage({ params }: { params: { formId: string } }) {
  const supabase = getSupabaseServerClient();
  const { data: form } = await supabase
    .from('forms')
    .select('*')
    .eq('id', params.formId)
    .single();

  return <FormBuilder formId={form.id} initialSchema={form.schema} title={form.title} />;
}
```

### Pattern 2: Server Actions for All Mutations

**What:** Every write operation (create, update, publish, submit) goes through a Server Action — a function marked `'use server'` that runs on the server but is called from the client.

**When to use:** All form saves, form publishes, submission saves, prescriber invites.

**Trade-offs:** Simpler than API routes (no separate endpoint, type-safe from call site). Limitation: cannot run in parallel — if one Server Action is inflight, subsequent calls queue. Not suitable for high-concurrency write patterns (not an issue at this app's scale). Each Server Action is a public HTTP POST endpoint; authorization must be checked inside the function, not assumed from the UI.

**Example:**
```typescript
// actions/forms.ts
'use server';

export async function publishForm(formId: string): Promise<void> {
  const supabase = getSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();

  // Authorization must be explicit — middleware does NOT protect Server Actions
  if (!user || user.user_metadata?.role !== 'owner') throw new Error('Unauthorized');

  await supabase.from('forms')
    .update({ status: 'active', published_at: new Date().toISOString() })
    .eq('id', formId);

  revalidatePath('/forms');
  revalidatePath(`/forms/${formId}`);
}
```

### Pattern 3: Edge Functions as External API Proxies

**What:** Supabase Edge Functions (Deno, V8 isolates) handle all calls to external APIs (Claude, PioneerRx). They are invoked from Server Actions using `supabase.functions.invoke()`.

**When to use:** Any operation that requires calling an external service with a secret API key, or any operation that runs longer than a Server Action reasonably should (AI inference, external HTTP calls).

**Trade-offs:** Secrets (ANTHROPIC_API_KEY, PIONEERRX_API_KEY) never touch the Next.js process. Cold start is milliseconds. Wall clock timeout is 150s (free) / 400s (paid) — sufficient for PDF extraction and PioneerRx submission. Memory limit is 256MB — sufficient for base64-encoding PDF pages for Claude. CPU time limit is 2s, but this is CPU-only; I/O await time does not count against it.

**Validated limits (HIGH confidence — official Supabase docs):**
- Wall clock timeout: 150s (free tier), 400s (paid)
- Memory: 256MB
- CPU time: 2s (I/O time excluded — so awaiting Claude response does not consume this)
- Request body size: limited to function's available memory

**Example:**
```typescript
// Server Action that delegates to Edge Function
export async function submitSubmission(draftId: string): Promise<void> {
  'use server';
  const supabase = getSupabaseServerClient();
  // Set submitted status first, then delegate external call
  await supabase.from('submissions')
    .update({ status: 'submitted', submitted_at: new Date().toISOString() })
    .eq('id', draftId);

  await supabase.functions.invoke('submit-to-pioneerrx', {
    body: { submissionId: draftId },
  });
  revalidatePath('/submissions');
}
```

### Pattern 4: Supabase Realtime for Async Progress

**What:** For the PDF extraction flow — which is asynchronous (Edge Function runs independently after invocation) — the client subscribes to a specific `pdf_extractions` row via Supabase Realtime and reacts to status changes.

**When to use:** Any operation where the server-side process outlives the HTTP request (e.g., the Edge Function is invoked and the client doesn't wait for it to complete synchronously).

**Trade-offs:** Decouples the upload trigger from extraction completion. Requires RLS to be configured on the subscribed table so users only receive their own rows. The subscription is set up in a Client Component hook (`useExtractionPoller`) and torn down on unmount.

**Example:**
```typescript
// hooks/useExtractionPoller.ts
export function useExtractionPoller(extractionId: string) {
  const [status, setStatus] = useState<ExtractionStatus>('pending');
  const supabase = getSupabaseBrowserClient();

  useEffect(() => {
    const channel = supabase
      .channel(`extraction:${extractionId}`)
      .on('postgres_changes', {
        event: 'UPDATE',
        schema: 'public',
        table: 'pdf_extractions',
        filter: `id=eq.${extractionId}`,
      }, (payload) => {
        setStatus(payload.new.status as ExtractionStatus);
      })
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [extractionId]);

  return status;
}
```

---

## Data Flow

### Flow A: PDF Extraction (async, realtime-driven)

```
Owner drops PDF
    ↓
PdfUploader (Client)
    → Supabase Storage: upload to pdf-uploads/{userId}/{uuid}.pdf
    → createForm Server Action: INSERT forms (source='pdf', status='draft')
    → INSERT pdf_extractions (status='pending')
    → supabase.functions.invoke('extract-pdf-fields', { extractionId, storagePath })
    ↓
[Client subscribes to pdf_extractions via Realtime]
    ↓
extract-pdf-fields Edge Function (async, Deno)
    → UPDATE pdf_extractions: status='processing'
    → Storage.download(storagePath) → base64 encode
    → Claude API: document block POST → FormSchema JSON
    → Zod validate response
    → UPDATE pdf_extractions: status='completed', extracted_schema=schema
    → UPDATE forms: schema=validated_schema
    ↓
Realtime event fires → useExtractionPoller receives status='completed'
    → Redirect to FieldReviewEditor (wraps FormBuilder with extracted schema)
```

### Flow B: Manual Form Build

```
Owner → /forms/new → "Build Manually"
    → createForm Server Action → INSERT forms (source='manual', schema={"fields":[]})
    → redirect /forms/[id]/edit
    ↓
FormBuilder (Client Component, useFormBuilder hook)
    ↔ dnd-kit: drag from FieldPalette → drop on FormCanvas
    ↔ FieldSettingsPanel: edit field properties
    ↔ PioneerRxMapper: assign pioneer_mapping to field
    ↓ (Save Draft or Publish)
updateForm Server Action
    → UPDATE forms: schema=fields[], version++
    → revalidatePath
```

### Flow C: Prescriber Form Fill + Submit

```
Prescriber → /forms → selects active form
    ↓
Server Component: fetch form + existing draft submission
    → render FormRenderer (Client Component)
    ↓
FormRenderer (react-hook-form + dynamic Zod schema)
    ↔ useFormDraft: debounced 2s auto-save
        → saveSubmission Server Action: UPSERT submissions (status='draft')
    ↓ (Prescriber submits)
submitSubmission Server Action
    → UPDATE submissions: status='submitted', submitted_at=now()
    → supabase.functions.invoke('submit-to-pioneerrx', { submissionId })
    ↓
submit-to-pioneerrx Edge Function
    → Load submission + form_schema_snapshot
    → Map field values using pioneer_mapping + apply transforms
    → Build nested payload via dot-notation expansion
    → POST to PIONEERRX_API_URL (or log stub if no credentials)
    → UPDATE submissions: status='sent_to_pioneer' or 'pioneer_failed'
```

### Flow D: Role-Based Auth

```
Request arrives at Next.js middleware
    → updateSession(): refresh Supabase JWT via cookie
    → Read user.user_metadata.role (no DB query — role is in JWT)
    → No session → redirect /login
    → Prescriber on /dashboard → redirect /forms
    → Owner on login → redirect /dashboard
    ↓
RLS (Supabase PostgreSQL)
    → current_user_role() SQL function queries profiles.role
    → Owners: full access to forms, pdf_extractions, submissions, profiles
    → Prescribers: SELECT active forms only; CRUD own submissions; SELECT own profile
```

### State Management

```
[No global state library]
    ↓
Per-page scope:
    useFormBuilder → fields[], selectedFieldId, isDirty
        ↕ (save) Server Actions
    useFormDraft → draftId, isSaving, lastSavedAt
        ↕ (upsert) Server Actions
    useExtractionPoller → extraction status
        ↕ (subscribe) Supabase Realtime
    ↕ (initial data) Server Components → props → Client Components
```

---

## Validation of Existing Architecture

The architecture in `ARCHITECTURE.md` and `IMPLEMENTATION_PLAN.md` is sound and well-matched to industry patterns. Specific validations and gaps are noted below.

### Validated Strengths

**Server Component → Server Action → Edge Function layering is correct.** This is the canonical Next.js 15 + Supabase pattern. Server Components fetch; Server Actions mutate; Edge Functions handle long-running or secret-bearing external calls. (HIGH confidence — verified against official Next.js and Supabase docs)

**Role in JWT is the right approach for middleware.** Reading `user.user_metadata.role` in middleware avoids a DB query on every request. RLS using `current_user_role()` (which queries the `profiles` table) provides a second, authoritative enforcement layer. This dual-enforcement is a well-established pattern. (HIGH confidence)

**FormSchema as JSONB with versioning + schema snapshot at submission time** is correct for an audit trail and for decoupling the live form from historical submissions. The `form_schema_snapshot` field in `submissions` means that PioneerRx mapping will always use the schema that was in effect at submission time, not a schema that may have been updated since.

**Supabase Realtime for extraction progress** is the right pattern for async Edge Function operations. The alternative (polling) is less efficient and adds complexity.

**Pass-through submission design** (no persistent storage of form submission data beyond the brief window of `status='submitted'` → `status='sent_to_pioneer'`) aligns with the security constraint of minimizing sensitive patient data exposure. However, note that the `submissions` table does store `data JSONB` during the draft and submitted phases (see gap below).

**PioneerRx API design** uses a structured JSON format with MethodName and ParameterCollection. The dot-notation field key expansion pattern (`patient.firstName`) and the configurable transform layer (`uppercase`, `lowercase`, `date_iso`) are correct approaches for mapping diverse form schemas to a typed API payload. (MEDIUM confidence — PioneerRx API is well-documented at v1.8.3 but the specific submission endpoint format for new prescriptions needs to be confirmed against live credentials)

### Gaps and Concerns

**Gap 1: No local submission data storage — but submissions table does store data.**
`PROJECT.md` states "no local storage of form data" as a core constraint, but the `submissions` table has a `data JSONB` column storing `{ field_id: value, ... }`. This is necessary for the draft auto-save and retry-on-failure features (the edge function updates `pioneer_failed` and stores `pioneerrx_response`). The architecture is internally consistent, but the project description needs clarification: submission data IS stored briefly, it is just not the long-term system of record. This is not an architectural flaw — it is a documentation/requirement gap. The design is correct for the use case.

**Gap 2: PioneerRx write endpoint is unknown.**
The PioneerRx Enterprise API documentation (v1.8.3, verified 2026-02-19) describes read operations (GetPatient, SearchPatient) in detail, but the API docs fetched do not explicitly document a submission/write endpoint for incoming prescriptions. The stub implementation (`POST /api/enterprise/method/process` with `MethodName`) is a reasonable adapter pattern, but the actual method name and parameter structure for submitting a new form/prescription will need to be confirmed when credentials are available. The adapter design (stub → real in `submit-to-pioneerrx`) handles this correctly. (MEDIUM confidence — could not verify the write method without live credentials)

**Gap 3: Edge Function timeout risk for large PDFs.**
The `extract-pdf-fields` function base64-encodes the entire PDF and sends it to Claude. For very large PDFs (approaching 10MB), base64 encoding adds ~33% overhead (~13.3MB), and the total processing time (download + encode + Claude inference + validate + update) could approach the 150s wall clock limit on the free tier. On paid tiers, the 400s limit is generous. The 256MB memory limit is the binding constraint — a 10MB PDF becomes ~13.3MB base64, well within limits. Recommendation: enforce the 10MB file size limit in `PdfUploader.tsx` strictly, and consider adding a timeout guard inside the Edge Function.

**Gap 4: No `loading.tsx` or `error.tsx` scaffolded in route groups.**
The implementation plan describes these in Phase 10, but they are not part of the early phases. Missing error boundaries in Phase 3–5 means any server-side error during development will result in unhandled exceptions. Recommendation: add minimal `error.tsx` files at the route group layout level early (Phase 2 or 3).

**Gap 5: `useFormDraft` auto-save creates a Server Action on every debounced interval.**
The 2s debounce calls `saveSubmission` which is a Server Action (and therefore a POST request). This is fine at low frequency but adds up. The Server Action parallelism limitation (one inflight at a time) means if a prescriber saves frequently, each save may briefly queue. This is not a show-stopper but should be tested under real usage. Consider increasing debounce to 3-5s or implementing optimistic UI feedback.

**Gap 6: No prescriber-facing error recovery for PioneerRx failures.**
When `submit-to-pioneerrx` returns `status='pioneer_failed'`, the prescriber sees an error toast (per the implementation plan). However, there is no built-in retry mechanism for the prescriber. The owner can see the failed status in the dashboard, but cannot trigger a retry from the UI. This is a feature gap, not an architectural problem, but it should be planned.

**Gap 7: `inviteUserByEmail` role propagation timing.**
When the owner invites a prescriber, the role is set in `raw_user_meta_data` via the invite call and the `handle_new_user` trigger creates the profiles row on first login. The JWT will have the role in `user_metadata` immediately. However, there is a brief window between the prescriber clicking the magic link and the profiles row being created by the trigger. During this window, RLS queries using `current_user_role()` (which queries `profiles`) will return null. The middleware reads from JWT (which is populated), but RLS reads from the DB. This is a known Supabase pattern — the trigger runs synchronously on `auth.users` INSERT, so the profiles row should exist before any subsequent DB query from the session completes. (LOW confidence — needs testing with the actual trigger timing)

---

## Build Order and Dependencies

The existing 10-phase implementation order is correct. The dependency graph drives this ordering:

```
Phase 0: Bootstrap (no deps)
    ↓
Phase 1: Supabase schema + RLS + storage (deps: Phase 0)
    ↓
Phase 2: Types + lib helpers (deps: Phase 1 — types generated from schema)
    ↓
Phase 3: Auth routes + middleware (deps: Phase 2 — needs Supabase clients)
    ↓
Phase 4: Owner form builder (deps: Phase 3 — needs auth; Phase 2 — needs types)
    ↓
Phase 5: Prescriber form renderer + auto-save (deps: Phase 4 — needs published forms to test)
    ↓
Phase 6: PDF upload wizard + extract-pdf-fields Edge Function (deps: Phase 4 — FieldReviewEditor wraps FormBuilder)
    ↓
Phase 7: submit-to-pioneerrx Edge Function (deps: Phase 5 — needs submissions table populated)
    ↓
Phase 8: Prescriber invite (deps: Phase 3 — needs auth admin client; can be parallel with Phase 6–7)
    ↓
Phase 9: Submission views + dashboard (deps: Phase 5, 7 — needs submitted data)
    ↓
Phase 10: Polish — loading states, error boundaries, toasts (deps: all above)
```

**Critical path:** 0 → 1 → 2 → 3 → 4 → 5 → 7 → 9

Phase 6 (PDF extraction) and Phase 8 (invites) can be deferred without blocking the core prescriber workflow.

---

## Anti-Patterns to Avoid

### Anti-Pattern 1: Using `getSession()` in Server Code

**What people do:** Call `supabase.auth.getSession()` in Server Components or middleware to get the current user.

**Why it's wrong:** `getSession()` returns the session from cookies without re-validating the JWT signature. An attacker with an expired or tampered cookie could appear authenticated. The official Supabase docs explicitly warn against this.

**Do this instead:** Use `supabase.auth.getUser()` in Server Components/Actions (verified with Supabase server). Use `supabase.auth.getClaims()` in middleware (per the latest Supabase SSR docs). The existing architecture correctly uses `getUser()`.

### Anti-Pattern 2: Instantiating Supabase Server Client at Module Level

**What people do:** `const supabase = getSupabaseServerClient()` at the top of an `actions/forms.ts` file (outside a function).

**Why it's wrong:** The server client reads `cookies()` from `next/headers`. In Next.js 15, `cookies()` is async and must be called within the request context. A module-level instance captures stale cookies or throws.

**Do this instead:** Call `getSupabaseServerClient()` inside each Server Action function. The existing architecture correctly does this.

### Anti-Pattern 3: Skipping Authorization Checks in Server Actions

**What people do:** Trust that the UI only calls the Server Action when the user has the right role (because the button is hidden for prescribers).

**Why it's wrong:** Server Actions are public HTTP POST endpoints. Any authenticated user can call `createForm()` by POSTing to the action endpoint directly. Middleware guards routes but does not guard Server Actions.

**Do this instead:** Verify `user.user_metadata.role === 'owner'` (or the appropriate role) inside every Server Action that performs a privileged mutation. The existing architecture includes this check but it must be consistent across all actions.

### Anti-Pattern 4: Storing Form Builder State in Server (Too Many Saves)

**What people do:** Save the entire form schema to the database on every field change in the builder (onChange → Server Action).

**Why it's wrong:** Each field property edit (typing a label letter by letter) would fire a Server Action. Server Actions queue and cannot parallelize. The DB would be hammered, and the builder would feel sluggish.

**Do this instead:** Hold the full schema in `useFormBuilder` (in-memory, per-session). Save only on explicit "Save Draft" or "Publish" actions, or on a coarse debounce (e.g., 2s after last change). The existing architecture correctly uses this approach.

### Anti-Pattern 5: Importing Shared Validation from `src/` into Edge Functions

**What people do:** Import `src/lib/validations/form-schema.ts` directly into the Edge Function at `supabase/functions/extract-pdf-fields/index.ts`.

**Why it's wrong:** Edge Functions run in Deno, not Node.js. Relative imports from `../../src/` work locally but can fail in the Supabase hosted environment due to bundling differences. The `FormSchemaValidator` is needed in the Edge Function (to validate Claude's output) — this shared dependency should be tested carefully during Phase 6.

**Do this instead:** Keep the Zod schema definition in `_shared/form-schema.ts` within the `supabase/functions/` directory, and import it from both the Edge Functions and from the Next.js app (or duplicate it with a note). Alternatively, validate in the Next.js Server Action after the Edge Function returns the raw schema, rather than inside the Edge Function. (LOW confidence — the cross-runtime import behavior needs testing)

---

## Integration Points

### External Services

| Service | Integration Pattern | Notes |
|---------|---------------------|-------|
| Claude API (`claude-opus-4-6`) | Edge Function HTTP POST with document block | Base64-encode PDF; return pure JSON; use `max_tokens: 4096`; Zod-validate response before trusting it |
| PioneerRx Enterprise API | Edge Function HTTP POST to `/api/enterprise/method/process` | Requires `prx-api-key`, `prx-timestamp`, `prx-signature` (SHA512 HMAC) headers; stub until credentials available; write method name TBD |
| Supabase Auth | `@supabase/ssr` — browser client, server client, middleware | Three distinct client types; use `getUser()` not `getSession()` on server |
| Supabase Storage | `supabase.storage.from('pdf-uploads')` | Owner-only bucket; max ~10MB PDFs enforced at client; service role used in Edge Function download |
| Supabase Realtime | `supabase.channel().on('postgres_changes', ...)` | Client-side subscription in `useExtractionPoller`; RLS on `pdf_extractions` controls what clients can subscribe to |

### Internal Boundaries

| Boundary | Communication | Notes |
|----------|---------------|-------|
| Server Component → Client Component | Props (serializable) | Initial data only; no functions; no class instances |
| Client Component → Server | Server Actions (POST) | Mutations only; not data fetching; queue one-at-a-time |
| Server Action → Edge Function | `supabase.functions.invoke()` | Async handoff; Edge Function runs independently for PDF extraction |
| Edge Function → DB | Admin client (`SUPABASE_SERVICE_ROLE_KEY`) | Bypasses RLS; only use for trusted server-to-server writes |
| `useFormBuilder` → `useFormDraft` | None — they are separate hooks | Builder is for owner schema editing; Draft is for prescriber filling; they do not share state |

---

## Scaling Considerations

| Scale | Architecture Adjustments |
|-------|--------------------------|
| 0–100 users | Current architecture is ideal. Single Supabase project; no additional infrastructure. |
| 100–10K users | Monitor Edge Function cold starts on free tier; upgrade to paid for 400s wall clock and persistent warm starts. Add indexes to `submissions(prescriber_id)` and `submissions(form_id, status)`. |
| 10K+ users | RLS `current_user_role()` function runs on every query; consider caching role in JWT claims directly (already partially done via `user_metadata.role`). PioneerRx rate limits become relevant — add a queue (Supabase `pgmq` or an external queue) for submission retries. |

### First Bottleneck

**Database reads via RLS `current_user_role()`:** Every RLS policy check calls `current_user_role()`, which executes a `SELECT role FROM profiles WHERE id = auth.uid()`. At volume, this adds a subquery to every DB operation. PostgreSQL's function result caching (STABLE functions within a transaction) mitigates this, but it is worth profiling first.

### Second Bottleneck

**PDF extraction throughput:** Claude API latency (typically 5–30s for a document block call) limits the number of concurrent extractions. At high volume, a queue is needed. Not a concern at MVP scale.

---

## Sources

- Next.js 15 App Router — Server Components, Server Actions, route groups, middleware: https://nextjs.org/docs/app (HIGH confidence)
- Supabase SSR with Next.js — server client, middleware, `getUser()` pattern: https://supabase.com/docs/guides/auth/server-side/nextjs (HIGH confidence)
- Supabase Edge Functions architecture — V8 isolates, limits, stateless execution: https://supabase.com/docs/guides/functions/architecture (HIGH confidence)
- Supabase Edge Functions limits — timeout, memory, CPU: https://supabase.com/docs/guides/functions/limits (HIGH confidence)
- Supabase Realtime — postgres_changes subscriptions, RLS on channels: https://supabase.com/docs/guides/realtime/getting_started (HIGH confidence)
- PioneerRx Enterprise API — v1.8.3, request structure, authentication headers: https://support.pioneerrx.com/apidoc/PioneerRxEnterpriseAPI/ (MEDIUM confidence — write endpoint method name not confirmed)
- Next.js Server Actions security — treating actions as public endpoints, authorization in each action: https://makerkit.dev/blog/tutorials/secure-nextjs-server-actions (MEDIUM confidence — verified against Next.js official guidance)
- Pharmacy management system components overview: https://www.osplabs.com/insights/a-complete-guide-to-pharmacy-management-system-development/ (LOW confidence — general industry overview only)

---

*Architecture research for: Pharmacy form management with PioneerRx integration*
*Researched: 2026-02-19*
