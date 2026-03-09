# External Integrations

**Analysis Date:** 2026-02-19

## APIs & External Services

**Authentication & Identity:**
- Supabase Auth
  - Magic link email sign-in for owners
  - Email + password sign-in for owners
  - Admin API for prescriber invite flow
  - Session management via PKCE code exchange

**PDF Processing & AI:**
- Anthropic Claude API
  - Model: `claude-opus-4-6`
  - Purpose: Extract form fields from uploaded PDFs using document blocks
  - Input: Base64-encoded PDF files
  - Output: JSON FormSchema structure
  - Trigger: `extract-pdf-fields` Supabase Edge Function
  - Auth: `ANTHROPIC_API_KEY` environment variable

**Pharmacy Management Integration:**
- PioneerRx Enterprise API
  - Purpose: Forward submitted form data to pharmacy management system
  - Endpoint: `PIONEERRX_API_URL` (https://api.pioneerrx.com/v1)
  - Auth: `PIONEERRX_API_KEY`, `PIONEERRX_LOCATION_ID`
  - Status: Stub implementation until credentials available
  - Trigger: `submit-to-pioneerrx` Supabase Edge Function
  - Data mapping: Dynamic field-to-PioneerRx-key mapping via `pioneer_mapping` field config

## Data Storage

**Databases:**
- PostgreSQL (Supabase managed)
  - Tables: `auth.users`, `public.profiles`, `public.forms`, `public.pdf_extractions` (no submissions table — form data is not persisted)
  - Connection: Via `@supabase/supabase-js` client
  - Client: Supabase JavaScript SDK (built-in ORM via Row Level Security)
  - Credentials: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (client), `SUPABASE_SERVICE_ROLE_KEY` (server)

**File Storage:**
- Supabase Storage
  - Bucket: `pdf-uploads` (PDF files from owners)
  - Access: Owner-restricted via RLS policies
  - Integration: Upload via `react-dropzone`, stored at `forms.pdf_storage_path`

**Session Storage:**
- HTTP-only cookies (via @supabase/ssr)
  - Managed automatically by middleware
  - Cookie rotation for security
  - No explicit secrets management required

**Caching:**
- None configured in stack (Edge Functions handle real-time operations)

## Authentication & Identity

**Auth Provider:**
- Supabase Auth (managed service)
  - Implementation: Magic-link and email/password flow
  - User metadata: Role embedded in `raw_user_meta_data.role`
  - Session validation: JWT in cookie (refreshed by middleware)
  - Role propagation:
    1. Owner/Prescriber specified via `inviteUserByEmail({ data: { role } })`
    2. Synced to `profiles.role` via `handle_new_user()` trigger on `auth.users` INSERT
    3. JWT contains role for middleware authorization (no DB query needed)
    4. RLS policies validate role via `current_user_role()` SQL function

**Authorization:**
- Row-Level Security (RLS) on all tables
- Role-based middleware in `src/middleware.ts`
- Policies enforced at database layer:
  - Owners: Full access to forms, pdf_extractions, all profiles
  - Prescribers: SELECT active forms; SELECT own profile

## Monitoring & Observability

**Error Tracking:**
- Not configured (planning phase)
- Recommendation: Sentry or similar for production

**Logs:**
- Server: Next.js console logs
- Edge Functions: Supabase Edge Function logs (accessible in Supabase dashboard)
- Database: Supabase query logs
- Client: Browser console (development only)

**Real-time Updates:**
- Supabase Realtime (PostgreSQL LISTEN/NOTIFY)
  - Used by `useExtractionPoller` hook for PDF extraction status updates
  - Channel: `pdf_extractions` table subscriptions
  - Connection: WebSocket via Supabase client

## CI/CD & Deployment

**Hosting:**
- Frontend: Vercel (Next.js native)
- Backend: Supabase (managed serverless functions)
- Database: Supabase Cloud (managed PostgreSQL)

**CI Pipeline:**
- Not configured (planning phase)
- Recommendation: GitHub Actions workflow for:
  - TypeScript type checking
  - ESLint/formatting validation
  - Supabase migration testing
  - Next.js build verification
  - Deploy to Vercel on main branch

**Deployment Process:**
- Next.js app: Push to Vercel (automatic via git integration)
- Supabase migrations: Run `supabase db push` in deployment pipeline
- Edge Functions: Deployed via Supabase CLI or Vercel Supabase integration

## Environment Configuration

**Required env vars:**
- `NEXT_PUBLIC_SUPABASE_URL` - Supabase project URL (public, browser-accessible)
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` - Anon key for browser auth (public, safe)
- `SUPABASE_SERVICE_ROLE_KEY` - Admin key for server operations (secret)
- `ANTHROPIC_API_KEY` - Claude API key (secret, edge function only)
- `PIONEERRX_API_URL` - PioneerRx API endpoint (config)
- `PIONEERRX_API_KEY` - PioneerRx authentication (secret, optional)
- `PIONEERRX_LOCATION_ID` - PioneerRx location identifier (config, optional)

**Secrets location:**
- `.env.local` - Local development (gitignored, never committed)
- Vercel Environment Variables - Production secrets
- Supabase Edge Function secrets - Via Supabase dashboard

## Webhooks & Callbacks

**Incoming:**
- `/auth/callback` - OAuth/PKCE code exchange from Supabase
- POST to `extract-pdf-fields` edge function (HTTP invocation from client)
- POST to `submit-to-pioneerrx` edge function (via Server Action)

**Outgoing:**
- Supabase Auth magic-link email invitations
- Supabase Auth email/password reset emails
- PioneerRx API calls (form submission data)
- Email invitations via Supabase Admin API (`inviteUserByEmail`)

## API Specifications

**Supabase Edge Function: `extract-pdf-fields`**
- HTTP POST endpoint
- Input: `{ extractionId: string, storagePath: string }`
- Output: JSON with status and extracted schema
- Flow:
  1. Set `pdf_extractions.status = 'processing'`
  2. Download PDF from Storage
  3. Base64-encode and send to Claude API (document block)
  4. Parse response as FormSchema JSON
  5. Validate with Zod
  6. Update `pdf_extractions` with result
  7. Update `forms.schema` with extracted fields

**Supabase Edge Function: `submit-to-pioneerrx`**
- Invoked directly by client via `supabase.functions.invoke('submit-to-pioneerrx', { body })`
- Input: `{ formData: Record<string, any>, schema: FormSchema }` (form data + schema with pioneer_mapping)
- Output: `{ success: boolean, error?: string }` — returned directly to client (nothing stored in database)
- Flow:
  1. Receive form data + schema from client
  2. Map fields using `pioneer_mapping` configuration from schema
  3. Apply transforms (uppercase, lowercase, date_iso)
  4. Build payload with dot-notation key expansion
  5. POST to PioneerRx API (stub until credentials available)
  6. Return success/failure response to client

---

*Integration audit: 2026-02-19*
