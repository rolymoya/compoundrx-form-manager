# Pharmacy Form Manager — Architecture

## Overview

Web application for a pharmacy that allows:
- **Owners** to create, modify, and publish forms (manually via drag-and-drop builder, or by uploading existing PDF forms that get AI-converted into editable forms)
- **Prescribers** (invite-only via owner) to browse, fill out, and submit forms
- Submitted data forwarded to **PioneerRx** pharmacy management software via their Enterprise API

---

## Tech Stack

| Layer | Choice |
|---|---|
| Frontend | Next.js 15 (App Router) + TypeScript |
| UI | shadcn/ui + Tailwind CSS v3 |
| Auth + DB + Storage | Supabase (Auth, PostgreSQL, Storage, Edge Functions) |
| PDF AI Extraction | Supabase Edge Function → Claude API (`claude-opus-4-6`, document blocks) |
| PioneerRx | Supabase Edge Function → configurable adapter (stub until credentials available) |
| Form builder DnD | @dnd-kit/core + @dnd-kit/sortable |
| Form state/validation | react-hook-form + zod |
| File upload UI | react-dropzone |

---

## Database Schema

### `profiles` — extends `auth.users`
```sql
id UUID PK (FK auth.users)
role TEXT CHECK ('owner' | 'prescriber')
full_name TEXT
email TEXT
npi_number TEXT       -- prescribers
dea_number TEXT       -- prescribers
phone TEXT
is_active BOOLEAN DEFAULT true
created_at, updated_at TIMESTAMPTZ
```
Auto-created via `handle_new_user()` trigger on `auth.users` INSERT. Role sourced from `raw_user_meta_data.role`.

### `forms`
```sql
id UUID PK
owner_id UUID FK profiles
title TEXT
description TEXT
status TEXT CHECK ('draft' | 'active' | 'archived')
source TEXT CHECK ('manual' | 'pdf')
pdf_storage_path TEXT     -- set when source='pdf'
schema JSONB              -- FormSchema (see Form Schema section)
version INTEGER DEFAULT 1
published_at TIMESTAMPTZ
created_at, updated_at TIMESTAMPTZ
```

### `pdf_extractions`
```sql
id UUID PK
form_id UUID FK forms
storage_path TEXT
status TEXT CHECK ('pending' | 'processing' | 'completed' | 'failed')
extracted_schema JSONB    -- raw Claude output pre-owner-review
error_message TEXT
started_at, completed_at TIMESTAMPTZ
created_at TIMESTAMPTZ
```

### `submissions`
```sql
id UUID PK
form_id UUID FK forms
prescriber_id UUID FK profiles
form_version INTEGER              -- snapshot of form.version at fill time
form_schema_snapshot JSONB        -- full schema copy (audit trail + PioneerRx mapping source)
data JSONB                        -- { field_id: value, ... }
status TEXT CHECK ('draft' | 'submitted' | 'sent_to_pioneer' | 'pioneer_failed')
pioneerrx_status TEXT
pioneerrx_response JSONB
submitted_at TIMESTAMPTZ
pioneer_sent_at TIMESTAMPTZ
created_at, updated_at TIMESTAMPTZ
```

### RLS Policies
- **owners**: full access to `forms`, `pdf_extractions`, all `submissions`, all `profiles`
- **prescribers**: SELECT `forms` WHERE `status='active'`; CRUD own `submissions`; SELECT own profile
- **Storage `pdf-uploads` bucket**: owners only (upload + read)

---

## Form Schema (JSONB structure)

```typescript
interface FormSchema {
  fields: FormField[];
}

type FieldType = 'text' | 'textarea' | 'select' | 'checkbox' | 'checkbox_group' | 'date' | 'number';

interface BaseField {
  id: string;             // uuid, stable identifier
  type: FieldType;
  label: string;
  placeholder?: string;
  helpText?: string;
  required: boolean;
  order: number;          // 0-based sort index
  pioneer_mapping?: {
    field_key: string;    // e.g. "patient.firstName" — dot-notation supported
    transform?: 'uppercase' | 'lowercase' | 'date_iso' | null;
  } | null;
}

// Type-specific extensions:
// text/textarea: maxLength?
// textarea: rows?
// select/checkbox_group: options: Array<{ label, value }>
// checkbox_group: minSelections?, maxSelections?
// checkbox: checkboxLabel (text next to the checkbox)
// date: minDate?, maxDate?
// number: min?, max?, step?, unit?
```

**Example stored JSON:**
```json
{
  "fields": [
    {
      "id": "f1a2b3c4-0001", "type": "text", "label": "Patient First Name",
      "required": true, "order": 0,
      "pioneer_mapping": { "field_key": "patient.firstName", "transform": null }
    },
    {
      "id": "f1a2b3c4-0002", "type": "date", "label": "Date of Birth",
      "required": true, "order": 1,
      "pioneer_mapping": { "field_key": "patient.dateOfBirth", "transform": "date_iso" }
    },
    {
      "id": "f1a2b3c4-0003", "type": "select", "label": "Delivery Method",
      "required": true, "order": 2,
      "options": [
        { "label": "Pickup", "value": "pickup" },
        { "label": "Delivery", "value": "delivery" },
        { "label": "Mail Order", "value": "mail_order" }
      ],
      "pioneer_mapping": { "field_key": "rx.deliveryMethod", "transform": "uppercase" }
    },
    {
      "id": "f1a2b3c4-0004", "type": "checkbox_group", "label": "Known Allergies",
      "required": false, "order": 3,
      "options": [
        { "label": "Penicillin", "value": "penicillin" },
        { "label": "Sulfa", "value": "sulfa" }
      ],
      "pioneer_mapping": { "field_key": "patient.allergies", "transform": null }
    }
  ]
}
```

---

## Route Structure

### Owner routes (middleware: `role === 'owner'` required)

| Route | Purpose |
|---|---|
| `/dashboard` | Stats: form count, recent submissions, PioneerRx failures |
| `/forms` | Tabbed table: Draft / Active / Archived |
| `/forms/new` | Choice: Build manually or Upload PDF |
| `/forms/upload` | 3-step PDF wizard: Upload → Processing → Review & Publish |
| `/forms/[formId]` | Form detail + preview |
| `/forms/[formId]/edit` | Drag-and-drop form builder |
| `/forms/[formId]/submissions` | Submissions list for this form |
| `/forms/[formId]/submissions/[subId]` | Single submission detail + PioneerRx payload preview |
| `/submissions` | All submissions across all forms |
| `/prescribers` | Prescriber list + invite by email |
| `/prescribers/[id]` | Prescriber profile + submission history |

### Prescriber routes (middleware: `role === 'prescriber'` required)

| Route | Purpose |
|---|---|
| `/forms` | Browse active forms as cards |
| `/forms/[formId]` | Fill out + submit a form (auto-saves draft every 2s) |
| `/submissions` | My drafts + submitted list |
| `/submissions/[id]` | View past submission (read-only) |

### Auth routes (public)

| Route | Purpose |
|---|---|
| `/login` | Supabase magic-link / email+password |
| `/auth/callback` | PKCE code exchange → set session cookie → redirect by role |
| `/` | Redirect: owner→`/dashboard`, prescriber→`/forms`, unauthed→`/login` |

---

## Component Architecture

### Form Builder (owner — all client components)
- **`FormBuilder.tsx`** — 3-column layout using `useFormBuilder` hook + `@dnd-kit`
- **`FieldPalette.tsx`** — 7 draggable field-type cards (one per `FieldType`)
- **`FormCanvas.tsx`** — `SortableContext` drop target; renders ordered `FieldCard` list
- **`FieldSettingsPanel.tsx`** — edit selected field label/required/type-specific options; contains `PioneerRxMapper`
- **`PioneerRxMapper.tsx`** — searchable select from `lib/pioneerrx/field-map.ts` + optional transform

### Form Renderer (prescriber — client components)
- **`FormRenderer.tsx`** — `react-hook-form` wrapper; dynamic Zod schema built from `FormSchema` at runtime
- **`FieldRenderer.tsx`** — routes `field.type` → correct input component
- **`fields/`** — `TextField`, `TextareaField`, `SelectField`, `CheckboxField`, `CheckboxGroupField`, `DateField`, `NumberField`
- **`SubmitBar.tsx`** — Submit + Save Draft buttons; shows auto-save indicator

### PDF Upload Wizard (owner — client components)
- **`PdfUploader.tsx`** — `react-dropzone`; uploads to Storage then invokes edge function
- **`ExtractionProgress.tsx`** — Supabase Realtime subscription on `pdf_extractions` row; animated progress
- **`FieldReviewEditor.tsx`** — wraps full `FormBuilder` pre-populated with Claude-extracted fields

---

## Edge Functions

### `extract-pdf-fields`
**Trigger:** HTTP POST from `PdfUploader.tsx` via `supabase.functions.invoke()`
**Input:** `{ extractionId: string, storagePath: string }`

Steps:
1. Set `pdf_extractions.status = 'processing'`
2. Download PDF bytes from Storage (service role client)
3. Base64-encode → send to Claude API as `document` block
4. System prompt instructs Claude to return a valid `FormSchema` JSON array of fields
5. Parse + Zod-validate response
6. Update `pdf_extractions`: `status='completed'`, `extracted_schema=schema`
7. Update `forms.schema` with extracted schema

**Claude call:**
```typescript
await anthropic.messages.create({
  model: 'claude-opus-4-6',
  max_tokens: 4096,
  system: `You are a pharmacy form analysis specialist. Extract all form fields as a JSON object
           matching the FormSchema structure. Return ONLY valid JSON, no commentary.
           Set pioneer_mapping to null for all fields — the owner will configure this.`,
  messages: [{
    role: 'user',
    content: [
      { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: base64Pdf } },
      { type: 'text', text: 'Extract all form fields from this pharmacy PDF form.' }
    ]
  }]
});
```

### `submit-to-pioneerrx`
**Trigger:** `submitSubmission` Server Action after status set to `'submitted'`
**Input:** `{ submissionId: string }`

Steps:
1. Load submission + `form_schema_snapshot`
2. Iterate fields with `pioneer_mapping`; extract values from `submission.data`; apply transforms
3. Build flat/nested payload using dot-notation key expansion
4. POST to `PIONEERRX_API_URL` (stub: log payload + return mock success until credentials set)
5. Update submission: `status='sent_to_pioneer'` or `'pioneer_failed'`; store response

---

## Workflows

### A: PDF Upload + Conversion
```
1. Owner drops PDF → PdfUploader uploads to 'pdf-uploads' storage
2. Client creates forms (draft) + pdf_extractions (pending) rows
3. Client invokes extract-pdf-fields edge function
4. ExtractionProgress subscribes to pdf_extractions via Supabase Realtime
5. On status='completed': redirect to FieldReviewEditor
6. Owner reviews Claude-extracted fields: edit types/labels, add pioneer_mapping
7. Owner clicks Publish → Server Action: forms.status = 'active', published_at = now()
```

### B: Manual Form Creation
```
1. Owner → /forms/new → "Build Manually"
2. Server Action creates draft form (empty schema)
3. Redirect to /forms/[id]/edit → FormBuilder with empty canvas
4. Drag fields from palette → configure in settings panel → set pioneer_mapping
5. Save Draft or Publish
```

### C: Prescriber Fill + Submit
```
1. Prescriber selects form → FormRenderer renders from schema
2. If existing draft: pre-fills from submission.data
3. useFormDraft: debounced 2s auto-save to submissions (status='draft')
4. Prescriber submits → dynamic Zod validation → submitSubmission Server Action
5. Server Action: status='submitted' → invokes submit-to-pioneerrx
6. Edge function maps + sends to PioneerRx → updates status
7. Success confirmation / error toast
```

### D: Prescriber Invite (owner-initiated)
```
1. Owner enters prescriber email + full name in /prescribers
2. Server Action calls supabase.auth.admin.inviteUserByEmail(email, { data: { role: 'prescriber', full_name } })
3. Prescriber receives magic-link email
4. On first login: handle_new_user trigger creates profiles row with role='prescriber'
5. Redirect to /forms
```

---

## Auth & Middleware

### `src/middleware.ts`
- Refreshes Supabase session (cookie rotation)
- No session → redirect `/login`
- Role from `user.user_metadata.role` (JWT — no extra DB query)
- Prescriber accessing owner routes → redirect `/forms`
- Authenticated user on `/login` → redirect to role home

### Role Propagation
Role embedded in `user_metadata` via `inviteUserByEmail({ data: { role } })`. Picked up by `handle_new_user` DB trigger. JWT contains role — middleware reads without DB query. RLS reads from `profiles` table as authoritative source via `current_user_role()` SQL function.

---

## State Management

- **No global state library** — scope is per-page
- `useFormBuilder` — `fields[]`, `selectedFieldId`, `isDirty`; actions: add/remove/duplicate/update/reorder (uses `arrayMove` from @dnd-kit/sortable)
- `useFormDraft` — debounced auto-save; exposes `{ isSaving, lastSavedAt, draftId }`
- `useExtractionPoller` — Supabase Realtime subscription on `pdf_extractions` row
- Server Components fetch initial data → pass as props → Client Components own local state → mutations via Server Actions → `revalidatePath()`

---

## Project Structure

```
compound-form-manager/
├── src/
│   ├── app/
│   │   ├── layout.tsx                          # Root layout (font, providers)
│   │   ├── page.tsx                            # Redirect by role
│   │   ├── (auth)/
│   │   │   ├── login/page.tsx
│   │   │   └── auth/callback/route.ts
│   │   ├── (owner)/
│   │   │   ├── layout.tsx                      # Owner sidebar
│   │   │   ├── dashboard/page.tsx
│   │   │   ├── forms/
│   │   │   │   ├── page.tsx
│   │   │   │   ├── new/page.tsx
│   │   │   │   ├── upload/page.tsx
│   │   │   │   └── [formId]/
│   │   │   │       ├── page.tsx
│   │   │   │       ├── edit/page.tsx
│   │   │   │       └── submissions/
│   │   │   │           ├── page.tsx
│   │   │   │           └── [subId]/page.tsx
│   │   │   ├── submissions/page.tsx
│   │   │   └── prescribers/
│   │   │       ├── page.tsx
│   │   │       └── [id]/page.tsx
│   │   └── (prescriber)/
│   │       ├── layout.tsx                      # Prescriber top nav
│   │       ├── forms/
│   │       │   ├── page.tsx
│   │       │   └── [formId]/page.tsx
│   │       └── submissions/
│   │           ├── page.tsx
│   │           └── [id]/page.tsx
│   ├── components/
│   │   ├── ui/                                 # shadcn/ui generated
│   │   ├── layout/                             # OwnerSidebar, PrescriberNav, UserMenu
│   │   ├── forms/
│   │   │   ├── builder/                        # FormBuilder, FieldPalette, FormCanvas,
│   │   │   │                                   # FieldSettingsPanel, PioneerRxMapper
│   │   │   ├── renderer/                       # FormRenderer, FieldRenderer, fields/*
│   │   │   └── upload/                         # PdfUploader, ExtractionProgress, FieldReviewEditor
│   │   └── submissions/                        # SubmissionTable, SubmissionDetail
│   ├── actions/
│   │   ├── forms.ts                            # createForm, updateForm, publishForm, archiveForm
│   │   ├── submissions.ts                      # saveSubmission, submitSubmission
│   │   └── prescribers.ts                      # invitePrescriber
│   ├── hooks/
│   │   ├── useFormBuilder.ts
│   │   ├── useFormDraft.ts
│   │   └── useExtractionPoller.ts
│   ├── lib/
│   │   ├── supabase/
│   │   │   ├── client.ts                       # Browser client (singleton)
│   │   │   ├── server.ts                       # Server + Admin client factory
│   │   │   └── middleware.ts                   # Session refresh helper
│   │   ├── pioneerrx/
│   │   │   └── field-map.ts                    # Enum of PioneerRx field keys (expand with API docs)
│   │   ├── validations/
│   │   │   ├── form-schema.ts                  # Zod: FormSchema
│   │   │   └── submission.ts                   # Zod: dynamic submission schema builder
│   │   └── utils.ts                            # cn(), formatDate()
│   ├── types/
│   │   ├── database.ts                         # supabase gen types output
│   │   ├── form-schema.ts                      # FormField, FormSchema TypeScript types
│   │   └── pioneerrx.ts                        # PioneerRx payload types
│   └── middleware.ts
├── supabase/
│   ├── config.toml
│   ├── seed.sql
│   ├── migrations/
│   │   ├── 00001_initial_schema.sql
│   │   ├── 00002_rls_policies.sql
│   │   └── 00003_storage_buckets.sql
│   └── functions/
│       ├── extract-pdf-fields/index.ts
│       ├── submit-to-pioneerrx/index.ts
│       └── _shared/
│           ├── cors.ts
│           └── supabase-admin.ts
├── .env.local
├── .env.example
├── components.json                             # shadcn config
├── next.config.ts
├── tailwind.config.ts
├── tsconfig.json
└── package.json
```

---

## Dependencies

### Production
```
next@^15, react@^19, react-dom@^19
@supabase/supabase-js@^2, @supabase/ssr@^0.5
react-hook-form@^7, @hookform/resolvers@^3, zod@^3
@dnd-kit/core@^6, @dnd-kit/sortable@^8, @dnd-kit/utilities@^3
react-dropzone@^14
date-fns@^4
lucide-react
clsx, tailwind-merge, class-variance-authority
@radix-ui/* (checkbox, dialog, dropdown-menu, label, popover, select, separator, slot, tabs, toast, tooltip)
```

### Dev
```
typescript@^5, @types/node, @types/react, @types/react-dom
tailwindcss@^3, postcss, autoprefixer
eslint, eslint-config-next
supabase (CLI)
```

### Edge Functions (Deno, not in package.json)
```
@anthropic-ai/sdk   (extract-pdf-fields only)
```

---

## Environment Variables

```bash
# Supabase
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJ...
SUPABASE_SERVICE_ROLE_KEY=eyJ...          # server + edge only, never exposed to browser

# Anthropic (edge function only)
ANTHROPIC_API_KEY=sk-ant-...

# PioneerRx (edge function only — stub until credentials available)
PIONEERRX_API_URL=https://api.pioneerrx.com/v1
PIONEERRX_API_KEY=
PIONEERRX_LOCATION_ID=
```

---

## Implementation Order

1. `npx create-next-app` + install deps + configure shadcn + Tailwind
2. Supabase migrations: schema → RLS → storage buckets
3. Auth: login page, callback route, middleware, Supabase client helpers
4. Owner: form list page, form builder (manual), publish flow
5. Prescriber: browse forms, form renderer, draft auto-save + submit
6. PDF upload wizard + `extract-pdf-fields` edge function (Claude integration)
7. `submit-to-pioneerrx` edge function (stubbed adapter — swap in real API later)
8. Prescriber invite flow (owner sends email invite via Supabase Admin API)
9. Submission views (owner: all submissions, prescriber: own history)
10. Polish: loading skeletons, empty states, error boundaries, toast notifications
