# Stack Research

**Domain:** Pharmacy form management with external pharmacy management system integration
**Researched:** 2026-02-19
**Confidence:** HIGH (core stack verified via Context7 and official docs; PioneerRx API verified via official API docs)

---

## Recommended Stack

### Core Technologies

| Technology | Version | Purpose | Why Recommended |
|------------|---------|---------|-----------------|
| Next.js | 15.1.x (latest: 16.1.6) | Full-stack React framework | App Router + Server Actions handle form submissions server-side without a separate API layer; Zod validation in server actions is official Next.js pattern; streaming and RSC reduce client bundle. Note: v16.x is in active development — pin to `^15.1.8` for stability. |
| TypeScript | 5.9.x | Type safety | Mandatory for this domain: dynamic form schemas, PioneerRx field mappings, and Claude API response shapes all require strict typing to avoid runtime errors. |
| React | 19.2.x | UI runtime | Bundled with Next.js 15; Server Components + `useActionState` (replaces `useFormState`) are the current patterns. |
| Supabase | Platform | Auth, DB, Storage, Edge Functions | Single platform replaces Auth0 + RDS + S3 + serverless functions; magic-link auth is first-class; Edge Functions (Deno 2.x runtime) isolate PioneerRx and Claude calls from the main app; Row-Level Security enforces owner/prescriber access at the DB layer. |
| `@supabase/supabase-js` | 2.97.x | Supabase JS client | Isomorphic client works in both RSC and client components. |
| `@supabase/ssr` | 0.8.x | Next.js SSR auth integration | Required package for cookie-based session management in App Router; do NOT use the legacy `auth-helpers-nextjs` package. |
| shadcn/ui | Latest CLI (`npx shadcn@latest`) | UI component system | Components are copied into your codebase (not a dependency), so they are fully customizable. Built on Radix UI primitives (accessible). Has a native Form component wrapping react-hook-form. Use `npx shadcn@latest init -d` with npm to resolve React 19 peer deps. |
| react-hook-form | 7.71.x | Form state management | Uncontrolled component approach means dynamic form fields (prescriber filling a form built by owner) cause minimal re-renders. `useFieldArray` handles variable field counts. `Controller` integrates shadcn's controlled inputs. The ecosystem's standard choice: shadcn Form is built on top of it. |
| Zod | 4.3.x | Schema validation | Dual use: (1) validate dynamic form schemas at runtime — e.g., confirming a saved form schema is well-formed before rendering; (2) validate form submission data in server actions before forwarding to PioneerRx. Integrates with react-hook-form via `@hookform/resolvers`. Note: Zod v4 is GA and has significant performance improvements over v3 — use v4. |
| `@hookform/resolvers` | 5.2.x | react-hook-form + Zod bridge | Required adapter; provides `zodResolver()` that passes Zod schema errors into react-hook-form's error state. |
| @dnd-kit/core | 6.3.x | Drag-and-drop engine | Modern, accessible, React-first. Keyboard support is built in (important for accessibility). More actively maintained than react-beautiful-dnd (which is archived). |
| `@dnd-kit/sortable` | 10.0.x | Sortable presets for @dnd-kit | Provides `SortableContext`, `useSortable`, and `arrayMove` — the 90% case for a form field reordering UI. Install alongside core. |
| `@dnd-kit/utilities` | 3.2.x | CSS transform helpers | Provides `CSS.Transform.toString()` for applying drag transforms. Small utility package bundled with the dnd-kit ecosystem. |
| `@anthropic-ai/sdk` | 0.77.x | Claude API client | Official TypeScript SDK; supports structured outputs via `output_config.format` with Zod schema integration using `zodOutputFormat()`. Used in Supabase Edge Functions for PDF extraction. PDF support: up to 32MB, up to 100 pages, all active Claude models. |

### Supporting Libraries

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| `react-pdf` | 10.3.x | PDF preview in browser | Show the pharmacy owner a preview of the uploaded PDF alongside the extracted form fields before they accept the extraction. Client-side only — use dynamic import with `ssr: false`. |
| `date-fns` | 4.1.x | Date manipulation | PioneerRx date fields likely require ISO 8601 format; `date_iso` transform in field mapping config. Smaller than `dayjs` for tree-shaking. |
| `lucide-react` | 0.575.x | Icons | Ships with shadcn/ui ecosystem; consistent icon set for form builder UI (drag handles, field type icons, delete buttons). |
| `resend` | 6.9.x | Transactional email | Supabase has built-in magic-link email delivery, but custom SMTP (Resend) provides deliverability control and branded email templates for prescriber invitations. Use Supabase's `inviteUserByEmail` with Resend as the SMTP backend. |
| `@tanstack/react-query` | 5.90.x | Server state management | Optional but recommended for the prescriber form-filling flow: poll form state, handle optimistic updates when submitting to PioneerRx via edge function. If using exclusively Server Actions, this may not be needed initially — defer to Phase 2 if complexity warrants it. |

### Development Tools

| Tool | Purpose | Notes |
|------|---------|-------|
| Supabase CLI | Local development, migrations, Edge Function deploy | Run `supabase start` for local Postgres + Auth + Storage + Edge Functions stack. Required for local PioneerRx stub testing. |
| ESLint + `eslint-config-next` | Linting | Bundled with Next.js scaffold; enforces App Router rules. |
| Prettier | Code formatting | Standard; configure alongside ESLint. |
| Vitest | Unit/integration testing | Preferred over Jest for Next.js 15+ projects; faster, ESM-native. |
| Playwright | E2E testing | Test prescriber form-filling flow and form builder drag-drop. |

---

## Installation

```bash
# Bootstrap Next.js 15 project
npx create-next-app@latest compound-form-manager \
  --typescript --tailwind --eslint --app --src-dir --import-alias "@/*"

# Core Supabase
npm install @supabase/supabase-js @supabase/ssr

# Form stack
npm install react-hook-form @hookform/resolvers zod

# Drag-and-drop
npm install @dnd-kit/core @dnd-kit/sortable @dnd-kit/utilities

# Claude API
npm install @anthropic-ai/sdk

# UI ecosystem
npm install lucide-react date-fns

# PDF preview
npm install react-pdf

# Email (prescriber invites)
npm install resend

# Initialize shadcn/ui (interactive — select your preferences)
# npm users: the -d flag prompts for peer dep resolution
npx shadcn@latest init -d

# Add shadcn components as needed
npx shadcn@latest add form input textarea select checkbox button card badge label separator tabs dialog

# Dev tools
npm install -D vitest @vitejs/plugin-react @testing-library/react playwright
```

---

## Alternatives Considered

| Recommended | Alternative | When to Use Alternative |
|-------------|-------------|-------------------------|
| Zod v4 | Zod v3 | Never — v4 is GA, faster, same API surface. Avoid v3 for greenfield. |
| @dnd-kit | react-beautiful-dnd | Never — react-beautiful-dnd is archived and unmaintained since 2023. |
| @dnd-kit | dnd-kit's React experimental adapter (`@dnd-kit/react`) | Not yet — v0.1.21 is experimental with breaking API changes. Stick with the stable `@dnd-kit/core` + `@dnd-kit/sortable` packages. |
| react-hook-form | Formik | Only if team has existing Formik investment. react-hook-form is measurably faster (fewer re-renders) and is shadcn's native choice. |
| react-hook-form | TanStack Form | If starting a new project in 2026 with no shadcn/ui — TanStack Form is growing fast. But shadcn Form is built on react-hook-form, so mixing is friction. |
| @supabase/ssr | @supabase/auth-helpers-nextjs | Never — auth-helpers is the deprecated package. `@supabase/ssr` is the current standard for App Router. |
| Supabase Edge Functions | Next.js Route Handlers | Route Handlers could work for PioneerRx integration, but Edge Functions give better isolation of API credentials and run closer to the PioneerRx API endpoint (lower latency). Also keeps ANTHROPIC_API_KEY out of the Next.js runtime environment. |
| Resend | Supabase built-in email | Supabase built-in works for prototyping but has rate limits and no branding control. For production prescriber invitations, use Resend as custom SMTP. |
| Next.js Server Actions | Separate Express/Hono API | No separate API needed. Server Actions handle PioneerRx submission coordination; Edge Functions handle external API calls. Adding a separate API server adds infrastructure complexity with no benefit. |
| date-fns | dayjs | Either works; date-fns is more tree-shakeable and has better TypeScript types. |

---

## What NOT to Use

| Avoid | Why | Use Instead |
|-------|-----|-------------|
| `react-beautiful-dnd` | Archived since 2023, no maintenance, React 18+ issues | `@dnd-kit/core` + `@dnd-kit/sortable` |
| `@supabase/auth-helpers-nextjs` | Deprecated — will be removed. Official docs now point to `@supabase/ssr` | `@supabase/ssr` |
| `localStorage` for auth tokens | XSS-vulnerable; breaks SSR. Supabase SSR uses httpOnly cookies | Use `@supabase/ssr` cookie-based sessions |
| Storing prescription form submission data in Supabase DB | Project security decision; patient data should not persist | Pass-through to PioneerRx via Edge Function, no local storage |
| `pdf-parse` or `pdfjs-dist` for field extraction | Traditional PDF text extraction misses layout context, form field positions, and non-text elements. Complex pharmacy PDFs have varied layouts. | Claude API with PDF document support — sends each page as image + text; handles visual layout comprehension |
| `pages/` router | Deprecated approach for new Next.js projects. No Server Components, no `useActionState`. | `app/` router (App Router) — only current approach for Next.js 15 |
| Zod v3 for new code | v4 is GA with significant performance improvements and smaller bundle. No reason to use v3 on a greenfield project. | Zod v4 (`zod@^4.3.0`) |
| `next/form` with native form action for dynamic prescriber forms | Native form actions serialize flat FormData — dynamic form schemas with variable field types need react-hook-form's `Controller` to handle selects, checkboxes, date pickers. Use Server Actions for the final submit, but drive the UX layer with react-hook-form. | react-hook-form + `handleSubmit` calling a Server Action or fetch |

---

## Stack Patterns by Variant

**For the form builder (owner drags fields, reorders):**
- Use `@dnd-kit/sortable` with `SortableContext` + `verticalListSortingStrategy`
- Form schema stored in Supabase DB as JSONB — not in component state only
- Do NOT use react-hook-form for the builder canvas itself (it manages a list of field definitions, not user-entered values)

**For the prescriber fill-out form (dynamic fields from saved schema):**
- Use react-hook-form `useForm` with `zodResolver` — build a Zod schema dynamically from the saved field schema at render time
- Each field type (text, select, checkbox, date) needs a `Controller`-wrapped shadcn component
- On submit: call a Server Action that invokes the PioneerRx Edge Function — no data stored locally

**For PDF extraction (owner uploads PDF):**
- Upload PDF to Supabase Storage (signed URL approach — avoids Next.js Server Action 1MB body limit)
- Trigger a Supabase Edge Function that: (1) downloads the PDF from Storage, (2) sends to Claude API with `output_config.format: zodOutputFormat(FormSchemaSchema)` for structured field extraction, (3) returns extracted schema
- Owner reviews and edits the extracted schema before saving

**For PioneerRx integration (stub phase):**
- Supabase Edge Function accepts form submission JSON + PioneerRx credentials
- Function authenticates using SHA512 signature (timestamp + shared secret) per PioneerRx Enterprise API v1.8.3
- PioneerRx Enterprise API is currently **read-only** per official documentation — it retrieves patient/prescriber data but does not expose write endpoints in the documented API. Stub the write path until PioneerRx credentials and confirmed write endpoint are available. Flag this as a critical gap (see below).

---

## Version Compatibility

| Package | Compatible With | Notes |
|---------|-----------------|-------|
| `next@^15.1.8` | `react@^19.0.0` | Next.js 15 requires React 19. shadcn `init -d` flag handles npm peer dep resolution. |
| `zod@^4.3.0` | `@hookform/resolvers@^5.2.0` | resolvers v5.x added Zod v4 support. Do not mix Zod v4 with resolvers v4.x. |
| `@dnd-kit/core@^6.x` | `@dnd-kit/sortable@^10.x` | These version ranges move in sync within the dnd-kit monorepo — always update together. |
| `@supabase/supabase-js@^2.97.0` | `@supabase/ssr@^0.8.0` | Both are required for Next.js App Router auth. Do not use supabase-js without ssr for server-side auth. |
| `@anthropic-ai/sdk@^0.77.0` | Zod v4 | SDK's `zodOutputFormat()` helper in `@anthropic-ai/sdk/helpers/zod` works with Zod v4 for structured PDF extraction outputs. |
| `react-pdf@^10.x` | React 19 | react-pdf v10 added React 19 support. Requires dynamic import with `ssr: false` in Next.js App Router. |

---

## Critical Gap: PioneerRx Write API

**Confidence: MEDIUM** — verified via official PioneerRx Enterprise API documentation (v1.8.3, updated July 28, 2025)

The PioneerRx Enterprise API documentation exposes **read-only** methods only (patient profiles, prescriber records, facility data). **No documented write endpoints exist for creating new prescriptions or submitting form data.**

This is a project-level blocker for the core value proposition. Mitigations:

1. **Contact PioneerRx directly** at `PioneerRxDataPrograms@PioneerRx.com` before implementing the submission edge function — confirm whether write endpoints exist under a different API product (MTM Action API or Patient Data Exchange API may have relevant write methods)
2. **Review the MTM Action API** — it allows sending "MTM actions" associated with patients, which might be an acceptable substitute for form submission data
3. **Review the Patient Data Exchange API** — it handles bidirectional patient data sync, which could be used for onboarding prescriber form submissions
4. **Design the Edge Function with a pluggable adapter interface** — so the stub implementation can be swapped for the real PioneerRx method once confirmed, without changing the Next.js app code

This gap should be resolved in Phase 1 before committing to the PioneerRx integration architecture.

---

## Sources

- Context7 `/vercel/next.js/v15.1.8` — Server Actions, form handling, Zod integration patterns. [HIGH]
- Context7 `/react-hook-form/react-hook-form` — zodResolver, useFieldArray, Controller patterns. [HIGH]
- Context7 `/colinhacks/zod` — v4 API, dynamic schema composition. [HIGH]
- Context7 `/websites/dndkit` — sortable preset, useSortable, DragOverlay patterns. [HIGH]
- Context7 `/supabase/supabase-js` — Edge Function invocation, magic-link auth, Storage upload. [HIGH]
- Context7 `/shadcn-ui/ui` — Next.js 15 + React 19 initialization with `-d` flag. [HIGH]
- Anthropic official docs `https://platform.claude.com/docs/en/docs/build-with-claude/pdf-support` — PDF limits (32MB, 100 pages), processing model, Files API. [HIGH]
- Anthropic official docs `https://platform.claude.com/docs/en/docs/build-with-claude/structured-outputs` — `output_config.format`, Zod integration via `zodOutputFormat()`, GA status on Claude Opus 4.6 and Sonnet 4.6. [HIGH]
- PioneerRx official API docs `https://support.pioneerrx.com/apidoc/PioneerRxEnterpriseAPI/` — authentication (SHA512 signature), API v1.8.3, read-only limitation confirmed. [HIGH]
- npm registry — version verification for all packages (2026-02-19). [HIGH]
- WebSearch — Supabase Edge Functions Deno 2.x runtime, `@supabase/ssr` patterns, Next.js 15 SSR auth. [MEDIUM — corroborated by official Supabase docs]

---

*Stack research for: Compound Form Manager — pharmacy form management with PioneerRx integration*
*Researched: 2026-02-19*
