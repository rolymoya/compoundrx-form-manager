# Phase 1: Foundation - Research

**Researched:** 2026-02-19
**Domain:** Supabase CLI setup, PostgreSQL schema design, Row-Level Security, Supabase Storage, Next.js 15 App Router Supabase client integration
**Confidence:** HIGH (core patterns verified via official Supabase docs and live npm versions)

---

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| FOUND-01 | Project bootstrapped with Next.js 15, Supabase, shadcn/ui, TypeScript, and all dependencies | Dependency version matrix verified; existing codebase already bootstrapped — task is to confirm and fix any version issues |
| FOUND-02 | Supabase schema created with profiles, forms, pdf_extractions tables (no submissions table) | Full schema DDL researched; trigger function pattern confirmed via official Supabase docs |
| FOUND-03 | Row-Level Security policies enforce owner vs prescriber access at database layer | RLS policy patterns verified; security definer helper function pattern confirmed; performance wrapping with (SELECT ...) confirmed |
| FOUND-04 | Storage bucket for PDF uploads with owner-only access policy | SQL bucket creation confirmed; storage.objects RLS policy patterns verified |
</phase_requirements>

---

## Summary

Phase 1 establishes the database, storage, and Supabase client plumbing that every later phase builds on. The codebase already has Next.js 15 bootstrapped with the correct dependencies listed in ARCHITECTURE.md. The primary work is writing three SQL migration files (schema, RLS policies, storage bucket), initializing the Supabase CLI for local development, and creating the three Supabase client helpers (`lib/supabase/client.ts`, `lib/supabase/server.ts`, `lib/supabase/middleware.ts`) that the rest of the app will use.

The key constraint is no `submissions` table — the ARCHITECTURE.md and INTEGRATIONS.md document both note this is a security decision. The schema contains only `profiles`, `forms`, and `pdf_extractions`. RLS must be written against a `current_user_role()` helper function that queries the `profiles` table — NOT against `raw_user_meta_data` (which users can self-modify). The storage bucket must be created via `INSERT INTO storage.buckets` in a migration file and marked `public = false`.

**Primary recommendation:** Write three migration files in order (schema, RLS, storage), create the Supabase client helpers with the `getAll`/`setAll` cookie pattern required by `@supabase/ssr` 0.8.0 and Next.js 15, and configure the `.env.local` file. Verify with `supabase db reset` locally before treating Phase 1 as complete.

---

## Standard Stack

### Core (already installed per ARCHITECTURE.md)

| Library | Version (npm-verified) | Purpose | Why Standard |
|---------|------------------------|---------|--------------|
| `@supabase/supabase-js` | 2.97.0 | Supabase client: auth, DB, storage, realtime, functions | Isomorphic — works in Server Components, Client Components, and Edge Functions |
| `@supabase/ssr` | 0.8.0 | Cookie-based session management for App Router | Required for server-side auth; replaces deprecated `@supabase/auth-helpers-nextjs` |
| `next` | 15.x (already installed) | App Router + Server Actions + middleware | Foundation of the stack |
| `typescript` | 5.x (already installed) | Type safety | Mandatory for generated DB types from `supabase gen types` |

### Development Tools

| Tool | Purpose | When to Install |
|------|---------|-----------------|
| Supabase CLI | Local dev stack (Postgres, Auth, Storage, Edge Functions), migrations, type gen | Install now (Phase 1) |
| Docker Desktop | Required by `supabase start` | Must be running before `supabase start` |

**Installation:**
```bash
# Supabase CLI (npm dev dependency approach — no global install required)
npm install supabase --save-dev

# If not already installed:
npm install @supabase/supabase-js @supabase/ssr
```

### Dependency Version Concerns

The existing ARCHITECTURE.md lists some package versions that may be stale relative to the verified STACK.md:

| Package | Listed in ARCHITECTURE.md | Verified Current | Action |
|---------|--------------------------|------------------|--------|
| `zod` | `^3` | v4.x is current GA | Upgrade to `zod@^4` AND `@hookform/resolvers@^5` together |
| `@hookform/resolvers` | `^3` | v5.x supports Zod v4 | Upgrade required with zod v4 |
| `@supabase/ssr` | `^0.5` | 0.8.0 is current | Upgrade to `^0.8.0` |
| `@dnd-kit/sortable` | `^8` | 10.x is current | Upgrade to `^10` |

**CRITICAL:** Do not mix `zod@^4` with `@hookform/resolvers@^3`. They must be upgraded together. Zod v4 is GA as of 2025; resolvers v5 added Zod v4 support and retains backward compat with v3.

---

## Architecture Patterns

### Recommended Migration File Structure

```
supabase/
├── migrations/
│   ├── 00001_initial_schema.sql      # CREATE TABLE for profiles, forms, pdf_extractions
│   ├── 00002_rls_policies.sql        # ENABLE RLS + all CREATE POLICY statements
│   └── 00003_storage_buckets.sql     # INSERT INTO storage.buckets + storage.objects RLS
└── config.toml                       # Supabase CLI local config
```

### Pattern 1: Supabase CLI Migration Workflow

**What:** The Supabase CLI manages a local Postgres + Auth + Storage stack via Docker. Migrations in `supabase/migrations/` are applied sequentially by filename prefix (timestamp or numeric).

**Commands:**
```bash
# Initialize Supabase in the project (creates supabase/ folder + config.toml)
npx supabase init

# Start the local stack (requires Docker Desktop running)
npx supabase start

# Create a new migration file
npx supabase migration new initial_schema

# Apply all pending migrations (or reset + reapply all)
npx supabase db reset

# Generate TypeScript types from the local DB schema
npx supabase gen types typescript --local > src/types/database.ts

# Stop the local stack
npx supabase stop
```

**When to use:** All schema work happens via migration files. Never modify the remote DB schema manually.

### Pattern 2: Three Supabase Client Types

Next.js 15 App Router requires three distinct Supabase client instances. Mixing them is the #1 Supabase + Next.js mistake.

| Client | File | Used In | Key Behavior |
|--------|------|---------|--------------|
| Browser | `src/lib/supabase/client.ts` | Client Components, hooks | Singleton, reads cookies from browser |
| Server | `src/lib/supabase/server.ts` | Server Components, Server Actions, Route Handlers | Per-request, reads from `next/headers` cookies (must be async in Next.js 15) |
| Middleware | `src/lib/supabase/middleware.ts` | `src/middleware.ts` only | Reads from `NextRequest`, writes to `NextResponse` |

**Source:** Official Supabase SSR docs + Ryan Katayi's verified implementation (Jan 2026)

```typescript
// src/lib/supabase/client.ts — Browser singleton
import { createBrowserClient } from '@supabase/ssr'

export function createClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  )
}
```

```typescript
// src/lib/supabase/server.ts — Per-request server client
// MUST add: import 'server-only'
import 'server-only'
import { createServerClient, type CookieOptions } from '@supabase/ssr'
import { cookies } from 'next/headers'

export async function createClient() {
  const cookieStore = await cookies()  // Next.js 15: cookies() is async

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll()
        },
        setAll(cookiesToSet: { name: string; value: string; options: CookieOptions }[]) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            )
          } catch {
            // Server Components cannot write cookies — middleware handles this
          }
        },
      },
    }
  )
}
```

```typescript
// src/lib/supabase/middleware.ts — For src/middleware.ts only
import { createServerClient, type CookieOptions } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll().map(({ name, value }) => ({ name, value }))
        },
        setAll(cookiesToSet: { name: string; value: string; options: CookieOptions }[]) {
          cookiesToSet.forEach(({ name, value, options }) => {
            request.cookies.set(name, value)
            response = NextResponse.next({ request })
            response.cookies.set(name, value, options)
          })
        },
      },
    }
  )

  // MUST call getUser() — NOT getSession() — to validate the JWT server-side
  const { data: { user } } = await supabase.auth.getUser()

  return { response, user }
}
```

```typescript
// src/middleware.ts — Root middleware (role redirects added in Phase 2)
import { type NextRequest } from 'next/server'
import { updateSession } from '@/lib/supabase/middleware'

export async function middleware(request: NextRequest) {
  const { response } = await updateSession(request)
  return response
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}
```

### Pattern 3: Schema DDL — Three Tables

```sql
-- supabase/migrations/00001_initial_schema.sql

-- Role enum for type safety
CREATE TYPE user_role AS ENUM ('owner', 'prescriber');
CREATE TYPE form_status AS ENUM ('draft', 'active', 'archived');
CREATE TYPE form_source AS ENUM ('manual', 'pdf');
CREATE TYPE extraction_status AS ENUM ('pending', 'processing', 'completed', 'failed');

-- profiles: extends auth.users, one row per user
CREATE TABLE public.profiles (
  id           UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  role         user_role NOT NULL,
  full_name    TEXT,
  email        TEXT,
  npi_number   TEXT,        -- prescribers only
  dea_number   TEXT,        -- prescribers only
  phone        TEXT,
  is_active    BOOLEAN NOT NULL DEFAULT true,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- forms: owner-created form definitions
CREATE TABLE public.forms (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id         UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title            TEXT NOT NULL,
  description      TEXT,
  status           form_status NOT NULL DEFAULT 'draft',
  source           form_source NOT NULL DEFAULT 'manual',
  pdf_storage_path TEXT,
  schema           JSONB NOT NULL DEFAULT '{"fields": []}',
  version          INTEGER NOT NULL DEFAULT 1,
  published_at     TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- pdf_extractions: tracks Claude PDF extraction jobs
CREATE TABLE public.pdf_extractions (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  form_id          UUID NOT NULL REFERENCES public.forms(id) ON DELETE CASCADE,
  storage_path     TEXT NOT NULL,
  status           extraction_status NOT NULL DEFAULT 'pending',
  extracted_schema JSONB,      -- raw Claude output, pre-owner-review
  error_message    TEXT,
  started_at       TIMESTAMPTZ,
  completed_at     TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Indexes for common RLS-driven queries
CREATE INDEX idx_forms_owner_id ON public.forms(owner_id);
CREATE INDEX idx_forms_status ON public.forms(status);
CREATE INDEX idx_pdf_extractions_form_id ON public.pdf_extractions(form_id);

-- Auto-update updated_at columns
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER forms_updated_at
  BEFORE UPDATE ON public.forms
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- handle_new_user: creates a profiles row on auth.users INSERT
-- Role comes from raw_user_meta_data set at invite time
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.profiles (id, role, full_name, email)
  VALUES (
    NEW.id,
    (NEW.raw_user_meta_data ->> 'role')::public.user_role,
    NEW.raw_user_meta_data ->> 'full_name',
    NEW.email
  );
  RETURN NEW;
END;
$$;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
```

### Pattern 4: RLS Policies

**Critical:** RLS must use a `current_user_role()` helper that reads from the `profiles` table, NOT from `raw_user_meta_data` (which users can self-modify via `supabase.auth.update()`).

```sql
-- supabase/migrations/00002_rls_policies.sql

-- Helper function: get the authenticated user's role from profiles table
-- SECURITY DEFINER so it runs as postgres and bypasses profiles RLS
-- Wrapped in (SELECT ...) in policies to use PostgreSQL initPlan caching
CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS public.user_role
LANGUAGE plpgsql
STABLE
SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_role public.user_role;
BEGIN
  SELECT role INTO v_role
  FROM public.profiles
  WHERE id = auth.uid();
  RETURN v_role;
END;
$$;

-- Enable RLS on all tables
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.forms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pdf_extractions ENABLE ROW LEVEL SECURITY;

-- ==============================
-- profiles policies
-- ==============================

-- Everyone can read their own profile
CREATE POLICY "profiles_select_own"
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = id);

-- Owners can read all profiles (for prescriber management dashboard)
CREATE POLICY "profiles_select_owner"
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING ((SELECT public.current_user_role()) = 'owner');

-- Users can update their own profile (non-role fields)
CREATE POLICY "profiles_update_own"
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING ((SELECT auth.uid()) = id)
  WITH CHECK ((SELECT auth.uid()) = id);

-- ==============================
-- forms policies
-- ==============================

-- Owners can do full CRUD on their own forms
CREATE POLICY "forms_select_owner"
  ON public.forms
  FOR SELECT
  TO authenticated
  USING ((SELECT public.current_user_role()) = 'owner' AND (SELECT auth.uid()) = owner_id);

CREATE POLICY "forms_insert_owner"
  ON public.forms
  FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT public.current_user_role()) = 'owner' AND (SELECT auth.uid()) = owner_id);

CREATE POLICY "forms_update_owner"
  ON public.forms
  FOR UPDATE
  TO authenticated
  USING ((SELECT public.current_user_role()) = 'owner' AND (SELECT auth.uid()) = owner_id)
  WITH CHECK ((SELECT public.current_user_role()) = 'owner' AND (SELECT auth.uid()) = owner_id);

CREATE POLICY "forms_delete_owner"
  ON public.forms
  FOR DELETE
  TO authenticated
  USING ((SELECT public.current_user_role()) = 'owner' AND (SELECT auth.uid()) = owner_id);

-- Prescribers can only SELECT active (published) forms — no drafts, no archived
CREATE POLICY "forms_select_prescriber"
  ON public.forms
  FOR SELECT
  TO authenticated
  USING ((SELECT public.current_user_role()) = 'prescriber' AND status = 'active');

-- ==============================
-- pdf_extractions policies
-- ==============================

-- Owners can SELECT extractions for their own forms
CREATE POLICY "pdf_extractions_select_owner"
  ON public.pdf_extractions
  FOR SELECT
  TO authenticated
  USING (
    (SELECT public.current_user_role()) = 'owner'
    AND form_id IN (
      SELECT id FROM public.forms WHERE owner_id = (SELECT auth.uid())
    )
  );

-- Owners can INSERT extractions for their own forms
CREATE POLICY "pdf_extractions_insert_owner"
  ON public.pdf_extractions
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (SELECT public.current_user_role()) = 'owner'
    AND form_id IN (
      SELECT id FROM public.forms WHERE owner_id = (SELECT auth.uid())
    )
  );

-- Owners can UPDATE extractions for their own forms
-- (The Edge Function uses the admin/service-role client so it bypasses RLS)
CREATE POLICY "pdf_extractions_update_owner"
  ON public.pdf_extractions
  FOR UPDATE
  TO authenticated
  USING (
    (SELECT public.current_user_role()) = 'owner'
    AND form_id IN (
      SELECT id FROM public.forms WHERE owner_id = (SELECT auth.uid())
    )
  );

-- Prescribers have NO access to pdf_extractions (intentional — no policy = deny)
```

### Pattern 5: Storage Bucket + Storage RLS

```sql
-- supabase/migrations/00003_storage_buckets.sql

-- Create the pdf-uploads bucket (private — public = false)
INSERT INTO storage.buckets (id, name, public)
VALUES ('pdf-uploads', 'pdf-uploads', false);

-- Enable RLS on storage.objects (may already be enabled by Supabase)
-- The storage schema has RLS enabled by default in Supabase projects

-- Owners can upload to their own folder: pdf-uploads/{userId}/...
CREATE POLICY "storage_insert_owner"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'pdf-uploads'
    AND (storage.foldername(name))[1] = (SELECT auth.uid()::text)
    AND (SELECT public.current_user_role()) = 'owner'
  );

-- Owners can read from their own folder
CREATE POLICY "storage_select_owner"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'pdf-uploads'
    AND (storage.foldername(name))[1] = (SELECT auth.uid()::text)
    AND (SELECT public.current_user_role()) = 'owner'
  );

-- Owners can delete from their own folder
CREATE POLICY "storage_delete_owner"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'pdf-uploads'
    AND (storage.foldername(name))[1] = (SELECT auth.uid()::text)
    AND (SELECT public.current_user_role()) = 'owner'
  );

-- Unauthenticated users have NO access (no anon policy = deny)
-- Prescribers have NO access (current_user_role() = 'owner' check blocks them)
```

### Anti-Patterns to Avoid

- **Using `raw_user_meta_data` in RLS policies:** Users can self-modify this field via `supabase.auth.update()`. A prescriber could set their own `role = 'owner'` and bypass access controls. Always read role from the `profiles` table via a `SECURITY DEFINER` function.
- **Using `getSession()` in server code:** Returns session from cookie without re-validating JWT signature. Use `getUser()` instead — it sends a request to Supabase Auth server on every call.
- **Instantiating the server client at module level:** In Next.js 15, `cookies()` from `next/headers` is async and must be called inside the request context. Always call `createClient()` inside Server Action or Server Component functions, never at module scope.
- **Testing RLS in the Supabase SQL Editor:** The SQL Editor runs as `postgres` role, bypassing RLS entirely. Always test RLS with the JS client using a real user JWT.
- **Using `get`, `set`, or `remove` in `@supabase/ssr` cookie config:** The 0.8.x API requires only `getAll` and `setAll`. Using the old individual methods will break silently in some cases.
- **Omitting `import 'server-only'` in `lib/supabase/server.ts`:** Without this guard, the service-role key can leak into the client bundle if any client-side file transitively imports from `server.ts`.

---

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Cookie management for SSR auth | Custom cookie serialization | `@supabase/ssr` `createServerClient` with `getAll`/`setAll` | Handles token rotation, httpOnly flags, SameSite, Secure attributes across all Next.js contexts |
| Role authorization helper | Custom JWT parsing in RLS | `current_user_role()` SECURITY DEFINER function querying `profiles` | PostgreSQL caches STABLE function results per statement; avoids per-row table joins |
| User creation side effects | Manual INSERT after signup | `handle_new_user()` trigger on `auth.users` | Trigger fires atomically with user creation; cannot be skipped; retry-safe |
| Local DB for development | Docker Postgres setup | `supabase start` via Supabase CLI | Full local stack: Postgres, Auth, Storage, Edge Functions, Studio UI — matches production |
| Storage folder isolation | Custom path encoding | `storage.foldername(name)` built-in function | Extracts folder segments from object paths reliably across all upload patterns |

---

## Common Pitfalls

### Pitfall 1: `cookies()` Must Be Awaited in Next.js 15

**What goes wrong:** Calling `cookies()` synchronously in `server.ts` causes a runtime error: `"Error: cookies() should be awaited when using synchronous callbacks"`.

**Why it happens:** Next.js 15 changed `cookies()` from `next/headers` to be asynchronous. Many tutorials and older examples call it synchronously.

**How to avoid:** Always `await cookies()` before passing to `createServerClient`. The `createClient()` function in `server.ts` must be `async`.

**Warning signs:** Build succeeds but runtime throws "cookies() should be awaited" in production or `next start`.

### Pitfall 2: Service Role Key Used Where Anon Key Should Be

**What goes wrong:** Developer uses `SUPABASE_SERVICE_ROLE_KEY` in the browser client factory or a server client exposed to a non-admin route. The service role bypasses all RLS — any user hitting that endpoint has full database access.

**Why it happens:** The service role key is needed for Edge Functions (admin operations). Developers copy the Edge Function pattern into the Next.js server client.

**How to avoid:** The Next.js server client in `server.ts` uses `NEXT_PUBLIC_SUPABASE_ANON_KEY`. Only the Edge Function `_shared/supabase-admin.ts` uses `SUPABASE_SERVICE_ROLE_KEY`. Add `import 'server-only'` to `server.ts` as a build-time guard.

**Warning signs:** Any call to `createClient()` using `SUPABASE_SERVICE_ROLE_KEY` outside `supabase/functions/`.

### Pitfall 3: `handle_new_user` Trigger Fails Silently for Invalid Role Values

**What goes wrong:** The trigger casts `raw_user_meta_data ->> 'role'` to `public.user_role` enum. If an invite is sent without the `data: { role: 'prescriber' }` parameter, the metadata field is `null` and the cast fails, blocking user creation.

**Why it happens:** The trigger is `AFTER INSERT` — if it throws, Postgres rolls back the `auth.users` INSERT. The user signup fails with a generic "Database error saving new user" message.

**How to avoid:** Add a `NULLIF` or `COALESCE` fallback: `COALESCE((NEW.raw_user_meta_data ->> 'role')::public.user_role, 'prescriber')`. Or validate that all sign-up paths (owner self-sign-up and prescriber invite) always pass the role metadata.

**Warning signs:** "Database error saving new user" during signup when no code errors exist; check `auth.audit_log_entries` in Supabase dashboard.

### Pitfall 4: Storage Bucket Policies Reference `owner_id` — It Doesn't Exist

**What goes wrong:** Using `owner_id = auth.uid()` in a `storage.objects` policy fails because `storage.objects` has no `owner_id` column. The correct approach is path-based isolation via `storage.foldername()`.

**Why it happens:** Developers copy DB table RLS patterns to storage. The storage.objects schema is different from app tables.

**How to avoid:** Use `storage.foldername(name))[1] = auth.uid()::text` — this extracts the first path segment and compares it to the user ID. Upload PDFs to `pdf-uploads/{userId}/{filename}` to match this policy.

**Warning signs:** Storage INSERT policy always returns false; uploads fail with "new row violates row-level security policy."

### Pitfall 5: RLS Tested Only in SQL Editor

**What goes wrong:** All RLS policies look correct in testing because the SQL Editor bypasses RLS (runs as `postgres` superuser). In production, queries return empty sets or permission denied errors for legitimate users.

**How to avoid:** Test RLS using the Supabase JS client with a real authenticated user session. Create two test users (one owner, one prescriber) using `supabase.auth.signUp()` in a test script or seed file, then query with each user's session to verify policies.

**Warning signs:** Queries work in Supabase dashboard SQL Editor but return 0 rows from the client SDK.

### Pitfall 6: `supabase init` Overwrites Existing Config

**What goes wrong:** If `supabase/config.toml` already exists (e.g., from a previous init), running `supabase init` again will prompt to overwrite it.

**How to avoid:** Check if `supabase/config.toml` already exists before running `supabase init`. If it does, skip the init step.

---

## Code Examples

### Environment Variables Required

```bash
# .env.local (gitignored)
NEXT_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJ...anon-key...
SUPABASE_SERVICE_ROLE_KEY=eyJ...service-role-key...

# Anthropic (Edge Functions only — NOT Next.js server)
ANTHROPIC_API_KEY=sk-ant-...

# PioneerRx (Edge Functions only — stub until credentials available)
PIONEERRX_API_URL=https://api.pioneerrx.com/v1
PIONEERRX_API_KEY=
PIONEERRX_LOCATION_ID=
```

```bash
# .env.example (committed to git — safe template)
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
ANTHROPIC_API_KEY=
PIONEERRX_API_URL=
PIONEERRX_API_KEY=
PIONEERRX_LOCATION_ID=
```

### Complete Phase 1 Workflow

```bash
# 1. Install Supabase CLI
npm install supabase --save-dev

# 2. Initialize Supabase (only if supabase/config.toml doesn't exist)
npx supabase init

# 3. Start local stack (Docker must be running)
npx supabase start
# Outputs: local URLs and keys for .env.local

# 4. Create migration files
npx supabase migration new initial_schema
npx supabase migration new rls_policies
npx supabase migration new storage_buckets
# (Write the SQL from Pattern 3, 4, 5 into these files)

# 5. Apply migrations
npx supabase db reset

# 6. Generate TypeScript types
npx supabase gen types typescript --local > src/types/database.ts

# 7. Verify: run the dev server
npm run dev
```

### RLS Verification Script (test from JS client, NOT SQL Editor)

```typescript
// scripts/test-rls.ts — run with: npx ts-node scripts/test-rls.ts
// Tests that RLS correctly isolates owner/prescriber access
import { createClient } from '@supabase/supabase-js'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
)

// Sign in as prescriber and attempt to read draft forms
const { data: { session } } = await supabase.auth.signInWithPassword({
  email: 'prescriber@test.com',
  password: 'testpassword123'
})

const { data: forms } = await supabase.from('forms').select('*')
// Should only return forms with status = 'active'
// Draft and archived forms should be excluded by RLS
console.assert(forms?.every(f => f.status === 'active'), 'Prescriber sees non-active forms!')
```

### Supabase Admin Client for Edge Functions

```typescript
// supabase/functions/_shared/supabase-admin.ts
// Uses SERVICE_ROLE key — bypasses RLS — for trusted server operations only
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

export function createAdminClient() {
  return createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  )
}
```

---

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| `@supabase/auth-helpers-nextjs` | `@supabase/ssr` | 2023–2024 | The helpers package is fully deprecated; `@supabase/ssr` is the only supported path for App Router. Never use auth-helpers for new projects. |
| `getSession()` in server code | `getUser()` in server code | 2024 | `getSession()` does not re-validate the JWT; `getUser()` does. Official docs explicitly say not to trust `getSession()` in server components or middleware. |
| `cookies()` synchronous call | `await cookies()` | Next.js 15 (Nov 2024) | Next.js 15 made `cookies()` from `next/headers` async. Server client factories must be async functions. |
| Individual `get`/`set`/`remove` cookie methods | `getAll`/`setAll` only | `@supabase/ssr` 0.5+ | The old individual methods are removed in the current API surface. Only `getAll` and `setAll` are supported. |
| Zod v3 | Zod v4 | 2025 | Zod v4 is GA with significant performance improvements. `@hookform/resolvers` v5 is required to use Zod v4. Do not mix versions. |
| `raw_user_meta_data` in RLS | `profiles` table via SECURITY DEFINER function | Always correct, but commonly misapplied | Using user-modifiable metadata in RLS is a privilege-escalation vulnerability. The `profiles` table is the authoritative source. |

**Deprecated/outdated:**
- `@supabase/auth-helpers-nextjs`: Officially deprecated, will be removed. Do not use.
- Zod v3 for greenfield: No reason to use on a new project; v4 is GA.
- `@hookform/resolvers` v3/v4: Must use v5+ when using Zod v4.

---

## Open Questions

1. **Does `supabase/config.toml` already exist in this project?**
   - What we know: The codebase has `ARCHITECTURE.md` referencing `supabase/config.toml` but no actual source files were found (the project is pre-implementation).
   - What's unclear: Whether `supabase init` has been run previously.
   - Recommendation: Check if `supabase/` directory exists before running `supabase init`. If it does, skip init and go straight to creating migration files.

2. **Is the `handle_new_user` trigger the right place to set `is_active = true`?**
   - What we know: The trigger sets `role`, `full_name`, and `email`. The `is_active` column has `DEFAULT true`.
   - What's unclear: Whether the trigger should also set `is_active` explicitly, or rely on the DEFAULT.
   - Recommendation: Rely on the column DEFAULT; the trigger only needs to set the non-defaulted required fields.

3. **Should `pdf_extractions` be subscribable via Supabase Realtime?**
   - What we know: Realtime requires enabling it on the table via `supabase realtime enable` or publication settings.
   - What's unclear: Whether the `supabase_realtime` publication needs to be altered in a migration for Phase 1, or if this can wait until Phase 4 (PDF extraction).
   - Recommendation: Defer Realtime publication setup to Phase 4 when it's actually needed. Do not add it to Phase 1 migration.

---

## Sources

### Primary (HIGH confidence)
- Official Supabase Docs: SSR Next.js guide — `createServerClient` with `getAll`/`setAll`, middleware `getUser()` pattern: https://supabase.com/docs/guides/auth/server-side/nextjs
- Official Supabase Docs: Creating an SSR client — exact code patterns for all three client types: https://supabase.com/docs/guides/auth/server-side/creating-a-client
- Official Supabase Docs: Managing user data — `handle_new_user` trigger exact SQL: https://supabase.com/docs/guides/auth/managing-user-data
- Official Supabase Docs: Row Level Security — enabling RLS, policy syntax, auth.uid() pattern: https://supabase.com/docs/guides/database/postgres/row-level-security
- Official Supabase Docs: RLS Performance Best Practices — `(SELECT auth.uid())` caching pattern, SECURITY DEFINER function approach, index recommendations: https://supabase.com/docs/guides/troubleshooting/rls-performance-and-best-practices-Z5Jjwv
- Official Supabase Docs: Custom Claims and RBAC — `authorize()` security definer function pattern: https://supabase.com/docs/guides/database/postgres/custom-claims-and-role-based-access-control-rbac
- Official Supabase Docs: Storage Access Control — `storage.foldername()` usage, storage.objects RLS patterns: https://supabase.com/docs/guides/storage/security/access-control
- Official Supabase Docs: Creating Storage Buckets — `INSERT INTO storage.buckets (id, name, public)` SQL syntax: https://supabase.com/docs/guides/storage/buckets/creating-buckets
- Official Supabase Docs: Database Migrations — `supabase migration new`, `supabase db reset`, `supabase db push` commands: https://supabase.com/docs/guides/deployment/database-migrations
- npm: `@supabase/ssr` version verified at **0.8.0** (2026-02-19)
- npm: `@supabase/supabase-js` version verified at **2.97.0** (2026-02-19)

### Secondary (MEDIUM confidence)
- Ryan Katayi blog (Jan 2026): Complete Next.js 15 + Supabase SSR implementation — verified against official docs patterns: https://www.ryankatayi.com/blog/server-side-auth-in-next-js-with-supabase-my-setup
- Official Supabase Docs: RLS security warning about `raw_user_meta_data` — cannot be used for authorization: https://supabase.com/docs/guides/database/postgres/row-level-security
- GitHub: `@hookform/resolvers` — v5 adds Zod v4 support, retains v3 compat: https://github.com/react-hook-form/resolvers

### Tertiary (LOW confidence)
- WebSearch: Multiple community sources confirm `cookies()` async change in Next.js 15 — corroborated by Next.js 15 release notes (not directly fetched)

---

## Metadata

**Confidence breakdown:**
- Standard stack (package versions): HIGH — verified via `npm info` on 2026-02-19
- Schema DDL: HIGH — based on ARCHITECTURE.md which was researched from official docs; patterns conform to official Supabase Postgres conventions
- RLS policies: HIGH — policy syntax verified against official Supabase RLS docs; `current_user_role()` pattern verified against RBAC docs and performance best practices
- Storage bucket setup: HIGH — `INSERT INTO storage.buckets` SQL confirmed; `storage.foldername()` function confirmed
- Supabase client helpers: HIGH — exact code patterns verified from official docs and recent (Jan 2026) verified blog post

**Research date:** 2026-02-19
**Valid until:** 2026-03-19 (Supabase SSR stable; Next.js 15 stable; low churn expected)
