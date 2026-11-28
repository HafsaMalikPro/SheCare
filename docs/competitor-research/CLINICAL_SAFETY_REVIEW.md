# Clinical safety review (engineering self-review)

**This is not a clinical sign-off.** It lists what engineering changed and what a qualified clinician must review (B9).

| Change | Safety reasoning | Clinician must confirm |
|---|---|---|
| Estimates can be switched off (UC-01) | Removes a possibly misleading estimate; logging is unaffected | Wording of the "off" card |
| Estimates pause during a recorded active pregnancy (UC-08) | A period estimate during pregnancy is wrong and may distress. SheCare never infers pregnancy; only the member's record counts | Wording; whether to also pause after a pregnancy ends with a loss, and for how long |
| After pregnancy, the engine abstains until cycles stabilise | Postpartum and breastfeeding cycles are often irregular (E-09) | Whether an explicit postpartum or breastfeeding pause is needed |
| Hide pregnancy, fertility and postpartum topics (UC-02) | Reduces exposure to painful content. **Safety and urgent-care content can never be hidden** | That no urgent pathway sits in a hideable category |
| Recently deleted (UC-03) | Prevents accidental loss of history a clinician may need | — |

## Existing safeguards (unchanged)

- Every estimate carries the disclaimer: it "must not be used as contraception or to plan or avoid pregnancy".
- The fertility page states "SheCare is not contraception and not a fertility method". This is relevant to the Natural Cycles evidence (L-07).
- No diagnosis, and no inference of pregnancy or of its outcome (NN-9).
- The AI assistant stays off, behind the readiness gate, until clinical sign-off.
