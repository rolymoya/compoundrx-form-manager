# Architecture

**Analysis Date:** 2026-02-19

## Pattern Overview

**Overall:** Full-stack Next.js application with role-based access control, server-driven form rendering, and external API integration

**Key Characteristics:**
- Next.js 15 App Router with TypeScript
- Supabase for authentication, database, storage, and serverless functions
- Client-side form state management with react-hook-form + Zod
- Drag-and-drop form builder with @dnd-kit
- Edge Functions for CPU-intensive tasks (PDF extraction, PioneerRx integration)
- Role-based middleware-enforced access (owner vs prescriber)
- Realtime Supabase subscriptions for progress tracking

## Layers

**Presentation (Client Components):**
- Purpose: Render UI, capture user input, manage client-side form state
- Location: `src/components/`
- Contains: React components organized by feature (forms/builder, forms/renderer, forms/upload, layout, submissions)
- Depends on: Hooks, Server Actions, Supabase client, react-hook-form, @dnd-kit
- Used by: Page routes in `src/app/`

**Pages/Routes (Mixed Server/Client):**
- Purpose: Define URL structure, fetch initial data, compose page layouts
- Location: `src/app/` (organized by role group: auth, owner, prescriber)
- Contains: Server components for data fetching, client layout wrappers, dynamic routes
- Depends on: Server Actions, Supabase server client, components
- Used by: Next.js router

**Server Actions:**
- Purpose: Handle mutations (create, update, submit) with server-side validation and auth checks
- Location: `src/actions/` (forms.ts, submissions.ts, prescribers.ts)
- Contains: Async functions that run on server, triggered by form submissions or client events
- Depends on: Supabase admin/service role clients, Zod validation schemas
- Used by: Client components via form submission or direct invocation

**Hooks (Client):**
- Purpose: Encapsulate reusable client-side logic and state management
- Location: `src/hooks/` (useFormBuilder.ts, useFormDraft.ts, useExtractionPoller.ts)
- Contains: Custom React hooks for form builder state, draft auto-save, and Realtime subscriptions
- Depends on: React hooks, Supabase client, localStorage (for drafts)
- Used by: Client components

**Edge Functions (Serverless):**
- Purpose: Handle async, CPU-intensive tasks triggered from client or Server Actions
- Location: `supabase/functions/` (extract-pdf-fields, submit-to-pioneerrx)
- Contains: Deno-based functions that call external APIs (Claude, PioneerRx)
- Depends on: Anthropic SDK, service role Supabase client
- Used by: Client via `supabase.functions.invoke()`, Server Actions via fetch

**Libraries & Utilities:**
- Purpose: Shared logic, type definitions, validation schemas, external service clients
- Location: `src/lib/` (supabase/, pioneerrx/, validations/), `src/types/`, `src/utils.ts`
- Contains: Supabase client factories, Zod schemas, type definitions, utility functions
- Depends on: External SDKs (Supabase, Anthropic)
- Used by: All layers

**Database:**
- Purpose: Persistent storage for users, forms, submissions, and extraction metadata
- Location: `supabase/` (migrations, config)
- Contains: SQL schema with Row-Level Security policies
- Depends on: PostgreSQL (Supabase-hosted)
- Used by: Server Actions, Edge Functions via Supabase SDK

## Data Flow

**A: PDF Upload & Conversion**

1. Owner drops PDF on `PdfUploader.tsx` → File uploaded to `pdf-uploads` storage bucket
2. Client creates `forms` row (draft) + `pdf_extractions` row (pending) via Server Action
3. Client invokes `extract-pdf-fields` Edge Function with `{ extractionId, storagePath }`
4. Edge Function: downloads PDF → base64 encodes → sends to Claude Opus 4.6 via Anthropic SDK with document block
5. Claude returns FormSchema JSON (array of FormField objects)
6. Edge Function: validates with Zod → stores in `pdf_extractions.extracted_schema` → sets status='completed'
7. `ExtractionProgress.tsx` subscribes via Supabase Realtime to `pdf_extractions` row; detects status change
8. Redirect to `FieldReviewEditor.tsx` (FormBuilder pre-populated with extracted fields)
9. Owner edits fields, adds pioneer_mapping → clicks Publish → Server Action sets forms.status='active'

**B: Manual Form Creation**

1. Owner navigates to `/forms/new` → selects "Build Manually"
2. Server Action `createForm()` creates empty draft form with `schema: { fields: [] }`
3. Redirect to `/forms/[id]/edit` → `FormBuilder.tsx` renders with empty canvas
4. `FormBuilder.tsx` uses `useFormBuilder` hook to manage local state: `{ fields, selectedFieldId, isDirty }`
5. Owner drags field-type cards from `FieldPalette.tsx` → dropped on `FormCanvas.tsx` (SortableContext)
6. On drop: `useFormBuilder.addField()` creates new field with UUID, inserts at drop position
7. Owner clicks field → `FieldSettingsPanel.tsx` opens, edits label/required/type-specific options
8. `PioneerRxMapper.tsx` allows mapping field to PioneerRx field key + optional transform
9. Owner saves draft or publishes → Server Action `publishForm()` sends full `fields[]` to forms.schema, sets status='active'

**C: Prescriber Fill & Submit**

1. Prescriber navigates to `/forms` → sees cards of all active forms
2. Prescriber selects form → `FormRenderer.tsx` fetches form + checks for existing draft submission
3. If draft exists: `useFormDraft` pre-fills FormRenderer inputs from `submission.data`
4. Prescriber types into `FieldRenderer.tsx` → routes to typed input (TextField, SelectField, etc.)
5. `useFormDraft` hook: debounced 2s auto-save → calls `saveSubmission()` Server Action with partial data
6. Server Action: creates/updates `submissions` row with status='draft', stores data
7. Prescriber clicks Submit → `FormRenderer` validates all fields against dynamic Zod schema built from FormSchema
8. Validation passes: `submitSubmission()` Server Action sets status='submitted'
9. Server Action invokes `submit-to-pioneerrx` Edge Function with submissionId
10. Edge Function: loads submission + form_schema_snapshot → extracts values for fields with pioneer_mapping → applies transforms (uppercase, date_iso) → builds payload using dot-notation expansion → POSTs to PIONEERRX_API_URL
11. Response stored in `submissions.pioneerrx_response` → status set to 'sent_to_pioneer' or 'pioneer_failed'
12. Success toast shown; prescriber can view submission history in `/submissions`

**D: Prescriber Invite (Owner-initiated)**

1. Owner navigates to `/prescribers` → enters prescriber email + full name
2. `invitePrescriber()` Server Action calls `supabase.auth.admin.inviteUserByEmail(email, { data: { role: 'prescriber', full_name } })`
3. Prescriber receives Supabase magic-link email
4. Prescriber clicks link → `auth/callback/route.ts` exchanges PKCE code → sets session cookie → redirects by role
5. `handle_new_user()` database trigger fires on `auth.users` INSERT → creates `profiles` row with role='prescriber'
6. Redirect to `/forms` (prescriber home)

**State Management:**

- **No global state library** — each feature owns its state at page/component level
- `useFormBuilder`: local state `{ fields, selectedFieldId, isDirty }` with actions: `addField, removeField, duplicateField, updateField, reorderFields` (uses `arrayMove` from @dnd-kit/sortable)
- `useFormDraft`: debounced save triggers `saveSubmission()` Server Action; exposes `{ isSaving, lastSavedAt, draftId }`
- `useExtractionPoller`: Supabase Realtime subscription on `pdf_extractions` row; updates UI on status change
- Server Components fetch initial data → pass props to Client Components → mutations via Server Actions → `revalidatePath()` refreshes server state

## Key Abstractions

**FormSchema:**
- Purpose: Declarative, JSON-serializable form definition that drives both rendering and PioneerRx mapping
- Examples: Stored in `forms.schema` JSONB column; cached in `submissions.form_schema_snapshot` for audit trail
- Pattern:
  ```typescript
  interface FormSchema {
    fields: FormField[];
  }

  interface BaseField {
    id: string;              // UUID, stable identifier
    type: FieldType;         // 'text' | 'textarea' | 'select' | 'checkbox' | 'checkbox_group' | 'date' | 'number'
    label: string;
    required: boolean;
    order: number;           // 0-based sort index
    pioneer_mapping?: {
      field_key: string;     // dot-notation: "patient.firstName", "rx.deliveryMethod"
      transform?: 'uppercase' | 'lowercase' | 'date_iso' | null;
    } | null;
  }
  ```
  Type-specific extensions: `maxLength`, `rows`, `options`, `minDate`/`maxDate`, `min`/`max`/`step`, etc.

**FieldRenderer:**
- Purpose: Dynamic routing from FormSchema field type to appropriate React component
- Examples: `src/components/forms/renderer/FieldRenderer.tsx`, `src/components/forms/renderer/fields/*`
- Pattern: Receives FormField + value + onChange; returns typed input (TextField, SelectField, CheckboxGroupField, etc.)

**FormBuilder Hook:**
- Purpose: Centralized state management for drag-and-drop form construction
- Examples: `src/hooks/useFormBuilder.ts`
- Pattern: Returns `{ fields, selectedFieldId, isDirty, addField, removeField, updateField, reorderFields }` via `useReducer`

**FormDraft Hook:**
- Purpose: Auto-save form submission drafts with debouncing
- Examples: `src/hooks/useFormDraft.ts`
- Pattern: Watches submission data → debounced 2s → triggers `saveSubmission()` Server Action → tracks save state

**Zod Schemas:**
- Purpose: Runtime validation for forms, submissions, and external data
- Examples: `src/lib/validations/form-schema.ts` (validates FormSchema), `src/lib/validations/submission.ts` (dynamic schema builder from FormSchema)
- Pattern: Built once at startup, reused for client-side + server-side validation

## Entry Points

**`src/app/page.tsx`:**
- Location: `src/app/page.tsx`
- Triggers: Initial visit to `/`
- Responsibilities: Redirects authenticated users to role-specific home (owner→`/dashboard`, prescriber→`/forms`), redirects unauthenticated to `/login`

**`src/app/(auth)/login/page.tsx`:**
- Location: `src/app/(auth)/login/page.tsx`
- Triggers: Unauthenticated user visit to `/`
- Responsibilities: Renders login form; handles Supabase magic-link/email+password auth

**`src/app/(auth)/auth/callback/route.ts`:**
- Location: `src/app/(auth)/auth/callback/route.ts`
- Triggers: Supabase magic-link callback (OAuth code exchange)
- Responsibilities: Exchanges PKCE code for session → sets session cookie → redirects to role home

**`src/middleware.ts`:**
- Location: `src/middleware.ts`
- Triggers: Every request
- Responsibilities: Refreshes Supabase session (cookie rotation); checks authentication; enforces role-based route access (prescriber cannot access /owner/* routes); redirects as needed

**`src/app/(owner)/forms/[formId]/edit/page.tsx`:**
- Location: `src/app/(owner)/forms/[formId]/edit/page.tsx`
- Triggers: Owner navigates to form editor
- Responsibilities: Fetches form from database; renders `FormBuilder.tsx` component with initial schema pre-populated; handles Save/Publish actions

**`src/app/(prescriber)/forms/[formId]/page.tsx`:**
- Location: `src/app/(prescriber)/forms/[formId]/page.tsx`
- Triggers: Prescriber selects a form to fill
- Responsibilities: Fetches active form + checks for existing draft submission; renders `FormRenderer.tsx` with auto-save via `useFormDraft`

**`supabase/functions/extract-pdf-fields/index.ts`:**
- Location: `supabase/functions/extract-pdf-fields/index.ts`
- Triggers: HTTP POST from client via `supabase.functions.invoke('extract-pdf-fields', { body: { extractionId, storagePath } })`
- Responsibilities: Downloads PDF from Storage → sends to Claude Opus 4.6 → parses FormSchema → stores in `pdf_extractions.extracted_schema`

**`supabase/functions/submit-to-pioneerrx/index.ts`:**
- Location: `supabase/functions/submit-to-pioneerrx/index.ts`
- Triggers: Called by Server Action after submission created
- Responsibilities: Loads submission + form schema → maps fields to PioneerRx fields → applies transforms → POSTs to external API → stores response

## Error Handling

**Strategy:** Multi-layer approach with user feedback and server-side logging

**Patterns:**
- **Client-side validation:** Zod schemas validate form data before submission; error messages shown in toast notifications
- **Server-side validation:** Server Actions validate again before database write; return error objects or throw `new Error()`
- **Edge Function errors:** Try-catch wraps external API calls (Claude, PioneerRx); update submission `status='pioneer_failed'` + store error response
- **Database constraints:** SQL CHECK constraints enforce enum values (form status, submission status, field types)
- **RLS policy violations:** Supabase returns auth errors if prescriber attempts to access another user's data
- **UI feedback:** Toast notifications for success/error; loading skeletons during async operations; error boundaries on routes

## Cross-Cutting Concerns

**Logging:**
- Client: `console.log/error` (captured in browser dev tools)
- Server: Server Actions use Node.js `console` (captured in Next.js server logs)
- Edge Functions: Deno `console.log` (visible in Supabase function logs)
- Claude/PioneerRx calls: Responses logged in edge function logs for debugging

**Validation:**
- FormSchema validated against Zod schema `src/lib/validations/form-schema.ts` (structure + field types)
- Submission data validated against dynamic Zod schema built from FormSchema at runtime in `src/lib/validations/submission.ts`
- PioneerRx mapping: Field keys validated against allowed list in `src/lib/pioneerrx/field-map.ts`
- Database: SQL constraints enforce status enums, required fields, foreign keys

**Authentication:**
- Supabase managed auth (magic-link or email+password)
- JWT stored in secure HTTP-only cookie (set by `auth/callback/route.ts`)
- Role embedded in JWT `user_metadata.role` — middleware reads without extra DB query
- RLS policies on all tables: owners see all; prescribers see only own submissions + active forms
- Session refresh: middleware calls `refreshSession()` on every request to rotate cookie before expiry

---

*Architecture analysis: 2026-02-19*
