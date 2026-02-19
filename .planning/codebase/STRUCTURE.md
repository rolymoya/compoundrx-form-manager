# Codebase Structure

**Analysis Date:** 2026-02-19

## Directory Layout

```
compound-form-manager/
├── src/
│   ├── app/                               # Next.js App Router routes
│   │   ├── layout.tsx                     # Root layout (fonts, providers, Supabase session)
│   │   ├── page.tsx                       # Redirect by role: owner→/dashboard, prescriber→/forms, unauth→/login
│   │   ├── (auth)/                        # Public auth routes (no role check)
│   │   │   ├── login/
│   │   │   │   └── page.tsx               # Supabase magic-link + email/password form
│   │   │   └── auth/callback/
│   │   │       └── route.ts               # PKCE code exchange → set session cookie → redirect
│   │   ├── (owner)/                       # Role-gated owner routes
│   │   │   ├── layout.tsx                 # Owner sidebar + nav wrapper
│   │   │   ├── dashboard/
│   │   │   │   └── page.tsx               # Stats: form count, recent submissions, PioneerRx failures
│   │   │   ├── forms/
│   │   │   │   ├── page.tsx               # Tabbed form list: Draft / Active / Archived
│   │   │   │   ├── new/
│   │   │   │   │   └── page.tsx           # Choice: Build Manually or Upload PDF
│   │   │   │   ├── upload/
│   │   │   │   │   └── page.tsx           # 3-step PDF wizard: Upload → Processing → Review & Publish
│   │   │   │   └── [formId]/
│   │   │   │       ├── page.tsx           # Form detail + preview
│   │   │   │       ├── edit/
│   │   │   │       │   └── page.tsx       # Drag-and-drop form builder
│   │   │   │       └── submissions/
│   │   │   │           ├── page.tsx       # Submissions list for this form (table with filters)
│   │   │   │           └── [subId]/
│   │   │   │               └── page.tsx   # Single submission detail + PioneerRx payload preview
│   │   │   ├── submissions/
│   │   │   │   └── page.tsx               # All submissions across all forms (global view)
│   │   │   └── prescribers/
│   │   │       ├── page.tsx               # Prescriber list + invite by email
│   │   │       └── [id]/
│   │   │           └── page.tsx           # Prescriber profile + submission history
│   │   └── (prescriber)/                  # Role-gated prescriber routes
│   │       ├── layout.tsx                 # Prescriber top nav + logout
│   │       ├── forms/
│   │       │   ├── page.tsx               # Browse active forms as cards
│   │       │   └── [formId]/
│   │       │       └── page.tsx           # Fill out + submit a form (auto-save draft every 2s)
│   │       └── submissions/
│   │           ├── page.tsx               # My drafts + submitted list
│   │           └── [id]/
│   │               └── page.tsx           # View past submission (read-only)
│   ├── components/
│   │   ├── ui/                            # shadcn/ui generated components
│   │   │   ├── button.tsx
│   │   │   ├── card.tsx
│   │   │   ├── input.tsx
│   │   │   ├── label.tsx
│   │   │   ├── select.tsx
│   │   │   ├── checkbox.tsx
│   │   │   ├── textarea.tsx
│   │   │   ├── dialog.tsx
│   │   │   ├── toast.tsx
│   │   │   ├── tabs.tsx
│   │   │   ├── badge.tsx
│   │   │   ├── separator.tsx
│   │   │   ├── tooltip.tsx
│   │   │   ├── popover.tsx
│   │   │   └── dropdown-menu.tsx
│   │   ├── layout/
│   │   │   ├── OwnerSidebar.tsx           # Side navigation for owner routes
│   │   │   ├── PrescriberNav.tsx          # Top navigation for prescriber routes
│   │   │   └── UserMenu.tsx               # Dropdown: Profile + Logout
│   │   ├── forms/
│   │   │   ├── builder/
│   │   │   │   ├── FormBuilder.tsx        # 3-column layout: palette | canvas | settings
│   │   │   │   ├── FieldPalette.tsx       # 7 draggable field-type cards
│   │   │   │   ├── FormCanvas.tsx         # SortableContext drop target; renders FieldCard list
│   │   │   │   ├── FieldCard.tsx          # Individual field in canvas (draggable, selectable)
│   │   │   │   ├── FieldSettingsPanel.tsx # Edit label/required/type-specific options
│   │   │   │   └── PioneerRxMapper.tsx    # Searchable select from field-map.ts + transform dropdown
│   │   │   ├── renderer/
│   │   │   │   ├── FormRenderer.tsx       # Wrapper: react-hook-form + dynamic Zod schema
│   │   │   │   ├── FieldRenderer.tsx      # Routes field.type → correct input component
│   │   │   │   ├── SubmitBar.tsx          # Submit + Save Draft buttons; auto-save indicator
│   │   │   │   └── fields/
│   │   │   │       ├── TextField.tsx      # Text input (with maxLength)
│   │   │   │       ├── TextareaField.tsx  # Textarea (with rows)
│   │   │   │       ├── SelectField.tsx    # Select dropdown (from options array)
│   │   │   │       ├── CheckboxField.tsx  # Single checkbox
│   │   │   │       ├── CheckboxGroupField.tsx  # Multiple checkboxes (with minSelections/maxSelections)
│   │   │   │       ├── DateField.tsx      # Date input (with minDate/maxDate)
│   │   │   │       └── NumberField.tsx    # Number input (with min/max/step/unit)
│   │   │   └── upload/
│   │   │       ├── PdfUploader.tsx        # react-dropzone; uploads to storage bucket
│   │   │       ├── ExtractionProgress.tsx # Supabase Realtime subscription; animated status
│   │   │       └── FieldReviewEditor.tsx  # Wraps FormBuilder with Claude-extracted fields pre-filled
│   │   └── submissions/
│   │       ├── SubmissionTable.tsx        # Reusable table: submissions list with status badges
│   │       └── SubmissionDetail.tsx       # Full submission view + PioneerRx response display
│   ├── actions/
│   │   ├── forms.ts                       # createForm, updateForm, publishForm, archiveForm
│   │   ├── submissions.ts                 # saveSubmission, submitSubmission
│   │   └── prescribers.ts                 # invitePrescriber
│   ├── hooks/
│   │   ├── useFormBuilder.ts              # Form builder state: fields, selectedFieldId, actions
│   │   ├── useFormDraft.ts                # Debounced auto-save; tracks isSaving, lastSavedAt
│   │   └── useExtractionPoller.ts         # Supabase Realtime subscription on pdf_extractions
│   ├── lib/
│   │   ├── supabase/
│   │   │   ├── client.ts                  # Browser Supabase client (singleton, createBrowserClient)
│   │   │   ├── server.ts                  # Server + Admin client factory (createServerClient, createAdminClient)
│   │   │   └── middleware.ts              # refreshSession() helper for middleware.ts
│   │   ├── pioneerrx/
│   │   │   └── field-map.ts               # Enum of PioneerRx field keys; searchable list
│   │   ├── validations/
│   │   │   ├── form-schema.ts             # Zod schema for FormSchema + FormField validation
│   │   │   └── submission.ts              # Function: buildSubmissionSchema(formSchema) → Zod schema
│   │   └── utils.ts                       # cn() (clsx + tailwind-merge), formatDate(), etc.
│   ├── types/
│   │   ├── database.ts                    # Supabase-generated types (from `supabase gen types typescript`)
│   │   ├── form-schema.ts                 # FormField, FormSchema, FieldType TypeScript interfaces
│   │   └── pioneerrx.ts                   # PioneerRx request/response payload types
│   └── middleware.ts                      # Auth middleware: session refresh, role checks, redirects
├── supabase/
│   ├── config.toml                        # Supabase CLI config (project ID, auth settings)
│   ├── seed.sql                           # Optional: seed test data (owners, prescribers, sample forms)
│   ├── migrations/
│   │   ├── 00001_initial_schema.sql       # profiles, forms, pdf_extractions, submissions tables + triggers
│   │   ├── 00002_rls_policies.sql         # Row-Level Security rules for all tables
│   │   └── 00003_storage_buckets.sql      # Create 'pdf-uploads' bucket + policies
│   └── functions/
│       ├── extract-pdf-fields/
│       │   └── index.ts                   # Deno edge function: Claude PDF extraction
│       ├── submit-to-pioneerrx/
│       │   └── index.ts                   # Deno edge function: Send submission to PioneerRx API
│       └── _shared/
│           ├── cors.ts                    # CORS headers helper for both functions
│           └── supabase-admin.ts          # Supabase admin client factory for edge functions
├── public/
│   └── [static assets]                    # Favicon, images, etc.
├── .env.local                             # Local env vars (gitignored; copy from .env.example)
├── .env.example                           # Template for required env vars
├── .gitignore                             # Standard: node_modules, .env.local, .next, dist
├── components.json                        # shadcn/ui config (output: src/components/ui)
├── next.config.ts                         # Next.js config (serverActions.allowedOrigins)
├── tailwind.config.ts                     # Tailwind CSS config (content: src/**/*.{ts,tsx})
├── tsconfig.json                          # TypeScript config (paths: @/*)
├── package.json                           # Dependencies: next, react, supabase, zod, @dnd-kit, etc.
└── package-lock.json                      # Lock file (commit this)
```

## Directory Purposes

**`src/app/`:**
- Purpose: Next.js App Router routes; page and layout components
- Contains: Route groups (auth, owner, prescriber), page.tsx files, route handlers (route.ts)
- Key files: `middleware.ts` lives at project root but enforces access rules; `app/page.tsx` is redirect entry point

**`src/components/`:**
- Purpose: Reusable React components organized by feature
- Contains: shadcn/ui generated components (ui/), layout components, form builder/renderer, submissions table
- Key files: `ui/` contains Radix UI primitives; `forms/builder/` is owner-only feature; `forms/renderer/` is prescriber-facing

**`src/actions/`:**
- Purpose: Server Actions for mutations; strict server-side validation and authorization
- Contains: Database writes (create/update/delete), external API calls via edge functions, email invites
- Key files: All files are `'use server'` modules

**`src/hooks/`:**
- Purpose: Reusable client-side logic; state management for features
- Contains: Form builder state (useFormBuilder), draft auto-save (useFormDraft), Realtime subscriptions (useExtractionPoller)
- Key files: Called only by client components; may use localStorage (for offline draft recovery)

**`src/lib/`:**
- Purpose: Shared utilities, type definitions, validation schemas, external service clients
- Contains: Supabase client factories, Zod schemas, type definitions, utility functions, PioneerRx field mapping
- Key files: `supabase/client.ts` and `supabase/server.ts` are critical for auth and database access

**`src/types/`:**
- Purpose: TypeScript type definitions; extend generated Supabase types
- Contains: FormField, FormSchema interfaces; database types; external API types
- Key files: `database.ts` is auto-generated by `supabase gen types typescript`; hand-edit `form-schema.ts`, `pioneerrx.ts`

**`supabase/migrations/`:**
- Purpose: Version-controlled database schema; applied sequentially by Supabase CLI
- Contains: SQL files with table DDL, RLS policies, storage bucket setup
- Key files: `00001_initial_schema.sql` creates core tables; `00002_rls_policies.sql` enforces access control

**`supabase/functions/`:**
- Purpose: Serverless Deno functions for async, CPU-intensive tasks
- Contains: Claude PDF extraction, PioneerRx API integration, shared utilities (CORS, Supabase admin client)
- Key files: Each subdirectory (extract-pdf-fields, submit-to-pioneerrx) is a deployable function unit

## Key File Locations

**Entry Points:**
- `src/app/page.tsx`: Initial `/` redirect by role
- `src/app/(auth)/login/page.tsx`: Login page (public)
- `src/app/(auth)/auth/callback/route.ts`: OAuth callback handler
- `src/middleware.ts`: Auth middleware applied to all routes
- `src/app/(owner)/dashboard/page.tsx`: Owner home
- `src/app/(prescriber)/forms/page.tsx`: Prescriber home

**Configuration:**
- `.env.local`: Runtime secrets (Supabase keys, Anthropic key, PioneerRx creds)
- `.env.example`: Safe template for .env.local
- `supabase/config.toml`: Supabase CLI project config
- `tailwind.config.ts`: Tailwind CSS configuration
- `tsconfig.json`: TypeScript configuration with path aliases
- `next.config.ts`: Next.js App Router + server actions config

**Core Logic:**
- `src/lib/supabase/client.ts`: Browser Supabase client
- `src/lib/supabase/server.ts`: Server + admin Supabase clients
- `src/lib/validations/form-schema.ts`: FormSchema Zod validation
- `src/lib/validations/submission.ts`: Dynamic submission schema builder
- `src/lib/pioneerrx/field-map.ts`: PioneerRx field key enum + search utility
- `src/hooks/useFormBuilder.ts`: Form builder state management
- `src/hooks/useFormDraft.ts`: Auto-save draft submissions
- `src/components/forms/builder/FormBuilder.tsx`: 3-column drag-and-drop builder
- `src/components/forms/renderer/FormRenderer.tsx`: Prescriber form fill + submit
- `supabase/functions/extract-pdf-fields/index.ts`: Claude PDF extraction edge function
- `supabase/functions/submit-to-pioneerrx/index.ts`: PioneerRx submission edge function

**Testing:**
- Test files co-located with source (e.g., `src/lib/utils.test.ts` next to `src/lib/utils.ts`)
- Or separate `tests/` directory at project root (TBD based on test framework choice)

**Database:**
- `supabase/migrations/00001_initial_schema.sql`: Table DDL + auto-update trigger
- `supabase/migrations/00002_rls_policies.sql`: Row-Level Security rules
- `supabase/migrations/00003_storage_buckets.sql`: Storage bucket + policies

## Naming Conventions

**Files:**
- Components: PascalCase (e.g., `FormBuilder.tsx`, `TextField.tsx`)
- Utilities/hooks: camelCase (e.g., `useFormBuilder.ts`, `utils.ts`)
- Server Actions: camelCase with verbs (e.g., `submitSubmission.ts`, not `submission.ts`)
- Database migrations: `NNNNN_description.sql` (sequential number prefix)
- Edge functions: kebab-case directory name (e.g., `extract-pdf-fields/`)

**Directories:**
- Feature-grouped components: lowercase (e.g., `forms/builder/`, `forms/renderer/`)
- Route groups: parentheses (Next.js convention: `(auth)/`, `(owner)/`)
- Utilities: lowercase (`lib/`, `hooks/`, `actions/`, `types/`)

**Functions & Variables:**
- React components: PascalCase
- Functions/hooks: camelCase
- Constants: SCREAMING_SNAKE_CASE (e.g., `FIELD_TYPES = ['text', 'select', ...]`)
- Type definitions: PascalCase (e.g., `FormSchema`, `FieldType`)
- Database columns: snake_case (SQL convention)

**Exports:**
- Barrel files in `components/ui/`, `lib/`, `lib/validations/` for convenience:
  - `components/ui/index.ts`: re-exports all UI components
  - `lib/validations/index.ts`: re-exports all Zod schemas
  - `src/actions/index.ts`: re-exports all server actions

## Where to Add New Code

**New Feature (e.g., form notifications):**
- Primary code: `src/components/forms/[feature]/` (feature-specific components)
- Shared hooks: `src/hooks/use[Feature].ts` (if state management needed)
- Shared types: `src/types/[feature].ts` (if new domain types)
- Server Actions: `src/actions/[feature].ts` (if mutations needed)
- Database migrations: `supabase/migrations/NNNNN_[feature].sql` (if schema changes needed)

**New Component/Module:**
- Implementation: `src/components/[category]/[ComponentName].tsx` (organize by category: layout, forms, submissions)
- If private to a route: co-locate in `src/app/(role)/[route]/components/` (optional, for non-reusable components)
- Export from `src/components/index.ts` if reusable across multiple routes

**Utilities:**
- Shared helpers: `src/lib/utils.ts` (generic utilities like `cn()`, `formatDate()`)
- Domain-specific helpers: `src/lib/[domain]/` (e.g., `src/lib/pioneerrx/`, `src/lib/validations/`)
- Constants: `src/lib/constants.ts` (field types, status enums, etc.)

**Hooks (custom React logic):**
- Client-side state: `src/hooks/use[Feature].ts` (e.g., `useFormBuilder.ts`, `useFormDraft.ts`)
- Realtime subscriptions: `src/hooks/useRealtime[Entity].ts`
- API data fetching: `src/hooks/use[Entity].ts` (if using SWR/React Query; else fetch in Server Components)

**Tests:**
- Unit tests: Co-located as `.test.ts` or `.spec.ts` files next to source (or separate `tests/unit/` directory)
- Integration tests: `tests/integration/` directory
- E2E tests: `tests/e2e/` directory (if using Playwright/Cypress)

**Database Migrations:**
- Location: `supabase/migrations/NNNNN_[description].sql`
- Naming: Sequential number, descriptive slug (e.g., `00004_add_form_tags.sql`)
- Apply with: `supabase db push` (local dev) or Supabase dashboard (production)

**Edge Functions:**
- Location: `supabase/functions/[function-name]/index.ts`
- Shared code: `supabase/functions/_shared/` (imported by multiple functions)
- Deploy with: `supabase functions deploy extract-pdf-fields`

## Special Directories

**`node_modules/`:**
- Purpose: Installed npm packages
- Generated: Yes (run `npm install`)
- Committed: No (included in `.gitignore`)

**`.next/`:**
- Purpose: Next.js build output (compiled pages, static assets)
- Generated: Yes (run `npm run build`)
- Committed: No (included in `.gitignore`)

**`supabase/.branches/`:**
- Purpose: Local Supabase preview branch databases (for local dev)
- Generated: Yes (automatically by Supabase CLI)
- Committed: No

**`public/`:**
- Purpose: Static assets served directly by Next.js (favicon, images, fonts)
- Generated: No (hand-managed)
- Committed: Yes

**`.git/`:**
- Purpose: Git repository metadata
- Generated: Yes (by `git init`)
- Committed: No

---

*Structure analysis: 2026-02-19*
