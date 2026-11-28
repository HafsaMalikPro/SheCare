# Test data report

All test data was created **through the real API** (and the worker for emails, scans, reports, exports and reminders) by `qa/api/suite.ts`, then extended through the real UI by the Chrome suite. Nothing is mocked in the frontend. Data lives only in **dedicated databases**; development and production data are never touched.

| Environment | Database | Redis DB | Ports | Files | Reset |
|---|---|---|---|---|---|
| QA (live API + Chrome) | `shecare_app_qa` | 8 | API 4300, web 3300 | `~/.shecare/qa/{mail,storage}` | `qa/reset.sh` (refuses any other DB) |
| Load test | `shecare_app_load` | 9 | API 4401–4402 | `~/.shecare/load/` | `qa/load/seed-load.cjs` (refuses non-`_load` DBs) |
| E2E (CI) | `shecare_app_e2e` | 7 | API 4100, web 3100 | `test-results/e2e-data` | `e2e/prepare.cjs` (refuses non-`_e2e` DBs) |
| Backend integration | `shecare_app_test` | 6 | in-process | temp | `test/setup/global-setup.ts` |

## Test accounts (QA)

Password for every QA account: `Sage-and-ivory 2026 passphrase` (QA only; these accounts exist only in `shecare_app_qa`).

| Account | Role | Data (counts after the run) | Purpose |
|---|---|---|---|
| amara.okafor@qa.shecare.test | Member | 16 periods over ~14 months with irregular cycles of 29–45 days, per-day flow (2 imported from CSV); 42 symptom logs incl. custom "Itchy scalp" + template + favourites; 25 mood, 27 sleep; 3 medications with dose log; 6 appointments + clinicians; 5 documents (one rejected disguised executable); PCOS journal, reported conditions (encrypted notes), measurements, hydration/exercise/meals; reports, export, support ticket, bookmark, appointment reminder notification | Main member: dashboard, cycle, estimates, timeline, reports, documents |
| sofia.martinez@qa.shecare.test | Member | Perimenopause profile; 11 symptom episodes (several per day); triggers, treatments; 3 moods (incl. stored XSS payload) | Menopause workspace; **User B** for every isolation test |
| leila.haddad@qa.shecare.test | Member | 2 pregnancy episodes (one ended with birth record), events, appointments; 13 feeds, pumping, recovery journal | Pregnancy and postpartum |
| grace.chen@qa.shecare.test | Member | Trying-to-conceive profile; BBT, LH tests, cervical mucus, notes; **420 symptom logs** over 140 days | Fertility workspace; large-dataset pagination |
| zoe.park@qa.shecare.test | Member | Password reset, password change, email change, deletion request then cancellation | Account-recovery and privacy flows |
| hannah.brooks@qa.shecare.test | Member, **unverified** | None (writes refused) | Unverified-account rules |
| priya.nair@qa.shecare.test | Super admin | — | Flags, users, audit, plans, AI prompts, system health |
| daniel.reyes@qa.shecare.test | Content editor | — | Drafts, sources (cannot review or publish) |
| ruth.adeyemi@qa.shecare.test | Clinical reviewer | Reviewer profile (MBBS, MRCOG) | Review, publish, archive, categories |
| marta.kowalski@qa.shecare.test | Privacy officer | — | Privacy requests, scoped audited access |
| tom.fischer@qa.shecare.test | Support agent | — | Ticket queue (no health-record access) |

Shared content created: 2 articles (one reviewed and **published** with an NHS source and reviewer credentials, one archived), 1 medical source, 1 extra category, 1 plan (SheCare Plus £4.99/month), 4 support tickets (including contact-form and spam-honeypot submissions), 1 prompt version, about 900 audit-log rows.

## Valid, invalid and edge-case data covered

* Backdated, overlapping (rejected), future-dated (rejected for logs, allowed for appointments, treatments and medications), end-before-start (422), and invalid calendar dates (`2026-02-30`, `2026-13-01`).
* Severity and scale boundaries (0, 6, 9), negative durations, implausible BBT for its unit, blood pressure without diastolic, wrong unit for heart rate.
* Malicious strings: SQL injection in search, stored XSS, RTL override characters, prototype-pollution keys, 3 MB bodies, malformed JSON.
* Duplicate submissions (idempotency replay and key reuse), stale versions (409), concurrent insight recomputes.
* Empty states: Zoe has no records; Hannah's writes are refused; the plans list was empty before a plan was created.
* Large data: 420 symptom logs (pages of 100); timeline of 150+ items across 8+ types; for load testing, **1,000 synthetic members** with about 60 records each (see `SCALABILITY_AND_LOAD_TEST_REPORT.md`).

## Load-test members

`load-0000@load.shecare.test` … `load-0999@load.shecare.test`, created through the app's own `AccountService` (the same rows a real sign-up creates), each verified with 6 periods, 20 moods, 20 sleep logs, 15 symptoms and one pre-issued session (stored hashed; tokens kept in `qa/load/tokens.json`, which is git-ignored).

## Demo data: 1 admin, 2 members, weekly plans (26 Nov 2026)

Created by `qa/seed-demo.ts` through the real API, in the QA environment `shecare_app_qa_run11`. All people are fictional, and the emails use the reserved `.test` domain. The password is generated per run, printed once, and never stored. The script refuses to run against production or a non-QA database, and refuses if the accounts already exist.

| Account | Role | Data |
|---|---|---|
| `admin@demo.shecare.test` | super_admin | Created the weekly plans through the admin API |
| `ayesha.khan@demo.shecare.test` | member | PCOS (clinician-diagnosed); irregular cycles of 42–51 days (4 periods with per-day flow, 1 spotting); 48 symptoms; 30 mood and 30 sleep entries; 12 weekly weights; 6 PCOS journal entries; metformin with reminders and 21 dose logs; vitamin D; an endocrinologist, one past and one upcoming appointment; exercise and hydration |
| `mariam.siddiqui@demo.shecare.test` | member | Regular cycles of about 28–29 days, trying to conceive (6 periods, the latest ongoing); 56 BBT readings with a biphasic pattern; 10 LH tests; 10 cervical-mucus entries; a fertility note; folic acid with 20 dose logs; mood, sleep, exercise and meals; an upcoming GP appointment |

**Weekly plans** (the `week` interval is new):
- `premium_weekly`: £0.99/week.
- `premium_plus_weekly`: £1.99/week.

Both are **sample QA prices**; final pricing is your decision (G-13). Checkout stays blocked until Stripe is configured.

**Note:** the public `/pricing` page caches plan data for 5 minutes, so a newly added plan appears there within about 5 minutes.

Chrome screenshots: `docs/evidence/demo/`.
