# SheCare — Project Documentation

> **Women's Health & Life-Stage Wellness Platform**
> Tagline: *"One App. Every Stage of Her Life."*

| Item | Value |
|---|---|
| Document type | Developer and implementation reference |
| Primary source of truth | `SheCare_Product_Research_and_Technical_Blueprint_Updated.docx` (research cut-off 19 Nov 2026) |
| Secondary source | SheCare Engineering Instructions (tech stack, hosting, phase gates) |
| Scope of this release | **Web only.** Responsive website plus a separately deployed REST API. No native mobile apps. |
| Authentication scope | **Lean.** Email and password with verification, recovery and server-side sessions. MFA and passkeys are deferred (see §6.3). |
| Prepared | 24 Nov 2026 |
| Status | Baseline specification. Update this file when a product decision changes. |

**How to read this document**

- **MUST**, **SHOULD** and **MAY** follow RFC 2119 meaning.
- Requirement IDs (`FR-CYC-03`, `NFR-SEC-02` and so on) can be cited in tickets, commits and tests.
- **[Source]** marks content taken directly from the blueprint.
- **[Decision]** marks a scoping decision made for this release, with the reason.
- **[Proposed]** marks implementation detail that the blueprint does not specify. It is included so the system can be built. Treat it as a default you can change, not as a product requirement.
- **[Gap]** marks a missing detail or ambiguity. These are collected in §25.

---

## Table of Contents

1. [Project Overview and Objectives](#1-project-overview-and-objectives)
2. [Problem Statement and Proposed Solution](#2-problem-statement-and-proposed-solution)
3. [Target Audiences](#3-target-audiences)
4. [Product Principles and Non-Negotiable Rules](#4-product-principles-and-non-negotiable-rules)
5. [Competitive Context and Derived Requirements](#5-competitive-context-and-derived-requirements)
6. [Scope Decisions for This Release](#6-scope-decisions-for-this-release)
7. [User Roles and Permissions](#7-user-roles-and-permissions)
8. [Functional Requirements](#8-functional-requirements)
9. [Non-Functional Requirements](#9-non-functional-requirements)
10. [Core Features and Modules](#10-core-features-and-modules)
11. [Information Architecture and User Workflows](#11-information-architecture-and-user-workflows)
12. [Technical Architecture](#12-technical-architecture)
13. [Frontend Specification](#13-frontend-specification)
14. [Backend Specification](#14-backend-specification)
15. [Database Design and Relationships](#15-database-design-and-relationships)
16. [API Specification](#16-api-specification)
17. [External Integrations](#17-external-integrations)
18. [Security, Privacy and Compliance](#18-security-privacy-and-compliance)
19. [AI and Clinical-Content Governance](#19-ai-and-clinical-content-governance)
20. [Monetization and Free-Tier Rules](#20-monetization-and-free-tier-rules)
21. [Scalability, Performance and Reliability](#21-scalability-performance-and-reliability)
22. [Testing Strategy and Quality Gates](#22-testing-strategy-and-quality-gates)
23. [Development Phases and Implementation Roadmap](#23-development-phases-and-implementation-roadmap)
24. [Success Metrics](#24-success-metrics)
25. [Gaps, Ambiguities and Recommendations](#25-gaps-ambiguities-and-recommendations)
26. [Risks and Mitigations](#26-risks-and-mitigations)
27. [Future Enhancements](#27-future-enhancements)
28. [Brand and Naming](#28-brand-and-naming)
29. [Appendix A — Research References](#appendix-a--research-references)
30. [Appendix B — Glossary](#appendix-b--glossary)

---

## 1. Project Overview and Objectives

### 1.1 Overview [Source]

SheCare is a global, web-first women's health and wellness platform. It helps adults record, understand and organize health information as their life stage changes. Users can:

- keep a personal health timeline
- track cycles and symptoms
- read education relevant to their stage
- prepare for healthcare appointments
- export their own records

It covers menstrual health, irregular cycles and PCOS support, fertility, pregnancy, postpartum, perimenopause and menopause.

The blueprint adapts the earlier "BloomHer" mobile-app concept into a responsive web platform with an independent API backend.

### 1.2 Product Definition [Source]

| Item | Definition |
|---|---|
| Product name | SheCare. This is a working brand; trademark, domain and store availability have not been verified. |
| Category | Women's health, reproductive health tracking and life-stage wellness |
| Tagline | One App. Every Stage of Her Life. |
| Primary platform | Responsive website for desktop, laptop, tablet and mobile browsers |
| Future platform | Optional iOS and Android clients using the same versioned API. **Out of scope for this release** (§6). |
| Initial audience | Adults aged 18 and over. Age-appropriate safeguarding is needed before serving minors. |
| Initial language | English. The architecture is prepared for Urdu, Arabic (RTL), Hindi, Spanish and other locales. |
| Core promise | "Your records stay connected, your data stays under your control, and estimates are explained—not presented as certainty." |

### 1.3 Positioning [Source]

SheCare is *a private, connected women's health record and tracking workspace for people whose health journeys do not fit a single period calendar.*

It does not compete on having the most features. It competes on four things:

1. connecting the right records and workflows
2. explaining uncertainty
3. protecting sensitive data
4. making the user's history useful outside the platform, for example through doctor-ready reports

### 1.4 Objectives

| # | Objective | Measurable signal (see §24) |
|---|---|---|
| O1 | Provide one connected, continuous health history across life stages | Timeline usage; history kept across life-stage switches |
| O2 | Keep confirmed records and estimates strictly separate | Zero predictions persisted as confirmed records |
| O3 | Be privacy-first and user-controlled | Zero health-data ad events; zero unauthorized cross-user access; export and deletion SLA met |
| O4 | Support irregular cycles, PCOS and perimenopause as first-class cases | Usage of PCOS and perimenopause reports; adoption of custom symptoms |
| O5 | Make daily logging take seconds | Taps and time to first log; form abandonment |
| O6 | Produce clinician-ready reports | Report creation and export rate |
| O7 | Keep essentials free | Core tasks completed without upgrade prompts; data still accessible after cancellation |

---

## 2. Problem Statement and Proposed Solution

### 2.1 Problems [Source]

| # | Problem |
|---|---|
| P1 | Women's health records are spread across period apps, fertility tools, notes, spreadsheets, wearables, paper diaries and clinic documents. |
| P2 | Generic cycle predictions do not help with irregular cycles. Users need explanations of uncertainty and missing data. |
| P3 | People with PCOS, people trying to conceive, people recovering postpartum and people in perimenopause need more than a period calendar. |
| P4 | Users want to bring an organized history to appointments instead of reconstructing months of symptoms from memory. |
| P5 | Sensitive reproductive-health data needs clear consent, data minimization, deletion and transparent sharing controls. |
| P6 | Competitors have broken trust through paywalls on formerly free features, predictions written into history, notification spam, unreliability and privacy concerns (§5). |

### 2.2 Proposed Solution

```mermaid
flowchart LR
    subgraph Problems
      P1[Fragmented records]
      P2[Opaque predictions]
      P3[Stage-specific needs unmet]
      P4[Hard to brief clinicians]
      P5[Privacy fears]
      P6[Paywalls and spam]
    end
    subgraph SheCare
      S1[Continuous Health Timeline]
      S2[Confirmed vs Estimated Data Engine]
      S3[PCOS / Perimenopause / Life-stage workspaces]
      S4[Doctor-ready Reports]
      S5[Privacy Control Center]
      S6[Stable free tier and user-controlled notifications]
    end
    P1-->S1
    P2-->S2
    P3-->S3
    P4-->S4
    P5-->S5
    P6-->S6
```

The first release is deliberately **not** the whole life-stage roadmap [Source]. It contains:

1. the foundation: account, consent and privacy
2. cycle and symptom tracking
3. the timeline
4. privacy controls
5. doctor-ready export

Fertility, pregnancy and postpartum follow once the core data model and safety governance are proven.

---

## 3. Target Audiences

### 3.1 Segments [Source]

| Segment | Unmet need or pain point | SheCare opportunity | Priority |
|---|---|---|---|
| PCOS and irregular-cycle users | Variable cycles, many symptoms, confusing fertility signals, fragmented records | Flexible cycle history, symptom clusters, optional BBT and LH observations, appointment-ready timeline, no diagnosis claims | **Very high** |
| Perimenopause users (about 35–55; this is not an eligibility rule) | Changing cycles; sleep, mood and vasomotor symptoms; hard to see patterns or brief several clinicians | Multiple episodes per day, trigger and context notes, medication and treatment timeline, printable trend report | **Very high** |
| Trying-to-conceive users | Need to combine period history, BBT, cervical mucus, LH tests and appointments | One fertility timeline with explicit uncertainty and optional test records | High |
| Postpartum mothers | Recovery and maternal wellbeing get overshadowed by infant tracking | Mother-centred recovery, mood, sleep, feeding and pumping, appointment notes | High |
| People with complex or recurring symptoms | Notes and trackers are disconnected; logging is a daily burden | Custom symptoms, reusable templates, searchable timeline, clinician export | High |
| International and multilingual users | Language and cultural fit, local foods, health literacy | RTL, local foods, units, localized content, culturally sensitive copy | High |
| General cycle trackers | Want an easy calendar and reliable reminders | Fast logging, clear calendar, privacy controls | Medium (crowded market) |

> **Evidence caveat [Source]:** Reddit and the JMIR study are directional signals. They are not population-level market sizing or proof that people will pay.

### 3.2 Key Insight [Source]

A menstrual cycle **must not** be required to use the platform. Users in perimenopause, menopause, pregnancy or with absent periods must be able to track mood and symptoms on their own.

---

## 4. Product Principles and Non-Negotiable Rules

### 4.1 Product Principles [Source]

1. **Record first; estimate separately.** A predicted event never becomes a confirmed health record.
2. **User control by default.** Consent, export, correction and deletion are easy to find.
3. **Useful free essentials.** Access to a user's own history or essential safety information is never paywalled.
4. **Low-friction tracking.** Common daily entries take seconds. Extra detail is optional, not a mandatory long form.
5. **Evidence-led education.** Content shows its source, reviewer, review date and version.
6. **Non-judgmental language.** No shame, fertility pressure, streak guilt, or assumptions about relationships or pregnancy goals.
7. **Accessibility and localization are foundational**, not late add-ons.

### 4.2 Non-Negotiable Rules [Source §22.5 and Engineering Instructions]

Each rule is a release blocker. Each **MUST** have at least one automated test.

| ID | Rule |
|---|---|
| NN-1 | Never sell, rent or use reproductive-health records for targeted advertising. No third-party advertising trackers inside authenticated health areas. |
| NN-2 | Never convert an estimate into a confirmed health event. Only the user confirms, edits or deletes their health records. |
| NN-3 | Never lock users out of their history, corrections, core logging, export, deletion or essential safety information because a subscription ended. |
| NN-4 | Never show an exact-looking prediction when the data does not support it. Explain uncertainty and allow the system to abstain. |
| NN-5 | Never send reminders outside the user's chosen preferences and quiet hours. No guilt, streak pressure or sensitive lock-screen or preview text by default. |
| NN-6 | Never publish medical content or enable health AI without qualified review, source traceability, safety tests and a clear non-diagnostic scope. |
| NN-7 | Never ship a feature without automated tests for authorization, data integrity, timezone handling, error states and recovery where relevant. |
| NN-8 | Never diagnose PCOS or any other condition, never diagnose infertility, prescribe, recommend medication changes, guarantee pregnancy, or claim predictions are certain. |
| NN-9 | Never infer pregnancy, miscarriage, PCOS, a life stage or any condition from logged data. Users self-report and control their profile. |
| NN-10 | Never claim HIPAA compliance without a legal and technical assessment. |
| NN-11 | Never market SheCare as contraception or as a regulated fertility method. |
| NN-12 | User A must never be able to reach User B's records through any API, report, document URL, cache key or admin path. |

---

## 5. Competitive Context and Derived Requirements

This section is condensed from blueprint §§3–5 and §22. It is kept here because every row produces a testable requirement. The full research and citations are in Appendix A.

### 5.1 Benchmark Competitors [Source]

The ranking is a qualitative blend, not an official market-share ranking. Store figures are dated snapshots.

| # | Competitor | Strength to learn | SheCare response |
|---|---|---|---|
| 1 | Flo | Broad life-stage coverage, personalization, polished onboarding (100M+ downloads) | Connected timeline and modular journeys, with private data and explainable predictions |
| 2 | Clue | Science-led identity, configurable tracking, education depth | Custom symptom builder, evidence library, stable free tier |
| 3 | Ovia | Lifecycle coverage from cycle to pregnancy to postpartum | Separate user-controlled journeys; confirmed history never overwritten |
| 4 | Glow | Fertility workflows, community | TTC workspace without upselling; community deferred |
| 5 | Natural Cycles | Temperature-based method, specialized positioning | Optional BBT with method transparency; never contraception |
| 6 | Premom | Ovulation tests, BBT, charts | Free access to history; cache freshness indicators |
| 7 | Leap Fitness Period Tracker | Fast, simple calendar | Quick-add period, one-tap symptoms, accessible mobile-browser layout |
| 8 | Maya | Accessible entry-level tracking, multilingual | Localization core, RTL readiness, reminder control, no ads |
| 9 | Stardust | Memorable visual identity | Calm, distinctive design system; reliability over novelty |
| 10 | Uvi Health | Focused PCOS and preconception support | Structured PCOS workspace and clinician summaries, no diagnosis |

### 5.2 Low-Star Complaint Themes [Source S17]

These are shares of complaint categories within one secondary analysis. They are not population figures.

```mermaid
pie showData
    title Categorized 1–3★ complaints (six period apps, 2026)
    "Privacy / data sharing" : 28
    "Prediction accuracy" : 19
    "Subscriptions / paywalls" : 16
    "Logging UI" : 12
    "Notifications / content" : 10
    "Crashes / sync" : 8
```

### 5.3 Failure Patterns and Required Controls [Source §4.1, §4.2, §22.2]

| Failure pattern (evidence) | Web experience requirement | Backend and data requirement | Release acceptance test |
|---|---|---|---|
| **Privacy and loss of trust** | No ad SDKs or targeting in health areas. Separate opt-in for analytics, research and AI. Public subprocessor list. Plain-language privacy dashboard. | Consent and privacy modules, consent versions, access events, private storage, secrets manager, redacted logs, vendor inventory, retention jobs | User can view, change or withdraw optional consent. Export and delete requests show status. Tests prove health entries never reach analytics or ad payloads, or logs. |
| **Overconfident predictions** | Show a range, confidence and last-calculated time. Explain which cycles were used. Show "not enough data" when history is sparse. | Versioned `PredictionRun` with input snapshot refs, data sufficiency and method version | Prediction can never create or modify a confirmed row. Tests cover irregular cycles, missing entries, timezone boundaries, late corrections and insufficient data. |
| **Predicted days recorded as actual** (Ovia review) | Distinct visual styles: "confirmed by you" vs "estimated by SheCare". Confirmation requires an explicit action. Corrections are easy and reversible. | Separate tables and API resources. No shared persistence path. Audit history. | Integration test: the prediction generator has **zero write access** to confirmed records. |
| **Repeated questions and opaque logic** (Ovia review) | Onboarding answers persist. Prediction settings are visible. | Answers stored in profile and goals. Explanation endpoint. | User-set cycle length is honoured and explained. |
| **Paywalls and formerly free features** (Clue, Glow, Maya, Premom) | Core features stay free. No upgrade modal during logging. Stable published comparison. | Central entitlement service. No entitlement check on owned history or privacy actions. | User can log and review all core records without a subscription. Expiry never blocks export or history. |
| **Logging friction** | One-tap common symptoms, favourites, templates, optional details, multiple episodes per day | Symptom catalog, custom symptoms, batch create, autosave drafts | Only date/time and symptom are required. Edit and backdate work. |
| **Notification spam and streaks** (Reddit S18, S19) | Categories, quiet hours, channels, frequency. Neutral wording. | `NotificationPreference`, dedup keys, timezone-aware quiet hours, per-category caps, delivery audit | User can pause all non-essential notifications. No duplicates on retry. Quiet hours hold across timezone changes. |
| **Blank screens, lag, stale data** (Stardust, Premom) | Resilient loading, empty, retry and stale states. Last-updated time. Manual refresh. | Performance budgets, health checks, user-scoped versioned cache keys, DLQ, Sentry/OTel, restore drills | No silent blank screen on API failure. Stale data is labelled. Alerts fire on thresholds. |
| **Login loss and entitlement errors** (Natural Cycles) | Secure session refresh and clear recovery. Paid users are never asked to pay again. | Session rotation and revocation, idempotent billing webhooks, entitlement ledger, transactional writes | Session recovery creates no duplicate accounts. Payment state is consistent after webhook retries. |
| **No backdating or correction** (Stardust) | Add, edit and correct past dates. Explain that recalculation may follow. | PATCH/DELETE, audit records, timezone-safe local dates, recalculation queue, optimistic concurrency | Backdate works. Audit shows the diff. Estimates recalculate without rewriting confirmed history. |
| **Weak PCOS and perimenopause support** (Reddit S21–S25, JMIR S7) | No default 28-day assumption. Symptom clusters, multiple episodes, trigger context, treatment notes. | `PCOSJournal`, `MenopauseSymptomEpisode`, `TriggerObservation`, `TreatmentRecord`, report jobs | Variable cycles and multiple daily symptoms are supported. Report includes date range, entries and caveats. |
| **Unreviewed health claims or AI** | Each article shows source, reviewer credentials, review date and version. AI is opt-in, cited and refuses diagnosis. | CMS reviewer workflow, retrieval allowlist, prompt versions, AI consent | No unreviewed content can publish. AI safety suite passes. |
| **Data migration lock-in** (Reddit S19) | CSV import (P1) and full export | Import pipeline with preview, mapping and duplicate detection | Round-trip export and re-import with duplicates detected |

---

## 6. Scope Decisions for This Release

### 6.1 Web Only [Decision]

- **In scope:** Next.js responsive website (public site, user portal, admin portal), NestJS API and BullMQ worker.
- **Out of scope:** Native iOS and Android apps, widgets and push notifications to native devices.
- **Kept for the future:** The API stays versioned (`/api/v1`), stateless per request and documented in OpenAPI. A future mobile client can then use the same business logic without duplicating it. Do not build mobile-specific endpoints now.
- **Consequence:** Notification channels for this release are **email and in-product** only [Source §10, notifications module]. Web push is not in the blueprint and is not planned.

### 6.2 Feature Scope by Release

| Release | Contents |
|---|---|
| **MVP (Phases 1–2 of the product roadmap)** | Auth (lean), consent and privacy centre, onboarding, profile, dashboard, cycle calendar, confirmed period entries, symptom, mood and sleep logging, timeline, basic insights, export, reviewed content library, public website |
| **Differentiation (Phase 3)** | Transparent prediction engine, PCOS and irregular-cycle workspace, custom symptoms and templates, perimenopause symptom model, doctor-ready PDF/CSV reports, full privacy centre |
| **Life-stage expansion (Phase 4)** | Fertility, pregnancy (episodes), postpartum, menopause, medications, appointments, treatment timeline |
| **Intelligence and operations (Phase 5)** | Content CMS and reviewer workflow, AI assistant behind a feature flag, notifications, subscriptions, admin workflows |
| **Later (P1/P2)** | Historical CSV import, nutrition with localized foods, exercise, hydration, localization beyond English, clinician share link |

### 6.3 Lean Authentication [Decision]

The user asked to avoid an unnecessarily heavy login system. The blueprint's security baseline stays in place, but the implementation is kept small.

| Capability | This release | Notes |
|---|---|---|
| Register with email and password | ✅ | Argon2id hashing |
| Email verification | ✅ | Required before health-data entry [Proposed] |
| Login and logout | ✅ | |
| Forgot and reset password | ✅ | Single-use, short-lived tokens |
| Server-side session in an HttpOnly Secure cookie, rotated | ✅ | One opaque session token. No separate JWT access/refresh pair (see §14.4). |
| Active sessions list and "log out everywhere" | ✅ | Required by the P0 Privacy Control Center |
| CSRF and origin protection, rate limiting, brute-force defence | ✅ | Non-negotiable |
| Admin RBAC | ✅ | Required for the admin portal and audit |
| MFA (TOTP) and passkeys (WebAuthn) | ⏸ Deferred | The blueprint lists them as optional. Keep the `MFAFactor` table out of the initial migration. Add them in production-readiness or later. |
| Social or OAuth login | ❌ | Not in the blueprint |
| Session Recovery screen | ✅ (simple) | Handles an expired session: re-login and return to the original page without losing an unsaved draft (§13.6) |

**Reuse note.** A Phase 1 audit on 24 Nov 2026 found that this repository contains only the blueprint `.docx`. There are no commits and no existing application code, so there is **no existing SheCare auth to reuse**. Before writing auth, check any other in-house project the team wants to share code with. If none is suitable, use a small, well-tested implementation and avoid a heavyweight auth framework. Record the outcome in `docs/architecture/REUSE_REGISTRY.md`.

---

## 7. User Roles and Permissions

### 7.1 Roles

| Role | Description | Access |
|---|---|---|
| **Visitor** | Anonymous public user | Public website and published educational content |
| **User (Member)** | Registered adult (18+) | Only their own records; their own consent, privacy, export and deletion |
| **Premium User** | Member with an active subscription (Phase 5) | Same as Member plus premium conveniences (§20). Never gains or loses access to their own core data. |
| **Support Agent** (admin role) | Handles support tickets | Ticket data and account metadata. **No default access to health records** [Source §7]. |
| **Content Editor** (admin role) | Drafts articles | CMS draft create and edit. Cannot publish. |
| **Clinical Reviewer** (admin role) | Qualified reviewer | Reviews and approves content; records credentials and review date |
| **Privacy Officer** (admin role) | Processes privacy requests | Reviews export and deletion requests and DSARs. Every access is audited. |
| **Super Admin** | Platform operations | Feature flags, roles, system health, subscription management. Health-record access is still not default. |
| **Clinician / Partner** (future) | External recipient | Only an explicitly authorized report share or one-time secure link. Never default access [Source]. |

> **[Gap]** The blueprint names `AdminRole` and `AdminPermission` but does not define the roles. The roles above come from the admin portal capabilities listed in blueprint §7 (support, CMS, medical reviewer workflow, privacy requests and so on). Product must confirm them.

### 7.2 Permission Matrix [Proposed, based on Source]

| Capability | Visitor | Member | Support | Editor | Reviewer | Privacy Officer | Super Admin |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| Read published content | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| CRUD own health records | – | ✅ | – | – | – | – | – |
| Export or delete own data | – | ✅ | – | – | – | – | – |
| View another user's health records | – | ❌ | ❌ | ❌ | ❌ | Only within an audited, scoped privacy request | ❌ by default |
| Create or edit article drafts | – | – | – | ✅ | ✅ | – | ✅ |
| Approve and publish content | – | – | – | ❌ | ✅ | – | ❌ (separation of duties) |
| Process privacy requests | – | – | – | – | – | ✅ | – |
| Manage feature flags and roles | – | – | – | – | – | – | ✅ |
| View audit log | – | Own security events | – | – | – | ✅ | ✅ |
| Manage support tickets | – | Own tickets | ✅ | – | – | – | ✅ |

Rules: deny by default, least privilege, and every admin access to a user resource writes an `AuditLog` entry [Source §13].

---

## 8. Functional Requirements

Priorities: **P0** = MVP or MVP foundation; **P1** = differentiation and life-stage phases; **P2** = later. They map to blueprint §6.2 and §22.3.

### 8.1 Authentication and Sessions (`AUTH`) — P0

| ID | Requirement |
|---|---|
| FR-AUTH-01 | Users can register with email, password and an age-eligibility confirmation (18+). |
| FR-AUTH-02 | The system sends a verification email with a single-use, expiring token. Users can resend it, with rate limiting. |
| FR-AUTH-03 | Users can log in with email and password. Failures return a generic message that does not reveal whether the account exists. |
| FR-AUTH-04 | Sessions use an HttpOnly, Secure, SameSite cookie. The token rotates periodically and on privilege change. Idle and absolute expiries apply. |
| FR-AUTH-05 | Users can log out. This revokes the current session on the server. |
| FR-AUTH-06 | Forgot password sends a single-use, short-lived reset link. A successful reset revokes all other sessions. |
| FR-AUTH-07 | Users can list active sessions (device or browser, approximate time, last seen), revoke one, or revoke all. |
| FR-AUTH-08 | Login, registration, reset and verification endpoints are rate limited and protected against brute force. |
| FR-AUTH-09 | An expired session redirects to login and then returns the user to the original route. Unsaved form drafts are kept locally. |
| FR-AUTH-10 | Security events (login, failed login, password change, session revoke) are recorded in `AuditLog`. |

### 8.2 Users and Profiles (`PROF`) — P0

| ID | Requirement |
|---|---|
| FR-PROF-01 | A user can view and edit their profile: display name, country, language, timezone, units and locale. |
| FR-PROF-02 | Timezone is stored and used for all local-date logic. Changing timezone must not shift past local health dates. |
| FR-PROF-03 | Preferences cover units (for example °C/°F and kg/lb), theme or appearance, and dashboard module visibility. |
| FR-PROF-04 | A user can change email (with re-verification) and password (with current-password check). |

### 8.3 Onboarding, Goals and Life Stages (`ONB`) — P0

| ID | Requirement |
|---|---|
| FR-ONB-01 | Guided onboarding collects country, language, age eligibility, timezone, health goals, life-stage interests, optional health history, consent preferences and notification preferences. |
| FR-ONB-02 | Every sensitive question is optional and skippable. Skipping never blocks access. |
| FR-ONB-03 | Answers persist. The system does not ask the same question again (Ovia complaint). |
| FR-ONB-04 | Users choose their goals and active modules. The dashboard adapts **only** to these choices. |
| FR-ONB-05 | The system never infers a diagnosis, pregnancy or life stage. |
| FR-ONB-06 | Users can change goals and life stages at any time without losing any existing records. A life-stage change affects dashboard configuration only. |
| FR-ONB-07 | Onboarding can be resumed if abandoned midway [Proposed]. |

### 8.4 Consent and Privacy (`PRIV`) — P0

| ID | Requirement |
|---|---|
| FR-PRIV-01 | Consent is purpose-specific (for example essential processing, analytics, research, AI processing and marketing email) and versioned. Each grant or withdrawal is appended to a ledger. |
| FR-PRIV-02 | Users can view, grant or withdraw optional consents at any time. Withdrawal takes effect immediately for new processing. |
| FR-PRIV-03 | Users can request a full data export (machine-readable plus a human-readable summary). Status is visible: requested, processing, ready, expired. |
| FR-PRIV-04 | Users can request account and data deletion. Status is visible. Completion produces an auditable record. |
| FR-PRIV-05 | A plain-language data map shows what is collected, why, where it is stored, retention and subprocessors. |
| FR-PRIV-06 | Session and device controls are reachable from the Privacy Control Center (see FR-AUTH-07). |
| FR-PRIV-07 | AI processing choices live in the Privacy Control Center (Phase 5). |
| FR-PRIV-08 | Every read of user data by staff is recorded as a `DataAccessEvent` and shown to the user where appropriate [Proposed]. |
| FR-PRIV-09 | Retention jobs enforce documented retention periods (see §25 gap G-07). |

### 8.5 Cycle Tracking and Period Entries (`CYC`) — P0

| ID | Requirement |
|---|---|
| FR-CYC-01 | The calendar view shows confirmed periods, spotting and estimated events. Confirmed and estimated events look visually different and are labelled. |
| FR-CYC-02 | Quick-add a period start and optional end date in a few taps. |
| FR-CYC-03 | Record flow per day (observation) and spotting separately from period days. |
| FR-CYC-04 | Users can create, edit, backdate and delete period entries. Every change writes an audit record and user-visible correction history. |
| FR-CYC-05 | Edits use optimistic concurrency (version check). A conflict produces a clear UI message instead of a silent overwrite. |
| FR-CYC-06 | Cycle history is derived from confirmed entries only, with no fixed 28-day assumption. |
| FR-CYC-07 | Editing confirmed history triggers a prediction recalculation event. It never rewrites other confirmed entries. |
| FR-CYC-08 | A user without cycles (perimenopause, pregnancy, amenorrhoea and so on) can use every non-cycle module. |

### 8.6 Predictions (`PRED`) — P0 basic, P1 full transparency

| ID | Requirement |
|---|---|
| FR-PRED-01 | Predictions are stored as `PredictionRun` plus `CyclePrediction`. They are a separate entity and resource from `PeriodEntry`. |
| FR-PRED-02 | Each run stores: method/algorithm version, calculation timestamp, references to input records, data-sufficiency status and confidence or range metadata. |
| FR-PRED-03 | The UI shows a date **range**, confidence or uncertainty, the last-calculated time, and a link to the explanation. |
| FR-PRED-04 | The explanation lists which confirmed cycles were used and why, and which data was missing. |
| FR-PRED-05 | With insufficient or highly irregular data, the engine **abstains**, returning "not enough data", and may show observed patterns instead. |
| FR-PRED-06 | The same inputs and the same algorithm version always produce the same output (deterministic). |
| FR-PRED-07 | The prediction service has no write path to confirmed records. This is enforced in the domain layer and tested. |
| FR-PRED-08 | Users can trigger a recalculation (`POST /predictions/recalculate`). User-set cycle settings are respected and explained. |
| FR-PRED-09 | Predictions never carry contraceptive or diagnostic wording. |
| FR-PRED-10 | Users can mark "my period started" from an estimate. This **creates a new confirmed entry** through an explicit user action. The prediction itself is not converted. |

> **[Gap]** The blueprint does not specify the prediction algorithm, confidence method or sufficiency thresholds. See G-01.

### 8.7 Symptoms, Mood and Sleep (`SYM`) — P0

| ID | Requirement |
|---|---|
| FR-SYM-01 | A system catalog of common symptoms (`SymptomDefinition`) provides one-tap logging. |
| FR-SYM-02 | Users can create custom symptoms (`UserCustomSymptom`). |
| FR-SYM-03 | Users can mark favourites and create reusable templates (sets of symptoms). Advanced templates may be premium (§20). |
| FR-SYM-04 | Only date/time and symptom are required. Severity, notes and context are optional. |
| FR-SYM-05 | Multiple entries or episodes per day are supported. |
| FR-SYM-06 | A batch-create endpoint lets one submission log several symptoms. |
| FR-SYM-07 | Draft entries autosave. |
| FR-SYM-08 | Mood logs and sleep logs (duration, quality, notes) can be created, read, updated and deleted, with backdating. |
| FR-SYM-09 | `HealthMetric` stores optional measured values, for example blood pressure or heart rate. Users in the research mention tracking these (S22). [Gap: the list of metrics is not specified.] |
| FR-SYM-10 | All edits and deletions are audited. |

### 8.8 Timeline (`TML`) — P0

| ID | Requirement |
|---|---|
| FR-TML-01 | A single chronological view covers periods, symptoms, mood, sleep and, as modules are enabled, fertility, pregnancy, postpartum, medication, appointments and menopause records. |
| FR-TML-02 | Filter by date range and record types. Search text notes. |
| FR-TML-03 | Cursor pagination (`nextCursor`, `hasMore`). |
| FR-TML-04 | Estimated items, if shown, are visually distinct and never listed as history. |
| FR-TML-05 | Timezone and date logic is identical to reports and the calendar. |
| FR-TML-06 | Read-only history stays reachable when other parts of the app degrade (Stardust complaint). |

### 8.9 Insights (`INS`) — P0 basic, P1 advanced

| ID | Requirement |
|---|---|
| FR-INS-01 | Insights explain trends and missing data, showing sample size, date range and caveats. |
| FR-INS-02 | Each insight stores evidence (`InsightEvidence`) that links to the underlying records. |
| FR-INS-03 | Insights never diagnose and never claim causation. |
| FR-INS-04 | Advanced trend analytics, longer-range comparisons and multi-factor insights are premium candidates (§20). |

### 8.10 Reports and Export (`RPT`) — P0 basic, P1 doctor-ready

| ID | Requirement |
|---|---|
| FR-RPT-01 | Users choose a date range and categories, then generate PDF or CSV. |
| FR-RPT-02 | Users preview the report before downloading or sharing it. |
| FR-RPT-03 | Reports contain only the selected records and include data caveats and the date range. |
| FR-RPT-04 | Generation is asynchronous (BullMQ `ReportJob`). Status is visible and the user can download when ready. |
| FR-RPT-05 | Generated files are stored privately and downloaded only through short-lived signed URLs after an ownership check. |
| FR-RPT-06 | Basic export of core history is **always free**. Detailed doctor-ready PDF templates may be premium (§20). |
| FR-RPT-07 | A report is reproducible for the same date range and data. |

### 8.11 Documents (`DOC`) — P1

| ID | Requirement |
|---|---|
| FR-DOC-01 | Upload flow: request a signed upload URL, upload directly to R2, then call complete. |
| FR-DOC-02 | Validate file type and size (allowlist) before issuing a URL and again on complete (magic-byte check). |
| FR-DOC-03 | Malware scan before the document becomes available. Until then the document is in a `pending_scan` state. |
| FR-DOC-04 | Store metadata and the object key in the database, never a public URL. |
| FR-DOC-05 | Downloads use short-lived signed URLs issued after an ownership check. Each download is recorded in `DocumentAccessLog`. |
| FR-DOC-06 | Users can list and delete documents. Deletion removes the object, subject to retention policy. |
| FR-DOC-07 | Structured lab-result capture and automated lab interpretation are **out of scope**. They need clinical governance (§27). |

### 8.12 PCOS and Irregular-Cycle Workspace (`PCOS`) — P1

| ID | Requirement |
|---|---|
| FR-PCOS-01 | Flexible cycle history and cycle-variability view, with no fixed-cycle assumption. |
| FR-PCOS-02 | User-reported condition context (`ConditionRecord`, self-reported). Wording must make clear that this is what the user reports, not a diagnosis. |
| FR-PCOS-03 | Symptom clusters or groups and tags. |
| FR-PCOS-04 | PCOS journal with lifestyle observations and notes. |
| FR-PCOS-05 | Optional BBT, LH and cervical mucus observations, shared with the fertility module. |
| FR-PCOS-06 | Appointment preparation and exportable clinician report. |
| FR-PCOS-07 | Reviewed educational resources. |
| FR-PCOS-08 | No diagnostic output of any kind. |

### 8.13 Fertility and Trying to Conceive (`FERT`) — P1 (later phase)

| ID | Requirement |
|---|---|
| FR-FERT-01 | A fertility profile (TTC journey) is created only by user choice. |
| FR-FERT-02 | Optional logs for BBT (with unit), LH test results, cervical mucus, and intercourse or appointment notes. Each is recorded only when the user chooses. |
| FR-FERT-03 | Each observation is timestamped and editable. Each signal is shown together with its limitations. |
| FR-FERT-04 | Fertility estimates carry explicit uncertainty. Never guarantee conception. Never imply contraception. |
| FR-FERT-05 | Image or file support for test records only if validated [Source: "if validated"]. |
| FR-FERT-06 | Historical fertility data is always free to access. |

### 8.14 Pregnancy (`PREG`) — P1 (later phase)

| ID | Requirement |
|---|---|
| FR-PREG-01 | Each pregnancy is a separate `Pregnancy` episode. A user can have several episodes. |
| FR-PREG-02 | Episode dates, events (`PregnancyEvent`), appointments (`PregnancyAppointment`) and maternal records. |
| FR-PREG-03 | Birth outcome (`BirthRecord`), recorded only by the user. |
| FR-PREG-04 | Ending an episode does not erase its records. The system never infers pregnancy or miscarriage. |
| FR-PREG-05 | Stage-specific content must be clinically reviewed. |
| FR-PREG-06 | Sensitive outcomes are handled with careful, non-judgmental UX copy [Proposed; see G-12]. |

### 8.15 Postpartum (`PP`) — P1 (later phase)

| ID | Requirement |
|---|---|
| FR-PP-01 | Mother-centred recovery journal (`PostpartumJournal`), mood and sleep. |
| FR-PP-02 | Feeding logs and pumping logs. |
| FR-PP-03 | Support content and appointment notes. |
| FR-PP-04 | Optionally linked to a pregnancy episode [Proposed]. |

### 8.16 Perimenopause and Menopause (`MENO`) — P1

| ID | Requirement |
|---|---|
| FR-MENO-01 | Menopause profile (user-set stage, for example perimenopause, menopause or post-menopause [Proposed values]). |
| FR-MENO-02 | Multiple symptom episodes per day (`MenopauseSymptomEpisode`), each with severity and time. |
| FR-MENO-03 | Trigger and context observations (`TriggerObservation`). |
| FR-MENO-04 | Treatment timeline (`TreatmentRecord`). |
| FR-MENO-05 | Sleep, mood and hot-flash tracking. |
| FR-MENO-06 | Printable, reproducible date-range trend report for clinicians. |
| FR-MENO-07 | A menstrual cycle is not required. |

### 8.17 Medications and Appointments (`CARE`) — P1

| ID | Requirement |
|---|---|
| FR-CARE-01 | Medication records (name, dose, schedule, start and end dates, notes) and medication logs (taken or skipped, with time). |
| FR-CARE-02 | Appointments with clinician or clinic reference and notes. |
| FR-CARE-03 | Optional reminders, following notification rules. |
| FR-CARE-04 | Records are organizational only. The system never recommends medication changes. |

### 8.18 Nutrition, Exercise and Hydration (`WELL`) — P2

| ID | Requirement |
|---|---|
| FR-WELL-01 | Nutrition preferences, allergies and nutrition logs. |
| FR-WELL-02 | Food items come from a licensed or verified data source for a manageable initial region. **Do not build a huge food database** at the start. |
| FR-WELL-03 | Exercise plans and exercise logs. Hydration logs. |
| FR-WELL-04 | Nutrition claims require clinical review. |
| FR-WELL-05 | Localized foods and regional units (P2, localization). |

### 8.19 Education and Content (`CONT`) — P0 library, P1 CMS workflow

| ID | Requirement |
|---|---|
| FR-CONT-01 | Public and in-app article library with categories and bookmarks. |
| FR-CONT-02 | Each article shows its sources (title, publisher, URL, publication date), reviewer credentials, review date and content version. |
| FR-CONT-03 | Workflow states: draft → in review → approved → published → scheduled re-review → archived [Proposed state names]. **Nothing unreviewed can publish.** |
| FR-CONT-04 | Content is versioned. Published versions are immutable. |
| FR-CONT-05 | Localization-ready per article and version. |
| FR-CONT-06 | Urgent-symptom pathways are written and approved by clinical reviewers for each target market. Do not invent emergency thresholds. |

### 8.20 AI Assistant (`AI`) — P1, behind a feature flag in Phase 5

The AI assistant is built **only** when the reviewed content library, consent model, evaluation suite and escalation rules exist.

| ID | Requirement |
|---|---|
| FR-AI-01 | Separate opt-in consent (`AIConsent`). Disabled by default. |
| FR-AI-02 | Answers come from reviewed sources (retrieval allowlist) and user-authorized records only. |
| FR-AI-03 | Responses cite the sources used and say clearly when evidence is insufficient. |
| FR-AI-04 | Refuses diagnosis, prescription and false certainty. Directs users to clinicians. |
| FR-AI-05 | Provider abstraction, prompt versioning (`AIPromptVersion`) and safety filters. |
| FR-AI-06 | User data is minimized or redacted. No model training by default where configurable. Conversation retention controls. |
| FR-AI-07 | Users can give feedback on or report a response. |
| FR-AI-08 | Use cases: organizing questions for appointments and summarizing the user's own records. Not clinical advice. |

### 8.21 Notifications (`NOTIF`) — P1 (Phase 5)

| ID | Requirement |
|---|---|
| FR-NOTIF-01 | Channels: email and in-product (web only). |
| FR-NOTIF-02 | Per-category preferences, quiet hours, frequency caps and pause-all for non-essential messages. |
| FR-NOTIF-03 | Default is essential and low-frequency only. Wording is neutral. No streaks. |
| FR-NOTIF-04 | Sensitive defaults: email subject lines and previews contain no health details [Proposed web equivalent of "lock-screen defaults"]. |
| FR-NOTIF-05 | Scheduled jobs use dedup keys. Quiet hours are evaluated in the user's current timezone. Delivery status is audited. |

### 8.22 Subscriptions and Payments (`BILL`) — P1 (Phase 5)

| ID | Requirement |
|---|---|
| FR-BILL-01 | Plans, subscription status, checkout and cancellation, with clear price, renewal cadence and cancellation path. |
| FR-BILL-02 | Payment provider behind an adapter (Stripe or a region-appropriate provider). |
| FR-BILL-03 | Idempotent webhooks (`WebhookEvent`), entitlement ledger and server-side reconciliation. |
| FR-BILL-04 | Entitlement checks never guard owned history, correction, core logging, export, deletion or safety content. |
| FR-BILL-05 | Cancellation and expiry never delete or hide data. |
| FR-BILL-06 | Material plan changes are announced in advance. No retroactive paywalling. |

### 8.23 Historical Data Import (`IMP`) — P1

| ID | Requirement |
|---|---|
| FR-IMP-01 | CSV import first. Guided imports from vendor exports where available. |
| FR-IMP-02 | Preview, column mapping and duplicate detection before commit. |
| FR-IMP-03 | Imported records are marked with their import source and can be undone as a batch [Proposed]. |

### 8.24 Administration and Audit (`ADM`) — P0 foundation, P1 workflows

| ID | Requirement |
|---|---|
| FR-ADM-01 | Admin portal: user support, content CMS, medical reviewer workflow, content versioning, feature flags, subscription management, audit viewer, privacy requests and system health. |
| FR-ADM-02 | Admin RBAC (`AdminUser`, `AdminRole`, `AdminPermission`). |
| FR-ADM-03 | Append-only `AuditLog` for security events, admin actions and sensitive record edits or deletions. |
| FR-ADM-04 | Support tickets (`SupportTicket`) that users can raise from the portal. |
| FR-ADM-05 | Feature flags gate modules (for example AI and life-stage modules) by readiness. |

### 8.25 Public Website (`WEB`) — P0

| ID | Requirement |
|---|---|
| FR-WEB-01 | Pages: Home, About, How SheCare Works, Features, Life Stages, PCOS, Fertility, Pregnancy, Postpartum, Menopause, Privacy & Security, Medical Disclaimer, Pricing, Help Centre, Blog/Resources, Contact. |
| FR-WEB-02 | SEO metadata, semantic HTML, Open Graph, sitemap and robots on all public routes. |
| FR-WEB-03 | Private health routes are `noindex` and `Cache-Control: private, no-store`. |
| FR-WEB-04 | The Pricing page publishes a stable free-versus-premium comparison. |
| FR-WEB-05 | The Contact form is protected against spam and rate limited [Proposed]. |

---

## 9. Non-Functional Requirements

| ID | Category | Requirement |
|---|---|---|
| NFR-SEC-01 | Security | All controls in §18 are implemented and tested. |
| NFR-SEC-02 | Security | Deny-by-default authorization. Ownership is enforced at the service **and** repository boundaries. |
| NFR-PRIV-01 | Privacy | Data minimization: collect only what a feature needs. Sensitive questions are optional. |
| NFR-PRIV-02 | Privacy | No third-party trackers or ad SDKs in authenticated areas. Any analytics in the public area requires consent. |
| NFR-REL-01 | Reliability | No silent failures. Every API failure produces a visible, recoverable UI state. |
| NFR-REL-02 | Reliability | Automated daily database backups. A restore drill must pass before launch. |
| NFR-REL-03 | Reliability | Jobs are idempotent, retried with backoff and moved to a dead-letter queue when exhausted. |
| NFR-PERF-01 | Performance | Common logging takes a few taps or seconds. Performance budgets are defined and enforced in CI (see §21; G-09). |
| NFR-A11Y-01 | Accessibility | WCAG 2.2 AA target [Proposed level], full keyboard navigation, screen-reader support, validated colour contrast. |
| NFR-I18N-01 | Localization | All UI strings are externalized. Logical CSS properties are used for RTL. Locale-aware dates, numbers and units. English at launch. |
| NFR-DATA-01 | Data integrity | UTC instants for timed events. Local date plus user timezone for day-level health events. Transactions for multi-row writes. |
| NFR-DATA-02 | Data integrity | Append-only audit for sensitive edits. User-visible correction history. |
| NFR-OBS-01 | Observability | Pino structured, redacted logs. OpenTelemetry traces. Sentry errors. Metrics and alerting. Health endpoints. |
| NFR-MAINT-01 | Maintainability | Modular monolith, strict TypeScript, shared contracts and validation, one source of truth per reusable capability. |
| NFR-COMP-01 | Compliance | Jurisdiction-specific legal review before collecting real health data (GDPR/UK GDPR, US state consumer-health laws, others). |
| NFR-PORT-01 | Portability | Email, payments, storage and AI sit behind adapters. No hard-coded vendor. |
| NFR-API-01 | API | Versioned `/api/v1`, OpenAPI documented, consistent envelopes, suitable for future non-web clients. |

---

## 10. Core Features and Modules

### 10.1 Differentiating Features [Source §6.2]

| Priority | Feature | How it works | Why it can win |
|---|---|---|---|
| **P0** | Continuous Health Timeline | One chronological view across all record types. History is preserved when the life stage changes. | Solves fragmentation and supports appointment preparation |
| **P0** | Confirmed vs Estimated Data Engine | Separate entities and UI styles. Confidence or range, inputs and calculation date are shown. Never auto-confirms. | Directly addresses trust and data-integrity complaints |
| **P0** | Privacy Control Center | Consent ledger, export, deletion, session and device controls, AI choices, data map | Trust becomes a testable product capability |
| **P0** | Smart Quick Logging | Shortcuts, custom symptoms, templates, bulk and backdated entries, optional notes | Less daily effort, more complete data |
| **P0** | Doctor-ready Reports | PDF/CSV by date range. User reviews before sharing. | Useful in real healthcare conversations |
| P1 | PCOS & Irregular-Cycle Workspace | Variability, symptom groups, BBT/LH/CM, lifestyle context, export | Serves a high-need segment |
| P1 | Perimenopause Workspace | Multiple events per day, triggers, sleep, mood, treatment timeline, report | Needs that period-only products miss |
| P1 | Historical Data Import | CSV first, preview, mapping, dedup | Lowers switching cost |
| P1 | Context-aware Education Assistant | Reviewed sources plus authorized records. Cites sources. Refuses diagnosis. | Useful without pretending to be a clinician |
| P2 | Global Nutrition and Localization | Local foods, units, RTL, translation | Expansion beyond English-speaking markets |

### 10.2 Module Build Specification [Source §22.3]

| Code | Feature | Website implementation | Backend implementation | Phase | Definition of done |
|---|---|---|---|---|---|
| A | Privacy and account control | Privacy centre, consents, sessions, export and delete screens, data-use explanations | Auth/session, consent, privacy request, audit modules; encryption; admin RBAC; no ad SDKs | MVP foundation | Consent changeable; export and deletion traceable; access-control tests pass |
| B | Onboarding and dashboard | Essential questions only, skippable; goals and modules picked by the user; adaptive cards | Profile, UserGoal, UserLifeStage, UserModuleSetting; timezone, locale, preferences | MVP foundation | Nothing inferred; optional answers skippable and changeable |
| C | Cycle calendar and confirmed periods | Calendar separates confirmed from estimated; quick add, edit, backdate, delete | CycleRecord, PeriodEntry, SpottingEntry, FlowObservation; audit; timezone-safe API | Core MVP | Historical corrections work; forecasts cannot mutate confirmed records |
| D | Transparent prediction engine | Range, confidence, inputs, method version, last update, insufficient-data state | PredictionRun, CyclePrediction; versioned algorithm; deterministic fixtures | MVP differentiation | Reproducible output; abstains on low data |
| E | Symptom, mood and sleep logging | Favourites, custom, severity, notes, multiple per day, templates, quick add | SymptomDefinition, UserCustomSymptom, SymptomLog, MoodLog, SleepLog; batch API; autosave | Core MVP | Quick flow; custom and historical edits persist |
| F | PCOS workspace | Flexible history, self-reported context, clusters, lifestyle notes, appointment prep | PCOSJournal, ConditionRecord, tags, timeline filters, report source | Differentiation | No fixed cycle; no diagnosis; export reflects entered data accurately |
| G | Fertility and TTC | Optional BBT, LH, CM, intercourse and appointment notes | FertilityProfile, FertilityLog, BBTLog, LHTest, CervicalMucusLog | Later | No guarantee or contraception claim; timestamped and editable |
| H | Pregnancy and postpartum | Separate episodes, appointments, recovery, mood, sleep, feeding and pumping | Pregnancy, PregnancyEvent, PregnancyAppointment, PostpartumJournal, FeedingLog, PumpingLog | Later | Episodes separate; ending a stage erases nothing |
| I | Perimenopause and menopause | Multiple episodes per day, severity, triggers, sleep, mood, treatment timeline, report | MenopauseProfile, MenopauseSymptomEpisode, TriggerObservation, TreatmentRecord | Differentiation / later | Multiple symptoms and triggers per day; reproducible report |
| J | Timeline, insights, export | Search and filter, PDF/CSV, range and categories, preview | Timeline query service, InsightEvidence, HealthReport, ReportJob, private access | MVP basic; advanced later | Only selected records; private; free |
| K | Education and AI | Reviewed articles, citations, reviewer and date labels; optional AI | ContentReview, MedicalSource, ContentVersion, AIConsent, AIPromptVersion, safety rules | Education MVP; AI later | Only approved content publishes; AI cites or declines |
| L | Notifications and billing | User-configured reminders; transparent plans; simple cancellation | NotificationPreference, quiet hours, delivery audit, Subscription, Entitlement, PaymentTransaction, WebhookEvent | Later | No duplicates; billing reconciles; core stays free |
| M | Reliability and support | Last-updated state, retries, helpful errors, support contact, incident comms | Monitoring, redacted logs, retry and DLQ, backups, restore tests, health endpoints, tickets | Every phase | No silent failures; backups restore; no sensitive logs |

### 10.3 Features Not to Build Initially [Source §6.3]

- Public fertility or social **community**: needs moderation, abuse reporting, misinformation controls and safeguarding first.
- **Automated lab interpretation or diagnosis**: needs clinical governance, validation and regulatory review.
- **Complex AI chatbot**: needs the content library, consent model, evaluation suite and escalation rules first.
- **Microservices**: use a modular monolith.
- **Large food database**: choose licensed data and a manageable initial region first.
- (This release) **Native mobile apps** [Decision §6.1].
- (This release) **MFA and passkeys** [Decision §6.3].

---

## 11. Information Architecture and User Workflows

### 11.1 Site Map [Source §7]

```mermaid
flowchart TB
    root((SheCare Web))
    root --> PUB[Public website]
    root --> AUTH[Auth]
    root --> ONB[Onboarding]
    root --> PORTAL[User portal]
    root --> ADMIN[Admin portal]

    PUB --> p1[Home] & p2[About] & p3[How it works] & p4[Features] & p5[Life Stages]
    PUB --> p6[PCOS] & p7[Fertility] & p8[Pregnancy] & p9[Postpartum] & p10[Menopause]
    PUB --> p11[Privacy & Security] & p12[Medical Disclaimer] & p13[Pricing] & p14[Help Centre] & p15[Blog/Resources] & p16[Contact]

    AUTH --> a1[Register] & a2[Login] & a3[Verify email] & a4[Forgot password] & a5[Reset password] & a6[Session recovery]

    ONB --> o1[Country/Language/Timezone] --> o2[Age eligibility] --> o3[Goals & life-stage interests] --> o4[Optional health history] --> o5[Consent] --> o6[Notifications]

    PORTAL --> d0[Overview dashboard] & d1[Timeline] & d2[Cycle calendar] & d3[Period entries]
    PORTAL --> d4[Symptoms] & d5[Mood] & d6[Sleep]
    PORTAL --> d7[PCOS] & d8[Fertility] & d9[Pregnancy] & d10[Postpartum] & d11[Menopause]
    PORTAL --> d12[Nutrition] & d13[Exercise] & d14[Medications] & d15[Appointments]
    PORTAL --> d16[Insights] & d17[Reports] & d18[Documents] & d19[Education] & d20[Assistant] & d21[Settings] & d22[Privacy Control Center]

    ADMIN --> m1[User support] & m2[Content CMS] & m3[Reviewer workflow] & m4[Feature flags] & m5[Subscriptions] & m6[Audit viewer] & m7[Privacy requests] & m8[System health]
```

### 11.2 Dashboard Principles [Source §7.1]

1. Personalize **only** by the user's chosen goals and modules. Never infer.
2. Show only relevant cards. The timeline is the persistent anchor.
3. Every prediction card is labelled as an estimate and links to its explanation.
4. Clear **loading, empty, offline, stale-data and error** states.
5. Responsive layout: desktop sidebar with a content grid; tablet collapsible navigation; mobile browser compact navigation (for example a bottom bar) with touch-friendly controls. Mobile navigation is designed separately, not shrunk from desktop.

### 11.3 Primary Workflow: First Use to Export

```mermaid
sequenceDiagram
    actor U as User
    participant W as Web (Next.js)
    participant A as API (NestJS)
    participant Q as Worker (BullMQ)
    participant E as Email provider

    U->>W: Register (email, password, 18+)
    W->>A: POST /auth/register
    A->>Q: enqueue verification email
    Q->>E: send
    U->>W: Click verification link
    W->>A: POST /auth/verify-email
    U->>W: Login
    W->>A: POST /auth/login (sets HttpOnly session cookie)
    U->>W: Onboarding (all sensitive steps skippable)
    W->>A: PATCH /me, PUT /me/life-stages, POST /privacy/consents, POST /onboarding/complete
    U->>W: Dashboard → quick-add period
    W->>A: POST /period-entries (Idempotency-Key)
    A->>Q: enqueue prediction recalculation
    U->>W: View timeline / edit entry
    W->>A: GET /timeline, PATCH /period-entries/:id (version)
    U->>W: Export records
    W->>A: POST /reports
    A->>Q: ReportJob
    Q-->>A: report ready (private object)
    W->>A: GET /reports/:id → short-lived signed URL
    U->>W: Logout
    W->>A: POST /auth/logout
```

### 11.4 Workflow: Prediction to Confirmed Record (Never Automatic)

```mermaid
flowchart LR
    PE[(PeriodEntry<br/>confirmed)] -->|read-only inputs| PS[Prediction service]
    PS --> PR[(PredictionRun<br/>method v, inputs, sufficiency)]
    PR --> CP[(CyclePrediction<br/>range + confidence)]
    CP --> UI[Calendar: 'Estimated by SheCare']
    UI -->|user taps 'My period started'| NEW[POST /period-entries]
    NEW --> PE
    PS -. "NO write path" .-x PE
```

### 11.5 Workflow: Life-Stage Change

```mermaid
flowchart LR
    A[User changes life stage<br/>e.g. Cycle → Pregnancy] --> B[PUT /me/life-stages]
    B --> C[UserLifeStage history row appended]
    B --> D[UserModuleSetting updated → dashboard cards change]
    C & D --> E[All historical PeriodEntry / SymptomLog rows untouched]
    A2[Pregnancy ends] --> F[Pregnancy episode closed with end date]
    F --> E
```

### 11.6 Workflow: Document Upload

```mermaid
sequenceDiagram
    actor U as User
    participant W as Web
    participant A as API
    participant R2 as Cloudflare R2 (private)
    participant Q as Worker
    U->>W: Choose file
    W->>A: POST /documents/upload-url {name, type, size} + Idempotency-Key
    A->>A: auth + validate type/size + create Document(status=pending_upload)
    A-->>W: signed PUT URL (short expiry), documentId
    W->>R2: PUT file
    W->>A: POST /documents/complete {documentId}
    A->>Q: enqueue scan job (status=pending_scan)
    Q->>R2: fetch, magic-byte check, malware scan
    Q->>A: status=available | rejected (object deleted)
    U->>W: Download
    W->>A: GET /documents/:id/download-url
    A->>A: ownership check + DocumentAccessLog
    A-->>W: signed GET URL (short expiry)
```

### 11.7 Workflow: Data Export and Deletion

```mermaid
stateDiagram-v2
    [*] --> Requested
    Requested --> Processing: worker picks job
    Processing --> Ready: export file in private storage
    Ready --> Downloaded
    Ready --> Expired: link/file TTL
    Processing --> Failed: retries exhausted → DLQ + alert
    Failed --> Processing: manual/automatic retry

    state Deletion {
      [*] --> DelRequested
      DelRequested --> Confirmed: re-auth / email confirm
      Confirmed --> Purging: worker (DB rows, R2 objects, sessions)
      Purging --> Completed: auditable completion record
    }
```

> **[Gap]** The blueprint does not define the deletion grace period, whether backups are purged, or what proof of completion is kept. See G-07.

---

## 12. Technical Architecture

### 12.1 Technology Stack (Mandatory)

| Layer | Technology | Notes |
|---|---|---|
| Monorepo | pnpm workspaces + Turborepo | Shared types, validation, tokens and API client. Separate deployables. |
| Web frontend | Next.js (App Router), React, TypeScript strict | SSR/SSG for public SEO pages. Client components only where interaction needs them. |
| Styling and UI | Tailwind CSS, accessible primitives, design tokens | |
| Forms and validation | React Hook Form + Zod | Zod schemas shared with the API via `packages/validation` |
| Server state | TanStack Query | Caching, retries, invalidation, pagination |
| Client state | Zustand (limited) | UI preferences and transient state only. Never authoritative health data. |
| Backend | NestJS, Node.js, TypeScript strict | Modular monolith |
| API | REST `/api/v1` + Swagger/OpenAPI | Typed client generated from OpenAPI |
| Database | PostgreSQL + Prisma ORM | Version-controlled migrations |
| Cache and jobs | Redis + BullMQ | Separate worker process |
| Object storage | Cloudflare R2 (S3-compatible, private) | Signed URLs only |
| Email | Transactional provider behind an adapter | [Gap: vendor not chosen] |
| Payments | Stripe or regional provider behind an adapter | Phase 5 |
| Testing | Jest, Supertest, React Testing Library, Playwright | |
| Observability | Pino, OpenTelemetry, Sentry, metrics | Redacted |
| Infrastructure | Docker; Docker Compose for local development and the VPS | |
| CI/CD | GitHub Actions | Lint, typecheck, test, migration check, dependency audit, build |

### 12.2 Hosting and Deployment Topology

| Component | Host |
|---|---|
| Next.js web (public, portal, admin) | **Vercel** |
| NestJS API | **Hostinger private VPS** (Docker) |
| BullMQ worker(s) | **Hostinger VPS** (separate container) |
| PostgreSQL | Hostinger VPS (private network only) |
| Redis | Hostinger VPS (private network only, password plus ACL) |
| Files and documents | **Cloudflare R2** (private bucket) |
| DNS, SSL, WAF and edge protections | **Cloudflare** |

```mermaid
flowchart LR
    B[Browser<br/>desktop / tablet / mobile] -->|HTTPS| CF[Cloudflare<br/>DNS · TLS · WAF]
    CF -->|shecare.app / app.*| V[Vercel<br/>Next.js web]
    CF -->|api.*| RP

    subgraph VPS[Hostinger Private VPS — firewall: 80/443 from Cloudflare only, SSH restricted]
      RP[Reverse proxy<br/>Caddy/Nginx] --> API[NestJS API<br/>/api/v1]
      API --> PG[(PostgreSQL)]
      API --> RD[(Redis)]
      WK[BullMQ Worker] --> RD
      WK --> PG
    end

    V -->|server-side fetch<br/>forwarded cookie| CF
    API -->|signed URLs| R2[(Cloudflare R2<br/>private)]
    WK --> R2
    WK --> EM[Email provider]
    API --> OBS[Sentry / OTel / metrics]
    WK --> OBS
    PG -.->|encrypted nightly backup| BK[(Off-site backup<br/>e.g. separate R2 bucket)]
```

**Architecture notes**

- **Cookie domain.** The web app (Vercel) and the API (VPS) must share a registrable domain, for example `app.shecare.example` and `api.shecare.example`. First-party `SameSite=Lax` cookies then work. Set the cookie on the API host, or on the parent domain with care. Alternatively, proxy `/api/*` through Next.js rewrites so the browser sees a single origin. **[Decision needed, G-03.]**
- **Managed vs self-hosted data.** The blueprint recommends *managed* PostgreSQL and Redis. The engineering instructions place them on the VPS. This release follows the VPS approach, so the team **owns** backups, patching, encryption at rest (encrypted disk or volume), monitoring and restore drills (§21.4).
- PostgreSQL and Redis **must not** be publicly exposed. They bind to the private Docker network or localhost.
- Keep three environments: **development** (Docker Compose locally), **staging** and **production**, each with its own database, Redis, R2 bucket and secrets.

### 12.3 Logical Architecture (Modular Monolith)

```mermaid
flowchart TB
    subgraph API[NestJS API]
      direction TB
      COMMON[common: guards · pipes · filters · interceptors · decorators]
      INFRA[infrastructure: prisma · redis · queue · storage · mail · logger]
      subgraph Modules
        AUTH[auth/sessions] --- USERS[users/profiles] --- ONB[onboarding/life-stages]
        PRIV[consent/privacy] --- AUD[audit/admin/support]
        CYC[cycle-tracking] --> EVT{{domain events}}
        EVT --> PRED[predictions]
        SYM[symptoms/mood/sleep]
        PCOS[pcos] --- FERT[fertility] --- PREG[pregnancy] --- PP[postpartum] --- MENO[menopause]
        CARE[medications/appointments] --- WELL[nutrition/exercise]
        DOCS[health-records/documents]
        TML[timeline/insights/reports]
        CONT[content/review]
        AI[ai-assistant]
        NOTIF[notifications]
        BILL[subscriptions/payments]
      end
    end
    TML -->|read via exported query services| CYC & SYM & PCOS & FERT & PREG & MENO & CARE
```

**Rule.** Modules do not write to each other's tables. They communicate through exported application services or domain events (for example `PeriodEntryChanged` → predictions recalculation job).

### 12.4 Repository Structure [Source §9, adapted for web only]

```
shecare/
├── apps/
│   ├── web/                      # Next.js website + user portal + admin
│   │   ├── app/
│   │   │   ├── (marketing)/      # public SEO routes
│   │   │   ├── (auth)/           # login/register/recovery
│   │   │   ├── (onboarding)/
│   │   │   ├── (dashboard)/      # protected health workspace
│   │   │   └── admin/
│   │   ├── components/
│   │   ├── features/             # feature-based folders (cycle, symptoms, …)
│   │   ├── hooks/
│   │   ├── lib/
│   │   └── tests/
│   ├── api/                      # NestJS REST API
│   │   └── src/
│   │       ├── main.ts
│   │       ├── app.module.ts
│   │       ├── common/           # guards, decorators, pipes, filters
│   │       ├── config/
│   │       ├── infrastructure/   # prisma, redis, queue, storage, mail
│   │       ├── modules/
│   │       └── health/
│   └── worker/                   # BullMQ processors / scheduled jobs
├── packages/
│   ├── contracts/                # shared API types (generated from OpenAPI)
│   ├── validation/               # Zod schemas
│   ├── api-client/               # typed fetch client
│   ├── ui/                       # shared web components
│   ├── design-tokens/
│   └── config/                   # eslint, tsconfig, tailwind presets
├── prisma/
│   ├── schema.prisma
│   ├── migrations/
│   └── seed.ts                   # reference data only (symptom catalog, consent versions) — no fake users in prod
├── infrastructure/
│   ├── docker/                   # Dockerfiles, compose.prod.yml, reverse proxy
│   ├── deployment/
│   └── monitoring/
├── docs/
│   ├── architecture/  ├── api/  ├── security/  ├── clinical-content/  ├── decisions/  └── testing/
├── scripts/
├── .github/workflows/
├── .env.example
├── docker-compose.yml
├── pnpm-workspace.yaml
├── turbo.json
└── README.md
```

> The mobile `apps/` directory is intentionally absent (§6.1).
>
> **As built (25 Nov 2026):** the web app lives in `shecare-frontend/` and the API + worker in `shecare-backend/` (Prisma schema in `shecare-backend/prisma/`). See `docs/architecture/CURRENT_ARCHITECTURE.md`. Implementation progress is tracked in `IMPLEMENTATION_STATUS.md`.

---

## 13. Frontend Specification

### 13.1 Engineering Standards

- Next.js App Router. **Server components by default.** Client components for forms, calendar, charts and quick logging.
- Feature-based folders under `features/<module>/` (components, hooks, queries, schemas).
- One centralized API client (`packages/api-client`) with typed responses generated from OpenAPI. It always sends `credentials: 'include'` plus the CSRF header.
- TanStack Query for all server data. Query keys are scoped per resource. Invalidate on mutation. Use optimistic updates only where rollback is safe.
- React Hook Form + Zod, reusing the schemas from `packages/validation`.
- Consistent error handling: map the API error envelope (`code`, `message`, `details`, `requestId`) to UI messages. Show `requestId` for support.
- Every data view has **loading, empty, error (with retry), stale (with last-updated) and offline** states.
- No hard-coded production data. No fake functionality presented as complete.
- Private routes: `robots: noindex`, `Cache-Control: private, no-store`, and no third-party scripts.

### 13.2 Route Map

| Group | Route | Rendering | Auth |
|---|---|---|---|
| (marketing) | `/`, `/about`, `/how-it-works`, `/features`, `/life-stages`, `/pcos`, `/fertility`, `/pregnancy`, `/postpartum`, `/menopause`, `/privacy-security`, `/medical-disclaimer`, `/pricing`, `/help`, `/resources`, `/resources/[slug]`, `/contact` | SSG/ISR | Public |
| (auth) | `/register`, `/login`, `/verify-email`, `/forgot-password`, `/reset-password`, `/session-expired` | Dynamic | Guest |
| (onboarding) | `/onboarding/[step]` | Client | Verified member |
| (dashboard) | `/dashboard`, `/timeline`, `/cycle`, `/cycle/periods`, `/symptoms`, `/mood`, `/sleep`, `/my/pcos`, `/my/fertility`, `/my/pregnancy`, `/my/pregnancy/[id]`, `/my/postpartum`, `/my/menopause`, `/nutrition`, `/exercise`, `/medications`, `/appointments`, `/insights`, `/reports`, `/documents`, `/education`, `/assistant`, `/settings`, `/privacy` | Dynamic, no-store | Member |
| admin | `/admin/*` (support, content, review, flags, subscriptions, audit, privacy-requests, system) | Dynamic, no-store | Admin role |

**[Decision 25 Nov 2026]** Member life-stage workspaces live under `/my/*` because the public SEO pages own `/pcos`, `/fertility`, `/pregnancy`, `/postpartum` and `/menopause` (two pages cannot share a path). `/cycle/periods`, `/nutrition` and `/exercise` redirect to tabs of `/cycle` and `/wellness`. See `docs/decisions/0004-member-stage-routes.md`.

Module routes not enabled for a user, or still behind a feature flag, render a friendly "enable this module" state rather than a 404 [Proposed].

**Route protection.** Next.js middleware or the layout checks for a session as a UX convenience. **Authorization is always enforced by the API** [Source].

### 13.3 Design System [Source §19, Engineering Instructions]

**Direction:** premium, elegant, calm, trustworthy, modern, welcoming and professional. Not childish and not exclusively pink. Avoid generic dashboard templates.

| Token | Value | Suggested use |
|---|---|---|
| `color.primary` (deep sage) | `#355E50` | Primary actions, headings, confirmed records |
| `color.primary-soft` (soft sage) | `#DCE9DF` | Surfaces, selected states |
| `color.background` (warm ivory) | `#FAF8F3` | App background |
| `color.accent-blush` (muted blush) | `#EBCBC8` | Period accents, highlights |
| `color.accent-lavender` | `#E9E2F2` | **Estimated** events (pair with a dashed or hatched pattern) |
| `color.text` (charcoal) | `#282D2A` | Body text |
| `color.warning` (amber) | `#D99B43` | Warnings and caveats (check contrast; may need a darker text variant) |

> Contrast and usability must be validated before the palette is final [Source]. Status must never rely on colour alone: confirmed vs estimated also differs by pattern, icon and label.

**Components to build in `packages/ui`:** Button, IconButton, Input, Textarea, Select, Combobox, Checkbox, Radio, Switch, DatePicker (local-date aware), TimePicker, Slider (severity), Card, Dialog, Drawer, Sheet (mobile), Tabs, Navigation (sidebar, collapsible, mobile bar), Toast, Tooltip, Badge (Confirmed / Estimated), EmptyState, ErrorState, Skeleton, StaleBanner, Pagination / InfiniteList, Table, Chart wrappers, Calendar, ConsentToggle, FileDropzone.

Also define typography, a spacing scale, radius and shadow tokens, motion with `prefers-reduced-motion` respected, and breakpoints (`sm` 640, `md` 768, `lg` 1024, `xl` 1280 [Proposed: Tailwind defaults]).

### 13.4 Key Screen Behaviours

| Screen | Must-have behaviours |
|---|---|
| Dashboard | Cards only for chosen modules. Timeline anchor. Quick-log entry point. Upcoming appointments. Education suggestions. Estimate cards labelled with an explanation link. |
| Cycle calendar | Month view **free** (Reddit S19 complaint). Confirmed and estimated styles differ. Tapping a day opens a quick sheet. Backdating is allowed. Keyboard navigable grid. |
| Quick log | One tap for favourite symptoms. Multi-select. Optional severity and notes. Autosaved draft. Works on a 360 px viewport. |
| Prediction explanation | Range, confidence, inputs used, missing data, method version, last calculated, "not enough data" state, non-contraceptive disclaimer. |
| Timeline | Infinite scroll (cursor), type and date filters, search, visible edit history per entry. |
| Reports | Range and category picker, preview, async progress, download, caveats section. |
| Privacy Control Center | Consents with version and date, export and delete requests with status, sessions list, data map, subprocessors, AI choices. |
| Settings | Profile, timezone, units, language, notifications (categories, quiet hours, frequency), modules and goals. |

### 13.5 Charts and Data Visualization

Use charts for cycle length variability, symptom frequency and severity over time, sleep and mood trends, BBT, and menopause episode frequency. Every chart shows **sample size, date range and caveats**. Estimated data points are styled differently. Every chart has an accessible table alternative.

### 13.6 Session and Draft Handling

- On a 401 from the API, clear the query cache, save in-progress form drafts to `sessionStorage` (never `localStorage`, for health data), and redirect to `/login?returnTo=…`.
- After re-login, restore the draft and return to the route.
- **[Gap]** Whether drafts may be held client-side at all needs a privacy decision (G-10). Default: `sessionStorage` only, cleared on logout.

---

## 14. Backend Specification

### 14.1 Module Responsibilities [Source §10]

| Module | Responsibilities |
|---|---|
| `auth` / `sessions` | Registration, login, email verification, password reset, session rotation and revocation, session list. (MFA and passkeys deferred.) |
| `users` / `profiles` | Identity, profile, preferences, timezone, units, locale |
| `onboarding` / `goals` / `life-stages` | Chosen goals, active modules, stage transitions, dashboard configuration |
| `consent` / `privacy` | Consent versions and purposes, export, deletion, data access events, retention |
| `cycle-tracking` / `periods` | Confirmed period entries, spotting, flow, cycle history, corrections |
| `predictions` | Prediction runs, input snapshot refs, method version, confidence and range, explanation |
| `symptoms` / `mood` / `sleep` | Structured logs, custom catalog, severity, notes, daily context, health metrics |
| `pcos` | Self-reported context, symptom workspace, lifestyle observations, resources. No diagnosis. |
| `fertility` | TTC journey, BBT, LH, cervical mucus, appointments. Estimates only. |
| `pregnancy` | Separate episodes, dates, appointments, maternal records, birth outcomes |
| `postpartum` | Recovery, mood, sleep, feeding and pumping, support content |
| `menopause` | Profiles, symptom episodes, triggers, sleep, mood, treatment timeline |
| `nutrition` / `exercise` | Preferences, allergies, localized food, activity and hydration records |
| `medications` / `appointments` | Schedules and logs, clinician and clinic references, appointment notes |
| `health-records` / `documents` | Uploads, metadata, private storage refs, access history |
| `timeline` / `insights` / `reports` | Unified timeline queries, transparent analytics, async PDF/CSV export |
| `content` / `review` | Articles, sources, reviewers, review dates, versions, localization, publishing state |
| `ai-assistant` | Provider abstraction, prompt versions, consent, retrieval, safety checks, retention |
| `notifications` | Email and in-product notifications, preferences, quiet hours, delivery status |
| `subscriptions` / `payments` | Plans, entitlements, ledger, idempotent webhooks, refund and cancellation state |
| `audit` / `admin` / `support` | Immutable security events, admin RBAC, content operations, support, privacy request review |
| `health` (infra) | `/health/live`, `/health/ready` (database, Redis, queue) |

### 14.2 Internal Module Structure [Source §10.1]

```
modules/cycle-tracking/
├── cycle-tracking.module.ts
├── presentation/
│   ├── cycle.controller.ts
│   ├── period-entry.controller.ts
│   └── dto/
├── application/
│   ├── commands/        # CreatePeriodEntry, UpdatePeriodEntry, DeletePeriodEntry
│   ├── queries/         # GetCalendar, ListCycles
│   └── services/
├── domain/
│   ├── entities/
│   ├── value-objects/   # LocalDate, FlowLevel
│   ├── policies/        # OwnershipPolicy, NoPredictionWritePolicy
│   └── events/          # PeriodEntryChanged
├── infrastructure/
│   └── prisma-cycle.repository.ts
└── cycle-tracking.spec.ts
```

Controllers are thin and hold no business logic. Repositories take `ownerUserId` as a **required** parameter on every query, so unscoped reads cannot be expressed.

### 14.3 Cross-Cutting Components

| Component | Purpose |
|---|---|
| `SessionGuard` | Resolves the session cookie to a user. Rejects unverified users from health endpoints. |
| `CsrfGuard` | Double-submit token or custom header plus Origin/Referer check on state-changing requests |
| `AdminRoleGuard` + `@RequirePermission()` | Admin RBAC |
| `OwnershipPolicy` | Service-level ownership check. Repository scoping is the second layer. Optional PostgreSQL RLS is the third [Source: defence in depth]. |
| `ZodValidationPipe` / class-validator DTOs | Input validation with whitelist and forbid-unknown |
| `IdempotencyInterceptor` | `Idempotency-Key` header for uploads, creates on flaky networks and webhooks. Stored in Redis or Postgres with a TTL. |
| `ErrorEnvelopeFilter` | Uniform error shape. No stack traces. No PHI. |
| `RequestIdMiddleware` | Propagates `X-Request-Id` to logs and traces |
| `AuditService` | Append-only writes for sensitive operations |
| Throttler (Redis store) | Per-IP and per-account rate limits |
| Helmet, CORS (allowlist), body size limits | HTTP hardening |

### 14.4 Lean Authentication Design [Decision + Proposed]

```mermaid
sequenceDiagram
    participant B as Browser
    participant A as API
    participant DB as Postgres
    B->>A: POST /auth/login {email, password}
    A->>DB: find User, verify Argon2id hash
    A->>DB: insert AuthSession {id, userId, tokenHash, ua, ipHash, expiresAt, lastSeenAt}
    A-->>B: Set-Cookie: sc_session=<opaque random>; HttpOnly; Secure; SameSite=Lax; Path=/
    B->>A: any request (cookie)
    A->>DB: lookup by hash(token); check idle & absolute expiry; touch lastSeenAt
    Note over A: rotate token every N hours or on privilege change (old hash invalidated)
    B->>A: POST /auth/logout
    A->>DB: revoke session
```

- **One opaque session token** (256-bit random). The database stores only its SHA-256 hash. This avoids a JWT access/refresh pair, gives immediate revocation and covers the blueprint's "short-lived access session + rotating tokens" requirement with fewer moving parts.
- Default expiries [Proposed]: 30-minute idle timeout extended by activity, 14-day absolute lifetime, token rotation every 24 hours. `POST /auth/refresh` performs explicit rotation.
- Password reset and email verification tokens: random, stored hashed, single use, TTL 30 minutes (reset) and 24 hours (verify) [Proposed].
- Argon2id parameters follow current OWASP guidance.
- Lockout and backoff are per account and per IP. Responses are generic.
- A password change or reset revokes all other sessions.
- A future mobile client can send the same opaque token as a `Bearer` header. No business logic needs to change.

### 14.5 Background Jobs (BullMQ)

| Queue | Jobs | Idempotency key | Retry | Notes |
|---|---|---|---|---|
| `email` | verification, password reset, notification email | `emailType:userId:tokenId` | 5× exponential | No health content in subject or preview |
| `predictions` | recalculate on `PeriodEntryChanged` | `userId:inputsHash:methodVersion` | 3× | Debounced per user |
| `reports` | generate PDF/CSV (`ReportJob`) | `reportId` | 3× | Output to private R2 |
| `privacy` | export bundle, account deletion purge, retention sweeps | `requestId` | 5×, then DLQ and alert | Auditable completion |
| `documents` | magic-byte check, malware scan, thumbnail (if any) | `documentId` | 3× | Rejected file → object deleted |
| `notifications` | scheduled reminders | `userId:category:scheduledSlot` | 3× | Quiet hours checked at **send** time in the user's current timezone |
| `billing` (P5) | webhook processing, reconciliation | provider event ID | 5× | `WebhookEvent` unique on provider + event ID |
| `import` (P1) | CSV parse, preview, commit | `importId` | 1× (user retries) | Duplicate detection |

Each job is idempotent, has bounded retries with backoff, moves to a dead-letter queue when exhausted, emits metrics and alerts on DLQ growth. Job payloads hold **IDs only**, never raw health content.

### 14.6 Caching Rules

- Cache keys are always scoped as `u:{userId}:{resource}:{version}`.
- Avoid caching sensitive health data. Prefer short TTLs and invalidate on write. Never cache in a shared CDN.
- Cacheable public content: articles, symptom catalog, plans.
- Responses include `Last-Updated` / `updatedAt` so the UI can show freshness.

---

## 15. Database Design and Relationships

### 15.1 Conventions [Source §11]

- UUID primary keys (v7 recommended for index locality [Proposed]).
- Foreign keys, unique constraints and indexes on `(ownerUserId, date)` and similar access paths.
- `createdAt` and `updatedAt` on every table (UTC `timestamptz`).
- **Day-level health events** store `localDate` (`date`) plus the `timezone` (IANA) in force at entry. **Timed events** store `occurredAt` (`timestamptz`) plus `timezone`.
- Every health record has a non-null `ownerUserId` FK.
- `version` (int) column for optimistic concurrency on editable health records.
- Soft deletion only where justified (for example a user-facing "undo" window). Audit rows are always kept separately.
- JSONB only for genuinely flexible metadata. **Never** for core medical facts or queryable tracking data.
- Migrations: Prisma Migrate, committed, validated in CI against a clean database.
- Consider PostgreSQL row-level security on health tables as defence in depth.

### 15.2 Entity Catalogue [Source §11]

| Domain | Entities | Phase |
|---|---|---|
| Identity | User, Account, AuthSession, ~~RefreshToken~~ (folded into AuthSession, §14.4), Device (folded into AuthSession user-agent fields [Decision]), EmailVerification, PasswordReset, ~~MFAFactor~~ (deferred) | P0 |
| Consent / privacy | ConsentRecord, ConsentVersion, PrivacyPreference, DataExportRequest, DeletionRequest, DataAccessEvent | P0 |
| Profile | UserProfile, UserPreference, UserGoal, UserLifeStage, UserModuleSetting | P0 |
| Cycle | CycleRecord, PeriodEntry, SpottingEntry, FlowObservation, PredictionRun, CyclePrediction | P0 |
| Symptoms | SymptomDefinition, UserCustomSymptom, SymptomLog, MoodLog, SleepLog, HealthMetric | P0 |
| PCOS / fertility | ConditionRecord (user-reported), PCOSJournal, FertilityProfile, FertilityLog, BBTLog, LHTest, CervicalMucusLog | P1 |
| Pregnancy / postpartum | Pregnancy, PregnancyEvent, PregnancyAppointment, BirthRecord, PostpartumJournal, FeedingLog, PumpingLog | P1 |
| Menopause | MenopauseProfile, MenopauseSymptomEpisode, TreatmentRecord, TriggerObservation | P1 |
| Wellness | NutritionPreference, NutritionLog, FoodItem, ExercisePlan, ExerciseLog, HydrationLog | P2 |
| Care management | Medication, MedicationLog, Appointment, ClinicianReference | P1 |
| Content | Article, ArticleCategory, MedicalSource, ContentReview, ContentVersion, ArticleBookmark | P0 (library) / P1 (workflow) |
| AI / insights | Insight, InsightEvidence, AIConversation, AIMessage, AIPromptVersion, AIConsent | Insight P0; AI P1 |
| Business | SubscriptionPlan, Subscription, Entitlement, PaymentTransaction, WebhookEvent | P1 (Phase 5) |
| Documents / reports | Document, DocumentAccessLog, HealthReport, ReportJob | P0 (reports) / P1 (documents) |
| Security / admin | AuditLog, AdminUser, AdminRole, AdminPermission, SupportTicket | P0 |
| Notifications | NotificationPreference (named in §22.2) | P1 |
| Operations [Proposed] | IdempotencyKey, FeatureFlag, ImportJob | as needed |

> **[Gap]** `Account` vs `User` is not defined in the blueprint. Recommended: `User` is the identity (email, password hash, status) and `Account` is dropped unless OAuth providers are added later. `AdminUser` could be a `User` plus role assignments rather than a separate identity. See G-05.

### 15.3 Core Relationships (MVP + P1)

```mermaid
erDiagram
    User ||--o{ AuthSession : has
    User ||--o{ EmailVerification : has
    User ||--o{ PasswordReset : has
    User ||--|| UserProfile : has
    User ||--|| UserPreference : has
    User ||--o{ UserGoal : selects
    User ||--o{ UserLifeStage : "history of"
    User ||--o{ UserModuleSetting : configures
    User ||--o{ ConsentRecord : grants
    ConsentVersion ||--o{ ConsentRecord : "version of"
    User ||--o{ DataExportRequest : requests
    User ||--o{ DeletionRequest : requests
    User ||--o{ DataAccessEvent : "subject of"

    User ||--o{ PeriodEntry : owns
    User ||--o{ SpottingEntry : owns
    PeriodEntry ||--o{ FlowObservation : has
    User ||--o{ CycleRecord : owns
    CycleRecord }o--|| PeriodEntry : "starts at"
    User ||--o{ PredictionRun : owns
    PredictionRun ||--o{ CyclePrediction : produces
    PredictionRun }o--o{ PeriodEntry : "input refs (read-only)"

    SymptomDefinition ||--o{ SymptomLog : "catalog"
    User ||--o{ UserCustomSymptom : defines
    UserCustomSymptom ||--o{ SymptomLog : "custom"
    User ||--o{ SymptomLog : owns
    User ||--o{ MoodLog : owns
    User ||--o{ SleepLog : owns
    User ||--o{ HealthMetric : owns

    User ||--o{ Pregnancy : "episodes"
    Pregnancy ||--o{ PregnancyEvent : has
    Pregnancy ||--o{ PregnancyAppointment : has
    Pregnancy ||--o| BirthRecord : outcome
    Pregnancy ||--o{ PostpartumJournal : "optional link"
    User ||--o{ FeedingLog : owns
    User ||--o{ PumpingLog : owns

    User ||--o| MenopauseProfile : has
    User ||--o{ MenopauseSymptomEpisode : owns
    MenopauseSymptomEpisode ||--o{ TriggerObservation : context
    User ||--o{ TreatmentRecord : owns

    User ||--o{ Medication : owns
    Medication ||--o{ MedicationLog : logs
    User ||--o{ Appointment : owns
    ClinicianReference ||--o{ Appointment : with

    User ||--o{ Document : owns
    Document ||--o{ DocumentAccessLog : audited
    User ||--o{ HealthReport : owns
    HealthReport ||--|| ReportJob : "generated by"

    Article ||--o{ ContentVersion : versions
    ContentVersion ||--o{ ContentReview : reviewed
    ContentVersion }o--o{ MedicalSource : cites
    User ||--o{ ArticleBookmark : bookmarks

    User ||--o{ AuditLog : "actor/subject"
```

### 15.4 Key Table Sketches [Proposed]

These fields are a starting point derived from the requirements. They are not mandated by the blueprint.

**PeriodEntry** (confirmed only)

| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| ownerUserId | uuid FK → User | NOT NULL, indexed with startDate |
| startDate | date | Local date |
| endDate | date NULL | `CHECK endDate >= startDate` |
| timezone | text | IANA zone at entry |
| source | enum(`manual`,`import`,`from_estimate_prompt`) | `from_estimate_prompt` is still a user-confirmed action |
| notes | text NULL | Consider application-level encryption |
| version | int | Optimistic concurrency |
| createdAt / updatedAt / deletedAt? | timestamptz | |
| | | Overlap prevention: exclusion constraint on `(ownerUserId, daterange(startDate, endDate))` |

**PredictionRun**

| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| ownerUserId | uuid FK | |
| methodVersion | text | e.g. `cycle-median-v1` |
| calculatedAt | timestamptz | |
| inputRefs | uuid[] or join table `PredictionRunInput` | References to PeriodEntry IDs (prefer a join table for FK integrity) |
| inputsHash | text | For deterministic replay and idempotency |
| sufficiency | enum(`sufficient`,`limited`,`insufficient`) | `insufficient` → no CyclePrediction rows |
| uncertaintyMeta | jsonb | Flexible metadata is an acceptable JSONB use |

**CyclePrediction**: `id`, `predictionRunId` FK, `ownerUserId`, `kind` (`next_period` | `fertile_window` P1), `rangeStart` date, `rangeEnd` date, `confidence` (numeric or enum), `explanation` text or a structured key. There is **no FK from PeriodEntry to CyclePrediction**, and the prediction role has no write grant on PeriodEntry.

**SymptomLog**: `id`, `ownerUserId`, `symptomDefinitionId` NULL, `userCustomSymptomId` NULL (`CHECK` exactly one set), `occurredAt` or `localDate`, `timezone`, `severity` smallint NULL, `notes` NULL, `version`.

**ConsentRecord**: `id`, `ownerUserId`, `consentVersionId`, `purpose` enum, `granted` bool, `recordedAt`, `ipHash`, `userAgent`. Append-only: current state is the latest row per purpose.

**AuditLog**: `id`, `actorType` (user/admin/system), `actorId`, `subjectUserId`, `action`, `resourceType`, `resourceId`, `diff` jsonb (redacted, or field names only for sensitive tables), `requestId`, `createdAt`. Insert only (database role without UPDATE/DELETE).

**Pregnancy**: `id`, `ownerUserId`, `startedOn` (local date, user-defined basis), `estimatedDueDate` NULL (an estimate, clearly labelled), `endedOn` NULL, `status` user-chosen. Multiple rows per user are allowed.

### 15.5 Data Integrity Rules [Source §11.1]

| # | Rule | Enforcement |
|---|---|---|
| DI-1 | `PeriodEntry` (confirmed) and `CyclePrediction` (estimate) are never conflated. | Separate tables. No shared write path. Database role separation. Integration test. |
| DI-2 | `PredictionRun` stores method version, timestamp, input refs, sufficiency and uncertainty. | NOT NULL constraints |
| DI-3 | Pregnancy is an episode. Multiple episodes per user. | 1:N relation, no unique on ownerUserId |
| DI-4 | A life-stage change never deletes or mutates historical records. | Life-stage service writes only to UserLifeStage and UserModuleSetting. Test. |
| DI-5 | Every health record has an `ownerUserId`. Ownership is checked at service and repository layers. RLS is optional. | NOT NULL FK. Repository signature. Cross-user tests. |
| DI-6 | Local date plus timezone for day events. UTC instants for timed events. | Column types and value objects. DST tests. |
| DI-7 | Append-only audit for edits and deletions. User-facing correction history. | AuditLog plus per-record history view |
| DI-8 | Private document objects live outside the public web root. The database stores the object key, not a URL. | Schema review |
| DI-9 | JSONB only for flexible metadata | Code review checklist |

---

## 16. API Specification

### 16.1 Standards [Source §12.1]

- Base path `/api/v1`. Swagger UI at `/api/docs` and OpenAPI JSON at `/api/docs-json`. **Disable or protect Swagger UI in production** [Proposed].
- JSON. Dates as `YYYY-MM-DD` for local dates and RFC 3339 with offset for instants. Units are explicit (for example `temperatureUnit: "C"`).
- Cursor pagination for histories: `?cursor=&limit=` → `{ data: [...], nextCursor, hasMore }`.
- Filtering and sorting where relevant (`?from=&to=&types=&sort=`).
- `Idempotency-Key` header on uploads, creates that may be retried, sync operations and payment webhooks.
- `If-Match` / `version` on PATCH for optimistic concurrency. A conflict returns `409`.
- A typed frontend client is generated from OpenAPI.

**Success envelope [Proposed]**

```json
{ "data": { "...": "..." }, "meta": { "requestId": "req_01H..." } }
```

**Error envelope [Source]**

```json
{
  "error": {
    "code": "PERIOD_ENTRY_OVERLAP",
    "message": "This period overlaps an existing entry.",
    "details": [{ "field": "startDate", "issue": "overlaps 2026-11-02" }],
    "requestId": "req_01H..."
  }
}
```

Never include stack traces or private health data in errors.

| Status | Use |
|---|---|
| 200 / 201 / 204 | Success, created, no content |
| 400 | Validation error (`VALIDATION_FAILED`) |
| 401 | Missing or expired session |
| 403 | Authenticated but not allowed (including unverified email on health endpoints) |
| 404 | Not found **or not owned**. Never reveal that another user's resource exists. |
| 409 | Version conflict, duplicate, overlap |
| 413 | Payload too large |
| 422 | Semantically invalid (for example end before start) |
| 429 | Rate limited |
| 5xx | Server error with `requestId` |

### 16.2 Endpoint Catalogue [Source §12, extended where marked]

Auth column: 🔓 public · 👤 member · ✉️ verified member · 🛡 admin.

**Auth and sessions (P0)**

| Method | Path | Auth | Purpose |
|---|---|---|---|
| POST | `/auth/register` | 🔓 | Create account (email, password, ageConfirmed) |
| POST | `/auth/login` | 🔓 | Start session (sets cookie) |
| POST | `/auth/refresh` | 👤 | Rotate session token |
| POST | `/auth/logout` | 👤 | Revoke current session |
| POST | `/auth/verify-email` | 🔓 | Consume verification token |
| POST | `/auth/verify-email/resend` | 👤 | [Proposed] Resend verification |
| POST | `/auth/password/forgot` | 🔓 | Send reset email (always returns 202) |
| POST | `/auth/password/reset` | 🔓 | Consume reset token, set password, revoke other sessions |
| POST | `/auth/password/change` | ✉️ | [Proposed] Change password |
| GET | `/auth/csrf` | 🔓 | [Proposed] Issue CSRF token |
| GET | `/sessions` | 👤 | List active sessions |
| DELETE | `/sessions/:id` | 👤 | Revoke one |
| DELETE | `/sessions` | 👤 | Revoke all (optionally except current) |

**Profile and onboarding (P0)**

| Method | Path | Purpose |
|---|---|---|
| GET/PATCH | `/me` | Profile |
| GET/PATCH | `/me/preferences` | Units, locale, timezone, dashboard modules |
| POST | `/onboarding/complete` | Mark onboarding done |
| GET | `/life-stages` | Reference list |
| PUT | `/me/life-stages` | Set selected stages (history kept) |
| GET/PUT | `/me/goals` | [Proposed] Goals |
| GET/PUT | `/me/modules` | [Proposed] Module settings |

**Consent and privacy (P0)**

| Method | Path | Purpose |
|---|---|---|
| GET | `/privacy/consents` | Current state plus history |
| POST | `/privacy/consents` | Grant or withdraw (append) |
| POST | `/privacy/export` | Request export |
| POST | `/privacy/delete` | Request deletion (requires re-auth or confirmation) |
| GET | `/privacy/requests` | Status of export and delete requests |
| GET | `/privacy/requests/:id/download-url` | [Proposed] Signed export URL |
| GET | `/privacy/data-map` | [Proposed] Plain-language data map |

**Cycles, periods and predictions (P0/P1)**

| Method | Path | Purpose |
|---|---|---|
| GET | `/cycles` | Cycle history (derived from confirmed entries) |
| GET | `/cycles/calendar?from=&to=` | Confirmed, spotting and estimated items, each typed |
| POST | `/period-entries` | Create (idempotent) |
| GET/PATCH/DELETE | `/period-entries/:id` | Read, edit (version), delete (audited) |
| GET | `/period-entries/:id/history` | [Proposed] Correction history |
| GET/POST | `/spotting-entries` | [Proposed] Spotting |
| GET | `/predictions/period` | Latest estimate or abstention |
| GET | `/predictions/:id/explanation` | Inputs, method, sufficiency, caveats |
| POST | `/predictions/recalculate` | Enqueue recalculation |

**Symptoms, mood and sleep (P0)**

| Method | Path | Purpose |
|---|---|---|
| GET/POST | `/symptoms` | List and create logs (**path name per blueprint**; see G-06) |
| POST | `/symptoms/batch` | [Source "batch-create endpoint"] |
| PATCH/DELETE | `/symptoms/:id` | Edit or delete |
| GET | `/symptom-definitions` | [Proposed] Catalog |
| GET/POST/PATCH/DELETE | `/custom-symptoms` | [Proposed] Custom symptom builder |
| GET/POST/PATCH/DELETE | `/symptom-templates` | [Proposed] Templates and favourites |
| GET/POST | `/mood-logs` | Mood (PATCH/DELETE `/:id` [Proposed]) |
| GET/POST | `/sleep-logs` | Sleep (PATCH/DELETE `/:id` [Proposed]) |
| GET/POST | `/health-metrics` | [Proposed] BP, HR and so on |

**PCOS and fertility (P1)**

| Method | Path |
|---|---|
| GET/POST | `/pcos/journal` |
| GET/POST | `/conditions` [Proposed: self-reported ConditionRecord] |
| GET/POST | `/fertility/logs` |
| GET/POST | `/fertility/bbt` |
| GET/POST | `/fertility/lh-tests` |
| GET/POST | `/fertility/cervical-mucus` [Proposed] |
| GET/PATCH | `/fertility/profile` [Proposed] |

**Pregnancy and postpartum (P1)**

| Method | Path |
|---|---|
| GET/POST | `/pregnancies` |
| GET/PATCH | `/pregnancies/:id` [Proposed] |
| GET/POST | `/pregnancies/:id/events` |
| GET/POST | `/pregnancies/:id/appointments` [Proposed] |
| GET/POST | `/postpartum/logs` |
| GET/POST | `/postpartum/feeding-logs`, `/postpartum/pumping-logs` [Proposed] |

**Menopause (P1)**

| Method | Path |
|---|---|
| GET/PATCH | `/menopause/profile` |
| GET/POST | `/menopause/symptom-episodes` |
| GET/POST | `/menopause/triggers`, `/menopause/treatments` [Proposed] |

**Medications and appointments (P1)**

| Method | Path |
|---|---|
| GET/POST | `/medications` (PATCH/DELETE `/:id` [Proposed]) |
| GET/POST | `/medication-logs` |
| GET/POST | `/appointments` (PATCH/DELETE `/:id` [Proposed]) |

**Timeline, insights and reports (P0)**

| Method | Path |
|---|---|
| GET | `/timeline?from=&to=&types=&cursor=&limit=&q=` |
| GET | `/insights` |
| POST | `/reports` `{ from, to, categories[], format: pdf\|csv }` |
| GET | `/reports/:id` (status plus signed URL when ready) |
| GET | `/reports` [Proposed] |

**Content and AI**

| Method | Path | Auth |
|---|---|---|
| GET | `/content` | 🔓 |
| GET | `/content/:slug` | 🔓 |
| GET/POST/DELETE | `/content/bookmarks` [Proposed] | ✉️ |
| POST | `/assistant/conversations` | ✉️ + AIConsent + feature flag |
| POST | `/assistant/conversations/:id/messages` | same |

**Documents (P1)**

| Method | Path |
|---|---|
| POST | `/documents/upload-url` |
| POST | `/documents/complete` |
| GET | `/documents` |
| GET | `/documents/:id/download-url` [Proposed] |
| DELETE | `/documents/:id` |

**Notifications (P1)** [Proposed paths]: `GET/PUT /notifications/preferences`, `GET /notifications`, `PATCH /notifications/:id/read`.

**Subscriptions (Phase 5)**

| Method | Path | Auth |
|---|---|---|
| GET | `/plans` | 🔓 |
| GET | `/subscription` | ✉️ |
| POST | `/checkout` | ✉️ |
| POST | `/webhooks/:provider` | Signature verified, idempotent |

**Import (P1)** [Proposed]: `POST /imports` (upload CSV) → `GET /imports/:id/preview` → `POST /imports/:id/commit`.

**Support** [Proposed]: `POST /support/tickets`, `GET /support/tickets`.

**Admin** [Proposed, prefix `/admin`, 🛡]: `/admin/users` (metadata only), `/admin/content`, `/admin/content/:id/reviews`, `/admin/feature-flags`, `/admin/audit-logs`, `/admin/privacy-requests`, `/admin/support/tickets`, `/admin/subscriptions`, `/admin/system/health`.

**Health**: `GET /health/live`, `GET /health/ready` (unversioned, not public in detail).

---

## 17. External Integrations

| Integration | Purpose | Requirement | Status |
|---|---|---|---|
| Cloudflare R2 | Documents, reports, export bundles | Private bucket, presigned PUT/GET with short expiry, CORS limited to the web origin, server-side encryption, lifecycle rules for expired exports | Decided |
| Cloudflare | DNS, TLS, WAF, DDoS | Proxy API traffic. Restrict origin firewall to Cloudflare IPs. Do not cache `/api/*`. | Decided |
| Vercel | Web hosting | Preview deployments use the staging API only. No production secrets in preview builds. | Decided |
| Transactional email | Verification, reset, notifications | Adapter interface `MailProvider`. SPF, DKIM and DMARC. No health details in content by default. | **Vendor not chosen (G-04)** |
| Malware scanning | Uploaded documents | Adapter. Self-hosted ClamAV container on the VPS is one option. | **Not chosen** |
| Payments | Subscriptions | `PaymentProvider` adapter. Stripe or regional. Signed idempotent webhooks. Entitlement ledger. | Phase 5 |
| AI model provider | Assistant | `AIProvider` adapter. Zero data retention and no training where configurable. | Phase 5, gated |
| Sentry | Error tracking | PII scrubbing. `sendDefaultPii: false`. No request bodies from health routes. | Decided |
| OpenTelemetry + metrics | Traces and metrics | Attribute allowlist (no health values) | Decided (backend TBD) |
| PDF generation | Reports | Server-side renderer in the worker | **Library not chosen (G-08)** |
| Food data source | Nutrition (P2) | Licensed or verified source, one initial region | P2 |
| Vendor import formats | Historical import (P1) | CSV first | P1 |

**Subprocessor register.** Every vendor above that touches user data is listed publicly with purpose and region [Source §22.2].

---

## 18. Security, Privacy and Compliance

### 18.1 Required Controls [Source §13]

| Area | Controls |
|---|---|
| Authentication | Argon2id. Short-lived, rotating server sessions. HttpOnly, Secure, SameSite cookies. CSRF token plus Origin check. Rate limits and brute-force defence. (MFA and passkeys deferred, §6.3.) |
| Authorization | Admin RBAC. Resource ownership checks. Least privilege. Deny by default. Automated cross-user isolation tests. Optional PostgreSQL RLS. |
| Encryption | TLS everywhere (Cloudflare to origin with Full/Strict). Encryption at rest (encrypted VPS volume, R2 server-side encryption, encrypted backups). Application-level encryption for selected high-risk fields, for example free-text notes, pregnancy outcomes and condition records [Proposed candidates; G-11]. Key rotation. |
| Privacy | Data minimization. Purpose-specific consent. Transparent retention. Export and deletion workflows. No reproductive-health advertising. Vendor and subprocessor register. |
| Uploads | Private buckets. Signed short-lived URLs. Type and size validation. Malware scanning. Access logs. No public bucket access. |
| Logging | Pino with redaction paths. Never log passwords, tokens, raw health entries, reproductive records or AI conversations. Log IDs, not content. |
| AI | Separate opt-in. Minimize or redact data. No training by default. Prompt versioning. Source grounding. Safety filters. Retention controls. |
| HTTP | Helmet security headers, strict CSP on the web app, HSTS, request size limits, CORS allowlist (web origin only, credentials). |
| Input | DTO and Zod validation with whitelisting. Prisma parameterized queries (no raw SQL string concatenation). Output encoding (React default). Sanitize rich content in the CMS. |
| Secrets | Not committed. `.env.example` only. Secrets come from the VPS secret store or environment files with restricted permissions, and Vercel encrypted env vars. Rotate on staff change. |
| Operations | Threat model (exit criterion of sprint group 1). Dependency scanning. Backups and restore drills. Vulnerability response. Incident plan. Audit trail. Independent penetration test before launch. |
| Infrastructure | VPS firewall (ufw): 443 from Cloudflare ranges only, SSH key-only from restricted IPs. PostgreSQL and Redis on the private network only. Automatic security updates. Non-root containers. |

### 18.2 Threat Highlights and Mitigations

| Threat | Mitigation | Test |
|---|---|---|
| IDOR / cross-user access | Repository-level `ownerUserId` scoping, 404 on non-owned resources, user-scoped cache keys, signed URLs only after an ownership check | Automated suite: User A tries every resource ID belonging to User B, across API, reports, documents and cache |
| Session theft | HttpOnly cookie, rotation, revocation, short idle timeout | Expired and revoked token tests |
| CSRF | SameSite=Lax plus CSRF token plus Origin check | Cross-origin POST rejected |
| Credential stuffing | Rate limits, generic errors, account backoff | Rate-limit tests |
| Admin abuse | No default health access, audited access, separation of duties | Privilege-escalation tests |
| Health data leakage into logs or analytics | Redaction, no third-party scripts in the portal, Sentry scrubbing | Test asserts that log and analytics payloads contain no health fields [Source] |
| Malicious upload | Allowlist, magic-byte check, scan, isolated download (Content-Disposition attachment) | Upload of a disguised executable is rejected |
| Prediction corrupting records | Separate tables and database role | Zero-write integration test |

### 18.3 Compliance [Source]

- Get jurisdiction-specific legal counsel **before collecting real health data**.
- Assess GDPR / UK GDPR (special-category data; a DPIA is likely required), applicable US state consumer-health-data laws, and local law in each launch market.
- HIPAA applies only if SheCare is a covered entity or business associate. **Do not advertise "HIPAA compliant"** without an assessment.
- Carry out a privacy impact assessment.
- Note the FTC enforcement precedent in this category (Premom settlement [S26]).

---

## 19. AI and Clinical-Content Governance

### 19.1 Rules [Source §14]

1. AI is educational and organizational, **not diagnostic**. It never diagnoses PCOS, infertility, pregnancy complications or menopause conditions.
2. No prescriptions, medication changes or treatment plans. Direct users to qualified clinicians.
3. A reviewed source library records title, publisher, URL, publication date, review date, reviewer credentials and content version.
4. AI responses cite the reviewed sources used and say when evidence is insufficient.
5. Qualified clinical reviewers write and approve urgent-symptom pathways **per target market**. Emergency thresholds are not invented.
6. No inference of pregnancy, miscarriage, PCOS or any condition from logged data.
7. Clinical reviewers approve stage-specific content, nutrition claims, pregnancy information and safety copy before publication.

### 19.2 Content Workflow

```mermaid
stateDiagram-v2
    [*] --> Draft: Editor creates
    Draft --> InReview: submit
    InReview --> Draft: changes requested
    InReview --> Approved: Clinical Reviewer approves (credentials + date recorded)
    Approved --> Published: publish (immutable ContentVersion)
    Published --> ReReviewDue: review interval elapsed
    ReReviewDue --> InReview
    Published --> Archived
```

### 19.3 AI Readiness Gate (Must Be Met Before Enabling the Assistant)

- [ ] Reviewed content library populated and versioned
- [ ] AIConsent flow live in the Privacy Control Center
- [ ] Retrieval allowlist limited to approved content plus user-authorized records
- [ ] Prompt versions stored and linked to each AIMessage
- [ ] Adversarial safety evaluation suite (diagnosis, prescription, false certainty, emergency escalation) passing in CI
- [ ] Escalation copy approved by clinicians
- [ ] Retention and deletion of conversations implemented
- [ ] Feature flag default off

---

## 20. Monetization and Free-Tier Rules

### 20.1 Tiers [Source §15]

| Free tier (always) | Premium (proposed) |
|---|---|
| Basic period and cycle calendar, confirmed period logging | Advanced trend analytics, longer-range comparisons |
| Core symptom, mood and sleep logging | Advanced custom templates, multi-factor insights |
| Access to own health history and timeline | Detailed doctor-ready PDF reports, configurable templates |
| Essential reviewed education and safety content | Structured educational programmes, deeper collections |
| Basic privacy controls, export and deletion | Optional advanced AI organization features (with consent) |
| Basic account and profile management | Optional premium conveniences, never essential care access |

### 20.2 Hard Rules

- Never charge users to retrieve, correct or export their own core records, or to access essential safety information.
- No upgrade modal during logging flows. Prompts can be dismissed and preferences are respected.
- Show price, renewal cadence and cancellation clearly. No manipulative trials. No health-targeted ads.
- Cancellation or expiry never deletes or hides data.
- Payments are not built until Phase 5. Design the entitlement check now (one central service), but do not add premium gating to MVP features.

> **[Gap]** The basic vs detailed report boundary and the pricing are not defined (G-13).

---

## 21. Scalability, Performance and Reliability

### 21.1 Scalability Approach

- **Modular monolith** first. Web, API and worker scale independently (Vercel scales web automatically; add API and worker containers on the VPS or move to larger instances).
- The API is stateless (sessions in Postgres, rate limits and cache in Redis), so horizontal API replicas behind the reverse proxy are possible.
- Heavy work (reports, exports, scans, emails, recalculation) runs in the worker, never in request handlers.
- Indexes: `(ownerUserId, localDate)` / `(ownerUserId, occurredAt)` on every log table, plus a partial index on non-deleted rows.
- The timeline reads several tables. Start with a `UNION ALL` query using keyset pagination. Introduce a read-model table (`TimelineItem`, updated by domain events) only if measurements require it [Proposed].
- A single VPS is a single point of failure. Document the path to managed PostgreSQL, a replica or a second VPS when uptime targets require it.

### 21.2 Performance Targets [Proposed; see G-09]

| Metric | Target |
|---|---|
| Public pages LCP (p75, mobile) | < 2.5 s |
| INP (p75) | < 200 ms |
| CLS | < 0.1 |
| API p95 latency (CRUD) | < 300 ms |
| API p95 latency (timeline page) | < 600 ms |
| Quick symptom log | ≤ 3 interactions from dashboard |
| JS shipped on public pages | Budget enforced in CI |

### 21.3 Reliability

- Health endpoints. Uptime monitoring. Alerts on error rate, latency, DLQ depth and failed backups.
- Graceful degradation: read-only history stays available if the worker or Redis is down. Writes fail visibly instead of silently.
- Redis persistence: AOF (`everysec`) for BullMQ durability. Redis is **not** the source of truth for health data.

### 21.4 Backups and Disaster Recovery

| Item | Policy [Proposed] |
|---|---|
| PostgreSQL | Nightly encrypted `pg_dump` (or WAL archiving for PITR) to a separate off-VPS location (for example a separate R2 bucket with object lock). 30-day retention. |
| R2 objects | Versioning or lifecycle as appropriate. Exports expire. |
| Restore drill | Before launch and quarterly afterwards. Result recorded. **Required before declaring production readiness.** |
| RPO / RTO | Define with product (G-09). Starting point: RPO ≤ 24 h (≤ 5 min with WAL), RTO ≤ 4 h. |
| Deletion and backups | Document how deleted users' data ages out of backups (G-07). |

---

## 22. Testing Strategy and Quality Gates

### 22.1 Test Layers

| Layer | Tools | Scope |
|---|---|---|
| Unit | Jest | Domain rules, prediction algorithm (deterministic fixtures), date and timezone value objects, validators, policies, error mapping |
| Integration | Jest + Supertest + real PostgreSQL and Redis (Docker or Testcontainers) | Endpoints, persistence, constraints, transactions, BullMQ jobs, storage authorization, email adapters (fake transport) |
| Security | Jest/Supertest suites plus dependency audit and a DAST scan (for example OWASP ZAP) [Proposed] | Unauthorized, IDOR, privilege escalation, expired or revoked sessions, rotation, CSRF, rate limit, injection, leakage, file access, admin boundaries |
| Frontend | Jest + React Testing Library | Components, forms, validation, states, protected-route behaviour, API failure handling |
| E2E | Playwright (Chromium, Firefox, WebKit; mobile and tablet viewports) | Full journeys (§22.3) |
| Accessibility | axe (Playwright integration) plus manual screen-reader checks | WCAG |
| Load | k6 or similar [Proposed] | Timeline, logging and report endpoints |
| AI safety (Phase 5) | Evaluation suite in CI | Refusals, citations, escalation |

### 22.2 Mandatory Edge Cases

Duplicate submissions, concurrent edits (409), missing data, invalid dates (end before start, future dates where disallowed), timezone change after entries exist, **DST transitions**, backdated records, overlapping periods, invalid pagination cursors, empty states, large datasets (years of history), database failure, Redis failure, worker retries, partial failures and recovery, irregular cycles, insufficient data for prediction, and late corrections that trigger recalculation.

### 22.3 Critical E2E Journeys

1. Register → verify email → login → onboarding (skip all optional) → dashboard
2. Add period → view calendar (confirmed style) → view estimate (estimated style plus explanation) → edit → backdate → delete → audit history visible
3. Quick-log multiple symptoms, mood and sleep → timeline filter
4. Change life stage → all history intact
5. Consent withdraw and grant → export request → download → deletion request → completion
6. Document upload → scan → download via signed URL → delete
7. Session expiry mid-form → re-login → draft restored
8. Unauthorized access attempts (User B's IDs, admin routes as a member)
9. Logout → back button shows no cached private data

### 22.4 Quality Gates (CI and Release) [Source §17 + Engineering Instructions]

- [ ] Lint, strict typecheck and build pass
- [ ] Unit, integration, security, frontend and E2E critical suites pass, with **actual counts reported**
- [ ] Migrations apply cleanly to an empty database. Migration drift check.
- [ ] Dependency audit: no unresolved critical or high issues
- [ ] Cross-user isolation suite passes for every protected resource
- [ ] Predictions never create confirmed records (test)
- [ ] Life-stage switch preserves history; pregnancy episodes stay separate (test)
- [ ] Timeline, calendar and report date logic is consistent across timezones and DST (test)
- [ ] Private storage only; signed URLs are short-lived (test)
- [ ] Export and deletion produce auditable completion (test)
- [ ] Public routes have SEO metadata; private routes are noindex and no-store
- [ ] No secrets in the repo (secret scan)
- [ ] No critical console errors; no broken navigation; no fake integrations
- [ ] Backups, restore drill, monitoring, alerting, redacted logs and incident runbook in place (release)
- [ ] AI safety suite (when AI is enabled)

---

## 23. Development Phases and Implementation Roadmap

### 23.1 Product Roadmap [Source §16]

The plan is indicative for a focused team. It is not a delivery guarantee. A solo developer should reduce MVP scope and validate each phase with users [Source].

```mermaid
gantt
    dateFormat  YYYY-MM-DD
    axisFormat  %b
    title SheCare indicative roadmap (from project start)
    section Product
    0 Discovery & governance        :p0, 2026-12-01, 3w
    1 Foundation                    :p1, after p0, 3w
    2 Core tracking MVP             :p2, after p1, 4w
    3 Differentiation               :p3, after p2, 4w
    4 Life-stage expansion          :p4, after p3, 4w
    5 Intelligence & operations     :p5, after p4, 3w
    6 Production readiness          :p6, after p5, 4w
```

| Phase | Duration | Scope and exit criteria |
|---|---|---|
| 0. Discovery and governance | 2–3 weeks | User interviews, market and brand validation, clinical advisor, privacy mapping, requirements, clickable UX prototype |
| 1. Foundation | 3 weeks | Monorepo, CI/CD, Next.js public site, NestJS API, PostgreSQL, auth (lean), consent, Swagger, admin foundation, design system |
| 2. Core tracking MVP | 4 weeks | Onboarding, profile, cycle calendar, confirmed periods, symptoms and mood, timeline, basic insights, export |
| 3. Differentiation | 4 weeks | Prediction transparency, PCOS and irregular-cycle workspace, fertility signals, reports, privacy centre |
| 4. Life-stage expansion | 4 weeks | Pregnancy, postpartum, perimenopause and menopause, medications, appointments |
| 5. Intelligence and operations | 3 weeks | Reviewed content CMS, AI assistant behind a flag, notifications, subscriptions, admin workflows |
| 6. Production readiness | 4 weeks | Clinical review, penetration and security testing, accessibility, localization, performance, backups and restore, monitoring, launch checklist |

### 23.2 Sprint Groups and Exit Criteria [Source §22.4]

| Sprint group | Scope | Exit criteria |
|---|---|---|
| 1 — Trust foundation | Design system, responsive shell, auth and sessions, consent and privacy centre, profile, onboarding | Threat model approved. Secure session and consent tests pass. Private routes not indexed. |
| 2 — Core tracking | Calendar, confirmed periods, quick symptom, mood and sleep logging, edit and backdate, timeline, basic export | CRUD, ownership, date/timezone, audit and export tests pass. Logging usability tested. |
| 3 — Differentiation | Prediction explanation and uncertainty, PCOS workspace, custom symptoms, perimenopause model, doctor-ready report | No estimate persisted as fact. Abstention works. Clinician review gates pass. |
| 4 — Life-stage expansion | Fertility, pregnancy, postpartum, medications, appointments, treatment timeline | Each module has its own domain rules, consent, clinical review and retention rules. |
| 5 — Growth and operations | CMS, optional AI, notification preferences, subscriptions, support admin, advanced analytics | AI safety, billing reconciliation, notification dedup, support and observability tests pass. |
| Launch gate | Independent security assessment, accessibility review, load test, restore drill, privacy and legal review, clinical sign-off | All critical and high findings resolved or formally accepted. Checklist signed by product, engineering, security and clinical owners. |

### 23.3 Engineering Execution Order (Within Each Product Phase) [Engineering Instructions]

```mermaid
flowchart LR
    A[1 Audit & Architecture] --> B[2 Backend dev & hardening] --> C[3 Backend tests & security verification] --> D[4 Frontend design & dev] --> E[5 FE/BE integration] --> F[6 Full application testing] --> G[7 Production deployment & verification]
```

- Do not move to the next step until the current step's exit criteria are met.
- Backend contracts (OpenAPI plus Zod schemas) are stable before full frontend build.
- The frontend uses real APIs. No static dummy data passed off as working features.
- Report **actual** test counts and results at each gate.

**Backend exit criteria (before frontend integration):** critical and high tests pass; no critical or high vulnerability open; migrations run from a clean database; OpenAPI complete for implemented endpoints; authorization tested on every protected resource; data-integrity rules verified; Redis and jobs tested; consistent errors; typecheck and lint pass; nothing existing broken.

### 23.4 Documentation to Maintain

`IMPLEMENTATION_STATUS.md`, `docs/architecture/CURRENT_ARCHITECTURE.md`, `docs/architecture/IMPLEMENTATION_PLAN.md`, `docs/architecture/REUSE_REGISTRY.md`, `ARCHITECTURE.md`, `DATABASE_SCHEMA.md`, `API_DOCUMENTATION.md`, `AUTHENTICATION_ARCHITECTURE.md`, `SECURITY.md`, `docs/testing/BACKEND_TEST_PLAN.md`, `BACKEND_TEST_RESULTS.md`, `SECURITY_TEST_RESULTS.md`, `FRONTEND_TEST_RESULTS.md`, `INTEGRATION_TEST_RESULTS.md`, `DEPLOYMENT.md`, `CHANGELOG.md`. Update them after each phase.

### 23.5 Deployment Checklist (Phase 7)

- Production Dockerfiles (API, worker), `compose.prod.yml`, reverse proxy with TLS (Cloudflare origin certificate)
- GitHub Actions: CI gates → build images → deploy to staging → smoke test → manual approval → production. Vercel builds web per branch.
- Migrations run as a separate release step (`prisma migrate deploy`) before new API containers start. Changes are backwards-compatible (expand then contract).
- Rollback: previous image tags kept. Vercel instant rollback. Database rollback is a forward-fix migration plus restore as a last resort.
- Firewall, SSH hardening, fail2ban, automatic security updates
- Monitoring, Sentry, structured logs shipped off-box, health checks, alerting
- Backups configured and a **restore drill passed**
- Separate development, staging and production secrets. Nothing committed.

---

## 24. Success Metrics [Source §18, §22.6]

| Outcome | Metric | Guardrail |
|---|---|---|
| Activation | Share completing onboarding and first meaningful log | Do not force collection of unnecessary sensitive details |
| Ease of use | Time and taps to first period or symptom log; form abandonment; accessibility defects | Common entries take a few taps |
| Retention | Weekly retained users | No streaks, shame or excessive notifications |
| Logging completion | Users keep a useful record | Allow flexible frequency and missing days |
| Prediction trust | Correction rate, abstention rate, explanation views, reported confusion | Optimize for honest uncertainty, not more predictions |
| Practical utility | Report creation and export | Export stays free |
| Privacy | Consent withdrawal success; export and deletion completion time; unauthorized-access incidents; leakage tests | **Zero** health-data ad events and **zero** cross-user access |
| Free-tier fairness | Core tasks done without upgrade prompts; access after cancellation; cancellation success | All core records accessible and exportable |
| Reliability | API availability and latency, failed jobs, stale-data incidents, sync conflicts, recovery time, restore success, error-free sessions | No silent data loss |
| Support | Resolution time (auth, billing and data-loss issues tracked separately) | |
| Life-stage usefulness | PCOS and perimenopause report usage; usefulness rating after appointments; custom symptom adoption | Validate with real users and clinicians before broad claims |

> **[Gap]** No numeric targets except the zero-tolerance privacy targets (G-09).

---

## 25. Gaps, Ambiguities and Recommendations

| ID | Area | Gap or ambiguity | Recommendation | Owner |
|---|---|---|---|---|
| G-01 | Predictions | No algorithm, confidence method, minimum-history threshold or "irregular" definition | Start with a transparent statistical method (for example median and spread of the last N confirmed cycle lengths) with an explicit minimum (for example ≥ 3 cycles) and abstention above a variability threshold. Version it as `v1`. Clinical advisor reviews the wording. | Product + Clinical |
| G-02 | Auth | Blueprint lists MFA and passkeys and rotating refresh tokens; user asked for a lean login | Lean server-session design (§14.4). MFA and passkeys deferred to production readiness. **Confirm.** | Product |
| G-03 | Deployment | Cross-site cookies between Vercel and the VPS API | Use subdomains of one registrable domain, or proxy `/api` through Next.js. **Decide the domain.** | Eng |
| G-04 | Email | Provider not chosen | Choose one with an EU/US region option and DPA. Put it behind `MailProvider`. | Eng |
| G-05 | Data model | `User` vs `Account` vs `AdminUser` and `Device` semantics undefined | Single `User` identity. Admin is roles on `User`. Device info on `AuthSession`. | Eng |
| G-06 | API naming | `/symptoms` is used for logs while `SymptomDefinition` also exists | Keep `/symptoms` for logs as written. Add `/symptom-definitions` for the catalog. Alternatively rename to `/symptom-logs` before the first release (cheaper now than later). | Eng |
| G-07 | Privacy | Retention periods, deletion grace period, backup purge policy, export format and expiry undefined | Draft a retention schedule per data class. Define a deletion SLA (for example 30 days). Export as JSON plus CSV, link valid 7 days. Legal review. | Privacy + Legal |
| G-08 | Reports | PDF engine and report layout undefined; "basic" vs "detailed" not defined | Choose a server-side renderer in the worker. Design the report template with clinicians. | Eng + Clinical |
| G-09 | NFRs | No numeric SLOs, performance budgets, RPO/RTO or activation targets | Adopt the §21 proposals as initial targets. Revisit after beta. | Product + Eng |
| G-10 | Frontend privacy | Client-side draft storage of health data not addressed | `sessionStorage` only, cleared on logout. No service-worker caching of health data. | Privacy |
| G-11 | Encryption | "Selected high-risk fields" not listed | Candidates: free-text notes, ConditionRecord, Pregnancy outcome and BirthRecord, AI messages. Decide the key management approach. | Security |
| G-12 | UX copy | Sensitive outcome handling (pregnancy loss and similar) not specified | Clinician- and user-reviewed copy guidelines. Never infer outcomes. | Product + Clinical |
| G-13 | Monetization | Pricing, plan boundaries and regions not defined | Defer to Phase 5. Keep the entitlement service design-only until then. | Product |
| G-14 | Age | 18+ stated; verification method not stated; minors "consider safeguarding" | Self-attestation at registration for now. Block under-18 accounts. Legal review per market. | Legal |
| G-15 | Admin roles | Roles and permissions not enumerated | Adopt §7 roles. Confirm separation of duties for publishing. | Product |
| G-16 | Consent purposes | Purpose list not enumerated | Start with: essential, product analytics, research, AI processing, marketing email. Version as `ConsentVersion`. | Privacy |
| G-17 | Health metrics | `HealthMetric` types not enumerated | Start with blood pressure, heart rate, weight, BBT (shared). Units explicit. | Product |
| G-18 | Life stages | Canonical life-stage list not specified | Proposed: general cycle, irregular/PCOS, trying to conceive, pregnancy, postpartum, perimenopause, menopause, post-menopause. Multi-select allowed. | Product |
| G-19 | Localization | Launch locales beyond English and translation workflow undefined | English only at launch. Externalize strings now. Choose an i18n library compatible with App Router. | Eng |
| G-20 | Hosting | Blueprint suggests managed DB and Redis; instructions place them on the VPS | Follow the VPS approach. Accept the operational ownership (§21.4). Plan a migration path. | Eng |
| G-21 | Research | Quora research not done; Uvi and Leap complaints unverified | Run manual review before making public competitive claims [Source]. | Product |
| G-22 | Brand | Trademark and domain not cleared | Clear before brand investment [Source]. | Legal |
| G-23 | Notifications | "Sensitive lock-screen defaults" is a mobile concept | Web equivalent: neutral email subjects and previews, no health details in notification text by default. | Product |
| G-24 | Contact / Help | Help Centre content source (CMS or static) undefined | Use the same content CMS with a `help` category. | Eng |

---

## 26. Risks and Mitigations [Source §20, extended]

| Risk | Mitigation |
|---|---|
| Scope too broad for launch | Focused MVP. Gate each life-stage module behind readiness criteria and feature flags. |
| Insufficient clinical oversight | Appoint qualified reviewers. Version content. Scheduled re-review. Publish disclaimers. |
| Privacy or security incident | Data minimization, threat model, independent testing, encryption, incident response, vendor review |
| Prediction harms trust | Transparent estimates, uncertainty, no contraceptive claims, manual correction, monitoring |
| Name conflicts | Trademark and domain clearance before brand investment |
| Low retention | Solve a recurring practical job (quick logging, timeline, reports). No addictive mechanics. |
| Regulatory expansion | Country-by-country legal and clinical assessment before each launch |
| AI misinformation | Constrained use cases, retrieval from reviewed content, adversarial tests, user reporting |
| Self-hosted database and Redis on a single VPS (added) | Encrypted off-site backups, restore drills, monitoring, documented path to managed or replicated database |
| Solo or small team capacity (added) | Reduce MVP to sprint groups 1–2 and validate before expanding [Source note] |

---

## 27. Future Enhancements

These are named in the blueprint as later or deferred. They are **not** new features.

| Enhancement | Precondition |
|---|---|
| iOS and Android clients on the same `/api/v1` | Stable API. Bearer-token support for the opaque session. |
| MFA (TOTP) and passkeys (WebAuthn) | Deferred from this release (§6.3) |
| Clinician or partner portal, or one-time secure report link | Explicit per-report authorization model, expiry, audit. No default access. |
| Historical data import (guided vendor imports beyond CSV) | Mapping and dedup pipeline |
| Context-aware AI education assistant | AI readiness gate (§19.3) |
| Global nutrition, localized food database, regional units | Licensed data source, initial region chosen |
| Full localization: Urdu, Arabic (RTL), Hindi, Spanish and others | i18n framework and translation review |
| Structured lab-result capture and document intelligence | Clinical governance and regulatory review |
| Community features | Moderation, abuse reporting, misinformation controls, safeguarding |
| Advanced analytics and premium programmes | Phase 5 monetization |
| PostgreSQL row-level security | Defence-in-depth hardening |
| Minors' accounts | Age-appropriate safeguarding and legal review |

---

## 28. Brand and Naming [Source §19]

- "SheCare" is a working name. It is a common phrase in healthcare branding. Before launch, clear trademarks in target jurisdictions and check company names, domains, social handles and app stores.
- Brand direction: calm, trustworthy, inclusive and clinically responsible. Not childish and not exclusively pink.
- Palette: see §13.3. Validate contrast before finalizing.

---

## Appendix A — Research References

Accessed during the research pass ending 19 Nov 2026. Store values are snapshots.

| Ref | Source |
|---|---|
| S1 | Flo — Google Play listing — https://play.google.com/store/apps/details?id=org.iggymedia.periodtracker |
| S2 | Clue — Google Play listing — https://play.google.com/store/apps/details?id=com.clue.android |
| S3 | Ovia — Google Play listing — https://play.google.com/store/apps/details?id=com.ovuline.fertility |
| S4 | Glow — Google Play listing — https://play.google.com/store/apps/details?id=com.glow.android |
| S5 | Natural Cycles — Google Play listing — https://play.google.com/store/apps/details?id=com.naturalcycles.cordova |
| S6 | Premom — Google Play listing — https://play.google.com/store/apps/details?id=premom.eh.com.ehpremomapp |
| S7 | JMIR 2025 — PCOS apps content analysis (MARS) — https://www.jmir.org/2025/1/e71118/ |
| S8 | JMIR 2025 — Reproductive health app privacy policies — https://www.jmir.org/2025/1/e51517 |
| S9 | Reddit r/Perimenopause — symptom tracking — https://www.reddit.com/r/Perimenopause/comments/1wtnevh/how_do_you_track_your_symptoms/ |
| S10 | Leap Fitness Period Tracker — https://play.google.com/store/apps/details?id=periodtracker.pregnancy.ovulationtracker |
| S11 | Maya — https://play.google.com/store/apps/details?id=in.plackal.lovecyclesfree |
| S12 | Stardust — https://play.google.com/store/apps/details?id=com.stardust.app |
| S13 | Uvi Health — https://play.google.com/store/apps/details?id=com.uvihealth |
| S14 | Clue review distribution (chrome-stats) — https://chrome-stats.com/d/com.clue.android/reviews |
| S15 | Maya AppBrain — https://www.appbrain.com/app/maya-period-%7C-pregnancy/in.plackal.lovecyclesfree |
| S16 | JMIR PCOS app evaluation (Uvi) — https://pmc.ncbi.nlm.nih.gov/articles/PMC12187023/ |
| S17 | Dawn Phase — 2026 low-star period-app review analysis — https://www.dawnphase.com/blog/period-app-complaints-2026 |
| S18 | Reddit r/Periods — Flo alternatives — https://www.reddit.com/r/Periods/comments/1xr1rru/flo_app_alternatives/ |
| S19 | Reddit r/Periods — switching from Flo — https://www.reddit.com/r/Periods/comments/1xnrsn8/i_need_to_switch_from_flo_asap_looking_for/ |
| S20 | Reddit r/TryingForABaby — Premom paywall — https://www.reddit.com/r/TryingForABaby/comments/1wfzstz/premom_just_paywalled_all_our_old_data/ |
| S21 | Reddit r/Perimenopause — https://www.reddit.com/r/Perimenopause/comments/1wtnevh/how_do_you_track_your_symptoms/ |
| S22 | Reddit r/Perimenopause — keeping track — https://www.reddit.com/r/Perimenopause/comments/1t0eo36/keeping_track/ |
| S23 | Reddit r/Perimenopause — app gap — https://www.reddit.com/r/Perimenopause/comments/1fmcrmf/what_app_would_you_use/ |
| S24 | Reddit r/Perimenopause — mood tracker — https://www.reddit.com/r/Perimenopause/comments/1xsvd3k/mood_tracker/ |
| S25 | Reddit r/womenEngineers — PCOS tool — https://www.reddit.com/r/womenEngineers/comments/1uw9q1m/as_a_woman_in_tech_with_pcos_i_built_the_health/ |
| S26 | FTC — Premom (Easy Healthcare) case — https://www.ftc.gov/legal-library/browse/cases-proceedings/202-3186-easy-healthcare-corporation-us-v |
| S27 | Mozilla Foundation — period tracker privacy review — https://foundation.mofostaging.net/en/nothing-personal/period-ovulation-trackers/ |
| S28 | JAMIA Open — fertility apps and user needs — https://academic.oup.com/jamiaopen/article/4/1/ooab013/6158372 |
| S29 | Reddit r/Periods — Flo premium and privacy — https://www.reddit.com/r/Periods/comments/1pzdpq6/is_the_flo_app_premium_worth_it/ |

---

## Appendix B — Glossary

| Term | Meaning |
|---|---|
| Confirmed record | A health event the user explicitly entered or confirmed (for example `PeriodEntry`) |
| Estimate / prediction | Algorithm output (`CyclePrediction`) stored separately, never history |
| Abstention | The prediction engine returns "not enough data" instead of a forecast |
| BBT | Basal body temperature |
| LH test | Luteinizing hormone (ovulation) test |
| CM | Cervical mucus observation |
| TTC | Trying to conceive |
| PCOS | Polycystic ovary syndrome (user-reported context only; never diagnosed by SheCare) |
| Episode | A bounded period such as one pregnancy, or one symptom occurrence within a day |
| Life stage | A user-selected context that drives dashboard configuration only |
| IDOR | Insecure direct object reference (cross-user access by ID) |
| DLQ | Dead-letter queue for jobs that exhausted their retries |
| RLS | PostgreSQL row-level security |
| R2 | Cloudflare's S3-compatible object storage |
| Modular monolith | A single deployable backend with strict internal module boundaries |
