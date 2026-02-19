# Coding Conventions

**Analysis Date:** 2026-02-19

## Naming Patterns

**Files:**
- Components: PascalCase with `.tsx` extension (e.g., `FormBuilder.tsx`, `FieldPalette.tsx`)
- Hooks: camelCase with `use` prefix and `.ts` extension (e.g., `useFormBuilder.ts`, `useFormDraft.ts`)
- Types: PascalCase in `.ts` files under `src/types/` (e.g., `form-schema.ts`, `pioneerrx.ts`)
- Utilities/Helpers: camelCase in `.ts` files under `src/lib/` (e.g., `utils.ts`)
- Server Actions: camelCase with `.ts` extension grouped in `src/actions/` (e.g., `forms.ts`, `submissions.ts`)
- Routes: kebab-case directories for dynamic segments using bracket syntax (e.g., `[formId]`, `[id]`)

**Functions:**
- Components: PascalCase function names matching the filename
- Hooks: camelCase starting with `use` prefix
- Utilities: camelCase descriptive names
- Server Actions: camelCase descriptive action names (e.g., `createForm`, `submitSubmission`, `saveDraftSubmission`)
- Event handlers: camelCase starting with `on` or `handle` (e.g., `onDragEnd`, `handleSubmit`)

**Variables:**
- Boolean flags: prefix with `is`, `has`, `can`, `should` (e.g., `isValid`, `hasError`, `isDirty`)
- Arrays/lists: plural nouns (e.g., `fields`, `options`, `submissions`)
- Object dictionaries: descriptive nouns (e.g., `fieldMap`, `config`, `metadata`)
- React state variables: descriptive nouns for state, with setter function named `set{StateName}` (e.g., `selectedFieldId`, `setSelectedFieldId`)

**Types:**
- Interfaces: PascalCase with optional `I` prefix discouraged; prefer bare interface names (e.g., `FormField`, `FormSchema`, `Submission`)
- Type aliases: PascalCase (e.g., `FieldType`, `FormStatus`)
- Enums: PascalCase with UPPERCASE values (e.g., `enum RoleType { OWNER = 'owner', PRESCRIBER = 'prescriber' }`)
- Branded types for database IDs: use `UUID` types from `@types/` with descriptive names (e.g., `FormId`, `UserId`)

## Code Style

**Formatting:**
- Prettier configured via `create-next-app` defaults
- Line length: 100 characters (Next.js default)
- Indentation: 2 spaces
- Semicolons: required (Prettier enforces)
- Quotes: double quotes for JSX/HTML attributes, double quotes for strings (Prettier enforces)
- Trailing commas: ES5-style (Prettier enforces)

**Linting:**
- ESLint via `eslint-config-next` from create-next-app
- No custom rules beyond Next.js recommended rules
- Run via `npm run lint` (command in `package.json` from create-next-app)

## Import Organization

**Order:**
1. React and third-party library imports (`react`, `next/*`)
2. External component libraries (`shadcn/ui`, `@radix-ui/*`, `react-hook-form`, `zod`)
3. Internal utilities and types (`@/lib/`, `@/types/`)
4. Internal components (`@/components/`)
5. CSS and other assets (if applicable)

**Path Aliases:**
- Use `@/*` import alias configured in `tsconfig.json` (via create-next-app `--import-alias "@/*"`)
- All internal imports use `@/` prefix: `import { FormBuilder } from '@/components/forms/builder/FormBuilder'`
- Never use relative imports (e.g., `../../../`) — always use absolute `@/` paths

**Example import block:**
```typescript
import React, { useState, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { useFormBuilder } from '@/hooks/useFormBuilder'
import type { FormField } from '@/types/form-schema'
```

## Error Handling

**Patterns:**
- Try/catch for async operations with explicit error types when possible
- Use `console.error()` for logging errors in development; production error tracking via Supabase Realtime or toast notifications
- Server Actions wrap Supabase calls with try/catch; return `{ error: string }` or `{ data: T }` union type
- Client components render error boundaries for critical failures; use error toast for user-facing messages
- Custom error classes for domain errors (e.g., `class FormValidationError extends Error { }`)

**Example error handling in Server Action:**
```typescript
export async function createForm(formData: FormInput) {
  try {
    const supabase = await createServerClient()
    const { data, error } = await supabase.from('forms').insert([formData])
    if (error) throw error
    return { data }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error'
    return { error: message }
  }
}
```

## Logging

**Framework:** Console methods (`console.log`, `console.error`, `console.warn`)

**Patterns:**
- Log API calls and their results in development (`console.log('Fetching forms...', result)`)
- Log errors always: `console.error('Operation failed:', error)`
- Log Supabase Realtime subscription status in development
- Use structured logging for edge functions (Deno runtime logs to stdout)
- Add timestamps for long-running operations (PDF extraction, PioneerRx submission)
- Never log sensitive data (API keys, auth tokens, personal information)

**Example logging pattern:**
```typescript
async function processExtraction(extractionId: string) {
  console.log('[extract-pdf-fields] Starting extraction:', extractionId)
  try {
    const result = await callClaudeAPI(pdfData)
    console.log('[extract-pdf-fields] Extraction completed:', { fields: result.fields.length })
    return result
  } catch (err) {
    console.error('[extract-pdf-fields] Failed:', err)
    throw err
  }
}
```

## Comments

**When to Comment:**
- Complex business logic (e.g., PioneerRx field mapping transforms)
- Non-obvious algorithmic decisions (e.g., why fields are reordered during drag-and-drop)
- Workarounds for external API quirks or limitations
- Important security considerations (e.g., RLS policy enforcement)
- Do NOT comment obvious code (`const id = generateId() // generate an ID`)

**JSDoc/TSDoc:**
- Use JSDoc for exported functions, especially Server Actions and utility functions
- Include `@param`, `@returns`, `@throws` tags for clarity
- Optional for simple one-liner utilities
- Required for hooks (document what state it manages, what side effects occur)

**Example JSDoc:**
```typescript
/**
 * Submits a filled form to PioneerRx pharmacy management system.
 * Maps submission data to PioneerRx field names using pioneer_mapping from form schema.
 *
 * @param submissionId - UUID of the submission record
 * @returns Promise resolving to { data } or { error: string }
 * @throws Will retry up to 3 times on network errors before failing
 */
export async function submitSubmission(submissionId: string) {
  // implementation
}
```

## Function Design

**Size:** Keep functions under 50 lines when possible; break complex logic into smaller helpers
- Longer OK for: component render methods, hook implementations with multiple effects
- Extract side effects into separate hook or utility

**Parameters:**
- Prefer object parameters over multiple positional args if more than 2 parameters
- Use destructuring in function signature for clarity

**Return Values:**
- Server Actions return `{ data?: T, error?: string }` union (never throw to client)
- Hooks return objects with descriptive keys: `{ isLoading, error, data }`
- Pure utilities return single value or tuple when multiple values needed

**Example function design:**
```typescript
// Good: object parameter, clear return
export function updateField(
  { fieldId, updates }: { fieldId: string, updates: Partial<FormField> }
) {
  // implementation
}

// Avoid: multiple positional args
export function updateField(fieldId: string, label: string, required: boolean) {
  // hard to call correctly
}
```

## Module Design

**Exports:**
- Use named exports (avoid default exports) for easier refactoring and explicit imports
- One component per file (unless very small composites like `Button.tsx` + `ButtonGroup.tsx` in same file is acceptable)
- Index files (`index.ts`) only for barrel exports of directory (e.g., `src/components/ui/index.ts` exports all UI components)

**Barrel Files:**
- Use in `src/components/ui/` to simplify imports: `import { Button, Input, Select } from '@/components/ui'`
- Keep barrel exports organized (one line per export) for easy scanning
- Avoid barrel files in `src/actions/` — import specific actions directly

**Example barrel export:**
```typescript
// src/components/ui/index.ts
export { Button } from './button'
export { Input } from './input'
export { Select } from './select'
```

## TypeScript Conventions

**Type Imports:**
- Always use `import type { TypeName }` for type-only imports
- Keeps bundle size clean (types erased at compile time)

**Example:**
```typescript
import type { FormField, FormSchema } from '@/types/form-schema'
import { validateFormSchema } from '@/lib/validations/form-schema'
```

**Strict Mode:**
- TypeScript strict mode enabled in `tsconfig.json` (default from create-next-app)
- Prefer explicit types over `any`; use `unknown` when type truly unknown, then narrow with type guards

**Zod Validation:**
- Define schemas in `src/lib/validations/` (e.g., `form-schema.ts`, `submission.ts`)
- Name schema variables with `Schema` suffix: `const FormFieldSchema = z.object(...)`
- Infer TypeScript types from schemas using `z.infer<typeof Schema>`

**Example Zod pattern:**
```typescript
// src/lib/validations/form-schema.ts
export const FormFieldSchema = z.object({
  id: z.string().uuid(),
  type: z.enum(['text', 'textarea', 'select', 'checkbox', 'checkbox_group', 'date', 'number']),
  label: z.string().min(1),
  required: z.boolean(),
})

export type FormField = z.infer<typeof FormFieldSchema>
```

## React Patterns

**Server vs Client Components:**
- Use Server Components by default for pages and layouts
- Only opt into `'use client'` when needed (hooks, event handlers, Supabase client subscriptions)
- Place `'use client'` at top of file, before any imports

**Example page (server component):**
```typescript
// app/(owner)/forms/[formId]/page.tsx — no 'use client'
import { getForm } from '@/lib/supabase/forms'

export default async function FormDetailPage({ params }: { params: { formId: string } }) {
  const form = await getForm(params.formId)
  return <FormViewer form={form} />
}
```

**Example component (client component):**
```typescript
// components/forms/builder/FormBuilder.tsx
'use client'

import { useFormBuilder } from '@/hooks/useFormBuilder'

export function FormBuilder({ initialSchema }: Props) {
  const { fields, addField } = useFormBuilder(initialSchema)
  return <div>{/* render form builder UI */}</div>
}
```

**Hooks:**
- Custom hooks start with `use` prefix and live in `src/hooks/`
- Use `useCallback` for event handlers passed to child components
- Use `useEffect` for side effects; clean up subscriptions and timers
- Use `useLayoutEffect` sparingly (only for DOM measurements before browser paint)

**Example custom hook:**
```typescript
export function useFormBuilder(initialSchema: FormSchema) {
  const [fields, setFields] = useState(initialSchema.fields)
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const addField = useCallback((field: FormField) => {
    setFields(prev => [...prev, { ...field, order: prev.length }])
  }, [])

  return { fields, selectedId, setSelectedId, addField }
}
```

## React Hook Form Integration

**Pattern:**
- Use `useForm({ resolver: zodResolver(schema) })` for Zod validation
- Extract form state: `const { register, handleSubmit, formState: { errors, isDirty } } = useForm(...)`
- Pass `{...register('fieldName')}` to input components
- Show validation errors from `errors.fieldName?.message`

**Example form:**
```typescript
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { SubmissionSchema } from '@/lib/validations/submission'

export function SubmissionForm({ formSchema }: Props) {
  const { register, handleSubmit, formState: { errors } } = useForm({
    resolver: zodResolver(buildDynamicSchema(formSchema)),
  })

  return (
    <form onSubmit={handleSubmit(onSubmit)}>
      {/* fields */}
    </form>
  )
}
```

## File Organization Within Directories

**Components directory structure:**
```
src/components/
├── ui/                      # shadcn/ui components + index.ts
├── layout/                  # OwnerSidebar, PrescriberNav, UserMenu
├── forms/
│   ├── builder/            # FormBuilder, FieldPalette, FormCanvas, FieldSettingsPanel, PioneerRxMapper
│   ├── renderer/           # FormRenderer, FieldRenderer, then subdirectory fields/
│   └── upload/             # PdfUploader, ExtractionProgress, FieldReviewEditor
└── submissions/            # SubmissionTable, SubmissionDetail
```

**Actions directory structure:**
```
src/actions/
├── forms.ts               # createForm, updateForm, publishForm, archiveForm
├── submissions.ts         # saveSubmission, submitSubmission
└── prescribers.ts         # invitePrescriber
```

**Hooks directory structure:**
```
src/hooks/
├── useFormBuilder.ts
├── useFormDraft.ts
└── useExtractionPoller.ts
```

**Lib directory structure:**
```
src/lib/
├── supabase/
│   ├── client.ts          # Browser client singleton
│   ├── server.ts          # Server + Admin client factory
│   └── middleware.ts      # Session refresh helper
├── pioneerrx/
│   └── field-map.ts       # PioneerRx field key enumeration
├── validations/
│   ├── form-schema.ts     # Zod schema for FormSchema
│   └── submission.ts      # Zod schema for submission data
└── utils.ts               # cn(), formatDate(), other helpers
```

**Types directory structure:**
```
src/types/
├── database.ts            # Output from `supabase gen types typescript`
├── form-schema.ts         # FormField, FormSchema, FieldType TypeScript types
└── pioneerrx.ts           # PioneerRx API payload types
```

---

*Convention analysis: 2026-02-19*
