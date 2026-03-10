import { createServerClient, type CookieOptions } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

// Role-based home pages
const ROLE_HOME: Record<string, string> = {
  owner: '/dashboard',
  prescriber: '/forms',
}

// Routes that don't require authentication
const PUBLIC_ROUTES = ['/login', '/signup', '/auth/confirm', '/auth/auth-code-error']

// Routes that authenticated users should be redirected away from
const AUTH_ROUTES = ['/login', '/signup']

function isPublicRoute(pathname: string): boolean {
  return PUBLIC_ROUTES.some((route) => pathname === route || pathname.startsWith(route + '/'))
}

function isAuthRoute(pathname: string): boolean {
  return AUTH_ROUTES.includes(pathname)
}

function isOwnerRoute(pathname: string): boolean {
  return pathname === '/dashboard' || pathname.startsWith('/dashboard/')
}

function isPrescriberRoute(pathname: string): boolean {
  return pathname === '/forms' || pathname.startsWith('/forms/')
}

function getRoleHome(role: string | undefined): string {
  return ROLE_HOME[role ?? ''] ?? '/login'
}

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

  // MUST call getUser() -- NOT getSession() -- to validate the JWT server-side
  const { data: { user } } = await supabase.auth.getUser()

  const { pathname } = request.nextUrl

  // a. If NOT authenticated and NOT on public route -> redirect to /login
  if (!user && !isPublicRoute(pathname)) {
    const url = request.nextUrl.clone()
    url.pathname = '/login'
    return { response: NextResponse.redirect(url), user: null }
  }

  if (user) {
    const role = user.user_metadata?.role as string | undefined

    // b. If authenticated and on auth route (/login, /signup) -> redirect to role home
    if (isAuthRoute(pathname)) {
      const url = request.nextUrl.clone()
      url.pathname = getRoleHome(role)
      return { response: NextResponse.redirect(url), user }
    }

    // c. If authenticated and on /register -> only allow prescribers
    if (pathname === '/register' || pathname.startsWith('/register/')) {
      if (role !== 'prescriber') {
        const url = request.nextUrl.clone()
        url.pathname = getRoleHome(role)
        return { response: NextResponse.redirect(url), user }
      }
    }

    // d. If authenticated owner on prescriber route -> redirect to /dashboard
    if (role === 'owner' && isPrescriberRoute(pathname)) {
      const url = request.nextUrl.clone()
      url.pathname = '/dashboard'
      return { response: NextResponse.redirect(url), user }
    }

    // e. If authenticated prescriber on owner route -> redirect to /forms
    if (role === 'prescriber' && isOwnerRoute(pathname)) {
      const url = request.nextUrl.clone()
      url.pathname = '/forms'
      return { response: NextResponse.redirect(url), user }
    }

    // Handle root path: redirect to role home
    if (pathname === '/') {
      const url = request.nextUrl.clone()
      url.pathname = getRoleHome(role)
      return { response: NextResponse.redirect(url), user }
    }
  }

  // f. Otherwise -> allow through
  return { response, user }
}
