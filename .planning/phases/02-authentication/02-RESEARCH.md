# Phase 2: Authentication - Research

**Researched:** 2026-03-09
**Domain:** Supabase Auth (invite flow, signUp, session management), Next.js 15 middleware role-based routing, Supabase Edge Functions email notification, Resend API
**Confidence:** HIGH

---

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| AUTH-01 | Owner can sign up and log in with email and password | `supabase.auth.signUp()` with `options.data: { role: 'owner' }` sets metadata; `handle_new_user` trigger creates profile row. `signInWithPassword()` for subsequent logins. |
| AUTH-02 | Owner can invite prescriber by email (magic-link via Supabase) | `supabase.auth.admin.inviteUserByEmail()` sends invite email with token_hash link. Requires service_role admin client in Server Action. |
| AUTH-03 | Prescriber clicks magic-link and lands on registration page where they create email/password and provide pharmacy info | Auth confirm route verifies token via `verifyOtp({ token_hash, type: 'invite' })`, then registration page collects password + pharmacy info. `updateUser({ password })` sets password; profile UPDATE writes pharmacy fields. |
| AUTH-04 | Middleware enforces role-based route access | Extend existing `updateSession()` in middleware to read user profile role, redirect based on route group prefix `(owner)` vs `(prescriber)`. |
| AUTH-05 | User session persists across browser refresh via secure HTTP-only cookie | Already implemented by `@supabase/ssr` cookie pattern in Phase 1. Middleware `getUser()` call refreshes token on every request. |
| AUTH-06 | handle_new_user trigger creates profiles row with correct role on first login | Already exists in `00001_initial_schema.sql`. COALESCE defaults to 'prescriber'. Owner signUp must pass `data: { role: 'owner' }`. |
| AUTH-07 | Email notification with prescriber and pharmacy details sent to company via edge function | Supabase Edge Function calls Resend API with prescriber + pharmacy details. Triggered from registration completion Server Action. |
</phase_requirements>

---

## Summary

Phase 2 builds on the Supabase client helpers and schema from Phase 1 to implement two authentication flows (owner self-signup and prescriber invite), a prescriber registration page, role-based middleware routing, and a company notification email on prescriber registration.

The prescriber invite flow is the most architecturally complex piece. The owner calls `inviteUserByEmail()` via a Server Action using the admin (service_role) client. Supabase sends an invite email containing a `token_hash`. The prescriber clicks the link and lands on an `/auth/confirm` route handler that calls `verifyOtp({ token_hash, type: 'invite' })` to authenticate them. This creates the `auth.users` row (firing the `handle_new_user` trigger which creates the `profiles` row), and then redirects to a registration page. On the registration page, the now-authenticated prescriber sets their password via `updateUser({ password })` and fills in pharmacy info (name, address, phone, NPI) which is saved to their `profiles` row. A Server Action then invokes a Supabase Edge Function to email the company with prescriber and pharmacy details via Resend.

The profiles table needs a new migration adding `pharmacy_name` and `pharmacy_address` columns. The middleware needs extension to check the user's role from their profile and enforce route group access.

**Primary recommendation:** Use `inviteUserByEmail()` (not `generateLink`) for the invite flow since PKCE is not needed (different browser contexts). Use `verifyOtp` with `token_hash` + `type: 'invite'` in the auth confirm route. Use Resend for company notification emails via a dedicated Edge Function.

---

## Standard Stack

### Core (already installed)

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| `@supabase/supabase-js` | 2.97.0 | Auth API (`signUp`, `signInWithPassword`, `verifyOtp`, `updateUser`, `admin.inviteUserByEmail`) | All auth operations go through this SDK |
| `@supabase/ssr` | 0.8.x | Cookie-based session management, `createServerClient` | Already in place from Phase 1 |
| `next` | 15.x | App Router, middleware, Server Actions, Route Handlers | Already in place |
| `zod` | 4.x | Validation schemas for signup form, registration form, invite form | Already installed |
| `react-hook-form` | 7.x | Form state management for login/signup/registration pages | Already installed |
| `@hookform/resolvers` | 5.x | Zod resolver for react-hook-form | Already installed |

### New Dependencies for Phase 2

None required. All auth functionality is provided by `@supabase/supabase-js` and `@supabase/ssr`. The Resend API is called via `fetch()` from the Edge Function (no npm package needed in Deno).

### Email Provider

| Provider | Free Tier | Why Chosen |
|----------|-----------|------------|
| Resend | 3,000 emails/month, 1 domain | Official Supabase partner; simple REST API; works in Deno Edge Functions via `fetch()`; no SDK needed |

---

## Architecture Patterns

### New Files for Phase 2

```
src/
├── app/
│   ├── (auth)/
│   │   ├── login/page.tsx                    # Owner/prescriber login (email+password)
│   │   ├── signup/page.tsx                   # Owner self-signup (email+password+name)
│   │   ├── auth/confirm/route.ts             # Token verification route handler
│   │   └── register/page.tsx                 # Prescriber registration (password + pharmacy info)
│   ├── (owner)/
│   │   ├── layout.tsx                        # Owner layout (role guard at page level optional)
│   │   └── dashboard/page.tsx                # Owner home (placeholder)
│   └── (prescriber)/
│       ├── layout.tsx                        # Prescriber layout
│       └── forms/page.tsx                    # Prescriber home (placeholder)
├── actions/
│   ├── auth.ts                               # signUp, signIn, signOut Server Actions
│   └── prescribers.ts                        # invitePrescriber, completeRegistration Server Actions
├── lib/
│   ├── supabase/
│   │   └── admin.ts                          # Service-role admin client (import 'server-only')
│   └── validations/
│       ├── auth.ts                           # Zod schemas: loginSchema, signupSchema
│       └── registration.ts                   # Zod schema: registrationSchema (password + pharmacy)
├── middleware.ts                              # UPDATED: add role-based route checks
supabase/
├── migrations/
│   └── 00004_pharmacy_columns.sql            # ALTER TABLE profiles ADD pharmacy_name, pharmacy_address
└── functions/
    └── notify-company/index.ts               # Edge Function: send email via Resend API
```

### Pattern 1: Admin Client for Server Actions

**What:** A separate Supabase client using `SUPABASE_SERVICE_ROLE_KEY` for admin operations like `inviteUserByEmail()`.
**When to use:** Only in Server Actions that need admin-level auth operations. Never in client code.

```typescript
// src/lib/supabase/admin.ts
import 'server-only'
import { createClient } from '@supabase/supabase-js'

export function createAdminClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    }
  )
}
```

**Source:** Official Supabase docs pattern for admin operations; Phase 1 research established this for Edge Functions.

### Pattern 2: Owner Signup Flow

**What:** Owner creates account with email, password, and role metadata.
**Flow:**
1. Owner fills signup form (email, password, full_name)
2. Server Action calls `supabase.auth.signUp({ email, password, options: { data: { role: 'owner', full_name } } })`
3. `handle_new_user` trigger fires, creates `profiles` row with `role = 'owner'`
4. If email confirmation is disabled (local dev), user is immediately authenticated
5. Redirect to `/dashboard`

```typescript
// src/actions/auth.ts
'use server'

import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'

export async function signUp(formData: FormData) {
  const supabase = await createClient()

  const email = formData.get('email') as string
  const password = formData.get('password') as string
  const fullName = formData.get('full_name') as string

  const { error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: {
        role: 'owner',
        full_name: fullName,
      },
    },
  })

  if (error) {
    return { error: error.message }
  }

  revalidatePath('/', 'layout')
  redirect('/dashboard')
}
```

### Pattern 3: Prescriber Invite Flow

**What:** Owner sends invite; prescriber receives email with token_hash link; lands on confirm route; redirected to registration page.
**Flow:**
1. Owner enters prescriber email in invite form
2. Server Action calls `adminClient.auth.admin.inviteUserByEmail(email, { data: { role: 'prescriber' }, redirectTo: '{SITE_URL}/auth/confirm' })`
3. Supabase sends invite email with link: `{SUPABASE_URL}/auth/v1/verify?token={token_hash}&type=invite&redirect_to={SITE_URL}/auth/confirm`
4. Prescriber clicks link -> Supabase redirects to `/auth/confirm?token_hash={hash}&type=invite`
5. `/auth/confirm` route handler calls `verifyOtp({ token_hash, type: 'invite' })` which authenticates the user and creates the `auth.users` row
6. `handle_new_user` trigger fires, creating `profiles` row with `role = 'prescriber'`
7. Route handler redirects to `/register`
8. Prescriber (now authenticated) sets password and fills pharmacy info
9. Server Action calls `updateUser({ password })` + updates `profiles` row with pharmacy fields
10. Server Action invokes `notify-company` Edge Function
11. Redirect to `/forms` (prescriber home)

```typescript
// src/actions/prescribers.ts
'use server'

import { createAdminClient } from '@/lib/supabase/admin'

export async function invitePrescriber(formData: FormData) {
  const adminClient = createAdminClient()
  const email = formData.get('email') as string

  const { error } = await adminClient.auth.admin.inviteUserByEmail(email, {
    data: { role: 'prescriber' },
    redirectTo: `${process.env.NEXT_PUBLIC_SITE_URL}/auth/confirm`,
  })

  if (error) {
    return { error: error.message }
  }

  return { success: true }
}
```

### Pattern 4: Auth Confirm Route Handler (token_hash verification)

**What:** Route handler that exchanges the invite token_hash for a session.
**Critical:** Since `inviteUserByEmail` does NOT support PKCE, the invite email uses token_hash flow (not code flow). The confirm route must handle both `token_hash` (for invites) and `code` (for other auth flows like email confirmation).

```typescript
// src/app/(auth)/auth/confirm/route.ts
import { type NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import type { EmailOtpType } from '@supabase/supabase-js'

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url)
  const token_hash = searchParams.get('token_hash')
  const type = searchParams.get('type') as EmailOtpType | null
  const next = searchParams.get('next') ?? '/'

  const supabase = await createClient()

  if (token_hash && type) {
    const { error } = await supabase.auth.verifyOtp({
      token_hash,
      type,
    })

    if (!error) {
      // For invite type, redirect to registration page
      if (type === 'invite') {
        return NextResponse.redirect(new URL('/register', request.url))
      }
      // For other types, redirect to next or role-based home
      return NextResponse.redirect(new URL(next, request.url))
    }
  }

  // Verification failed - redirect to error page
  return NextResponse.redirect(new URL('/auth/auth-code-error', request.url))
}
```

**Source:** Supabase email templates docs show `token_hash` + `type` pattern; `verifyOtp` verified from JS API reference.

### Pattern 5: Prescriber Registration Page

**What:** After invite token verification, prescriber sets password and provides pharmacy info.
**Key insight:** The prescriber is already authenticated (session set by `verifyOtp`), but has no password yet. They need to call `updateUser({ password })` to set one.

```typescript
// src/actions/prescribers.ts (continued)
export async function completeRegistration(formData: FormData) {
  const supabase = await createClient()

  const password = formData.get('password') as string
  const pharmacyName = formData.get('pharmacy_name') as string
  const pharmacyAddress = formData.get('pharmacy_address') as string
  const phone = formData.get('phone') as string
  const npiNumber = formData.get('npi_number') as string
  const fullName = formData.get('full_name') as string

  // Set the user's password
  const { error: passwordError } = await supabase.auth.updateUser({
    password,
    data: { full_name: fullName },
  })

  if (passwordError) {
    return { error: passwordError.message }
  }

  // Get current user to update their profile
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Not authenticated' }

  // Update profile with pharmacy info
  const { error: profileError } = await supabase
    .from('profiles')
    .update({
      full_name: fullName,
      pharmacy_name: pharmacyName,
      pharmacy_address: pharmacyAddress,
      phone,
      npi_number: npiNumber,
    })
    .eq('id', user.id)

  if (profileError) {
    return { error: profileError.message }
  }

  // Notify company via Edge Function
  const { error: notifyError } = await supabase.functions.invoke('notify-company', {
    body: {
      prescriber_name: fullName,
      prescriber_email: user.email,
      pharmacy_name: pharmacyName,
      pharmacy_address: pharmacyAddress,
      phone,
      npi_number: npiNumber,
    },
  })

  // Don't block registration on notification failure - log it
  if (notifyError) {
    console.error('Company notification failed:', notifyError)
  }

  redirect('/forms')
}
```

### Pattern 6: Role-Based Middleware

**What:** Extend existing middleware to check user role and enforce route group access.
**Key insight:** The middleware already calls `getUser()`. After that, query the user's role from profiles (or read from user_metadata as a performance optimization, since the middleware runs on EVERY request).

**Approach A (recommended for simplicity):** Read role from `user_metadata` in middleware. This avoids a DB query per request. The role in metadata is set at signup/invite time and is consistent with the profiles table for authorization purposes. RLS still uses the `profiles` table via `current_user_role()` for actual data access control.

**Approach B (more secure but slower):** Query profiles table in middleware. Adds ~50ms per request. Only needed if user_metadata could be tampered with AND the middleware is the sole access control layer (it is not -- RLS is the real enforcement).

```typescript
// src/lib/supabase/middleware.ts (updated)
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

  const { data: { user } } = await supabase.auth.getUser()

  const { pathname } = request.nextUrl

  // Public routes that don't need auth
  const publicRoutes = ['/login', '/signup', '/auth/confirm', '/auth/auth-code-error']
  const isPublicRoute = publicRoutes.some(route => pathname.startsWith(route))

  if (!user && !isPublicRoute) {
    // Unauthenticated user trying to access protected route
    const url = request.nextUrl.clone()
    url.pathname = '/login'
    return NextResponse.redirect(url)
  }

  if (user && !isPublicRoute) {
    const role = user.user_metadata?.role as string | undefined

    // Owner trying to access prescriber routes
    if (pathname.startsWith('/forms') && role === 'owner') {
      const url = request.nextUrl.clone()
      url.pathname = '/dashboard'
      return NextResponse.redirect(url)
    }

    // Prescriber trying to access owner routes
    if (pathname.startsWith('/dashboard') && role === 'prescriber') {
      const url = request.nextUrl.clone()
      url.pathname = '/forms'
      return NextResponse.redirect(url)
    }
  }

  // Allow the /register route only for authenticated prescribers
  if (pathname === '/register' && user) {
    const role = user.user_metadata?.role as string | undefined
    if (role !== 'prescriber') {
      const url = request.nextUrl.clone()
      url.pathname = '/dashboard'
      return NextResponse.redirect(url)
    }
  }

  return { response, user }
}
```

**Note on route structure:** The actual route group prefixes `(auth)`, `(owner)`, `(prescriber)` are Next.js organizational groups -- they do NOT appear in the URL. The middleware must match on actual URL paths, not group names. Owner routes live under `/dashboard`, `/forms/new`, `/forms/[id]/edit`, `/prescribers`. Prescriber routes live under `/forms`, `/forms/[id]`.

### Pattern 7: Supabase Edge Function for Company Notification

**What:** Deno-based Edge Function that sends an email via Resend API when a prescriber completes registration.

```typescript
// supabase/functions/notify-company/index.ts
const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY')
const COMPANY_EMAIL = Deno.env.get('COMPANY_NOTIFICATION_EMAIL')

Deno.serve(async (req: Request) => {
  try {
    const {
      prescriber_name,
      prescriber_email,
      pharmacy_name,
      pharmacy_address,
      phone,
      npi_number,
    } = await req.json()

    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${RESEND_API_KEY}`,
      },
      body: JSON.stringify({
        from: 'CompoundRx <notifications@yourdomain.com>',
        to: COMPANY_EMAIL,
        subject: `New Prescriber Registration: ${prescriber_name}`,
        html: `
          <h2>New Prescriber Registered</h2>
          <p><strong>Name:</strong> ${prescriber_name}</p>
          <p><strong>Email:</strong> ${prescriber_email}</p>
          <p><strong>Pharmacy:</strong> ${pharmacy_name}</p>
          <p><strong>Address:</strong> ${pharmacy_address}</p>
          <p><strong>Phone:</strong> ${phone}</p>
          <p><strong>NPI Number:</strong> ${npi_number}</p>
          <p><em>Registered at: ${new Date().toISOString()}</em></p>
        `,
      }),
    })

    const data = await res.json()

    if (!res.ok) {
      return new Response(JSON.stringify({ error: data }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      })
    }

    return new Response(JSON.stringify({ success: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })
  } catch (error) {
    return new Response(JSON.stringify({ error: (error as Error).message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    })
  }
})
```

**Source:** Official Supabase Edge Functions email example with Resend (https://supabase.com/docs/guides/functions/examples/send-emails)

### Anti-Patterns to Avoid

- **Using `inviteUserByEmail` from client code:** Requires `service_role` key which must NEVER be exposed to the browser. Always call from a Server Action using the admin client.
- **Using `getSession()` instead of `getUser()` in middleware/server code:** `getSession()` does not revalidate the JWT. Always use `getUser()`.
- **Checking role only in middleware (skipping RLS):** Middleware is a convenience redirect layer. RLS policies using `current_user_role()` are the actual security enforcement. Both layers must exist.
- **Blocking registration on notification failure:** The company email is informational. If Resend is down, registration should still complete. Log the error, don't return it to the user.
- **Using `supabase.auth.admin.*` methods with the anon key client:** Admin methods require the service_role key. They will silently fail or return permission errors with the anon key.

---

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Email invite delivery | Custom email sending for invites | `supabase.auth.admin.inviteUserByEmail()` | Supabase handles token generation, email delivery, link construction, expiry |
| Token verification | Custom token validation logic | `supabase.auth.verifyOtp({ token_hash, type })` | Supabase verifies cryptographic hash, creates session, handles expiry |
| Password hashing | Custom bcrypt/argon2 | `supabase.auth.updateUser({ password })` | Supabase uses bcrypt internally; handles password policy enforcement |
| Session cookie management | Custom JWT cookie handling | `@supabase/ssr` middleware pattern | Handles token rotation, httpOnly, SameSite, Secure, cookie chunking for large JWTs |
| Admin-level auth operations | Custom SQL against auth schema | `createClient(url, SERVICE_ROLE_KEY)` admin client | Service role bypasses RLS safely; admin methods are well-tested |
| Transactional email | Custom SMTP integration | Resend REST API via `fetch()` | Simple REST call, no SDK needed in Deno; 3,000 free emails/month |

**Key insight:** Supabase Auth handles the entire invite-verify-session chain. The only custom work is the registration page UI, the profile update, and the notification email.

---

## Common Pitfalls

### Pitfall 1: inviteUserByEmail Does Not Support PKCE

**What goes wrong:** Developer tries to use the `code` exchange flow (PKCE) for invite links. The invite email does not contain a `code` parameter -- it uses `token_hash`.
**Why it happens:** Other Supabase auth flows (signUp with email confirmation, magic link) use PKCE with code exchange. Invites are different because the inviting browser is not the accepting browser.
**How to avoid:** Use `verifyOtp({ token_hash, type: 'invite' })` in the confirm route, NOT `exchangeCodeForSession()`. The confirm route must handle `token_hash` from query params.
**Warning signs:** Invite links redirect to the app but the user is not authenticated; `exchangeCodeForSession` returns an error.

### Pitfall 2: handle_new_user Trigger and Missing Role Metadata

**What goes wrong:** If `inviteUserByEmail` is called without `data: { role: 'prescriber' }`, the `raw_user_meta_data` has no `role` field. The existing trigger uses COALESCE to default to 'prescriber', so this is safe for prescriber invites. But for owner signUp, forgetting `data: { role: 'owner' }` would create an owner account with a 'prescriber' role in profiles.
**Why it happens:** The COALESCE fallback defaults to 'prescriber'. An owner signUp without explicit role metadata silently gets the wrong role.
**How to avoid:** The signUp Server Action MUST always include `options: { data: { role: 'owner' } }` for owner registration. Validate this in code review.
**Warning signs:** Owner signs up but cannot access owner routes; RLS blocks their form queries.

### Pitfall 3: Middleware Route Matching vs Route Groups

**What goes wrong:** Developer tries to match routes using Next.js route group names like `/(owner)/` in middleware. Route groups are organizational only -- they don't appear in URLs.
**Why it happens:** The file system shows `src/app/(owner)/dashboard/` but the URL is `/dashboard`.
**How to avoid:** Match on actual URL paths in middleware (`/dashboard`, `/forms`, etc.), not on route group names.
**Warning signs:** Middleware redirects never fire; role-based access not enforced.

### Pitfall 4: Prescriber Accessing /register After Already Registered

**What goes wrong:** A prescriber who has already completed registration navigates to `/register` and can overwrite their pharmacy info or set a new password.
**How to avoid:** Check if the prescriber has already set their password / completed registration (e.g., check if `pharmacy_name` is set in their profile). If already complete, redirect to `/forms`.
**Warning signs:** Prescriber can repeatedly visit registration page and change their details.

### Pitfall 5: Edge Function Secrets Not Set

**What goes wrong:** Edge Function runs but `Deno.env.get('RESEND_API_KEY')` returns `undefined`, causing the Resend API call to fail with 401.
**Why it happens:** Edge Function secrets must be set separately from `.env.local`. Locally they go in `supabase/.env.local` or are passed via `supabase functions serve --env-file`. In production, set via Supabase Dashboard > Edge Functions > Secrets.
**How to avoid:** Create `supabase/.env.local` with `RESEND_API_KEY` and `COMPANY_NOTIFICATION_EMAIL`. Document the required secrets.
**Warning signs:** Edge Function returns 500 or 401; check function logs in Supabase Dashboard.

### Pitfall 6: Invite Email Template Not Customized for Token Hash Flow

**What goes wrong:** The default Supabase invite email template uses `{{ .ConfirmationURL }}` which points to Supabase's built-in verification endpoint. For server-side apps, this may not correctly redirect to your app's confirm route.
**Why it happens:** The default template redirects through Supabase's auth server, which then redirects to your `redirectTo` URL. This usually works, but can cause issues with custom domains or if the redirect URL is not in the allowed list.
**How to avoid:** Either (a) ensure the `redirectTo` URL is in Supabase Dashboard > Authentication > URL Configuration > Redirect URLs, or (b) customize the invite email template to use `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=invite` for direct token hash flow.
**Warning signs:** Invite link clicks result in "Invalid redirect URL" error or infinite redirect loops.

---

## Code Examples

### Migration: Add Pharmacy Columns to Profiles

```sql
-- supabase/migrations/00004_pharmacy_columns.sql
-- Add pharmacy info columns for prescriber registration

ALTER TABLE public.profiles
  ADD COLUMN pharmacy_name TEXT,
  ADD COLUMN pharmacy_address TEXT;

-- Optional: add a composite index for searching prescribers with pharmacy info
-- (useful for the owner dashboard prescriber list in Phase 6)
CREATE INDEX idx_profiles_role ON public.profiles(role);
```

### Zod Validation Schemas

```typescript
// src/lib/validations/auth.ts
import { z } from 'zod'

export const loginSchema = z.object({
  email: z.string().email('Please enter a valid email'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
})

export const signupSchema = z.object({
  email: z.string().email('Please enter a valid email'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
  full_name: z.string().min(1, 'Full name is required'),
})

export const inviteSchema = z.object({
  email: z.string().email('Please enter a valid email'),
})

export type LoginInput = z.infer<typeof loginSchema>
export type SignupInput = z.infer<typeof signupSchema>
export type InviteInput = z.infer<typeof inviteSchema>
```

```typescript
// src/lib/validations/registration.ts
import { z } from 'zod'

export const registrationSchema = z.object({
  full_name: z.string().min(1, 'Full name is required'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
  confirm_password: z.string(),
  pharmacy_name: z.string().min(1, 'Pharmacy name is required'),
  pharmacy_address: z.string().min(1, 'Pharmacy address is required'),
  phone: z.string().min(10, 'Please enter a valid phone number'),
  npi_number: z.string().min(10, 'NPI number must be 10 digits').max(10),
}).refine((data) => data.password === data.confirm_password, {
  message: "Passwords don't match",
  path: ['confirm_password'],
})

export type RegistrationInput = z.infer<typeof registrationSchema>
```

### Environment Variables (new for Phase 2)

```bash
# .env.local additions
NEXT_PUBLIC_SITE_URL=http://localhost:3000

# supabase/.env.local (for Edge Functions)
RESEND_API_KEY=re_xxxxxxxxxxxxxxxxxxxxx
COMPANY_NOTIFICATION_EMAIL=admin@compoundrx.com
```

### Supabase Dashboard Configuration Required

1. **Authentication > URL Configuration > Site URL:** Set to `http://localhost:3000` (dev) or production URL
2. **Authentication > URL Configuration > Redirect URLs:** Add `http://localhost:3000/auth/confirm`
3. **Authentication > Email Templates > Invite user:** Optionally customize to use direct token hash URL
4. **Edge Functions > Secrets:** Set `RESEND_API_KEY` and `COMPANY_NOTIFICATION_EMAIL` (production only)

---

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| `generateLink()` + custom email for PKCE-compatible invites | `inviteUserByEmail()` with `verifyOtp` token_hash flow | Current (PKCE not supported for invites by design) | Use the simpler `inviteUserByEmail` since PKCE is intentionally unsupported for cross-browser invite scenarios |
| `exchangeCodeForSession()` for all auth callbacks | `verifyOtp({ token_hash, type })` for invite callbacks | Current | Different auth flows use different verification methods; invites use token_hash, not code |
| `supabase.auth.update()` | `supabase.auth.updateUser()` | Supabase JS v2 | Method renamed; `updateUser` is the current API |
| Custom SMTP for transactional email | Resend REST API | 2023+ | Resend is the officially recommended email provider in Supabase docs |
| `Deno.serve()` (modern) vs `serve()` import (legacy) | `Deno.serve()` built-in | Deno 1.35+ / Supabase Edge Runtime | No import needed; `Deno.serve()` is globally available |

---

## Open Questions

1. **Supabase local dev email delivery for invites**
   - What we know: Local Supabase (via `supabase start`) includes Inbucket for email testing at `http://localhost:54324`. Invite emails sent by `inviteUserByEmail` will appear in Inbucket.
   - What's unclear: Whether the invite link in Inbucket emails correctly resolves to `localhost:3000/auth/confirm` or needs manual URL configuration in `config.toml`.
   - Recommendation: Test the full invite flow locally using Inbucket. If the redirect URL is wrong, update `supabase/config.toml` under `[auth]` to set `site_url = "http://localhost:3000"` and add redirect URLs.

2. **Should the /register route check if registration is already complete?**
   - What we know: A prescriber could bookmark the registration URL and revisit it.
   - What's unclear: Whether re-registration should be blocked or allowed (e.g., to update pharmacy info).
   - Recommendation: Block re-registration if `pharmacy_name` is already set. Redirect to `/forms`. Pharmacy info updates can be a separate profile settings page in a later phase.

3. **Resend domain verification for local development**
   - What we know: Resend requires domain verification for custom "from" addresses. The free tier allows 1 domain. For testing, `onboarding@resend.dev` is available.
   - What's unclear: Whether the company notification needs a verified domain for the MVP.
   - Recommendation: Use `onboarding@resend.dev` as the "from" address during development. Set up a real domain when deploying to production.

---

## Sources

### Primary (HIGH confidence)
- Supabase Docs: `inviteUserByEmail` API reference - confirms no PKCE support, `data` option for metadata, `redirectTo` option: https://supabase.com/docs/reference/javascript/auth-admin-inviteuserbyemail
- Supabase Docs: `signUp` API reference - `options.data` for user metadata, `emailRedirectTo`: https://supabase.com/docs/reference/javascript/auth-signup
- Supabase Docs: Email templates - `{{ .TokenHash }}`, `{{ .ConfirmationURL }}`, invite template, `verifyOtp` with token_hash: https://supabase.com/docs/guides/auth/auth-email-templates
- Supabase Docs: Edge Functions email sending with Resend - complete Deno handler pattern: https://supabase.com/docs/guides/functions/examples/send-emails
- Supabase Docs: Server-Side Auth for Next.js - middleware pattern, `getUser()` requirement: https://supabase.com/docs/guides/auth/server-side/nextjs
- Resend Docs: Supabase Edge Functions integration: https://resend.com/docs/send-with-supabase-edge-functions
- Existing codebase: `00001_initial_schema.sql` (handle_new_user trigger), `00002_rls_policies.sql` (current_user_role), middleware.ts, all Supabase client helpers

### Secondary (MEDIUM confidence)
- GitHub Discussion #20333: Set password after email invite - confirms `verifyOtp` + `updateUser({ password })` flow: https://github.com/orgs/supabase/discussions/20333
- Supabase Docs: PKCE flow - confirms code exchange limitations, 5-min validity: https://supabase.com/docs/guides/auth/sessions/pkce-flow
- catjam.fi: Migrating to PKCE-compatible generateLink - confirms token_hash verification pattern: https://catjam.fi/articles/supabase-generatelink-fix
- Resend Pricing: Free tier 3,000 emails/month: https://resend.com/pricing

### Tertiary (LOW confidence)
- WebSearch: Multiple community sources confirm `user_metadata.role` readable in middleware for role-based redirects (convenience layer, not security enforcement)

---

## Metadata

**Confidence breakdown:**
- Owner signup flow: HIGH - `signUp` API with metadata is well-documented and straightforward
- Prescriber invite flow: HIGH - `inviteUserByEmail` + `verifyOtp` pattern confirmed across multiple official sources
- Registration page (password + pharmacy): HIGH - `updateUser({ password })` flow confirmed in Supabase discussions and docs
- Role-based middleware: HIGH - pattern is standard Next.js middleware with user metadata check; RLS provides real security
- Company notification email: HIGH - Resend + Edge Function pattern is official Supabase example
- Schema migration (pharmacy columns): HIGH - simple ALTER TABLE; existing profiles table already has similar columns

**Research date:** 2026-03-09
**Valid until:** 2026-04-09 (Supabase Auth API stable; @supabase/ssr 0.8.x stable; low churn expected)
