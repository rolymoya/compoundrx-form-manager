# Requirements: Compound Form Manager

**Defined:** 2026-02-19
**Core Value:** Prescribers can fill out pharmacy-specific forms online and have the data arrive in PioneerRx without any manual operator intervention.

## v1 Requirements

Requirements for initial release. Each maps to roadmap phases.

### Foundation

- [x] **FOUND-01**: Project bootstrapped with Next.js 15, Supabase, shadcn/ui, TypeScript, and all dependencies
- [x] **FOUND-02**: Supabase schema created with profiles, forms, pdf_extractions tables (no submissions table)
- [x] **FOUND-03**: Row-Level Security policies enforce owner vs prescriber access at database layer
- [x] **FOUND-04**: Storage bucket for PDF uploads with owner-only access policy

### Authentication

- [x] **AUTH-01**: Owner can sign up and log in with email and password
- [x] **AUTH-02**: Owner can invite prescriber by email (magic-link via Supabase)
- [x] **AUTH-03**: Prescriber clicks magic-link and lands on a registration page where they create an email/password login and provide pharmacy info (pharmacy name, address, phone, NPI number)
- [x] **AUTH-04**: Middleware enforces role-based route access (owner routes blocked for prescribers, vice versa)
- [x] **AUTH-05**: User session persists across browser refresh via secure HTTP-only cookie
- [x] **AUTH-06**: handle_new_user trigger creates profiles row with correct role on first login
- [x] **AUTH-07**: On prescriber registration completion, an email notification with prescriber and pharmacy details is sent to the company via edge function

### Form Builder

- [ ] **BLDR-01**: Owner can create a new blank form with title and description
- [ ] **BLDR-02**: Owner can add fields via drag-and-drop from a field palette (text, textarea, select, checkbox, checkbox group, date, number)
- [ ] **BLDR-03**: Owner can reorder fields via drag-and-drop on the form canvas
- [ ] **BLDR-04**: Owner can configure field settings (label, required, placeholder, type-specific options)
- [ ] **BLDR-05**: Owner can map each form field to a PioneerRx RxIntakeAdd parameter name (from known enum: PatientID, WrittenByID, DateWritten, Directions, Quantity, MedicationNDC, NumberOfRefillsAllowed, Icd10CodePrimary, etc.)
- [ ] **BLDR-06**: Owner can set field-level transforms (uppercase, lowercase, date_iso)
- [ ] **BLDR-07**: Owner can publish a form, making it visible to prescribers
- [ ] **BLDR-08**: Owner can unpublish/archive a form
- [ ] **BLDR-09**: Publish gate: form cannot be published unless all required PioneerRx fields (PatientID, RequestedByEmployeeID, ScriptImage) have mapped form fields or default values configured

### PDF Extraction

- [ ] **PDF-01**: Owner can upload a PDF form file (validated: .pdf extension, application/pdf MIME, PDF magic bytes, max 10MB)
- [ ] **PDF-02**: Uploaded PDF is sent to Claude via edge function for field extraction
- [ ] **PDF-03**: Extraction progress shown in real-time via Supabase Realtime subscription
- [ ] **PDF-04**: Extracted fields populate the form builder for owner review and editing
- [ ] **PDF-05**: Owner must review and confirm extracted fields before publishing (no auto-publish)

### Prescriber Form Fill

- [ ] **FILL-01**: Prescriber can browse all active (published) forms as cards
- [ ] **FILL-02**: Prescriber can fill out a form with client-side validation (required fields, type constraints)
- [ ] **FILL-03**: Form data lives in client-side react-hook-form state only (no server persistence)
- [ ] **FILL-04**: Prescriber can submit completed form — data sent to PioneerRx via edge function
- [ ] **FILL-05**: On successful submission, prescriber sees confirmation screen with timestamp (no data stored)
- [ ] **FILL-06**: On submission failure, form data preserved in client state so prescriber can retry without re-entering

### PioneerRx Integration

- [ ] **PRX-01**: Edge function implements PioneerRx Enterprise API auth (SHA512 HMAC, UTF-16-LE encoding, prx-api-key + prx-timestamp + prx-signature headers)
- [ ] **PRX-02**: Edge function calls RxIntakeAdd method with mapped form data as ParameterCollection
- [ ] **PRX-03**: ScriptImage parameter populated by generating a PDF from the filled form data (base64-encoded)
- [ ] **PRX-04**: PatientID resolved via SearchPatient lookup before submission
- [ ] **PRX-05**: WrittenByID optionally resolved via PrescriberSearch lookup if mapped in form
- [ ] **PRX-06**: RequestedByEmployeeID configured per-pharmacy by owner (stored in pharmacy settings)
- [ ] **PRX-07**: Stub mode: when PioneerRx credentials not configured, log submission payload and return mock success
- [ ] **PRX-08**: On success, return rxID from PioneerRx response to prescriber confirmation screen

### Owner Dashboard

- [ ] **DASH-01**: Owner can view list of forms with status (draft/active/archived)
- [ ] **DASH-02**: Owner can view list of invited prescribers
- [ ] **DASH-03**: Owner can configure pharmacy settings (RequestedByEmployeeID, PioneerRx API credentials)

### Infrastructure

- [ ] **INFR-01**: Error boundaries at route group level for graceful error handling
- [ ] **INFR-02**: Loading skeletons for async data fetching
- [ ] **INFR-03**: Mobile-responsive form rendering (prescriber forms must work on phone/tablet)
- [ ] **INFR-04**: server-only import guard on Supabase service role key modules

## v2 Requirements

Deferred to future release. Tracked but not in current roadmap.

### Validation & Autocomplete

- **VAL-01**: Patient search autocomplete during form fill (via SearchPatient API)
- **VAL-02**: Prescriber search autocomplete during form fill (via PrescriberSearch API)
- **VAL-03**: Medication NDC autocomplete/validation

### Audit & Compliance

- **AUDIT-01**: HIPAA access event audit logging (who accessed what form, when)
- **AUDIT-02**: Form change audit trail (who modified form schema, when)
- **AUDIT-03**: Supabase BAA signed before production launch with real PHI

### Enhancements

- **ENH-01**: Email notification to owner on successful submission (no PHI in email body)
- **ENH-02**: Form duplication / template copy
- **ENH-03**: Bulk prescriber import via CSV
- **ENH-04**: Aggregate submission counts dashboard (anonymized, no PHI)

## Out of Scope

| Feature | Reason |
|---------|--------|
| Storing form submission data | Security decision — minimize PHI exposure; PioneerRx is system of record |
| Draft auto-save for prescribers | Requires storing partial PHI; conflicts with no-storage decision |
| Submission history / inbox | Conflicts with no-storage decision; PioneerRx is system of record |
| E-prescribing (NCPDP SCRIPT / EPCS) | Different regulatory category (DEA 21 CFR Part 1311); not what this product does |
| Signature capture | Invokes DEA EPCS regulations; authenticated submission is legal equivalent for intake forms |
| Real-time chat / messaging | Out of scope; PioneerRx handles clinical communication |
| Multi-pharmacy / multi-tenant | Single client for now; defer until market validates |
| Native mobile app | Responsive web sufficient for v1 |

## Traceability

| Requirement | Phase | Status |
|-------------|-------|--------|
| FOUND-01 | Phase 1 | Complete |
| FOUND-02 | Phase 1 | Complete |
| FOUND-03 | Phase 1 | Complete |
| FOUND-04 | Phase 1 | Complete |
| AUTH-01 | Phase 2 | Complete |
| AUTH-02 | Phase 2 | Complete |
| AUTH-03 | Phase 2 | Complete |
| AUTH-04 | Phase 2 | Complete |
| AUTH-05 | Phase 2 | Complete |
| AUTH-06 | Phase 2 | Complete |
| AUTH-07 | Phase 2 | Complete |
| BLDR-01 | Phase 3 | Pending |
| BLDR-02 | Phase 3 | Pending |
| BLDR-03 | Phase 3 | Pending |
| BLDR-04 | Phase 3 | Pending |
| BLDR-05 | Phase 3 | Pending |
| BLDR-06 | Phase 3 | Pending |
| BLDR-07 | Phase 3 | Pending |
| BLDR-08 | Phase 3 | Pending |
| BLDR-09 | Phase 3 | Pending |
| PDF-01 | Phase 4 | Pending |
| PDF-02 | Phase 4 | Pending |
| PDF-03 | Phase 4 | Pending |
| PDF-04 | Phase 4 | Pending |
| PDF-05 | Phase 4 | Pending |
| FILL-01 | Phase 5 | Pending |
| FILL-02 | Phase 5 | Pending |
| FILL-03 | Phase 5 | Pending |
| FILL-04 | Phase 5 | Pending |
| FILL-05 | Phase 5 | Pending |
| FILL-06 | Phase 5 | Pending |
| PRX-07 | Phase 5 | Pending |
| INFR-01 | Phase 5 | Pending |
| INFR-02 | Phase 5 | Pending |
| INFR-03 | Phase 5 | Pending |
| INFR-04 | Phase 5 | Pending |
| PRX-01 | Phase 6 | Pending |
| PRX-02 | Phase 6 | Pending |
| PRX-03 | Phase 6 | Pending |
| PRX-04 | Phase 6 | Pending |
| PRX-05 | Phase 6 | Pending |
| PRX-06 | Phase 6 | Pending |
| PRX-08 | Phase 6 | Pending |
| DASH-01 | Phase 6 | Pending |
| DASH-02 | Phase 6 | Pending |
| DASH-03 | Phase 6 | Pending |

**Coverage:**
- v1 requirements: 46 total
- Mapped to phases: 46
- Unmapped: 0

---
*Requirements defined: 2026-02-19*
*Last updated: 2026-02-19 after roadmap creation*
