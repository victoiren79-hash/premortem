# Premortem: Build Plan

Companion to `premorten.md` (the spec). This file is the executable plan for the agent.
Written Dec 9, 2026. Target submit: **Dec 21**. Official cutoff per spec: **Dec 22, 12:00pm PT** (= Dec 22, 22:00 in Kigali, UTC+2; confirm on the rules page).

---

## 0. The core risk, and the answer up front

**Risk:** "Where does the training corpus of failed projects come from in a hackathon?"

**Answer (this reframes the whole build and the pitch):**

> Premortem has no training corpus. It is not a model trained on failed projects. It is *retrieval plus mechanical signals over the customer's own Jira history*, with an LLM used only to question and to judge answers. Every install already has its corpus on day 0: the closed epics in its own Jira.

What we still need for the hackathon is **evidence that the engine works on real, messy history**, and a **demo site that isn't faked**. We get that with three layers, all running through one code path:

| Layer | What it is | What it proves | Label in UI |
|---|---|---|---|
| **L1: Real public history** | Closed epics from public Jira repositories (the "Public Jira Dataset", Apache etc.), imported into the canonical schema | Engine works on real, messy data, not data we authored | `Backtest (public data)` |
| **L2: Replay mode** | Run Premortem "as of" each historical epic's kickoff, using only data that existed then, store the predictions, then grade them against what happened | Honest, leak-free predictive evidence: hit / miss / unknown, lift over base rate | `Backtest (replayed)` |
| **L3: Live dogfood epic** | A real epic on the demo site (Premortem's own build), challenged for real, closed by Dec 18, graded by the real scheduled job | The loop closes on live data with nothing staged | `Live` |

Plus **L0: judges can install it on their own Jira**. With little history it says "insufficient precedent" and runs structural checks only. That is the strongest "nothing is faked" proof.

**Replay mode is the key engineering idea.** `challenge(epic, asOf)` is the same function for live and historical epics. The backtest, the seeded track-record page and the live app are therefore one code path.

---

## 1. Scope and priorities

### P0 (must ship)
1. Canonical history schema + importers (Jira live adapter, public-dataset adapter)
2. Evidence engine: signals, similarity, precedent-based risk flags, structural checks, insufficient-precedent mode
3. Replay harness + backtest numbers (this is the data answer)
4. Interrogator (Rovo agent) + Judge (structured pass, hybrid deterministic + LLM)
5. Readiness brief (Confluence), risk review with human confirm gate, Jira risk issues
6. Calibration scheduled job + Track record page (hit / miss / unknown, per-type confidence tiers)
7. MCP with `get_risk_patterns` and `premortem_review`
8. Submission pack (install link, judge instructions, video, bonus write-ups, Marketplace review ticket)

### P1 (only if ahead)
Dismissal feedback loop into future runs; Confluence backfill of old plans; text-embedding similarity.

### Non-goals
Training or fine-tuning anything. Multi-site support. Custom dashboards beyond the five surfaces. Predicting novel failures (we say so in the limits).

### Cut order
P1 items → Judge LLM semantic pass (keep deterministic gate) → per-type confidence tiers UI polish → MCP second tool (keep `get_risk_patterns`) . **Never cut:** replay/backtest, calibration job, track record page, confirm gate.

---

## 2. Day 1 verification spikes (go/no-go before real code)

The spec lists three unknowns; there is a fourth. Do all four today, timebox 3 hours total, write results to `docs/spikes.md`. Do not assume answers.

| # | Question | Pass | Fallback |
|---|---|---|---|
| S1 | What can the Teamwork Graph API read and write? | Can read connected context (people, linked pages) | Patterns stay in Forge storage; graph used read-only or dropped from claims |
| S2 | How does a Jira epic get assigned to a Forge Rovo agent? | Assignment or mention triggers the agent | Issue panel button "Challenge this epic" is the primary trigger |
| S3 | Exact tool schema for `rovo:mcp` | Two tools register and are callable from an external client | Ship one tool; document the second |
| S4 | **How does Forge call an LLM for the structured Judge pass?** (Forge-hosted LLM option, Rovo action, or external call via declared egress) | A call returns schema-constrained JSON | Judge = deterministic rubric + Rovo agent's own pass with a strict JSON reply parsed and validated; note egress implications for any "runs on Atlassian" claim |
| S5 | Forge limits: storage record size/quota, function timeout, scheduled-trigger cadence, rate limits | Know the numbers | Chunk records, queue long jobs, precompute in batches |
| S6 | **Dataset feasibility** (see section 3): how many closed epics in the public data have usable baselines and children? | At least ~150 usable epics across several components | Widen to more repos; otherwise reduce claims to the usable count and say so |

Also do today: hello-world Forge app deployed to a dev site with: one Rovo agent, one action, one MCP stub, one issue panel, one project page, one scheduled trigger. Confirms the toolchain before the real work.

---

## 3. Data plan

### 3.1 Sources

1. **Public Jira Dataset** (University of Hamburg, Zenodo, "The Public Jira Dataset"): 16 public Jira repositories, 1,822 projects, 2.7M issues, with changelogs, comments and issue links. Latest version is anonymised. It ships as a ~5.8 GB MongoDB dump. **Check the licence and citation requirement on the Zenodo record before use, and cite Montgomery, Lüders, Maalej (MSR 2022) in the README and submission.**
   - Practical route: do not load everything. Restore the dump (or query the public Jira REST APIs of a few repos directly), filter to Epic issue types with children and links, and export a compact JSON subset.
2. **Generator (supplement only):** a documented, seeded generator for the *demo site's own* history, used only where the public data can't provide a specific demo scenario. Every generated record carries `source: "synthetic"` and the UI/README say so. Prefer real data for the headline numbers.
3. **The live demo site** (L3) and **judges' own Jira** (L0).

### 3.2 Feasibility trap to check first (S6)

Signals need a **baseline date** to compute slip. Public Jira issues often lack due dates. Candidate baselines, in priority order:
1. Epic due date at kickoff (if set)
2. Fix version release date at kickoff (and slip = later change to the fix version or release date in the changelog)
3. Number of fix-version changes after kickoff as a slip proxy

If an epic has none of these, its dependency outcome is **Unknown** by rule, not guessed. Report the usable count honestly (for example "N of M epics had a usable baseline"). Run this analysis first; the result decides how big the backtest can be.

Also verify how epics relate to children in each repo (Epic Link vs parent field, and whether the subtask level is used), since this varies by repo and project.

### 3.3 Canonical schema (`packages/core/schema.ts`)

All engines read this and nothing else. Adapters write it.

```ts
type EpicRecord = {
  id: string;                  // "KAFKA-1234" or "demo:EP-12"
  source: "jira-live" | "public-dataset" | "synthetic";
  sourceUrl?: string;          // link back to real public issue for citations
  title: string;
  components: string[]; labels: string[];
  linkedPageIds: string[];     // Confluence page ids / ancestors where available
  people: string[];            // assignee/reporter/child assignees (anonymised ids ok)
  kickoffAt: string;           // ISO. Defines the "as of" boundary
  baselineDue?: string;        // see 3.2
  resolvedAt?: string;
  children: Child[];
  events: Event[];             // status transitions, reassignments, version changes, with timestamps
  links: Link[];               // links to issues outside the epic, with target component + created/resolved
};
type Child = { key: string; type: string; createdAt: string; resolvedAt?: string;
               assigneeHistory: {at: string; to?: string}[]; reopenedCount: number };
type Link = { key: string; type: "blocks"|"is blocked by"|"caused by"|"relates"; targetType: string;
              targetComponent?: string; createdAt: string; resolvedAt?: string };
```

Keep records compact (summaries, not raw dumps). Size against the limits found in S5.

### 3.4 Where the data lives
- **Live epics:** Jira (read via Jira APIs with the user's permissions).
- **History store:** Forge storage holding `EpicRecord`s for the demo history and for backfilled customer history. Index keys by component and label for candidate retrieval.
- Historical public epics are **not** recreated as real Jira issues (Jira doesn't let you backdate history faithfully). They live in the history store and are cited by their real public keys, with links.

---

## 4. Evidence engine (`packages/core/engine`)

Pure TypeScript, no Forge imports, fully unit-testable.

### 4.1 Signals (computed on closed epics)

| Signal | Definition | Missing data → |
|---|---|---|
| `slip_days` | `resolvedAt − baselineDue`, clamp ≥ 0 | `unknown` |
| `reopened_count` | Children moved from done back to open | 0 if events present, `unknown` if no event history |
| `post_kickoff_children_pct` | Children created after kickoff / children at kickoff | `unknown` if kickoff child count is 0 |
| `post_release_bugs` | Bug/incident issues linked to the epic or its children created within `W` days after `resolvedAt` (W = 14, configurable) | `unknown` if the window hasn't elapsed |
| `unassigned_or_churn` | Share of children unassigned > N days, or reassigned ≥ 3 times | `unknown` if no assignee history |
| `cross_component_block` | A linked issue in a *different component* was "blocking" or resolved after baseline while the epic slipped | `unknown` if no links or no baseline |

All thresholds live in `config/thresholds.json`, shown in the UI, and returned by MCP.

### 4.2 Similarity (shortlist for the LLM)

Candidate retrieval by shared component or label, then score:

```
score = 0.35*jaccard(components) + 0.20*jaccard(labels) + 0.20*jaccard(people)
      + 0.15*jaccard(linkedPageIds) + 0.10*sizeBandMatch
```

Take top K=8 closed epics with `score ≥ min_score`. Weights and K are config. Exclude any epic whose `kickoffAt`/`resolvedAt` falls after the `asOf` boundary (leak guard, section 5).

**Insufficient precedent:** fewer than `MIN_PRECEDENT` (default 5) closed similar epics → `mode: "structural"`. No precedent-based risks are emitted.

### 4.3 Risk flags

For each risk type, over the shortlist: `precedent_rate = hits / (hits + misses)` (unknowns excluded from the denominator but **counted and displayed**).
- Emit a **precedent risk** when `precedent_rate ≥ flag_threshold` (default 0.4) and the evaluable count ≥ 4. It carries citations: issue keys + the signal values.
- Emit **structural risks** regardless of history (each labeled `structural, no precedent`):
  no epic owner · children unassigned · no cross-component links recorded · no rollback plan (no linked page or keyword) · no test child or label · no baseline due date.
- Every emitted risk object has: `type`, `basis: "precedent" | "structural"`, `citations[]`, `rate`, `n_evaluable`, `n_unknown`.

### 4.4 Confidence tiers (feeds back from calibration)

After grading (section 8), each risk type gets a tier: **Reliable** (hit rate meaningfully above base rate with enough n), **Weak**, or **Unproven**. The UI shows the tier next to every risk. A risk type whose predictions don't beat the base rate demotes itself automatically. This is also our answer to "what if your patterns are noise": the app measures and says so.

### 4.5 Tests
- Hand-built fixture epics for every signal and edge case (missing data, window not elapsed).
- Leak test: add a fixture with a future epic; assert it never appears in any `asOf` run.
- Determinism: same input → same shortlist and flags.
- Property tests: rates in [0,1], unknowns never counted as hits.

---

## 5. Replay mode and the backtest (the data answer, quantified)

### 5.1 `challenge(epicId, asOf)`

1. Build the evidence **only from records with `resolvedAt < asOf`** for precedent.
2. Use only the target epic's data with timestamps `≤ asOf` for structural checks.
3. Emit predictions (risk type, basis, rate, citations) and store them with `asOf`.
4. Later, grade each prediction against the target's full outcomes (section 8).

For historical epics, `asOf = kickoffAt`. For live epics, `asOf = now`.

### 5.2 Backtest protocol (time-forward, no leakage)

- Sort usable closed epics by kickoff. Hold out the **most recent ~30%** (or a rolling window) as test epics; precedent for each test epic comes only from epics closed before its kickoff.
- Report, per risk type and overall:
  - Precision of flagged risks (hit rate when flagged)
  - **Base rate** (hit rate over all evaluable test epics for that type)
  - **Lift** = precision / base rate
  - Share of grades that are **Unknown** (shown, never counted as wins)
  - Coverage: share of test epics where precedent mode (not structural) was available
- Compare against two simple baselines: (a) always flag (base rate), (b) flag by epic size only (child count above median).
- Output `docs/backtest-report.md` + `data/backtest.json`, and load the replayed predictions into storage so the Track record page shows them, tagged `Backtest (replayed)`.

### 5.3 What the backtest does *not* claim
It evaluates the **evidence engine** only (precedent flags), not the interview. Interview quality is evaluated separately (section 6.4). Say this plainly in the README.

### 5.4 If lift is weak
Report it as measured. Keep the product claim to what holds: it surfaces your own repeated patterns, tiers each risk type by proven reliability, and demotes types that don't beat the base rate. A weak type labeled "Unproven" is a feature that proves the loop is honest.

---

## 6. Interrogator and Judge

### 6.1 Session state (Forge storage)
`session = { epicId, asOf, evidencePack, questions[], answers[], verdicts[], dimensionScores, status }`. One question at a time.

### 6.2 Interrogator (Rovo agent)
- Input: the structured **evidence pack** (shortlist, signals, risks with citations). The LLM never sees the whole history.
- Question selection (deterministic): pick the next unresolved dimension (dependencies, scope, ownership, rollback, testing) by highest-priority risk with evidence. Ask about one thing.
- Every question must cite real issue keys and numbers from the pack.
- **Output guard:** post-process each generated question. Extract all issue keys and numbers; reject and regenerate if any key is not in the evidence pack. Fallback to a template question built from the pack if regeneration fails twice. This makes hallucinated citations impossible to display.

### 6.3 Judge (separate structured pass, hybrid)
Deterministic gate first, LLM second.

**Deterministic extraction from the answer:**
- Named owner: resolves to a real Jira user via user search? (`owner_ok`)
- Date: parses to a calendar date and is not in the past relative to `asOf` (`date_ok`)
- Mechanism: names a concrete artifact (page, ticket key, flag, runbook, test suite) (`mechanism_ok`)

**LLM pass (schema-constrained JSON):**
```json
{ "dimension": "rollback", "verdict": "accepted|vague|unanswered",
  "evidence": {"owner": "...|null", "date": "...|null", "mechanism": "...|null"},
  "reason": "one sentence" }
```
**Rule:** `accepted` requires at least one of owner/date/mechanism confirmed by the deterministic layer. Length never raises the score. Vague or unverifiable → 0. Unanswered stays flagged.

Dimension score = accepted answers over required answers for that dimension; shown as a fraction, not a decorative gauge.

### 6.4 Judge evaluation (cheap, credible)
Hand-label ~40 answers (specific vs vague vs long-but-empty). Report agreement and the gaming test (long answer, no owner/date → must fail). Put the table in the README.

---

## 7. Brief, risk review, confirm gate

- **Brief** (Confluence page): per-dimension score as `n/m`, each risk with citations or `structural, no precedent`, open items, mode banner (`Precedent-based` or `Insufficient precedent: structural only`), the thresholds used, and the confidence tier per risk type.
- **Risk review surface:** approve / edit / dismiss (dismissal requires a reason; stored for P1 feedback). Assign owner per risk.
- **Confirm gate:** nothing is created in Jira or Confluence until a human clicks confirm. Write as the acting user so permissions apply (verify in S1/S5 which API path allows this).
- Idempotent writes: store the created issue keys on the session; a double click can't duplicate.

---

## 8. Calibration job

Scheduled Forge trigger (cadence per S5) plus an on-close trigger if available.

- For each stored prediction on an epic that has closed, compute its outcome signal using the table in the spec:
  - Dependency → hit if epic slipped **and** a cross-component linked issue was blocked or late
  - Scope → children added after kickoff beyond threshold %
  - Ownership → unassigned/reassigned beyond threshold
  - Rollback → bug/incident linked after release within W days
  - Testing → reopened or post-release bugs beyond threshold
- **Miss:** signal data complete, never fired. **Unknown:** insufficient data, window not elapsed, or no baseline.
- Persist `{predictionId, outcome, signalValues, gradedAt}`. Recompute per-type tier (section 4.4).
- Idempotent, resumable (processes in batches within the function timeout).
- Track record page reads only from stored grades. Every row links to the underlying issues.

---

## 9. MCP (`rovo:mcp`)

Tool schemas below are **placeholders until S3 confirms the real format.**

```
get_risk_patterns({ component: string, limit?: number })
  → { mode, n_precedent, patterns: [{type, rate, n_evaluable, n_unknown, tier,
        citations: [{key, url, signal}]}], thresholds }

premortem_review({ epicKey: string })
  → { mode, readiness: {dimension: "n/m"}, topRisks: [...], openItems: [...], briefUrl? }
```
- Read-only. No writes via MCP.
- Return structured JSON with the same citation objects the UI uses.
- Demo beat: an external coding agent calls `get_risk_patterns("<component>")` before planning and visibly changes its plan (adds a rollback step or splits a dependency). Script this as a repeatable run.

---

## 10. UI (Forge UI Kit)

Five surfaces, as in the spec. Rule: **every number and chip comes from stored data.**

1. **Epic panel:** states Not challenged → In challenge → Briefed → Tracking → Graded. Mode banner (`Precedent-based` / `Structural only: insufficient precedent`).
2. **Challenge view:** question card, evidence chips (issue key linking out, slip days), answer box, inline verdict (accepted / vague / unanswered with the reason). Every status has icon + label, not color alone.
3. **Readiness brief:** the Confluence page (section 7).
4. **Risk review:** per-risk approve/edit/dismiss with reason, owner picker, single confirm.
5. **Track record page:** hit rate by risk type with `n`, tier badge, table of predictions vs outcomes, filter by `Live` / `Backtest (replayed)` / `Backtest (public data)`, Unknowns shown as their own column, link to `backtest-report.md`.

Polish checklist: empty states (no history yet → explains structural mode), loading states for the evidence step, error states for Confluence/Jira failures, no decorative scores.

---

## 11. Demo data and the dogfood epic

- **Precedent pool:** real public epics from the repos that gave the best usable counts in S6, imported via the public-dataset adapter. Pick components so the demo epic has genuine overlap with the pool, and say in the UI/README that the demo history comes from public Jira data.
- **Live epic (L3):** the demo epic is **Premortem's own build** (or a small sub-epic of it). Create it on the demo site by **Dec 11 to 12**, 4 to 7 children, challenge it for real, and close it by **Dec 18** so the scheduled job grades it for real. Outcomes are whatever they are. A miss or unknown is a good thing to show.
- **Video's "prediction landing" shot:** use a replayed backtest case where a flagged rollback or dependency risk was a hit, plus show a miss and an unknown beside it. Label the source in frame.
- **Never** pretend replayed rows are live.

---

## 12. Repo layout

```
premortem/
  README.md  PREMORTEM_BUILD_PLAN.md  premorten.md
  manifest.yml                 # Forge modules: rovo:agent, rovo:action, rovo:mcp,
                               # jira issue panel, project page, triggers, scheduled trigger
  config/ thresholds.json  similarity.json  risk-types.json
  packages/
    core/        # schema, engine (signals, similarity, risks), replay, calibration logic (pure TS)
    adapters/    # jiraLive.ts, publicDataset.ts, synthetic.ts
  src/
    resolvers/   # Forge resolvers: challenge, answer, confirm, trackrecord
    agent/       # Interrogator prompts + guards, Judge
    actions/ mcp/ jobs/
  ui/            # issue panel, project page
  scripts/
    import-public-jira.ts   backtest.ts   seed-history.ts   gen-synthetic.ts
  data/          # compact subsets + backtest.json (committed, with source + licence notes)
  docs/          # spikes.md  backtest-report.md  judge-eval.md  limits.md  marketplace.md
```
`packages/core` imports nothing from Forge, so backtests run locally and fast.

---

## 13. Schedule (Dec 9 to Dec 21)

Parallel streams: **A** engine/data, **B** Forge app + UI, **C** agent/Judge/MCP.

| Date | A: Engine / data | B: Forge / UI | C: Agent / Judge / MCP |
|---|---|---|---|
| **Dec 9 (today)** | S6 dataset feasibility, licence check, canonical schema | Hello-world app deployed; S1, S2, S5 | S3 (MCP schema), S4 (LLM access) |
| **Dec 10** | Public-dataset importer + compact subset; signals v1 + fixtures | Epic panel states + storage layer | Evidence-pack format; Interrogator prompt + citation guard |
| **Dec 11** | Similarity, risk flags, structural checks, insufficient-precedent mode. **Create the live epic and run the first challenge** | Challenge view | Judge deterministic layer |
| **Dec 12** | Replay harness + first backtest run (go/no-go on claims) | Brief writer to Confluence | Judge LLM pass + schema validation |
| **Dec 13** | Backtest protocol final, baselines, report draft | Risk review + confirm gate | End-to-end challenge on a real epic |
| **Dec 14** | Calibration logic + tiers | Track record page (reads grades) | MCP `get_risk_patterns` |
| **Dec 15** | Load replayed predictions into storage; grade them. **Open Marketplace review ticket** | Scheduled job wiring | MCP `premortem_review`; scripted coding-agent run |
| **Dec 16** | Backtest final numbers committed | Polish: empty/loading/error states, a11y | Judge eval set (40 answers) + gaming test |
| **Dec 17** | **Feature freeze (end of day)**. Bug bash, edge cases | UI polish | Bug bash |
| **Dec 18** | **Close the live epic**; confirm real grading runs | Fresh-account install test | Docs: README, limits, judge eval |
| **Dec 19** | Submission write-ups, bonus categories (Rovo agents, MCP, Teamwork Graph, Marketplace) | Screenshots | Video script and shot list |
| **Dec 20** | Record video from a tested run | Install link + judge instructions verified on a clean site | Final copy pass |
| **Dec 21** | **Submit** | | |
| Dec 22 (a.m.) | Emergency buffer only. Official cutoff is 12:00pm PT | | |

**Capacity note:** your Salvage submission targets Dec 20 with a freeze on Dec 17. The two plans collide on Dec 17 to 20. If one person does the reviews, put Premortem's video recording on **Dec 20 after Salvage is submitted**, and keep Premortem's Dec 18 to 19 work to docs and verification, which the agent can run alone.

---

## 14. The pitch: how to present the data question

### 14.1 Spoken answer (about 25 seconds, place after the problem beat)

> "You might ask: where is your training data on failed projects? We don't need any. Premortem doesn't train on failures. It reads the ones your team already has: slipped dates, reopened issues, bugs linked after launch. They're in your Jira on day zero. To prove it works on real history, we replayed it on **[N]** real closed epics from public Jira repositories, using only what was known at kickoff, and graded every prediction. Flagged risks came true **[X]%** of the time against a **[Y]%** base rate. We show the misses and the unknowns too. And when a team has too little history, it says 'insufficient precedent' and falls back to structural checks instead of inventing patterns."

Fill `[N] [X] [Y]` only from `data/backtest.json`. If lift is weak, change the sentence to what holds (see 5.4).

### 14.2 Submission paragraph ("Data and honesty")

> Premortem is retrieval and measurement over an organisation's own Jira history; it does not train on a corpus of failed projects. For this submission, the precedent pool is imported from public Jira repositories (Montgomery, Lüders and Maalej, MSR 2022, The Public Jira Dataset) and is labeled as such in the app. We replayed Premortem "as of" each historical epic's kickoff, using only earlier-closed epics, and graded the predictions against what happened, reporting hit rate, base rate, lift, and the share of unknowns. A live epic (Premortem's own build) was challenged and graded by the real scheduled job. Predictions are only as good as the history available; with too little history, Premortem runs structural checks only and says so.

### 14.3 Likely judge questions

| Question | Answer |
|---|---|
| "Isn't the demo data fake?" | Precedent comes from real public Jira repositories, labeled. Replayed predictions are labeled `Backtest`. One epic is live. Judges can install on their own site and see structural mode. |
| "Is that a leak?" | Time-forward: each test epic only sees epics that closed before its kickoff. There's a unit test that fails if a future epic appears. |
| "Does it just echo your own base rate?" | We report lift over base rate and over a size-only baseline. Risk types that don't beat the base rate are auto-labeled Unproven. |
| "What about a new team with no history?" | It says "insufficient precedent" and runs structural checks only. It never invents patterns. |
| "Can the Judge be gamed?" | Acceptance needs a verifiable owner, date, or mechanism. Length doesn't count. We report a gaming test. |
| "Could the LLM invent citations?" | Questions are generated from a structured evidence pack and every issue key is validated against it before display. |

---

## 15. Submission checklist

- [ ] Install link works from a **fresh account and clean site**; judge instructions cover both a seeded run and a structural-only run
- [ ] README: what it is, install, architecture, data sources and licence/citation, replay/backtest method, thresholds, limits
- [ ] `docs/backtest-report.md` with N, hit rate, base rate, lift, unknown share, baselines
- [ ] `docs/judge-eval.md` (agreement table and gaming test)
- [ ] Public YouTube video under 5 minutes ending on a graded prediction (labeled source)
- [ ] Category: Apps for Software Teams
- [ ] Bonus write-ups: Rovo Agents, Rovo MCP, Teamwork Graph (only claim what S1 confirmed), Marketplace (review ticket link)
- [ ] Limits stated: seeded/imported history, predictions bounded by history, no novel-failure claims
- [ ] Submit Dec 21; confirm the official cutoff on the rules page

---

## 16. Risks and fixes

| Risk | Fix |
|---|---|
| Public data lacks usable baselines/dates | S6 first; use fix-version slip proxy; report usable N; widen repos |
| Weak lift in backtest | Report honestly; tiers demote weak types; narrow the claim |
| Teamwork Graph writes unavailable | Patterns in Forge storage; graph is read-only context |
| Rovo epic assignment doesn't trigger | Issue panel button becomes primary trigger |
| No LLM access for the Judge (S4) | Deterministic rubric + agent JSON reply with strict validation |
| Forge limits (storage/timeouts) | Compact records, batch jobs, precompute backtest offline |
| Live epic doesn't close by Dec 18 | Keep it small (4 to 7 children); the backtest rows cover the demo's landing shot |
| Marketplace review is slow | Open the ticket Dec 15; don't make the submission depend on approval |

---

## 17. Working agreements for the agent

1. Read this plan and `premorten.md` fully. Do the Day 1 spikes before building.
2. `packages/core` stays free of Forge imports; every engine function has tests before UI work.
3. All thresholds and weights live in `config/`. No magic numbers.
4. Every number, chip and citation shown to the user comes from stored data; never hard-code UI figures.
5. Label data provenance everywhere: `Live`, `Backtest (replayed)`, `Backtest (public data)`, `synthetic`.
6. Never count `Unknown` as a hit. Never emit precedent-based risks below `MIN_PRECEDENT`.
7. Nothing is created in Jira/Confluence without the confirm click.
8. Write `STATUS.md` daily (done, blocked, next) and record spike answers in `docs/spikes.md`.
9. When something is cheap to reverse and ambiguous, decide, note it, continue.

### Kickoff prompt (paste to the agent)
> Read `PREMORTEM_BUILD_PLAN.md` and `premorten.md`. Today: (1) run spikes S1 to S6 and record results in `docs/spikes.md`, including the Public Jira Dataset licence and a feasibility count of usable closed epics; (2) deploy a hello-world Forge app with a Rovo agent, an action, an MCP stub, an issue panel, a project page and a scheduled trigger; (3) create the repo layout from section 12 and the canonical schema from section 3.3. Do not build anything under non-goals. Write `STATUS.md` when done.