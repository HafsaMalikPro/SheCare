# SheCare differentiation

These are positioning statements SheCare can make **because the code does them and tests prove it**. A claim must not go into marketing until the matching row says "Proven".

| Promise | Proof | Status |
|---|---|---|
| "Your health data is never sold or shared with advertisers or analytics companies." | No tracker or ad SDK in the code; CSP limited to first-party origins | Proven by code inspection. **Legal review required before publishing (B10).** A CI guard is recommended |
| "Estimates are ranges, are clearly labelled, and you can switch them off." | `user-control.int-spec.ts` UC-01; engine tests | Proven |
| "No prediction when your history can't support one." | Engine abstain tests | Proven |
| "Estimates pause while you track a pregnancy." | UC-08 tests | Proven |
| "Delete by mistake? Restore it for 30 days." | `trash.int-spec.ts`; Chrome UC-03 | Proven |
| "Hide topics you don't want to see. We'll never ask again." | UC-02 tests | Proven |
| "Tracking, history and export are free. No upgrade pop-ups while you log." | Chrome UC-05 | Proven for the current build |
| "Reminders only when you want them; off means off." | UC-04 and notification tests | Proven (in-app; email pending B5) |
| "We tell you exactly what is encrypted." | Privacy notice data inventory | Proven. No "end-to-end" claim is made, and none should be |

## Product policies (from the evidence)

- **Don't remove features silently** (E-08). Any removal is announced in the app and in the changelog at least 30 days ahead, with an export path.
- **No streaks, badges or guilt copy.** This is already the case.
- **Make no regulatory claims** (for example HIPAA) without a real legal and technical assessment.
