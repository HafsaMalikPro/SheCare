# Remaining issues (complaint-driven work)

Updated 26 Nov 2026. Launch blockers that need accounts, people or decisions are listed in `docs/REMAINING_ISSUES.md` (B1–B11).

## Research gaps

| # | Gap | Next step |
|---|---|---|
| R-1 | Reddit unreadable with the available tools | Have a person read the relevant subreddits and log quotes with URL and date in `REVIEW_EVIDENCE_DATABASE.md` |
| R-2 | No Play Store or Quora evidence | Same manual collection |
| R-3 | 10 leads unverified (L-01 to L-10) | Open each page and either promote it to VERIFIED with a quote or delete it |
| R-4 | The sample shows problems exist, not how common they are | First-party interviews (`USER_COMPLAINT_ANALYSIS.md`) |

## Product gaps

| # | Gap | Blocked by |
|---|---|---|
| P-1 | Pregnancy test record type (UC-12, E-14) | Clinical specification (B9) |
| P-2 | Explicit breastfeeding or postpartum estimate pause | Clinical wording (B9) |
| P-3 | Handling after a pregnancy ends in loss (pause length, content) | Clinical input (B9) |
| P-4 | Transparent billing: price, renewal and cancel on one screen; no charge after cancel (UC-11) | Your decision to defer payments; Stripe keys |
| P-5 | ~~Onboarding question "Do you want estimates?"~~ | **Done** 26 Nov (E2E `01-onboarding`) |
| P-6 | Recently deleted does not cover custom symptoms, clinician references or uploaded files | Design decision: files would need storage-level soft delete |
| P-7 | ~~Snapshot compatibility check before restore~~ | **Done**: 409 `TRASH_SNAPSHOT_INCOMPATIBLE`, item kept (`trash.int-spec`) |
| P-8 | ~~CI guard against tracker SDKs or domains~~ | **Done**: `scripts/check-no-trackers.mjs` + 4 tests, runs in CI |
| P-9 | Import from Flo or Clue export formats | Needs real export samples from consenting users |
| P-10 | Email notification channel | SMTP provider (B5) |

## Policy items for you

- Commit publicly to giving notice before removing a feature (`SHECARE_DIFFERENTIATION.md`).
- Have counsel approve any "never shared or sold" marketing claim (B10).
