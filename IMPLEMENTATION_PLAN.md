# Pharmacy Form Manager — Implementation Plan

> Detailed execution guide for sub-agents. Each phase is self-contained. Complete phases in order; tasks within a phase may run in parallel unless marked **sequential**.

---

## Phase 0 — Project Bootstrap

### 0.1 Scaffold Next.js project

```bash
npx create-next-app@latest compound-form-manager \
  --typescript \
  --tailwind \
  --eslint \
  --app \
  --src-dir \
  --import-alias "@/*" \
  --no-turbopack
cd compound-form-manager
```

### 0.2 Install all production dependencies

```bash
npm install \
  @supabase/supabase-js@^2 \
  @supabase/ssr@^0.5 \
  react-hook-form@^7 \
  @hookform/resolvers@^3 \
  zod@^3 \
  @dnd-kit/core@^6 \
  @dnd-kit/sortable@^8 \
  @dnd-kit/utilities@^3 \
  react-dropzone@^14 \
  date-fns@^4 \
  lucide-react \
  clsx \
  tailwind-merge \
  class-variance-authority \
  @radix-ui/react-checkbox \
  @radix-ui/react-dialog \
  @radix-ui/react-dropdown-menu \
  @radix-ui/react-label \
  @radix-ui/react-popover \
  @radix-ui/react-select \
  @radix-ui/react-separator \
  @radix-ui/react-slot \
  @radix-ui/react-tabs \
  @radix-ui/react-toast \
  @radix-ui/react-tooltip
```

### 0.3 Configure shadcn/ui

```bash
npx shadcn@latest init
# When prompted:
#   Style: Default
#   Base color: Slate
#   CSS variables: Yes
```

Add these shadcn components:

```bash
npx shadcn@latest add button card input label select checkbox textarea dialog toast tabs badge separator tooltip popover dropdown-menu
```

### 0.4 Create `.env.local` and `.env.example`

`.env.local` (fill in real values; this file is gitignored):
```
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJ...
SUPABASE_SERVICE_ROLE_KEY=eyJ...
ANTHROPIC_API_KEY=sk-ant-...
PIONEERRX_API_URL=https://api.pioneerrx.com/v1
PIONEERRX_API_KEY=
PIONEERRX_LOCATION_ID=
```

`.env.example` (safe to commit — no real values):
```
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
ANTHROPIC_API_KEY=
PIONEERRX_API_URL=
PIONEERRX_API_KEY=
PIONEERRX_LOCATION_ID=
```

### 0.5 Configure `tailwind.config.ts`

Ensure `content` includes:
```ts
content: [
  './src/**/*.{ts,tsx}',
  './components/**/*.{ts,tsx}',
],
```

### 0.6 Configure `next.config.ts`

```ts
import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  experimental: {
    serverActions: { allowedOrigins: ['localhost:3000'] },
  },
}

export default nextConfig
```

---

## Phase 1 — Supabase Setup

### 1.1 Install Supabase CLI and initialise

```bash
npm install --save-dev supabase
npx supabase init
```

### 1.2 Migration 00001 — Initial schema

Create `supabase/migrations/00001_initial_schema.sql`:

```sql
-- profiles (extends auth.users)
CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('owner', 'prescriber')),
  full_name TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  npi_number TEXT,
  dea_number TEXT,
  phone TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- forms
CREATE TABLE public.forms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'active', 'archived')),
  source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'pdf')),
  pdf_storage_path TEXT,
  schema JSONB NOT NULL DEFAULT '{"fields": []}'::jsonb,
  version INTEGER NOT NULL DEFAULT 1,
  published_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- pdf_extractions
CREATE TABLE public.pdf_extractions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  form_id UUID NOT NULL REFERENCES public.forms(id) ON DELETE CASCADE,
  storage_path TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'completed', 'failed')),
  extracted_schema JSONB,
  error_message TEXT,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- submissions
CREATE TABLE public.submissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  form_id UUID NOT NULL REFERENCES public.forms(id) ON DELETE CASCADE,
  prescriber_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  form_version INTEGER NOT NULL,
  form_schema_snapshot JSONB NOT NULL,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'submitted', 'sent_to_pioneer', 'pioneer_failed')),
  pioneerrx_status TEXT,
  pioneerrx_response JSONB,
  submitted_at TIMESTAMPTZ,
  pioneer_sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- auto-update updated_at
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER set_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER set_forms_updated_at
  BEFORE UPDATE ON public.forms
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER set_submissions_updated_at
  BEFORE UPDATE ON public.submissions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- handle_new_user trigger
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (id, role, full_name, email)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'role', 'prescriber'),
    COALESCE(NEW.raw_user_meta_data->>'full_name', ''),
    COALESCE(NEW.email, '')
  );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- current_user_role helper (used by RLS)
CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS TEXT AS $$
  SELECT role FROM public.profiles WHERE id = auth.uid();
$$ LANGUAGE sql STABLE SECURITY DEFINER;
```

### 1.3 Migration 00002 — RLS policies

Create `supabase/migrations/00002_rls_policies.sql`:

```sql
-- Enable RLS on all tables
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.forms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pdf_extractions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.submissions ENABLE ROW LEVEL SECURITY;

-- profiles
CREATE POLICY "owners_full_profiles" ON public.profiles
  FOR ALL TO authenticated
  USING (public.current_user_role() = 'owner');

CREATE POLICY "prescribers_own_profile" ON public.profiles
  FOR SELECT TO authenticated
  USING (public.current_user_role() = 'prescriber' AND id = auth.uid());

-- forms
CREATE POLICY "owners_full_forms" ON public.forms
  FOR ALL TO authenticated
  USING (public.current_user_role() = 'owner');

CREATE POLICY "prescribers_active_forms" ON public.forms
  FOR SELECT TO authenticated
  USING (public.current_user_role() = 'prescriber' AND status = 'active');

-- pdf_extractions
CREATE POLICY "owners_full_pdf_extractions" ON public.pdf_extractions
  FOR ALL TO authenticated
  USING (public.current_user_role() = 'owner');

-- submissions
CREATE POLICY "owners_full_submissions" ON public.submissions
  FOR ALL TO authenticated
  USING (public.current_user_role() = 'owner');

CREATE POLICY "prescribers_own_submissions" ON public.submissions
  FOR ALL TO authenticated
  USING (public.current_user_role() = 'prescriber' AND prescriber_id = auth.uid());
```

### 1.4 Migration 00003 — Storage buckets

Create `supabase/migrations/00003_storage_buckets.sql`:

```sql
-- pdf-uploads bucket (owner-only)
INSERT INTO storage.buckets (id, name, public)
VALUES ('pdf-uploads', 'pdf-uploads', false)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "owners_upload_pdfs" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'pdf-uploads'
    AND public.current_user_role() = 'owner'
  );

CREATE POLICY "owners_read_pdfs" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'pdf-uploads'
    AND public.current_user_role() = 'owner'
  );
```

### 1.5 Seed file

Create `supabase/seed.sql` with a single owner user for local dev:

```sql
-- Creates an owner account for local development.
-- Email: owner@example.com  Password: password123
-- This runs automatically on `supabase db reset`.
SELECT supabase_functions.http_post(
  'http://localhost:54321/auth/v1/signup',
  '{"email":"owner@example.com","password":"password123","data":{"role":"owner","full_name":"Dev Owner"}}',
  'application/json'
);
```

### 1.6 Apply migrations locally

```bash
npx supabase start
npx supabase db reset   # applies all migrations + seed
```

### 1.7 Generate TypeScript types

```bash
npx supabase gen types typescript --local > src/types/database.ts
```

---

## Phase 2 — Core Types, Lib, and Supabase Helpers

### 2.1 `src/types/form-schema.ts`

```typescript
export type FieldType =
  | 'text'
  | 'textarea'
  | 'select'
  | 'checkbox'
  | 'checkbox_group'
  | 'date'
  | 'number';

export interface PioneerMapping {
  field_key: string; // dot-notation e.g. "patient.firstName"
  transform: 'uppercase' | 'lowercase' | 'date_iso' | null;
}

interface BaseField {
  id: string;
  type: FieldType;
  label: string;
  placeholder?: string;
  helpText?: string;
  required: boolean;
  order: number;
  pioneer_mapping: PioneerMapping | null;
}

export interface TextField extends BaseField {
  type: 'text';
  maxLength?: number;
}

export interface TextareaField extends BaseField {
  type: 'textarea';
  maxLength?: number;
  rows?: number;
}

export interface SelectField extends BaseField {
  type: 'select';
  options: Array<{ label: string; value: string }>;
}

export interface CheckboxField extends BaseField {
  type: 'checkbox';
  checkboxLabel: string;
}

export interface CheckboxGroupField extends BaseField {
  type: 'checkbox_group';
  options: Array<{ label: string; value: string }>;
  minSelections?: number;
  maxSelections?: number;
}

export interface DateField extends BaseField {
  type: 'date';
  minDate?: string; // ISO
  maxDate?: string;
}

export interface NumberField extends BaseField {
  type: 'number';
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
}

export type FormField =
  | TextField
  | TextareaField
  | SelectField
  | CheckboxField
  | CheckboxGroupField
  | DateField
  | NumberField;

export interface FormSchema {
  fields: FormField[];
}
```

### 2.2 `src/types/pioneerrx.ts`

```typescript
export interface PioneerRxPayload {
  [key: string]: unknown; // nested object built from dot-notation expansion
}
```

### 2.3 `src/lib/utils.ts`

```typescript
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { format } from 'date-fns';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatDate(date: string | Date, pattern = 'MMM d, yyyy') {
  return format(new Date(date), pattern);
}
```

### 2.4 `src/lib/supabase/client.ts`

Browser singleton — used in Client Components and hooks:

```typescript
import { createBrowserClient } from '@supabase/ssr';
import type { Database } from '@/types/database';

let client: ReturnType<typeof createBrowserClient<Database>> | null = null;

export function getSupabaseBrowserClient() {
  if (!client) {
    client = createBrowserClient<Database>(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    );
  }
  return client;
}
```

### 2.5 `src/lib/supabase/server.ts`

Used in Server Components and Server Actions (each call creates a fresh instance with the current request cookies):

```typescript
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { createClient } from '@supabase/supabase-js';
import type { Database } from '@/types/database';

export function getSupabaseServerClient() {
  const cookieStore = cookies();
  return createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() { return cookieStore.getAll(); },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options)
          );
        },
      },
    }
  );
}

/** Service-role client — never use in browser or expose to clients */
export function getSupabaseAdminClient() {
  return createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
}
```

### 2.6 `src/lib/supabase/middleware.ts`

```typescript
import { createServerClient } from '@supabase/ssr';
import { NextRequest, NextResponse } from 'next/server';
import type { Database } from '@/types/database';

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() { return request.cookies.getAll(); },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  const { data: { user } } = await supabase.auth.getUser();
  return { supabaseResponse, user };
}
```

### 2.7 `src/middleware.ts`

```typescript
import { NextRequest, NextResponse } from 'next/server';
import { updateSession } from '@/lib/supabase/middleware';

const OWNER_PATHS = ['/dashboard', '/prescribers'];
const PRESCRIBER_PATHS: string[] = [];
const AUTH_PATHS = ['/login'];

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const { supabaseResponse, user } = await updateSession(request);

  // Unauthenticated → login (except auth routes)
  if (!user && !AUTH_PATHS.some(p => pathname.startsWith(p))) {
    return NextResponse.redirect(new URL('/login', request.url));
  }

  // Already logged in → redirect away from login
  if (user && pathname.startsWith('/login')) {
    const role = user.user_metadata?.role as string | undefined;
    return NextResponse.redirect(
      new URL(role === 'owner' ? '/dashboard' : '/forms', request.url)
    );
  }

  if (user) {
    const role = user.user_metadata?.role as string | undefined;

    // Prescriber trying to access owner-only routes
    if (role === 'prescriber' && OWNER_PATHS.some(p => pathname.startsWith(p))) {
      return NextResponse.redirect(new URL('/forms', request.url));
    }
  }

  return supabaseResponse;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|api/).*)'],
};
```

### 2.8 `src/lib/validations/form-schema.ts`

Zod schema for `FormSchema`:

```typescript
import { z } from 'zod';

const PioneerMappingSchema = z.object({
  field_key: z.string().min(1),
  transform: z.enum(['uppercase', 'lowercase', 'date_iso']).nullable(),
}).nullable();

const BaseFieldSchema = z.object({
  id: z.string().uuid(),
  label: z.string().min(1),
  placeholder: z.string().optional(),
  helpText: z.string().optional(),
  required: z.boolean(),
  order: z.number().int().min(0),
  pioneer_mapping: PioneerMappingSchema,
});

export const FormFieldSchema = z.discriminatedUnion('type', [
  BaseFieldSchema.extend({ type: z.literal('text'), maxLength: z.number().optional() }),
  BaseFieldSchema.extend({ type: z.literal('textarea'), maxLength: z.number().optional(), rows: z.number().optional() }),
  BaseFieldSchema.extend({
    type: z.literal('select'),
    options: z.array(z.object({ label: z.string(), value: z.string() })),
  }),
  BaseFieldSchema.extend({ type: z.literal('checkbox'), checkboxLabel: z.string() }),
  BaseFieldSchema.extend({
    type: z.literal('checkbox_group'),
    options: z.array(z.object({ label: z.string(), value: z.string() })),
    minSelections: z.number().optional(),
    maxSelections: z.number().optional(),
  }),
  BaseFieldSchema.extend({ type: z.literal('date'), minDate: z.string().optional(), maxDate: z.string().optional() }),
  BaseFieldSchema.extend({
    type: z.literal('number'),
    min: z.number().optional(),
    max: z.number().optional(),
    step: z.number().optional(),
    unit: z.string().optional(),
  }),
]);

export const FormSchemaValidator = z.object({
  fields: z.array(FormFieldSchema),
});
```

### 2.9 `src/lib/validations/submission.ts`

Dynamic Zod schema builder used by FormRenderer:

```typescript
import { z } from 'zod';
import type { FormField } from '@/types/form-schema';

export function buildSubmissionSchema(fields: FormField[]) {
  const shape: Record<string, z.ZodTypeAny> = {};

  for (const field of fields) {
    let schema: z.ZodTypeAny;

    switch (field.type) {
      case 'text':
      case 'textarea': {
        schema = z.string();
        if (field.maxLength) schema = (schema as z.ZodString).max(field.maxLength);
        if (field.required) schema = (schema as z.ZodString).min(1, `${field.label} is required`);
        else schema = schema.optional();
        break;
      }
      case 'select': {
        const values = field.options.map(o => o.value) as [string, ...string[]];
        schema = field.required ? z.enum(values) : z.enum(values).optional();
        break;
      }
      case 'checkbox': {
        schema = field.required ? z.literal(true, { errorMap: () => ({ message: `${field.label} must be checked` }) }) : z.boolean().optional();
        break;
      }
      case 'checkbox_group': {
        schema = z.array(z.string());
        if (field.minSelections) schema = (schema as z.ZodArray<z.ZodString>).min(field.minSelections);
        if (field.maxSelections) schema = (schema as z.ZodArray<z.ZodString>).max(field.maxSelections);
        if (!field.required) schema = schema.optional();
        break;
      }
      case 'date': {
        schema = z.string();
        if (field.required) schema = (schema as z.ZodString).min(1, `${field.label} is required`);
        else schema = schema.optional();
        break;
      }
      case 'number': {
        schema = z.number();
        if (field.min !== undefined) schema = (schema as z.ZodNumber).min(field.min);
        if (field.max !== undefined) schema = (schema as z.ZodNumber).max(field.max);
        if (!field.required) schema = schema.optional();
        break;
      }
    }

    shape[field.id] = schema!;
  }

  return z.object(shape);
}
```

### 2.10 `src/lib/pioneerrx/field-map.ts`

```typescript
/** Known PioneerRx field keys for the mapper dropdown. Expand as the API docs grow. */
export const PIONEER_FIELD_KEYS: Array<{ key: string; label: string; group: string }> = [
  // Patient
  { key: 'patient.firstName', label: 'First Name', group: 'Patient' },
  { key: 'patient.lastName', label: 'Last Name', group: 'Patient' },
  { key: 'patient.dateOfBirth', label: 'Date of Birth', group: 'Patient' },
  { key: 'patient.allergies', label: 'Allergies', group: 'Patient' },
  { key: 'patient.phone', label: 'Phone', group: 'Patient' },
  { key: 'patient.address.street', label: 'Street', group: 'Patient Address' },
  { key: 'patient.address.city', label: 'City', group: 'Patient Address' },
  { key: 'patient.address.state', label: 'State', group: 'Patient Address' },
  { key: 'patient.address.zip', label: 'ZIP', group: 'Patient Address' },
  // Prescription
  { key: 'rx.drugName', label: 'Drug Name', group: 'Prescription' },
  { key: 'rx.strength', label: 'Strength', group: 'Prescription' },
  { key: 'rx.quantity', label: 'Quantity', group: 'Prescription' },
  { key: 'rx.daysSupply', label: 'Days Supply', group: 'Prescription' },
  { key: 'rx.sig', label: 'Sig (directions)', group: 'Prescription' },
  { key: 'rx.deliveryMethod', label: 'Delivery Method', group: 'Prescription' },
  { key: 'rx.refills', label: 'Refills', group: 'Prescription' },
  // Prescriber
  { key: 'prescriber.npi', label: 'NPI Number', group: 'Prescriber' },
  { key: 'prescriber.dea', label: 'DEA Number', group: 'Prescriber' },
  { key: 'prescriber.name', label: 'Name', group: 'Prescriber' },
];
```

---

## Phase 3 — Auth Routes

### 3.1 `src/app/(auth)/login/page.tsx`

Server Component (no `'use client'`). Renders a login form. The form itself is a Client Component.

The Login UI should:
- Show pharmacy branding (title "Pharmacy Form Manager")
- Email + password inputs
- "Sign in with email" button → calls `supabase.auth.signInWithPassword()`
- On success: redirect to `/auth/callback?redirectTo=/dashboard` (handled by callback route)
- Show error message on failure

Implement as a Client Component child `<LoginForm />` inside the server page wrapper.

**`LoginForm` client component logic:**
```typescript
const supabase = getSupabaseBrowserClient();
const { error } = await supabase.auth.signInWithPassword({ email, password });
if (!error) router.push('/auth/callback');
```

### 3.2 `src/app/(auth)/auth/callback/route.ts`

```typescript
import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabase/server';

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');

  if (code) {
    const supabase = getSupabaseServerClient();
    const { data: { user }, error } = await supabase.auth.exchangeCodeForSession(code);

    if (!error && user) {
      const role = user.user_metadata?.role;
      const redirectTo = role === 'owner' ? '/dashboard' : '/forms';
      return NextResponse.redirect(`${origin}${redirectTo}`);
    }
  }

  return NextResponse.redirect(`${origin}/login?error=auth_callback_failed`);
}
```

### 3.3 `src/app/page.tsx` — Root redirect

```typescript
import { redirect } from 'next/navigation';
import { getSupabaseServerClient } from '@/lib/supabase/server';

export default async function RootPage() {
  const supabase = getSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) redirect('/login');
  const role = user.user_metadata?.role;
  redirect(role === 'owner' ? '/dashboard' : '/forms');
}
```

---

## Phase 4 — Owner Forms Feature

### 4.1 Layout `src/app/(owner)/layout.tsx`

Wraps all owner routes with a sidebar. Fetches current user from Supabase server client.

- Left sidebar with nav links: Dashboard, Forms, Submissions, Prescribers
- Show user's `full_name` and a Sign Out button
- `'use client'` NOT required — use Server Component; sidebar nav links use `<Link>` from next/navigation

### 4.2 Server Actions `src/actions/forms.ts`

All functions must start with `'use server'`. Each must call `getSupabaseServerClient()` and verify the user has `role === 'owner'` before mutating. Call `revalidatePath('/forms')` after mutations.

```typescript
// createForm(data: { title: string; description?: string; source: 'manual' | 'pdf' }): Promise<{ id: string }>
// - Insert into forms with status='draft', schema='{"fields":[]}'
// - Return new form id

// updateForm(formId: string, data: Partial<{ title, description, schema }>): Promise<void>
// - Update forms row; increment version on schema change

// publishForm(formId: string): Promise<void>
// - Set status='active', published_at=now()
// - revalidatePath('/forms')
// - revalidatePath(`/forms/${formId}`)

// archiveForm(formId: string): Promise<void>
// - Set status='archived'
```

### 4.3 Forms list page `src/app/(owner)/forms/page.tsx`

Server Component. Fetch all forms owned by current user, grouped by status.

UI:
- Page title "Forms" + "New Form" button linking to `/forms/new`
- `<Tabs>` with three tabs: Draft | Active | Archived
- Each tab shows a table: Title, Created, Last Updated, Actions (Edit | Preview | Archive/Publish)
- Empty state per tab

### 4.4 New form page `src/app/(owner)/forms/new/page.tsx`

Client Component. Shows two cards:
1. **Build Manually** — click → calls `createForm({ source: 'manual' })` server action → `router.push('/forms/[id]/edit')`
2. **Upload PDF** — click → `router.push('/forms/upload')`

### 4.5 Form builder components

#### `src/hooks/useFormBuilder.ts`

```typescript
// State: fields: FormField[], selectedFieldId: string | null, isDirty: boolean
// Actions (all exported from the hook):
//   addField(type: FieldType): void   — generates uuid, appends with order = fields.length
//   removeField(id: string): void
//   duplicateField(id: string): void  — new uuid, order = original.order + 0.5, then re-index
//   updateField(id: string, patch: Partial<FormField>): void
//   reorderFields(activeId: string, overId: string): void  — uses arrayMove from @dnd-kit/sortable
//   selectField(id: string | null): void
// Return isDirty=true on any mutation; reset to false after save
```

#### `src/components/forms/builder/FormBuilder.tsx`

Client Component. 3-column layout (Tailwind grid):

| Column | Component | Width |
|---|---|---|
| Left (field palette) | `<FieldPalette>` | ~16rem |
| Center (canvas) | `<FormCanvas>` | flex-1 |
| Right (settings) | `<FieldSettingsPanel>` | ~22rem |

Wraps everything in `<DndContext>` from `@dnd-kit/core` with `onDragEnd` calling `reorderFields`.

Toolbar at top: form title (editable inline), Save Draft button, Publish button.

On Save: call `updateForm(formId, { schema: { fields } })` server action.
On Publish: call `publishForm(formId)` then redirect to `/forms/[formId]`.

#### `src/components/forms/builder/FieldPalette.tsx`

Client Component. Renders 7 draggable chips (one per `FieldType`) using `<Draggable>` from dnd-kit. Clicking a chip (not dragging) calls `addField(type)`.

Field type labels: Text, Textarea, Select, Checkbox, Checkbox Group, Date, Number.

#### `src/components/forms/builder/FormCanvas.tsx`

Client Component. `<SortableContext>` wrapping an ordered list of `<FieldCard>` components (one per field). Shows empty state when no fields.

Each `<FieldCard>`:
- Drag handle icon on left
- Field label + type badge
- Selected state highlighted
- Delete button on hover
- Click → `selectField(id)`

#### `src/components/forms/builder/FieldSettingsPanel.tsx`

Client Component. Conditionally renders when `selectedFieldId !== null`. Shows form controls for:
- Label (text input)
- Required (checkbox)
- Placeholder (text input, for applicable types)
- Help text (text input)
- Type-specific fields (options for select/checkbox_group, maxLength for text/textarea, etc.)
- `<PioneerRxMapper>` at the bottom

All changes call `updateField(selectedFieldId, patch)` on change.

#### `src/components/forms/builder/PioneerRxMapper.tsx`

Client Component. Shows:
- A searchable combobox (Popover + Command pattern from shadcn) listing `PIONEER_FIELD_KEYS` grouped by `group`
- A transform select: None | UPPERCASE | lowercase | ISO Date
- Clear button

Calls `updateField` with updated `pioneer_mapping`.

### 4.6 Form detail page `src/app/(owner)/forms/[formId]/page.tsx`

Server Component. Fetches form by id. Shows:
- Title, status badge, description
- Field list (read-only preview using `<FormRenderer>` with `readOnly` prop)
- Action buttons: Edit, Publish/Archive

### 4.7 Form edit page `src/app/(owner)/forms/[formId]/edit/page.tsx`

Server Component. Fetches form, passes schema to `<FormBuilder>` client component.

```typescript
// Fetch form, validate ownership, pass as prop:
<FormBuilder formId={form.id} initialSchema={form.schema} title={form.title} />
```

---

## Phase 5 — Prescriber Form Filling

### 5.1 Prescriber layout `src/app/(prescriber)/layout.tsx`

Top nav bar with: Logo/title, "My Submissions" link, user menu (name + sign out).

### 5.2 `src/hooks/useFormDraft.ts`

```typescript
// Props: formId, prescriberId, initialDraftId?, initialData?
// State: draftId, isSaving, lastSavedAt, error
// Behaviour:
//   - On mount: if initialDraftId provided, set draftId
//   - Expose save(data): debounced 2000ms → calls saveSubmission server action
//   - saveSubmission upserts submissions row with status='draft'
//   - Updates isSaving/lastSavedAt
// Returns: { draftId, isSaving, lastSavedAt, save }
```

### 5.3 Server Actions `src/actions/submissions.ts`

```typescript
// saveSubmission({ formId, draftId?, data, formVersion, formSchemaSnapshot }): Promise<{ id: string }>
//   - If draftId: UPDATE submissions SET data=?, updated_at=now() WHERE id=draftId
//   - Else: INSERT, return new id
//   - status always 'draft' for this action

// submitSubmission(draftId: string): Promise<void>
//   - UPDATE status='submitted', submitted_at=now()
//   - Invoke submit-to-pioneerrx edge function: supabase.functions.invoke('submit-to-pioneerrx', { body: { submissionId: draftId } })
//   - revalidatePath('/submissions')
```

### 5.4 Form renderer components

#### `src/components/forms/renderer/FormRenderer.tsx`

Client Component. Uses `react-hook-form` + `zodResolver(buildSubmissionSchema(fields))`.

```typescript
// Props:
//   form: { id, schema, version }
//   prescriberId: string
//   existingDraft?: { id: string; data: Record<string, unknown> }
//   readOnly?: boolean

// Behaviour:
//   - Initialise useFormBuilder with existingDraft.data as defaultValues
//   - useFormDraft for auto-save
//   - On submit: react-hook-form handleSubmit → validate → submitSubmission action
//   - Show <SubmitBar> at bottom
```

#### `src/components/forms/renderer/FieldRenderer.tsx`

Routes `field.type` → the correct field component. Passes `control` from react-hook-form and the field config.

#### `src/components/forms/renderer/fields/` — one file per field type

Each component accepts `{ field: FormField; control: Control }` and renders a shadcn form field with label, input, help text, and error message.

- `TextField.tsx` → `<Input>`
- `TextareaField.tsx` → `<Textarea>`
- `SelectField.tsx` → shadcn `<Select>`
- `CheckboxField.tsx` → shadcn `<Checkbox>` + label
- `CheckboxGroupField.tsx` → multiple `<Checkbox>` items in a grid
- `DateField.tsx` → `<Input type="date">`
- `NumberField.tsx` → `<Input type="number">` with min/max/step attrs

#### `src/components/forms/renderer/SubmitBar.tsx`

Fixed bottom bar with: auto-save indicator (`isSaving` spinner or "Saved X ago"), "Save Draft" button, "Submit" button (type=submit triggers form).

### 5.5 Prescriber forms list `src/app/(prescriber)/forms/page.tsx`

Server Component. Fetch `forms WHERE status='active'`. Show as card grid:
- Form title, description, field count
- "Fill Out" link to `/forms/[formId]`

### 5.6 Prescriber form fill `src/app/(prescriber)/forms/[formId]/page.tsx`

Server Component. Fetch form + any existing draft for this prescriber. Render `<FormRenderer>`.

### 5.7 Prescriber submissions pages

`src/app/(prescriber)/submissions/page.tsx` — List own submissions (drafts + submitted), grouped by status.

`src/app/(prescriber)/submissions/[id]/page.tsx` — Read-only view of a submitted form (render `<FormRenderer readOnly>` with submitted data).

---

## Phase 6 — PDF Upload Wizard

### 6.1 Upload page `src/app/(owner)/forms/upload/page.tsx`

Client Component implementing a 3-step stepper: Upload → Processing → Review.

**Step 1 — Upload:**
Uses `<PdfUploader>` component. On file drop:
1. Upload file to Supabase Storage (`pdf-uploads/${userId}/${uuid}.pdf`)
2. Call `createForm({ source: 'pdf', pdf_storage_path: storagePath })` → get `formId`
3. Insert `pdf_extractions` row: `{ form_id: formId, storage_path: storagePath, status: 'pending' }`
4. Call `supabase.functions.invoke('extract-pdf-fields', { body: { extractionId, storagePath } })`
5. Advance to Step 2 with `extractionId`

**Step 2 — Processing:**
Renders `<ExtractionProgress extractionId={id}>`. On completion/failure, advance to step 3 or show error.

**Step 3 — Review:**
Renders `<FieldReviewEditor formId={formId}>` which wraps `<FormBuilder>` pre-populated with Claude-extracted fields.

#### `src/components/forms/upload/PdfUploader.tsx`

Client Component. `react-dropzone` with:
- Accept: `application/pdf` only
- Max size: 10MB
- Shows file preview (name + size) after drop
- "Upload" button triggers the upload sequence above

#### `src/components/forms/upload/ExtractionProgress.tsx`

Client Component using `useExtractionPoller` hook. Shows:
- Animated spinner / progress bar
- Status text: "Uploading..." → "Processing with AI..." → "Done!" / "Error: [message]"

#### `src/hooks/useExtractionPoller.ts`

```typescript
// Props: extractionId: string
// Subscribes to Supabase Realtime on pdf_extractions WHERE id=extractionId
// Returns: { status: 'pending' | 'processing' | 'completed' | 'failed', extractedSchema, errorMessage }
// Unsubscribes on unmount
```

#### `src/components/forms/upload/FieldReviewEditor.tsx`

Fetches form by id, calls `<FormBuilder>` with the extracted schema. Owner can review/edit fields and pioneer_mapping before publishing.

### 6.2 Edge Function `supabase/functions/extract-pdf-fields/index.ts`

```typescript
import { serve } from 'https://deno.land/std@0.208.0/http/server.ts';
import Anthropic from 'npm:@anthropic-ai/sdk';
import { corsHeaders } from '../_shared/cors.ts';
import { getAdminClient } from '../_shared/supabase-admin.ts';
import { FormSchemaValidator } from '../../src/lib/validations/form-schema.ts'; // import shared validator

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const { extractionId, storagePath } = await req.json();
    const supabase = getAdminClient();
    const anthropic = new Anthropic({ apiKey: Deno.env.get('ANTHROPIC_API_KEY')! });

    // 1. Set status = processing
    await supabase.from('pdf_extractions').update({
      status: 'processing',
      started_at: new Date().toISOString(),
    }).eq('id', extractionId);

    // 2. Download PDF from storage
    const { data: fileData, error: downloadError } = await supabase.storage
      .from('pdf-uploads')
      .download(storagePath);
    if (downloadError) throw downloadError;

    const arrayBuffer = await fileData.arrayBuffer();
    const base64Pdf = btoa(String.fromCharCode(...new Uint8Array(arrayBuffer)));

    // 3. Call Claude
    const message = await anthropic.messages.create({
      model: 'claude-opus-4-6',
      max_tokens: 4096,
      system: `You are a pharmacy form analysis specialist. Extract all form fields as a JSON object
               matching this structure: { "fields": [ { "id": "<uuid>", "type": "<FieldType>",
               "label": "<string>", "required": <bool>, "order": <int>, "pioneer_mapping": null,
               ... type-specific fields } ] }
               FieldType is one of: text, textarea, select, checkbox, checkbox_group, date, number.
               Return ONLY valid JSON. No commentary, no markdown.`,
      messages: [{
        role: 'user',
        content: [
          { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: base64Pdf } },
          { type: 'text', text: 'Extract all form fields from this pharmacy PDF form.' },
        ],
      }],
    });

    // 4. Parse + validate
    const rawText = message.content[0].type === 'text' ? message.content[0].text : '';
    const parsed = JSON.parse(rawText);
    const validated = FormSchemaValidator.parse(parsed);

    // 5. Update pdf_extractions + forms
    await supabase.from('pdf_extractions').update({
      status: 'completed',
      extracted_schema: validated,
      completed_at: new Date().toISOString(),
    }).eq('id', extractionId);

    const { data: extraction } = await supabase.from('pdf_extractions').select('form_id').eq('id', extractionId).single();
    await supabase.from('forms').update({ schema: validated }).eq('id', extraction!.form_id);

    return new Response(JSON.stringify({ success: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  } catch (err) {
    const { extractionId } = await (async () => { try { return await req.clone().json(); } catch { return {}; } })();
    if (extractionId) {
      const supabase = getAdminClient();
      await supabase.from('pdf_extractions').update({
        status: 'failed',
        error_message: String(err),
        completed_at: new Date().toISOString(),
      }).eq('id', extractionId);
    }
    return new Response(JSON.stringify({ error: String(err) }), { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }
});
```

### 6.3 `supabase/functions/_shared/cors.ts`

```typescript
export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
```

### 6.4 `supabase/functions/_shared/supabase-admin.ts`

```typescript
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

export function getAdminClient() {
  return createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
}
```

---

## Phase 7 — PioneerRx Edge Function

### 7.1 `supabase/functions/submit-to-pioneerrx/index.ts`

```typescript
import { serve } from 'https://deno.land/std@0.208.0/http/server.ts';
import { corsHeaders } from '../_shared/cors.ts';
import { getAdminClient } from '../_shared/supabase-admin.ts';

/** Expand dot-notation keys into a nested object. e.g. "patient.firstName" → { patient: { firstName: value } } */
function expandDotNotation(flat: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(flat)) {
    const parts = key.split('.');
    let cursor = result;
    for (let i = 0; i < parts.length - 1; i++) {
      if (!cursor[parts[i]]) cursor[parts[i]] = {};
      cursor = cursor[parts[i]] as Record<string, unknown>;
    }
    cursor[parts[parts.length - 1]] = value;
  }
  return result;
}

function applyTransform(value: unknown, transform: string | null): unknown {
  if (!transform || value == null) return value;
  const str = String(value);
  switch (transform) {
    case 'uppercase': return str.toUpperCase();
    case 'lowercase': return str.toLowerCase();
    case 'date_iso': return new Date(str).toISOString().split('T')[0];
    default: return value;
  }
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const { submissionId } = await req.json();
    const supabase = getAdminClient();

    // Load submission with schema snapshot
    const { data: submission, error } = await supabase
      .from('submissions')
      .select('*, forms(title)')
      .eq('id', submissionId)
      .single();
    if (error || !submission) throw new Error('Submission not found');

    const fields = (submission.form_schema_snapshot as { fields: Array<{
      id: string;
      pioneer_mapping: { field_key: string; transform: string | null } | null;
    }> }).fields;

    const data = submission.data as Record<string, unknown>;
    const flat: Record<string, unknown> = {};

    for (const field of fields) {
      if (!field.pioneer_mapping) continue;
      const raw = data[field.id];
      flat[field.pioneer_mapping.field_key] = applyTransform(raw, field.pioneer_mapping.transform);
    }

    const payload = expandDotNotation(flat);

    // Stub: log payload and mock success. Replace with real HTTP POST when credentials available.
    const pioneerUrl = Deno.env.get('PIONEERRX_API_URL');
    const pioneerKey = Deno.env.get('PIONEERRX_API_KEY');

    let pioneerStatus = 'stub_success';
    let pioneerResponse: unknown = { message: 'Stub mode — no real API call made', payload };

    if (pioneerUrl && pioneerKey) {
      const res = await fetch(`${pioneerUrl}/submissions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${pioneerKey}`,
          'X-Location-Id': Deno.env.get('PIONEERRX_LOCATION_ID') ?? '',
        },
        body: JSON.stringify(payload),
      });
      pioneerStatus = res.ok ? 'success' : 'error';
      pioneerResponse = await res.json().catch(() => ({ status: res.status }));
    }

    const success = pioneerStatus !== 'error';

    await supabase.from('submissions').update({
      status: success ? 'sent_to_pioneer' : 'pioneer_failed',
      pioneerrx_status: pioneerStatus,
      pioneerrx_response: pioneerResponse,
      pioneer_sent_at: new Date().toISOString(),
    }).eq('id', submissionId);

    return new Response(JSON.stringify({ success }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }
});
```

---

## Phase 8 — Prescriber Invite

### 8.1 `src/actions/prescribers.ts`

```typescript
'use server';

import { getSupabaseServerClient, getSupabaseAdminClient } from '@/lib/supabase/server';
import { revalidatePath } from 'next/cache';

export async function invitePrescriber(email: string, fullName: string): Promise<void> {
  // Verify caller is owner
  const supabase = getSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || user.user_metadata?.role !== 'owner') throw new Error('Unauthorized');

  const admin = getSupabaseAdminClient();
  const { error } = await admin.auth.admin.inviteUserByEmail(email, {
    data: { role: 'prescriber', full_name: fullName },
  });
  if (error) throw error;

  revalidatePath('/prescribers');
}
```

### 8.2 Owner prescribers pages

`src/app/(owner)/prescribers/page.tsx`:
- Table of all prescriber profiles: Name, Email, NPI, Status (active/inactive), Submissions count, Invite Date
- "Invite Prescriber" button → opens a `<Dialog>` with email + full name inputs → calls `invitePrescriber`

`src/app/(owner)/prescribers/[id]/page.tsx`:
- Prescriber profile card (name, email, NPI, DEA, phone)
- Submissions table (filterable by status)

---

## Phase 9 — Owner Submissions & Dashboard

### 9.1 Submissions list `src/app/(owner)/forms/[formId]/submissions/page.tsx`

Server Component. Fetch all submissions for this form. Table: Prescriber Name, Submitted At, Status, PioneerRx Status, View link.

### 9.2 Submission detail `src/app/(owner)/forms/[formId]/submissions/[subId]/page.tsx`

- Read-only `<FormRenderer readOnly>` showing submitted answers
- PioneerRx payload preview (JSON collapsible panel)
- Status timeline

### 9.3 All submissions `src/app/(owner)/submissions/page.tsx`

Same as above but across all forms. Add a Form filter dropdown.

### 9.4 Dashboard `src/app/(owner)/dashboard/page.tsx`

Server Component. Show stat cards:
- Total active forms
- Total submissions (all time)
- Submissions this week
- PioneerRx failures (status = 'pioneer_failed')

Recent activity table: last 10 submissions with form name, prescriber, status.

---

## Phase 10 — Polish

### 10.1 Loading states

Add `loading.tsx` files alongside each `page.tsx` with appropriate skeleton loaders using shadcn `Skeleton` component.

Key loading files:
- `src/app/(owner)/forms/loading.tsx`
- `src/app/(owner)/dashboard/loading.tsx`
- `src/app/(prescriber)/forms/loading.tsx`

### 10.2 Error boundaries

Add `error.tsx` files (must be `'use client'`):
```typescript
'use client';
export default function Error({ error, reset }: { error: Error; reset: () => void }) {
  return (
    <div className="flex flex-col items-center gap-4 p-8">
      <p className="text-destructive">{error.message}</p>
      <button onClick={reset}>Try again</button>
    </div>
  );
}
```

### 10.3 Toast notifications

Use the shadcn Toast component. Create a `useToast` wrapper. Add `<Toaster>` to `src/app/layout.tsx`.

Show toasts for:
- Form saved / published / archived
- Submission submitted / PioneerRx success or failure
- Invite sent
- Any server action error

### 10.4 Empty states

For every list/table, render a friendly empty state component when data is empty. Include an illustration icon (from lucide-react) and a contextual CTA button.

### 10.5 `src/app/layout.tsx`

```typescript
import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import { Toaster } from '@/components/ui/toaster';
import './globals.css';

const inter = Inter({ subsets: ['latin'] });

export const metadata: Metadata = {
  title: 'Pharmacy Form Manager',
  description: 'Manage and submit pharmacy forms',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={inter.className}>
        {children}
        <Toaster />
      </body>
    </html>
  );
}
```

---

## Acceptance Criteria Checklist

Use this checklist to verify each phase is complete before moving on.

- [ ] **Phase 0**: `npm run dev` starts without error; shadcn components render
- [ ] **Phase 1**: `npx supabase db reset` succeeds; TypeScript types generated
- [ ] **Phase 2**: All types/lib files compile with `tsc --noEmit`
- [ ] **Phase 3**: Owner can sign in → redirected to `/dashboard`; unauthed → `/login`
- [ ] **Phase 4**: Owner can create a manual form, add/reorder/delete fields, configure pioneer_mapping, publish
- [ ] **Phase 5**: Prescriber can browse forms, fill and auto-save draft, submit; status changes to 'submitted'
- [ ] **Phase 6**: PDF upload triggers edge function; Realtime updates show progress; owner can review/edit extracted fields
- [ ] **Phase 7**: `submit-to-pioneerrx` runs (stub mode) and sets `status='sent_to_pioneer'`
- [ ] **Phase 8**: Owner can invite prescriber by email; prescriber receives magic-link and can sign in
- [ ] **Phase 9**: Dashboard shows correct counts; submission detail shows filled data + PioneerRx payload
- [ ] **Phase 10**: All loading states and error boundaries work; toasts appear on success/failure

---

## Key Decisions & Constraints for Sub-Agents

1. **Never use `useEffect` for data fetching** — use Server Components + Server Actions.
2. **Client Components** are only used for interactive elements (form builder, drag-and-drop, auto-save, real-time subscriptions).
3. **`getSupabaseServerClient()`** must be called inside each Server Action (not at module level) — each request needs its own cookie store.
4. **Service role key** (`SUPABASE_SERVICE_ROLE_KEY`) is used only in Server Actions and Edge Functions, never in Client Components.
5. **Edge functions** run Deno — use ESM imports from `https://deno.land/` and `npm:` / `https://esm.sh/` for npm packages.
6. **shadcn/ui** components live in `src/components/ui/` and must not be modified — extend via wrapper components instead.
7. **`revalidatePath`** must be called after every mutation that affects a page listing.
8. **Form schema versioning** — increment `forms.version` whenever `schema` changes; always snapshot schema at submission time into `form_schema_snapshot`.
