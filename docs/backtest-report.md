# Premortem backtest report

Generated: 2026-12-18T22:14:00.893Z

## What was tested

The **evidence engine** was replayed time-forward on real, closed epics from the public Apache Software Foundation Jira (issues.apache.org/jira). Each epic was challenged as of its **planning cutoff** — its kickoff, or the moment its delivery baseline (due date or first fixVersion release date) first became known, whichever is later, and always strictly before the epic resolved. Precedent came only from epics resolved **before** that cutoff. Predictions were then graded against the epic's actual outcomes.

- Closed epics replayed: **145** across 24 Apache projects
- Children analysed: 2396; linked issues resolved: 897
- Epics where at least 5 comparable closed epics existed at the planning cutoff (precedent mode): **29** (20.0%)
- Epics with insufficient precedent (structural mode, no precedent-based predictions): 116
- Predictions flagged and graded: **55**

The evidence engine is the only thing measured here. Interview/Judge quality is evaluated separately in `docs/judge-eval.md`.

## Headline

- **Precision of flagged risks: 43.6%** (24 hits, 31 misses, 0 unknown)
- **Base rate (same testable population): 27.9%** (39 hits, 101 misses, 5 unknown)
- **Lift over base rate: 1.57×**
- Unknown share among flagged predictions: 0.0% (unknowns are never counted as hits)
- Size-only baseline (flag every risk for epics with above-median child count): 31.3%

## Results by risk type

| Risk type | Evaluated | Precedent coverage | Flagged | Hits | Misses | Unknown | Precision | Base rate | Lift | Size baseline | Tier |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| Dependencies | 145 | 20.0% | 5 | 1 | 4 | 0 | 20.0% | 8.3% | 2.40× | 8.3% | unproven |
| Scope | 145 | 20.0% | 20 | 13 | 7 | 0 | 65.0% | 62.1% | 1.05× | 69.2% | weak |
| Ownership | 145 | 20.0% | 12 | 5 | 7 | 0 | 41.7% | 34.5% | 1.21× | 38.5% | weak |
| Rollback | 145 | 20.0% | 0 | 0 | 0 | 0 | — | 6.9% | —× | 0.0% | unproven |
| Testing | 145 | 20.0% | 18 | 5 | 13 | 0 | 27.8% | 24.1% | 1.15× | 38.5% | weak |

Tiers require at least 8 graded flagged predictions and compare precision with the base rate (`tier_min_evaluable=8`, `tier_reliable_lift=1.25`, `tier_reliable_min_rate=0.40`):

- **Reliable:** hit rate meaningfully above base rate with enough graded predictions.
- **Weak:** at or above base rate, but not enough margin or volume to call reliable.
- **Unproven:** too few graded predictions or below base rate.

## Sensitivity: 30% recency holdout

Evaluating only the most recent 30% of usable epics (44 epics) gives precision 33.3% vs base rate 25.3% (lift 1.32×), with 24 flagged predictions and 36.4% precedent coverage.

## Outcome distribution (all 145 epics)

| Risk type | Hit | Miss | Unknown |
|---|---:|---:|---:|
| dependencies | 18 | 104 | 23 |
| scope | 91 | 54 | 0 |
| ownership | 53 | 92 | 0 |
| rollback | 3 | 142 | 0 |
| testing | 53 | 92 | 0 |

These are real base rates in the corpus, not claims about all software projects.

## Method and thresholds

- **Data source:** Apache Software Foundation public Jira REST API v2. No synthetic records are used.
- **Corpus selection:** all 804 resolved epics on Apache Jira were examined. 205 had a delivery baseline known while still open; 145 of those had at least one child issue and were imported. Epics without such a baseline were excluded so that slip is never guessed. See `data/feasibility.json`.
- **Baseline reconstruction:** `baselineDue` is the epic due date or the release date of the first fixVersion assigned while the epic was open, reconstructed from the issue changelog. Epics whose fixVersion was only set at/after resolution have no usable baseline and were excluded.
- **Replay cutoff:** `max(kickoffAt, baselineAt)`, always strictly before `resolvedAt`. The target snapshot only sees children, links and baseline data that existed at that instant. Precedent only includes epics resolved strictly before it. This is enforced in `challengeAt` and covered by leak tests.
- **Similarity:** weighted Jaccard over components (0.30), labels (0.15), people (0.15), linked pages (0.10), size band (0.10), and **same project** (0.20), with `min_similarity=0.15` and `max_shortlist=8`. *Deviation from the original plan:* the plan's five-signal formula (without project) produced only 4.5% coverage on real Apache history because Jira component names are granular and rarely repeat across epics; adding same-project comparability (20%) raised coverage to 20% without changing the leak boundary. This was a pre-registered design change made before inspecting backtest precision.
- **Flag rule:** precedent risk when failure rate ≥ `flag_threshold` (0.40) across ≥ `min_evaluable` (4) evaluable comparable epics; unknowns are excluded from the denominator but counted.
- **Base rate:** outcome rate for the same risk type over all precedent-mode test epics (the population for which a prediction could be made), so precision and base rate are compared on the same footing. Early epics with fewer than 5 comparable closed precedents run in structural mode and emit no precedent prediction.
- **Size baseline:** flag every risk type for precedent-mode epics whose child count exceeds the median child count of precedent-mode epics.
- **Protocol:** rolling time-forward replay (the plan permits a rolling window). Every usable closed epic is replayed at its own planning cutoff. A 30% recency holdout is reported above as a sensitivity check.
- **Outcome signals:** see `premorten.md` calibration table and `config/thresholds.json`; all thresholds are returned by the MCP tool and shown in the brief.

## Honest limits

- **Coverage is 20%.** Premortem needs at least five comparable closed epics before it will emit precedent-based risks. Early epics in a project's history correctly ran in structural mode. On a mature private Jira with more backfilled history, coverage should be higher; this corpus contains only the 145 epics with a reconstructable baseline while open.
- **Dependencies precision (20%) rests on only 5 flagged predictions.** It is directionally encouraging (base rate 8.3%) but statistically unproven; the tier shown is Unproven.
- **Scope, ownership and testing show weak lift** (1.05×–1.21×) in this corpus. Rollback was never flagged because its base rate (6.9%) is far below the 40% flag threshold. These are reported as measured; the UI labels them Weak/Unproven rather than claiming reliable patterns.
- **Public Jira data is noisy:** components and labels are taken from the current issue rather than reconstructed at kickoff; linked issue link creation times use the target issue's created date; Confluence link data is absent; reopen counts depend on the project's workflow having a status transition out of Done.
- **No causal claim:** this measures whether the evidence engine's flags beat the base rate on historical data it had not seen yet (strictly earlier closed epics). It does not claim new failures can be predicted, and it does not measure the interview.

## Reproduce

```bash
npm run import:data   # imports public Apache Jira epics into data/public-jira-epics.json
npm run backtest      # writes data/backtest.json and this report
npm test              # leak, determinism, unit and property tests
```

Machine-readable results: `data/backtest.json`. Dataset provenance: `data/provenance.json`. Feasibility: `data/feasibility.json`.