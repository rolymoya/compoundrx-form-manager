# Compound Form Manager

## What This Is

A web application that replaces the manual process of pharmacy operators re-keying data from emailed PDF prescription forms into PioneerRx. Pharmacy owners upload their PDF forms or build them with a drag-and-drop builder, and prescribers fill them out online. Completed forms are submitted directly to PioneerRx — no form data is stored locally for security reasons.

## Core Value

Prescribers can fill out pharmacy-specific forms online and have the data arrive in PioneerRx without any manual operator intervention.

## Requirements

### Validated

(None yet — ship to validate)

### Active

- [ ] Owner can upload a PDF form and have Claude extract its fields into an editable form schema
- [ ] Owner can manually build forms with a drag-and-drop builder (text, textarea, select, checkbox, checkbox group, date, number fields)
- [ ] Owner can map form fields to PioneerRx field keys with optional transforms (uppercase, lowercase, date_iso)
- [ ] Owner can publish forms, making them available to prescribers
- [ ] Owner can invite prescribers by email (magic-link)
- [ ] Prescribers can browse and fill out active forms
- [ ] Completed form data is sent directly to PioneerRx via edge function (no local storage)
- [ ] Role-based access: owners manage forms/prescribers, prescribers fill forms
- [ ] Authentication via Supabase (email/password for owners, magic-link invites for prescribers)

### Out of Scope

- Storing form submission data locally — security decision to minimize sensitive data exposure
- Submission history / draft auto-save — follows from no-storage decision
- Real-time chat or messaging between owner and prescriber
- Mobile native app — web-first
- Multi-pharmacy / multi-tenant — single pharmacy client for now

## Context

- Client operates a pharmacy using PioneerRx management software
- Current workflow: prescribers email PDF forms → operators manually re-key into PioneerRx
- PioneerRx API credentials not yet available (stub implementation initially)
- Forms contain sensitive patient/prescription data — hence no local storage of submissions
- Stack decided: Next.js 15, Supabase, shadcn/ui, react-hook-form + Zod, @dnd-kit, Claude for PDF extraction

## Constraints

- **Tech stack**: Next.js 15 + Supabase + shadcn/ui — already architected
- **Security**: No form submission data stored in database — pass-through to PioneerRx only
- **Integration**: PioneerRx API credentials pending — must work with stubs initially
- **Roles**: Two roles only (owner, prescriber) — no admin superuser

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| No submission storage | Minimize sensitive data exposure; patient/prescription data should not persist in our system | — Pending |
| Claude for PDF extraction | Handles complex/varied PDF layouts better than traditional OCR | — Pending |
| Supabase for backend | Auth, DB, storage, edge functions, realtime in one platform | — Pending |
| Edge functions for external APIs | Isolate Claude and PioneerRx calls from main app | — Pending |
| Prescriber registration flow | Magic-link → registration page (create password + pharmacy info) instead of passwordless | — Pending |
| Company notification on signup | Email prescriber + pharmacy details to company on registration via edge function | — Pending |

---
*Last updated: 2026-02-19 after initialization*
