# Feature Research

**Domain:** Pharmacy form management / prescriber portal (PioneerRx integration)
**Researched:** 2026-02-19
**Confidence:** MEDIUM — competitive products surveyed via web search; PioneerRx API verified via official docs; HIPAA compliance requirements confirmed via official sources. No direct user interviews.

---

## Feature Landscape

### Table Stakes (Users Expect These)

Features users assume exist. Missing these = product feels incomplete or broken.

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| Drag-and-drop form builder | Every form tool does this; prescribers have no tolerance for hard-coded forms | MEDIUM | Needs field palette: text, textarea, select, checkbox, date, number. @dnd-kit already chosen. |
| PDF-to-form extraction | The whole problem is converting existing PDF forms — without this, onboarding is too painful | HIGH | Claude-based extraction is the differentiator here, but the capability itself is expected. Non-trivial prompt engineering needed. |
| Form field validation | Required fields, correct data types, format enforcement (dates, NPI numbers, etc.) | LOW | react-hook-form + Zod already chosen. Standard but non-negotiable. |
| HIPAA-compliant data transit | Pharmacies are covered entities; PHI must be encrypted in transit | MEDIUM | HTTPS/TLS is baseline. BAA with Supabase required. Audit log of _access_ (not submission data) needed even in passthrough architecture. |
| Role-based access (owner vs prescriber) | Owners configure; prescribers fill. Cross-role access is a security failure | MEDIUM | Two roles already defined. Magic-link invites for prescribers are the expected onboarding UX. |
| Prescriber invite flow | Prescribers won't self-register; pharmacy invites them | LOW | Magic-link via Supabase. Standard pattern. |
| Form publish/unpublish | Owners need to control which forms are active; deactivating a form must be instant | LOW | Simple boolean flag. Prescribers should never see unpublished forms. |
| Mobile-responsive form rendering | Prescribers fill forms on whatever device is handy; broken mobile = abandoned form | MEDIUM | shadcn/ui is responsive by default; form layout must be tested on mobile viewport. |
| Submission confirmation to prescriber | Prescriber needs acknowledgment that their submission was received | LOW | A success screen/email is the bare minimum. Without this, prescribers resubmit or call. |
| Form field mapping to PioneerRx fields | The entire integration value requires fields in the form to map to PioneerRx API keys | HIGH | PioneerRx Enterprise API uses JSON with named parameters. Owner maps form field → PioneerRx key at design time. Transforms (uppercase, date_iso) reduce bad data. |

---

### Differentiators (Competitive Advantage)

Features that set this product apart. Not expected, but valued.

| Feature | Value Proposition | Complexity | Notes |
|---------|-------------------|------------|-------|
| Claude PDF extraction with editable schema | Competitors (Datascan, SiCompounding) require manual form entry. Claude extracts fields from arbitrary PDFs — pharmacy can be live in minutes instead of hours | HIGH | The extracted schema must be editable before publish. Claude output is a hypothesis; owner validates. Confidence: HIGH (this is the project's stated differentiation). |
| Zero submission storage (pass-through to PioneerRx) | Most form tools store everything. This design eliminates the breach surface for PHI — a compelling security story for pharmacy compliance officers | HIGH | Technically harder: edge function must complete synchronously or provide reliable async confirmation. Data never touches our DB. Confidence: MEDIUM (architectural decision already made). |
| PioneerRx direct integration (no re-keying) | The entire market pain is manual re-keying. Direct API submission removes the human loop entirely | HIGH | PioneerRx Enterprise API v1.8.3 (July 2025) confirmed. Credentials pending. Must implement with stubs first. Confidence: MEDIUM (API capability confirmed; credential workflow unknown). |
| Field-level transform pipeline | Owner can declare "uppercase this field" or "reformat date to ISO 8601" so PioneerRx receives clean data without prescriber involvement | LOW | Small feature, high leverage. Prevents the "garbage in" problem that plagues manual integrations. |
| Per-pharmacy form library (single-tenant) | Each pharmacy has unique forms. A shared template library would dilute this; single-tenant means the pharmacy owns exactly what they configured | LOW | Explicit out-of-scope decision (no multi-tenant). Actually a differentiator in disguise: simpler data model, easier compliance audit. |

---

### Anti-Features (Commonly Requested, Often Problematic)

Features that seem good but create problems given this project's constraints.

| Feature | Why Requested | Why Problematic | Alternative |
|---------|---------------|-----------------|-------------|
| Submission history / inbox | Prescribers and owners will ask "where are my past submissions?" | Directly conflicts with the no-storage security decision. Adding even a summary log creates PHI exposure and compliance burden. The whole value of pass-through is zero breach surface. | PioneerRx is the system of record. Train users to look there. Add a "submission sent successfully" confirmation screen with timestamp only — no data. |
| Draft auto-save | Prescribers will start a form and stop mid-way | Auto-save requires storing partial PHI. Even encrypting it in transit requires a temporary store, which reintroduces the exact risk we're avoiding. | Design forms to be completable in one sitting. Short, focused forms. Progress indicator so prescribers know how far they've come. |
| Submission analytics / dashboards | Pharmacy owners want to see "how many forms submitted this week?" | Aggregate counts are safer than raw data, but any submission-linked data opens the door to re-identification and scope creep. This feature tends to grow toward storing more context. | Defer to v2. If ever built, only store anonymized counts with no patient linkage. |
| Real-time messaging / chat | Prescribers may want to ask questions about a form | Messaging requires persistent storage and creates a communication workflow that's out of scope. PioneerRx handles the clinical communication layer. | Provide a contact email/phone in the form footer. Simple, no feature build required. |
| Multi-pharmacy / multi-tenant | Seems like natural growth | Single-client design for now. Multi-tenancy changes auth model, data isolation, billing, and support complexity. Premature optimization. | Build well for one pharmacy first. Introduce tenancy later if market validates it. |
| Native mobile app | Prescribers might prefer an app | Web-first is the right call. A responsive web app with PWA characteristics covers 95% of the use case without App Store overhead, review cycles, and separate auth flows. | Responsive web + "Add to Home Screen" PWA is sufficient for v1. |
| E-prescribing / NCPDP SCRIPT | Some stakeholders will want "real" e-prescribing | This is a completely different regulatory category (DEA 21 CFR Part 1311, Surescripts certification). Billions of dollars of infrastructure. Not what this product is. | This product handles pharmacy-specific *intake forms* (not controlled substance prescriptions). Position clearly to avoid scope confusion. |
| Signature capture on submission | Forms often include "prescriber signs here" | Electronic signatures for prescriptions invoke DEA EPCS regulations. For non-controlled intake forms, a confirmed authenticated submission is equivalent to assent. | Authentication via magic-link is the legal equivalent. Document this in the BAA/terms. |

---

## Feature Dependencies

```
[PDF Upload]
    └──requires──> [Claude API (PDF extraction)]
                       └──produces──> [Editable Form Schema]
                                          └──requires──> [Form Builder (drag-and-drop)]
                                                             └──enables──> [Field Mapping to PioneerRx]
                                                                               └──requires──> [PioneerRx API credentials]

[Form Publish]
    └──requires──> [Form Builder] (form must exist first)
    └──requires──> [Field Mapping] (unmapped forms cannot submit)

[Prescriber Fill]
    └──requires──> [Form Publish]
    └──requires──> [Prescriber Invite] (authenticated access)
    └──triggers──> [PioneerRx Submission] (edge function call)
                       └──requires──> [Field Mapping]
                       └──requires──> [PioneerRx API credentials] (stub initially)

[Prescriber Invite]
    └──requires──> [Owner Auth] (owner must be logged in)
    └──uses──> [Supabase Magic-Link]

[HIPAA Compliance]
    └──requires──> [Supabase BAA] (must sign before launch)
    └──requires──> [Audit log of access events] (not submission data, but auth/access events)
    └──does NOT require──> [Submission storage] (pass-through eliminates this)
```

### Dependency Notes

- **Field Mapping requires Form Builder to complete first:** Mapping is a post-build step; cannot map fields that don't exist yet. This means form design and mapping are phase-sequential, not parallel.
- **PioneerRx Submission requires PioneerRx credentials:** Build with stubs (log to console / mock success) initially. The stub must have identical interface to real implementation for clean swap-over.
- **Audit log is required even without submission storage:** HIPAA mandates logging of PHI _access_ events (who accessed what, when). This means auth events and form-view events must be logged, but submission payload content must not be. This is a subtle but important distinction.
- **PDF extraction produces a draft schema that owner must validate:** Claude extraction is non-deterministic; owner review is a mandatory step before publish. Do not auto-publish extracted forms.
- **Form publish gate:** A form should not be publishable unless all required fields have PioneerRx key mappings. This prevents submissions that would silently fail at the API layer.

---

## MVP Definition

### Launch With (v1)

Minimum viable product — what's needed to eliminate the manual re-keying workflow.

- [ ] **PDF extraction via Claude** — core onboarding path; owners won't manually re-build what they already have in PDF
- [ ] **Drag-and-drop form builder** — for forms that don't exist as PDFs, or to edit extracted schemas
- [ ] **Field-to-PioneerRx key mapping** — without this, submissions are meaningless
- [ ] **Form publish/unpublish** — gate between building and prescriber access
- [ ] **Prescriber invite via magic-link** — authenticated access with zero friction for prescribers (no password to create)
- [ ] **Form fill UI (prescriber)** — the entire prescriber-facing product
- [ ] **Pass-through submission to PioneerRx** — via edge function; stub initially
- [ ] **Submission confirmation screen** — timestamp + "sent successfully"; no payload stored
- [ ] **HTTPS + Supabase BAA** — baseline HIPAA compliance before any PHI touches the system

### Add After Validation (v1.x)

Features to add once the core submit loop is working and validated with real users.

- [ ] **Form field transforms (uppercase, date_iso, lowercase)** — reduces bad data in PioneerRx; add when real integration is live and data quality issues surface
- [ ] **Email notification to owner on submission** — "prescriber X submitted form Y" with no PHI in the email body; add when pharmacy asks "how do we know when to look in PioneerRx?"
- [ ] **Prescriber list management** — view, revoke, re-invite; add when first pharmacy has more than a few prescribers
- [ ] **Form duplication / template copy** — when a pharmacy needs variants of the same form; low complexity, high convenience
- [ ] **PioneerRx field key auto-complete / validation** — prevent typos in key mapping; requires knowing the PioneerRx field key list

### Future Consideration (v2+)

Features to defer until product-market fit is established.

- [ ] **Aggregate submission counts (no PHI)** — only if pharmacy owners consistently ask "how busy are we?" with no linkage to patient data
- [ ] **Multi-tenant / multi-pharmacy** — only if a second pharmacy client signs; requires auth model rework
- [ ] **PWA / "Add to Home Screen"** — if mobile usage data shows prescribers on phones frequently
- [ ] **Bulk prescriber import via CSV** — only needed at scale; magic-link invites work fine for small lists

---

## Feature Prioritization Matrix

| Feature | User Value | Implementation Cost | Priority |
|---------|------------|---------------------|----------|
| PDF extraction (Claude) | HIGH | HIGH | P1 |
| Drag-and-drop form builder | HIGH | MEDIUM | P1 |
| PioneerRx field mapping | HIGH | MEDIUM | P1 |
| Pass-through submission to PioneerRx | HIGH | HIGH | P1 |
| Prescriber invite (magic-link) | HIGH | LOW | P1 |
| Form publish/unpublish | HIGH | LOW | P1 |
| Submission confirmation screen | HIGH | LOW | P1 |
| HTTPS + Supabase BAA | HIGH | LOW | P1 |
| Form field validation (Zod) | HIGH | LOW | P1 |
| Field-level transforms | MEDIUM | LOW | P2 |
| Email notification to owner | MEDIUM | LOW | P2 |
| Prescriber list management | MEDIUM | LOW | P2 |
| Form duplication | MEDIUM | LOW | P2 |
| PioneerRx key auto-complete | MEDIUM | MEDIUM | P2 |
| Aggregate submission counts | LOW | MEDIUM | P3 |
| Multi-tenant support | LOW | HIGH | P3 |
| PWA / mobile optimization | LOW | MEDIUM | P3 |

**Priority key:**
- P1: Must have for launch
- P2: Should have, add when possible
- P3: Nice to have, future consideration

---

## Competitor Feature Analysis

| Feature | Datascan / SiCompounding (compounding PMS portals) | Generic HIPAA form builders (Jotform, HIPAAtizer, IntakeQ) | Our Approach |
|---------|-----------------------------------------------------|-------------------------------------------------------------|--------------|
| PDF to form extraction | Manual re-entry or limited template matching | PDF upload exists but extraction is field-detection only, not intelligent | Claude-based extraction handles arbitrary layouts; owner reviews and edits |
| Prescriber access model | Full account creation required; friction | Public form links with no auth, or username/password accounts | Magic-link invite: zero friction for prescriber, authenticated for compliance |
| PioneerRx integration | Native (it's the same vendor ecosystem) | None — data stays in the form tool's storage | Direct API pass-through; no third system stores the data |
| Data storage model | Stores everything in their system | Stores submissions in their platform (HIPAA BAA covers it) | No submission storage — pass-through only. Narrows breach surface. |
| Form builder | Built-in but pharmacy-PMS-coupled | General purpose; not pharmacy-specific | Pharmacy-specific field types and PioneerRx key mapping layer |
| Submission history | Full history visible in portal | Full history in form tool dashboard | Intentionally absent — PioneerRx is the record |
| Audit trail | PMS-native logging | Platform audit logs | Auth + access events logged; submission payload not stored |

---

## Sources

- PioneerRx Enterprise API docs (v1.8.3, July 2025): https://support.pioneerrx.com/apidoc/PioneerRxEnterpriseAPI/
- PioneerRx Patient Data Exchange API: https://support.pioneerrx.com/apidoc/PatientDataExchangeAPI/
- PioneerRx pharmacy software feature overview: https://www.pioneerrx.com/pharmacy-software
- SiCompounding physician portal and feature overview: https://www.sicompounding.io/
- SiCompounding case study (Claris, 2024): https://www.claris.com/blog/2024/sicompounding-application-transforms-the-compounding-pharmacy-industry
- Datascan compounding software features: https://datascanpharmacy.com/software-features-for-compounding/
- Lumistry HIPAA form builder: https://lumistry.com/blog/feature-spotlight-form-builder/
- Formsort pharmacy form builder: https://formsort.com/healthcare/pharmacies/
- HIPAAtizer HIPAA form builder comparison (2025): https://www.hipaatizer.com/blog/5-best-hipaa-compliant-form-builders-in-2025/
- Top 5 HIPAA-compliant form builders (Tellescope, 2025): https://tellescope.com/blog/top-hipaa-compliant-form-builders
- Kepler Team HIPAA intake form tools analysis: https://www.kepler.team/articles/hipaa-intake-form-tools-healthcare-startups
- HIPAA compliance for pharmacies (2026 update): https://www.hipaajournal.com/hipaa-compliance-for-pharmacies/
- HIPAA audit trail requirements: https://emitrr.com/blog/hipaa-audit-trail/
- Compounding Box (defunct — domain parked): https://www.compoundingbox.com/
- GetApp compounding pharmacy software list: https://www.getapp.com/healthcare-pharmaceuticals-software/pharmacy/f/compounding/
- Gartner Peer Insights pharmacy management software: https://www.gartner.com/reviews/market/pharmacy-management-software

---
*Feature research for: Pharmacy form management / PioneerRx prescriber portal*
*Researched: 2026-02-19*
