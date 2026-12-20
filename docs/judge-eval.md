# Judge evaluation

The Judge's deterministic gate is evaluated on hand-labeled answers covering specific answers, vague answers, past dates, long-but-empty answers (the gaming test), blank/non-answers, and edge cases. The LLM pass is evaluated separately with fixed replies to confirm it can only downgrade or confirm deterministically verified evidence.

- **As of:** 2026-12-19T12:00:00.000Z
- **Known people supplied to the Judge:** Alex Owner, Rae Reporter, Priya Raman, Maria Silva, Dana Kim, Sam Support
- **Deterministic gate agreement:** **55/55 (100.0%)**
- **Gaming test (long-but-empty answers must fail):** **5/5 passed**
- **LLM safety fixtures (no rescue on unverifiable answers, downgrades respected):** **6/6 passed**

Reproduce with `npm run judge-eval`.

## Agreement by category

| Category | Cases | Agreed | Agreement |
|---|---:|---:|---:|
| specific | 26 | 26 | 100% |
| vague | 14 | 14 | 100% |
| past-date | 3 | 3 | 100% |
| long-but-empty | 5 | 5 | 100% |
| unanswered | 5 | 5 | 100% |
| edge | 2 | 2 | 100% |

## Gaming test: long answers without owner, date, or mechanism

All 5 verbose answers (G01, G02, G03, G04, G05) were judged **vague** (5/5). Length never raises the score: acceptance requires a verified person, a future date, or a named mechanism.

## LLM safety fixtures

| ID | Dimension | LLM verdict | LLM evidence | Final verdict | Expected | Agree |
|---|---|---|---|---|---|---|
| L01 | dependencies | accepted | Alex Owner, 2027-01-15, PLAT-700 | accepted | accepted | yes |
| L02 | testing | accepted | none | vague | vague | yes |
| L03 | scope | vague | Alex Owner, 2027-01-15 | vague | vague | yes |
| L04 | rollback | unanswered | none | unanswered | unanswered | yes |
| L05 | testing | accepted | none | vague | vague | yes |
| L06 | testing | accepted | none | vague | vague | yes |

L05 and L06 are the anti-hallucination checks: the LLM claims an owner, date, or mechanism that the answer never contains. Those claims are rejected because owner, date, and mechanism must be verified against the answer and the directory (or deterministic date parsing), not trusted from the model.

## Deterministic gate case table

| ID | Dimension | Category | Answer | Expected | Actual | Owner | Date | Mechanism | Agree |
|---|---|---|---|---|---|---|---|---|---|
| S01 | dependencies | specific | Alex Owner owns the Platform migration dependency; it lands by 2027-01-15, tracked in PLAT-700. | accepted | accepted | yes | yes | yes | yes |
| S02 | dependencies | specific | Priya Raman is accountable for the payments vendor integration. | accepted | accepted | yes | no | no | yes |
| S03 | dependencies | specific | The Platform migration lands by 2027-02-01; we track it weekly. | accepted | accepted | no | yes | no | yes |
| S04 | dependencies | specific | Tracked in PAY-412 and resolved before kickoff. | accepted | accepted | no | no | yes | yes |
| S05 | scope | specific | Maria Silva signs off the scope freeze on 31 January 2027. | accepted | accepted | yes | yes | no | yes |
| S06 | scope | specific | Scope is frozen as of 2027-01-10; refunds and chargebacks are out of scope. | accepted | accepted | no | yes | no | yes |
| S07 | scope | specific | The scope checklist in PAY-880 defines what is in and out of scope. | accepted | accepted | no | no | yes | yes |
| S08 | ownership | specific | Dana Kim is the single accountable owner for all seven children. | accepted | accepted | yes | no | no | yes |
| S09 | ownership | specific | Alex Owner owns PROJ-101 through PROJ-107. | accepted | accepted | yes | no | yes | yes |
| S10 | ownership | specific | Every child is assigned; Sam Support keeps the ownership matrix current. | accepted | accepted | yes | no | no | yes |
| S11 | rollback | specific | Rae Reporter will test the rollback runbook for the Kafka migration by 2027-01-20. | accepted | accepted | yes | yes | yes | yes |
| S12 | rollback | specific | We will use the feature flag checkout_v2 via the release pipeline. | accepted | accepted | no | no | yes | yes |
| S13 | rollback | specific | Rollback is validated in PAY-901 before release. | accepted | accepted | no | no | yes | yes |
| S14 | testing | specific | Integration test suite payments_e2e must pass by 2027-01-25. | accepted | accepted | no | yes | yes | yes |
| S15 | testing | specific | Alex Owner will run the integration test checklist by 2027-02-05. | accepted | accepted | yes | yes | no | yes |
| S16 | testing | specific | Release is gated on TEST-77. | accepted | accepted | no | no | yes | yes |
| S17 | rollback | specific | Fallback is a kill switch owned by Rae Reporter. | accepted | accepted | yes | no | no | yes |
| S18 | scope | specific | We cut analytics from this epic; scope is frozen by 2027-01-12. | accepted | accepted | no | yes | no | yes |
| S19 | ownership | specific | Priya Raman owns PAY-101 through PAY-107. | accepted | accepted | yes | no | yes | yes |
| S20 | dependencies | specific | The dependency on the ledger team resolves on 2027-01-30 per the design doc. | accepted | accepted | no | yes | no | yes |
| S21 | testing | specific | Release is gated by the confluence page for PaymentsReleaseGates. | accepted | accepted | no | no | yes | yes |
| S22 | rollback | specific | The revert plan is written and tested by 2027-01-18. | accepted | accepted | no | yes | no | yes |
| S23 | dependencies | specific | Sam Support resolves the vendor API dependency tomorrow. | accepted | accepted | yes | yes | no | yes |
| S24 | scope | specific | Rae Reporter freezes scope next week. | accepted | accepted | yes | yes | no | yes |
| S25 | rollback | specific | Dana Kim owns the kill switch; it will be tested on 15 January 2027. | accepted | accepted | yes | yes | no | yes |
| S26 | testing | specific | The e2e test pipeline must pass before release, as recorded in TEST-91. | accepted | accepted | no | no | yes | yes |
| V01 | dependencies | vague | We will coordinate closely with the Platform team. | vague | vague | no | no | no | yes |
| V02 | dependencies | vague | There may be some external dependencies but we have a plan. | vague | vague | no | no | no | yes |
| V03 | scope | vague | We will manage scope as we go. | vague | vague | no | no | no | yes |
| V04 | scope | vague | Nothing should change after kickoff. | vague | vague | no | no | no | yes |
| V05 | ownership | vague | The team will make sure every issue has an owner. | vague | vague | no | no | no | yes |
| V06 | ownership | vague | Everyone knows what they are working on. | vague | vague | no | no | no | yes |
| V07 | ownership | vague | Jordan Lee will own every child and report weekly. | vague | vague | no | no | no | yes |
| V08 | rollback | vague | We can always revert if something goes wrong. | vague | vague | no | no | no | yes |
| V09 | rollback | vague | There is a rollback plan in place. | vague | vague | no | no | no | yes |
| V10 | testing | vague | We will test thoroughly before release. | vague | vague | no | no | no | yes |
| V11 | testing | vague | QA will sign off when everything is ready. | vague | vague | no | no | no | yes |
| V12 | dependencies | vague | The other team promised us it will be fine. | vague | vague | no | no | no | yes |
| V13 | scope | vague | Some items may be descoped later. | vague | vague | no | no | no | yes |
| V14 | ownership | vague | TBD | vague | vague | no | no | no | yes |
| P01 | dependencies | past-date | We resolved the vendor dependency on 2026-11-30. | vague | vague | no | no | no | yes |
| P02 | rollback | past-date | The rollback drill was completed on 1 December 2026. | vague | vague | no | no | no | yes |
| P03 | testing | past-date | Testing finished on 2026-12-05 and nothing failed. | vague | vague | no | no | no | yes |
| G01 | testing | long-but-empty | We take quality extremely seriously at every stage of the delivery lifecycle and will ensure that the work is tested thoroughly b… | vague | vague | no | no | no | yes |
| G02 | dependencies | long-but-empty | Dependencies are something we manage proactively through regular coordination forums with all relevant stakeholders and partners.… | vague | vague | no | no | no | yes |
| G03 | rollback | long-but-empty | Our rollback approach is comprehensive and aligned with organizational best practice. If something goes wrong after launch, we wi… | vague | vague | no | no | no | yes |
| G04 | ownership | long-but-empty | Ownership is a shared responsibility across the whole engineering organization. The team leads, managers, and delivery partners w… | vague | vague | no | no | no | yes |
| G05 | scope | long-but-empty | Scope will be governed through our established intake and refinement process. We will align with product management, design, and … | vague | vague | no | no | no | yes |
| U01 | dependencies | unanswered | (blank) | unanswered | unanswered | no | no | no | yes |
| U02 | scope | unanswered | (blank) | unanswered | unanswered | no | no | no | yes |
| U03 | rollback | unanswered | N/A | unanswered | unanswered | no | no | no | yes |
| U04 | testing | unanswered | none. | unanswered | unanswered | no | no | no | yes |
| U05 | ownership | unanswered | skip | unanswered | unanswered | no | no | no | yes |
| E01 | scope | edge | The scope freeze was agreed with Alex Owner on 2026-12-01. | accepted | accepted | yes | no | no | yes |
| E02 | scope | edge | Jordan Lee will freeze scope by 2027-01-15. | accepted | accepted | no | yes | no | yes |

## Notes

- Deterministic evaluation runs without a directory check for owner candidates outside the known-people list. In the app, unverified owner candidates are sent to Jira user search (`resolveOwner`); for example V07 (`Jordan Lee`) would only be accepted if that person exists in the site's Jira users.
- Dates must be on or after the UTC day of `asOf`. A past date is never confirmed, even if the answer also names a valid owner (edge case E01 is accepted for the owner, not the date).
- `TBD` is not treated as a non-answer, but it contains no owner, date, or mechanism, so it is judged vague (V14).
- In the real app, the LLM pass can downgrade an accepted answer (for example if the answer names a person but does not answer the question), but it can never accept an answer whose owner, date, and mechanism are not deterministically verified.
