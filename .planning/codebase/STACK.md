# Technology Stack

**Analysis Date:** 2026-02-19

## Languages

**Primary:**
- TypeScript - Full codebase (Next.js app + edge functions)
- SQL - Supabase migrations and stored procedures

**Secondary:**
- HTML/CSS - Generated via Tailwind CSS v3
- SQL (Deno) - Edge functions runtime environment

## Runtime

**Environment:**
- Node.js 18+ (Next.js 15 requirement)
- Deno 2.x (Supabase Edge Functions)

**Package Manager:**
- npm (specified in IMPLEMENTATION_PLAN.md Phase 0.2)
- Lockfile: Not yet present (planning phase)

## Frameworks

**Core:**
- Next.js 15 (App Router) - Full-stack React framework with server components
- React 19 - UI library

**UI:**
- shadcn/ui - Component library built on Radix UI
- Tailwind CSS v3 - Utility-first CSS framework

**Form & Validation:**
- react-hook-form 7 - Form state management and submission
- zod 3 - Runtime schema validation (TypeScript-first)
- @hookform/resolvers 3 - Integration layer between react-hook-form and zod

**Drag & Drop:**
- @dnd-kit/core 6 - Headless drag-and-drop library
- @dnd-kit/sortable 8 - Sorting preset for @dnd-kit
- @dnd-kit/utilities 3 - Utility helpers for @dnd-kit

**File Upload:**
- react-dropzone 14 - File drop zone component

**Date/Time:**
- date-fns 4 - Date utility library

**Styling Utilities:**
- clsx - Conditional className concatenation
- tailwind-merge - Merge Tailwind classes safely
- class-variance-authority - Variant system for components

**Component Library (Radix UI):**
- @radix-ui/react-checkbox - Checkbox primitive
- @radix-ui/react-dialog - Modal/dialog primitive
- @radix-ui/react-dropdown-menu - Dropdown menu primitive
- @radix-ui/react-label - Form label primitive
- @radix-ui/react-popover - Popover primitive
- @radix-ui/react-select - Select dropdown primitive
- @radix-ui/react-separator - Visual separator primitive
- @radix-ui/react-slot - Composition helper
- @radix-ui/react-tabs - Tabbed interface primitive
- @radix-ui/react-toast - Toast notification primitive
- @radix-ui/react-tooltip - Tooltip primitive

**Icons:**
- lucide-react - Icon library

## Key Dependencies

**Critical:**
- @supabase/supabase-js 2.x - Supabase client library (Auth, DB, Storage, Realtime)
- @supabase/ssr 0.5.x - Server-side session management for Next.js

**AI Integration:**
- @anthropic-ai/sdk - Anthropic API client for Claude (edge functions only)

**Infrastructure:**
- supabase (CLI) - Local development and migration management

## Configuration

**Environment:**
- Environment variables in `.env.local` (gitignored) and `.env.example` (safe template)
- Required vars: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `ANTHROPIC_API_KEY`, `PIONEERRX_API_URL`, `PIONEERRX_API_KEY`, `PIONEERRX_LOCATION_ID`

**Build:**
- `next.config.ts` - Next.js configuration
- `tsconfig.json` - TypeScript configuration with path aliases (`@/*`)
- `tailwind.config.ts` - Tailwind CSS configuration
- `components.json` - shadcn/ui configuration
- `supabase/config.toml` - Supabase local development config

**Dev Server:**
- Next.js dev server on `localhost:3000`
- Supabase local stack (Docker-based)

## Platform Requirements

**Development:**
- Node.js 18 or higher
- npm or compatible package manager
- Docker (for local Supabase)
- Git

**Production:**
- Vercel (recommended deployment target per Next.js architecture)
- Supabase Cloud (hosted PostgreSQL, Auth, Storage, Edge Functions)
- Anthropic API key (for Claude PDF extraction)
- PioneerRx Enterprise API credentials (optional, stub until available)

## Deployment Notes

**Frontend:**
- Deployed as Next.js application to Vercel
- Server Components execute on Vercel runtime
- Client Components execute in browser

**Backend:**
- Supabase Edge Functions (TypeScript/Deno runtime) at `supabase/functions/`
- No separate backend server required; all backend logic via Supabase + Edge Functions
- Database: Supabase PostgreSQL (managed)
- Auth: Supabase Auth (managed)
- Storage: Supabase Storage buckets (managed)

---

*Stack analysis: 2026-02-19*
