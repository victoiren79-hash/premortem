# Premortem

**Cross-examine every Jira epic against your team's own history before work starts — then grade your own predictions when it closes.**

Premortem is a real Atlassian Forge app (Jira issue panel + project page, Rovo agent, Rovo MCP server, Confluence readiness brief, scheduled calibration). It is built for the **Atlassian Codegeist 2026** hackathon, category **Apps for Software Teams**.

![Premortem overview](docs/assets/premortem-card.png)

> **Status:** the core engine, Forge backend, UI Kit surfaces, data pipeline, backtest, Judge evaluation and documentation are implemented and pass local verification (152 tests, manifest schema validation, logged-in Forge lint). The app is registered in the **Premortem** Forge Developer Space (app id `ari:cloud:ecosystem::app/6007fe6b-a636-4cc1-b283-ab87f86ec006`), **deployed to the development environment (version 2.12.0)**, and **installed for Jira and Confluence on `premorten.atlassian.net`**. It was **live-verified end to end on 2026-12-20**: issue panel onboarding, structural interview, Judge accept/vague/skip verdicts, review, confirm gate writing the Confluence brief + 5 Jira risk issues, project track-record page, public backtest import (55 predictions, 44% vs 28% base rate, 1.57× lift), backfill of the closed SCRUM-2 test epic, and calibration via both the epic-updated trigger and the scheduled job (3 unknown, 2 pending, unknown never counted as a hit, 0 errors). Production is deployed (2026-12-20, first production deployment, version 2.5.0), the judge installation link is live (Sharing with anyone, Jira + Confluence), and the code is pushed to public GitHub (commit `163b4cf`). Marketplace listing, video, Devpost submission and live Rovo/MCP/Teamwork Graph/LLM-toggle checks are still pending. See [Verification status](#verification-status) and [STATUS.md](STATUS.md); the Devpost copy-paste pack is in [docs/devpost-form.md](docs/devpost-form.md).

---

## What it does

1. **Challenge.** From a Jira epic's **Premortem** issue panel, click **Challenge this epic**. Premortem reads the epic, its children, changelogs, links and remote links as the acting user.
2. **Evidence.** It compares the epic to closed epics in the available history using deterministic signals — slip against a delivery baseline, children added after kickoff, ownership churn, reopened issues, post-release bugs, late cross-component blockers. When fewer than 5 comparable closed epics exist, it says **insufficient precedent** and runs structural checks only. It never invents rates.
3. **Interrogator.** It asks one question at a time across five dimensions — **dependencies, scope, ownership, rollback, testing** — in priority order. Questions are generated from a structured evidence pack by Atlassian-hosted LLM (`@forge/llm`) **when the installer opts in** (off by default), with a strict citation guard, or from deterministic templates otherwise. Every key and number displayed is validated against the real evidence pack.
4. **Judge.** Each answer needs at least one verified specific: a known/Jira-resolved/graph-verified person, a concrete future date, or a named mechanism with a real identifier (ticket key, URL, named runbook/flag/test suite). Vague answers fail. Long answers never score higher. An optional LLM pass can confirm verified evidence or downgrade, never rescue an unverifiable answer.
5. **Review and confirm.** After the interview you get a per-dimension readiness summary (`1/1` or `0/1`) and proposed risks. Approve, edit or dismiss each risk with a reason, optionally assign an owner. **Nothing is written to Jira or Confluence until you click Confirm & create.** Confirming writes a readiness brief to Confluence and creates the approved risk issues in Jira, idempotently.
6. **Calibration and track record.** Predictions are stored at challenge time. An hourly scheduled trigger and an epic-updated trigger grade them hit/miss/unknown using the same deterministic signals; you can also click **Check calibration now**. The project page shows live predictions, backtest predictions, hit rates vs base rates, lift, confidence tiers, unknowns, and the underlying issue citations.
7. **MCP and Rovo.** `get_risk_patterns(component, limit?)` and `premortem_review(epic)` are exposed as a Rovo agent's actions and as a `rovo:mcp` server for external agents. Both are read-only. An open-source agent skill lives in `skills/premortem/SKILL.md`.
8. **Context & optional AI.** Teamwork Graph is consumed read-only for connected epic context (shown in the review, included in the brief and MCP review, and usable to verify an owner name). Forge LLM is opt-in per installation (off by default) so judges can test without incurring LLM usage; deterministic templates and the deterministic Judge gate are always available.

---

## Quick start

### Prerequisites

- Node.js 24 (the Forge CLI 16.2.0 accepts `^22.23.4 || ^24.22.1 || >=26.12.1`; this workspace's Node 25.7 was rejected by the CLI, so a local Node 24 was used for CLI/manifest checks).
- An Atlassian account with a Jira Cloud site where you can install development apps, and Forge CLI login.
- npm 11+.

### Local development and checks

```bash
npm install
npm run check        # typecheck core + 152 tests + build core into app/src/vendor
npm run judge-eval   # regenerates data/judge-eval.json and docs/judge-eval.md
npm run backtest     # re-runs the time-forward backtest -> data/backtest.json, docs/backtest-report.md
npm run import:data  # optional: re-import the public Apache Jira corpus (network, cached in .cache/)
```

`data/public-jira-epics.json` is committed, so `backtest` and the app bundle do not need the import step.

### Deploy and install (judge app installed in development at v2.12.0; production deployed at v2.5.0 and shared via installation link)

`scripts/forge.sh` wraps the Forge CLI with a project-local Node 24 (the workspace's Node 25.7 is rejected by Forge CLI 16.2.0). It runs from `app/` automatically.

On Windows without a terminal, double-click `FORGE-LOGIN.cmd` in the project folder: it asks for your Atlassian email, reads the API token from the clipboard (copy it in Notepad with Ctrl+C), verifies the login with `whoami`, and saves `FORGE_EMAIL`/`FORGE_API_TOKEN` to `%USERPROFILE%\.premorten-forge-env` (outside the repo). `scripts/forge.sh` loads that file automatically. The token must be an **Atlassian API token with scopes** for app **Forge** (Create API token with scopes → Select app: Forge), not a classic token.

```bash
scripts/forge.sh developer-spaces create "Premortem" --non-interactive   # one-time if you have no Developer Space
scripts/forge.sh register premortem --developer-space-id <space-id> --accept-terms --non-interactive
# CLI 16.2.0 rewrites app.id in app/manifest.yml automatically; otherwise paste the returned ari:cloud:ecosystem::app/<uuid>
scripts/forge.sh lint
scripts/forge.sh deploy -e development
scripts/forge.sh install --site premorten.atlassian.net --product Jira -e development --confirm-scopes
scripts/forge.sh install --site premorten.atlassian.net --product Confluence -e development --confirm-scopes
```

Current installations: **Jira** and **Confluence** on `premorten.atlassian.net` (development environment, app id `ari:cloud:ecosystem::app/6007fe6b-a636-4cc1-b283-ab87f86ec006`). After deploying code changes, run `forge install --upgrade` if the deploy reports new scopes.

For the **judge installation link**, production is already deployed (`scripts/forge.sh deploy -e production`, v2.5.0); in the Atlassian Developer Console → your app → **Distribution** → **Edit** → choose **Sharing** (or Sharing within organization) → select the products (**Jira and Confluence**; the brief uses Confluence) → Save → copy the installation link. Once an app is submitted for Marketplace listing it can no longer be shared via an installation link; see "Installation link vs Marketplace listing" in [docs/submission.md](docs/submission.md).

After install:

- Open any Jira issue → **Premortem** panel; open a project → **Premortem track record** page.
- Enable the app's actions/MCP tools in the site's Rovo/MCP admin settings to use the Rovo agent and `https://mcp.atlassian.com/forge/<appId>`.
- If Teamwork Graph preview is available on your site, grant `read:graph:issue:jira`; otherwise the app works without it.
- Forge LLM is **off by default**. Turn on "Use Forge LLM" in the project page or the issue-panel intro if you want AI question phrasing and the semantic Judge pass; no Forge LLM calls or charges happen while it is off.

See [STATUS.md](STATUS.md) for the exact post-deploy verification checklist and [docs/devpost-form.md](docs/devpost-form.md) for the copy-paste Devpost answers and remaining account steps.

### Judge instructions

**Structural-only run (fresh site, no history):** open an epic with children → Premortem issue panel shows 0 closed epics in history → **Challenge this epic**. The mode badge reads "Structural only"; questions are structural checks; answer a specific answer and a vague or skipped one; review risks; pick a Confluence space; confirm. Verify nothing existed before the confirm click and that the brief + approved risk issues appear after it.

**Seeded run:**

1. Open any project → **More** → **Premortem track record**, then click **Import public backtest data** — stores 145 real closed Apache Jira epics (labeled public data) and reruns the time-forward backtest inside the installation. The track record shows 55 backtest predictions and the metrics in [Backtest results](#backtest-results).
2. Optionally click **Backfill closed epics from {PROJECT}** (up to 5 previously unseen resolved epics per click; clicking again fetches the next batch) to add the site's own history, then challenge an epic with overlapping components/labels/people to see precedent-based risks citing those epics.
3. Confirm a brief, close the epic, then click **Check calibration now** (or wait for the hourly trigger) to see predictions graded hit/miss/unknown with reasons.
4. Ask Rovo "Challenge epic PROJ-123" or call the MCP tools from an external client (see [MCP and Rovo](#mcp-and-rovo)).

A fuller reviewer script is in [docs/marketplace.md](docs/marketplace.md).

---

## Verification status

Verified locally in this workspace (December 2026):

| Check | Result |
|---|---|
| Core TypeScript typecheck (`tsc --noEmit`) | clean |
| Automated tests (`vitest run`) | **152 passed** in 13 files (106 core + 46 Forge-service tests with in-memory KVS/Jira/Confluence/LLM/Graph fakes) |
| Backtest over real Apache Jira data | 145 epics replayed, 29 precedent (20.0% coverage), 55 flagged predictions, 43.6% precision vs 27.9% base rate, 1.57× lift (`data/backtest.json`, [docs/backtest-report.md](docs/backtest-report.md)) |
| Judge evaluation | 55/55 deterministic agreement (100%), 5/5 gaming cases rejected, 6/6 LLM-safety fixtures ([docs/judge-eval.md](docs/judge-eval.md)) |
| Manifest schema (`@forge/manifest` 13.11.0 `validate()`) | `success: true`, 0 errors; all 7 declared scopes present in the Forge scope registry |
| Logged-in `forge lint` (CLI 16.2.0) | **0 errors**, 1 warning: `app.rovo` metadata is required from 5 Jan 2027 but rejected by the installed manifest schema 13.11.0 |
| `forge register` / `forge deploy -e development` | registered `premortem` in Developer Space **Premortem**; currently deployed version **2.12.0**; Forge bundle/lint on upload succeeded |
| `forge install` | installed for **Jira** and **Confluence** on `premorten.atlassian.net` (development) |
| **Live issue panel + interview (2026-12-20)** | SCRUM-2 (Checkout migration): onboarding, structural mode, deterministic template question, Forge LLM off, vague answer rejected, specific date/mechanism answers accepted, skipped question flagged |
| **Live review + confirm gate** | Review screen showed 5 structural risks; confirming created the Confluence readiness brief (`Premortem readiness brief: SCRUM-2 — Checkout migration`, content verified) and Jira risk issues SCRUM-3…SCRUM-7; tracked 5 predictions |
| **Live track record** | Public import stored 145 epics and 55 predictions (24 hits, 31 misses, 44% vs 28%, 1.57×; 145 evaluated closed epics); backfill imported closed SCRUM-2 into site history (146 epics total: 145 public + 1 site); per-type tables, filters and labels verified |
| **Live calibration** | Closing SCRUM-2 fired the `avi:jira:updated:issue` trigger (`graded 3, pending 2, errors 0`); scheduled job also ran (`checked 1, graded 0, pending 2, errors 0`); 3 predictions marked Unknown and excluded from hit rate; 2 stayed pending for the post-release window |
| Backend + frontend bundles (esbuild, Forge packages external) | all 3 entry points bundle cleanly; Forge deploy bundling succeeded for backend and UI Kit resources |
| Vendor sync (`npm run build`) | compiled core + data copied into `app/src/vendor` |

**Live defects found and fixed during verification (all deployed through 2.12.0):** missing `assertIssueKey` local binding in `jira.js`; Confluence-spaces loading effect cancelling its own request in the issue panel; wrong backtest metadata field in the project page (`evaluated closed epics`); misleading pending wording for the post-release window.

**Not yet verified live:** Rovo agent conversation, external MCP call, Teamwork Graph read, Forge LLM call path (toggle-on), scheduled trigger timing beyond observed runs, and production/installation-link install on a clean account. Production is deployed (v2.5.0), the installation link is created (see [docs/devpost-form.md](docs/devpost-form.md)), and a second app registration for Marketplace listing is deployed; the clean-account install test, Marketplace listing submission, video and Devpost submission are still pending.

---

## Architecture

See [docs/architecture.md](docs/architecture.md) for the data-flow diagram, trust boundaries and provenance labels, and [docs/demo-script.md](docs/demo-script.md) for a timed under-5-minute demo script.

```
packages/core/            Pure TypeScript, zero Forge imports — all business logic
  src/schema.ts           Canonical EpicRecord / Child / Link / EvidencePack / Prediction / Grade
  src/config.ts           Default thresholds, similarity weights, risk types, keywords
  src/signals.ts          Mechanical outcome signals + evaluateOutcome
  src/similarity.ts       Weighted Jaccard similarity + shortlist
  src/structural.ts       Structural checks (no owner, unassigned children, no baseline, no links, no children,
                          no rollback plan, no test signal)
  src/evidence.ts         challengeAt(epic, asOf, history, config) — single evidence path for live, replay, MCP
  src/tiers.ts            Confidence tiers (Unproven / Weak / Reliable) from hits, misses, base rate
  src/judge.ts            Deterministic answer gate + optional validated LLM pass
  src/questions.ts        Dimension priority, LLM question generation + citation guard, template fallback
  src/calibration.ts      Predictions, grading (hit/miss/unknown, pending), summaries
  src/backtest.ts         Rolling / holdout time-forward replay harness
  src/patterns.ts         Risk-pattern aggregation for get_risk_patterns
  src/brief.ts            Readiness brief model + Confluence storage XHTML renderer
  test/                   Vitest suites, fixtures, leak/determinism tests

config/                   thresholds.json, similarity.json, risk-types.json, keywords.json, llm.json

scripts/
  import-public-jira.ts   Imports Apache Jira epics + children + links + changelog baselines into data/
  run-backtest.ts         Runs the backtest, writes data/backtest.json + docs/backtest-report.md
  judge-eval.ts           Hand-labeled Judge evaluation -> data/judge-eval.json + docs/judge-eval.md
  sync-vendor.mjs         Copies compiled core and data/config into app/src/vendor
  forge.sh                Runs the Forge CLI with a project-local Node 24 (bootstrap + wrapper)

skills/premortem/SKILL.md  Open-source agent skill for third-party MCP clients using Premortem

app/                      Forge app (native UI Kit 2 + Node runtime)
  manifest.yml            jira:issuePanel, jira:projectPage, rovo:agent, rovo:mcp, 2 actions,
                          5 functions, scheduledTrigger (hour), trigger (issue updated), llm module
  prompts/interrogator.txt Rovo agent prompt
  resources/icon.svg      App icon
  src/index.js            Function exports
  src/context.js          Per-invocation Forge context (KVS store, Jira, Confluence, Teamwork Graph, @forge/llm)
  src/resolvers.js        UI resolvers (user-scoped), incl. setLlmEnabled
  src/actions.js          Rovo actions / MCP tools (user-scoped from tool context)
  src/jobs.js             Scheduled + issue-updated calibration (app-scoped)
  src/services/
    storage.js            KVS wrapper: chunked history (~140 KB chunks), sessions, prediction index/groups, meta
                          (incl. llmEnabled toggle, default false)
    jira.js               Jira Cloud REST v3: search/jql, changelog (paginated + fallback), children, remote links,
                          user search, issue types, create issue
    confluence.js         Confluence REST v2: spaces, create page (storage format)
    fields.js             Pure converters (ADF text, status category, assignee history normalisation)
    liveEpic.js           Jira API data -> canonical EpicRecord; fetchLiveEpic tolerates optional endpoint failures
    teamworkGraph.js      Optional read-only direct jiraWorkItem ARI lookup + graphContextFromItem normaliser
    challengeService.js   start/answer/skip/next, risk review, confirm gate, brief page (incl. graph context),
                          idempotent issue creation, opt-in LLM gating
    dataService.js        list spaces/users, setLlmEnabled, import public history, backfill project history,
                          calibration with rotation, track record
    mcpService.js         get_risk_patterns + premortem_review (incl. graph context in previews) shared by Rovo/MCP
  src/frontend/
    index.jsx / IssuePanelApp.jsx    Issue panel: Not challenged / In challenge / Briefed / Tracking / Graded
    project-page.jsx / ProjectPageApp.jsx  Track record: live + backtest summaries, per-type tables, filters, actions
    ui.jsx                           Shared Forge UI Kit styles/helpers (xcss tokens, badges, citation list)
  src/vendor/             Generated: compiled core + public dataset + provenance + llm config
  test/                   App-service tests with in-memory KVS + fake Jira/Confluence/LLM/Graph
```

The single evidence path `challengeAt` is used for live challenges (issue panel), MCP previews and the backtest replay, so the backtest measures the same code that runs live.

---

## Data sources, provenance and citation

- **No synthetic data.** All historical evidence comes from real public Apache Software Foundation Jira issues (`https://issues.apache.org/jira`, Jira Server REST API v2, anonymous public access). 804 resolved epics were examined; 205 had a delivery baseline known while still open; 145 of those had children and were imported (24 projects, 80 components, 2,396 children, 897 resolved links). Details: `data/feasibility.json`, `data/provenance.json`.
- **License/attribution:** issue data is publicly accessible from Apache Jira; Apache, Apache project names and the Apache feather logo are trademarks of The Apache Software Foundation. Each imported record cites its real public issue key (e.g. `https://issues.apache.org/jira/browse/OAK-9036`).
- **Related dataset:** the build plan referenced *The Public Jira Dataset* (Montgomery, Lüders and Maalej, MSR 2022) and explicitly permitted querying public Jira REST APIs directly instead of restoring the ~5.8 GB MongoDB dump; this project took that direct-API route and cites the paper as related work, not as ingested data.
- **Provenance labels in the app:**
  - `Live` — predictions from challenges run on the site's epics.
  - `Backtest (replayed)` / `Backtest (public data)` — predictions produced by time-forward replay on the 145 public closed epics.
  - `Site Jira history` — epics backfilled from your own site into the history corpus.
  - `Synthetic` — reserved source kind; not used.
- **Live epic data** is read from your Jira as the acting user; team history stays in Forge storage for the installation.

---

## Risk types and outcome signals

Every prediction has one of five types and is graded mechanically when the epic closes:

| Risk type | Counts as a **hit** if | Config signal |
|---|---|---|
| Dependencies | Epic slipped against its baseline **and** a linked issue in another component was blocked or late | `slip_days`, `cross_component_block` |
| Scope | Children added after kickoff + grace period ≥ 35% of all children | `post_kickoff_children_pct` |
| Ownership | ≥ 30% of children sat unassigned > 7 days or were reassigned ≥ 3 times | `unassigned_or_churn_share` |
| Rollback | ≥ 1 bug/incident issue linked within 14 days after resolution | `post_release_bugs` |
| Testing | ≥ 1 reopened child **or** ≥ 1 post-release bug within 14 days | `reopened_count`, `post_release_bugs` |

- **Miss:** data complete, signal never fired.
- **Unknown:** data too thin / baseline missing / post-release window not yet elapsed. **Unknown is never counted as a hit** and is excluded from hit-rate denominators, counted separately.
- **Precedent risk flag:** failure rate ≥ `flag_threshold` (0.40) across ≥ `min_evaluable` (4) evaluable comparable closed epics, with ≥ `min_precedent` (5) comparable closed epics available at all. Otherwise structural checks only.
- **Tiers:** Unproven until ≥ 8 graded flagged predictions; Reliable if precision ≥ 1.25× base rate and ≥ 0.40; Weak if lift ≥ 1; otherwise Unproven. Types below base rate are demoted.

All thresholds and weights live in `config/` and are compiled into `packages/core/src/config.ts` defaults (`npm run build` syncs vendored config):

`post_release_bug_window_days 14`, `post_release_bug_threshold 1`, `kickoff_grace_days 14`, `post_kickoff_children_pct_threshold 0.35`, `reopened_count_threshold 1`, `unassigned_days_threshold 7`, `reassignment_count_threshold 3`, `churn_share_threshold 0.3`, `slip_days_min 1`, `flag_threshold 0.4`, `min_evaluable 4`, `min_precedent 5`, `max_shortlist 8`, `min_similarity 0.15`, `citations_limit 5`, `tier_min_evaluable 8`, `tier_reliable_lift 1.25`, `tier_reliable_min_rate 0.4`.

---

## Replay method and backtest results

From [docs/backtest-report.md](docs/backtest-report.md) (regenerated by `npm run backtest`):

- **Planning cutoff:** `max(kickoffAt, baselineAt)`, where `baselineAt` is the first moment the delivery baseline (epic due date, or first fixVersion release date) was known while the epic was open, reconstructed from the changelog. Always strictly before resolution.
- **Leak guard:** only epics resolved strictly before the cutoff enter precedent; target snapshots exclude children/links created later and hide baselines not yet known. A core test fails if a future epic appears; determinism and "no future data" tests cover the snapshot and replay boundaries.
- **Protocol:** rolling time-forward replay — every usable closed epic is replayed at its own cutoff. A 30% recency holdout is reported as a sensitivity check.
- **Similarity:** weighted Jaccard over components 0.30, labels 0.15, people 0.15, linked pages 0.10, size band 0.10, and same project 0.20; `min_similarity 0.15`, `max_shortlist 8`. The plan's original five-signal formula without project comparability produced only 4.5% precedent coverage on real Apache history (component names are granular); the same-project weight raised coverage to 20% without changing the leak boundary. This pre-registered change is documented in the report.
- **Base rate:** outcome rate for the same risk type across all precedent-mode test epics (the population eligible for a prediction), so precision and base rate compare like with like. **Size baseline:** flagging every risk for precedent-mode epics with above-median child count.

### Headline (rolling replay, 145 evaluated epics)

| Metric | Value |
|---|---:|
| Closed epics replayed | 145 across 24 projects |
| Epics in precedent mode (≥5 comparable closed epics at cutoff) | 29 (20.0%) |
| Epics in structural mode (no precedent predictions) | 116 |
| Flagged predictions graded | 55 |
| **Precision (hit rate)** | **43.6%** (24 hits, 31 misses, 0 unknown) |
| **Base rate** | **27.9%** (39 hits, 101 misses, 5 unknown) |
| **Lift over base rate** | **1.57×** |
| Unknown share among flagged predictions | 0.0% |
| Size-only baseline precision | 31.3% |
| Holdout: most recent 30% (44 epics) | 33.3% vs 25.3% base, lift 1.32×, 24 flagged, 36.4% coverage |

### By risk type

| Risk type | Flagged | Hits | Misses | Unknown | Precision | Base rate | Lift | Tier |
|---|---:|---:|---:|---:|---:|---:|---:|---|
| Dependencies | 5 | 1 | 4 | 0 | 20.0% | 8.3% | 2.40× | Unproven |
| Scope | 20 | 13 | 7 | 0 | 65.0% | 62.1% | 1.05× | Weak |
| Ownership | 12 | 5 | 7 | 0 | 41.7% | 34.5% | 1.21× | Weak |
| Rollback | 0 | 0 | 0 | 0 | — | 6.9% | — | Unproven |
| Testing | 18 | 5 | 13 | 0 | 27.8% | 24.1% | 1.15× | Weak |

**Read honestly:** coverage is 20% because only 145 of 804 resolved Apache epics had both a baseline known while open and children. Headline lift is real on those 55 predictions but not overwhelming; dependencies look strongest but rest on 5 flagged predictions; scope/ownership/testing show weak lift; rollback never crossed the flag threshold. The UI labels these Unproven/Weak rather than overclaiming. The backtest measures the evidence engine only — not the interview/Judge. It does not claim novel failures can be predicted.

---

## Judge evaluation

Details and the full 55-row table are in [docs/judge-eval.md](docs/judge-eval.md) (`npm run judge-eval`). Deterministic gate, no LLM, no directory lookup for unknown names (the app adds Jira user search for owner candidates):

| Category | Cases | Agreement |
|---|---:|---:|
| Specific answers (verified owner, future date, named mechanism) | 26 | 26/26 (100%) |
| Vague answers (incl. unverified name, past date, "TBD") | 14 | 14/14 (100%) |
| Past dates only (never confirmed) | 3 | 3/3 (100%) |
| **Long-but-empty gaming test** (verbose, no owner/date/mechanism) | 5 | **5/5 judged vague** |
| Unanswered / blank / N/A / none / skip | 5 | 5/5 (100%) |
| Edge cases (past date + valid owner accepted for owner only; unverified name + future date accepted for date only) | 2 | 2/2 (100%) |
| **Total** | **55** | **55/55 (100%)** |

**LLM safety fixtures (6/6):** the LLM pass can confirm an accept only when deterministic checks verify a known/resolved owner, a date that actually appears in the answer and is not past, or a mechanism that appears in the answer and has a concrete identifier. Fixtures cover: specific + LLM accept → accepted; vague + LLM accept → downgraded to vague; specific + LLM vague → vague; LLM unanswered → unanswered; and two anti-hallucination cases where the LLM invents an owner, date, or mechanism absent from the answer → still vague with empty evidence.

Example gaming case rejected as vague: *"We take quality extremely seriously at every stage of the delivery lifecycle and will ensure that the work is tested thoroughly by the appropriate people… comprehensive reviews, monitor key metrics… regular communication cadence…"* — 100+ words, no name, no date, no named artifact.

---

## MCP and Rovo

- **Rovo agent:** `rovo:agent` key `premortem-interrogator` ("Premortem Interrogator"), prompt at `app/prompts/interrogator.txt`, conversation starters, actions `premortem_review` and `get_risk_patterns`. It is read-only and conversational; Forge cannot assign an epic to an agent automatically, so the issue panel is the primary challenge flow.
- **Rovo MCP:** `rovo:mcp` key `premortem-mcp`, tools `get_risk_patterns` and `premortem_review`, single server per app, endpoint `https://mcp.atlassian.com/forge/<appId>` (admin must enable tools). See `docs/submission.md` for full request/response shapes.

```
get_risk_patterns(component: string, limit?: 1..10)  -> read-only aggregate over closed history with real citations
premortem_review(epic: string)                      -> read-only evidence review (stored session or live preview)
```

Both return `insufficient_precedent`/structural mode honestly when history is thin. No MCP tool writes anything.

**Manifest metadata note:** Atlassian docs say apps using Rovo modules must declare `app.rovo` metadata from **Jan 5, 2027**. The installed `@forge/manifest` 13.11.0 rejects `app.rovo`, so it is not in `manifest.yml` yet; add it when the CLI supports it and re-run `forge lint` (see `docs/spikes.md` S3).

---

## Teamwork Graph and Forge LLM

**Teamwork Graph (optional, read-only):** during a challenge and during MCP evidence previews, Premortem looks up the epic by ARI (`ari:cloud:jira:{cloudId}:issue/{issueId}`) via `api.asUser().requestTeamworkGraph` using the `read:graph:issue:jira` scope. Verified connected context (status, issue type, assignee) is shown in the challenge and review views, appended to the Confluence brief under "Connected context (Teamwork Graph)", and returned as `connectedContext` by MCP `premortem_review`. The verified graph assignee also joins the Judge's known-people list, so a name confirmed by Teamwork Graph can satisfy the deterministic owner check. There is no graph write API; all persistent patterns/grades stay in Forge storage. If the preview permission or API is unavailable, the lookup returns null and nothing else changes.

**Forge LLM (optional, opt-in, off by default):** the hackathon notes that Forge LLMs are optional, not provided with credits, and only charged when an app calls them. So Premortem makes **zero Forge LLM calls by default**:
- Off (default): questions are deterministic templates built from the evidence pack; the Judge uses only its deterministic owner/date/mechanism gate. Full flow works; no LLM usage.
- On (toggle in the project page or the issue-panel intro; stored as `meta.llmEnabled`): question phrasing and a semantic Judge pass use Atlassian-hosted `claude-haiku-4-5-20251001` through `@forge/llm`. The citation guard and deterministic validation still apply; LLM failures fall back automatically to templates/deterministic verdicts.

`docs/spikes.md` S4 has the verified platform details and limits.

---

## Testing

```bash
npm test            # 152 tests: core engine + Forge service flows with fakes
npm run typecheck   # core TypeScript check
npm run check       # typecheck + tests + build/vendor sync
npm run judge-eval  # Judge agreement, gaming test, LLM safety fixtures
npm run backtest    # re-run replay backtest on data/public-jira-epics.json
```

Coverage highlights:

- **Core:** signals (slip, reopen, scope change, post-release bugs, ownership churn), similarity/shortlist, precedent vs structural mode, tier computation, deterministic answers, LLM judge validation, question citation guard (hallucinated keys/numbers rejected, fallback after two attempts), brief XHTML, calibration grading (pending/unknown/hit/miss, idempotency), leak tests (no future epic/link/child visible at cutoff), time-forward determinism, risk patterns.
- **App services with in-memory fakes:** full challenge flow (start → accept/vague/blank/skip → brief), nothing created before confirm, dismiss reason required, edit + owner assignment, Confluence page content, Jira issue creation with issue-type fallback, idempotent retry, calibration while open/closed/fetch-error, track record live scoping and labels, project backfill dedupe, public dataset import/re-run with honest provenance labels, MCP tools, Teamwork Graph enrichment (judge owner verification + brief section + MCP preview context), Forge LLM opt-in toggle (default off makes zero LLM calls), Jira REST payload mapping, changelog assignee/reopen reconstruction, fetch fallbacks, calibration rotation selection.

See [docs/limits.md](docs/limits.md) for what is not covered (live Forge runtime, UI rendering, Rovo/MCP/Graph live calls).

---

## Limits (summary)

- Not yet deployed or live-tested; see `STATUS.md`.
- Backtest coverage 20%; 55 flagged predictions; dependency lift based on 5 rows (Unproven); scope/ownership/testing Weak; rollback never flagged.
- Public data is noisy: components/labels taken from current issues; link time uses target created date; no Confluence links in public records.
- Predictions are only as good as available history; no novel-failure claim.
- Dismissals are stored with reasons and appear in the brief, but do not yet adjust future scoring (P1 in the plan). Confluence backfill of old plans and embedding similarity are also P1 and not implemented.
- Sessions are one KVS record; extremely large epics (hundreds of children) could approach the 240 KiB value limit.
- Forge LLM calls are off by default and opt-in; Teamwork Graph context is optional and read-only. Neither is required for the core flow.
- The Marketplace listing and installation-link sharing cannot coexist on the same Forge app id; the submission plan uses two registrations of the same code (see `docs/submission.md`).
- Full list: [docs/limits.md](docs/limits.md).

---

## Repository layout

```
README.md  STATUS.md  LICENSE  premorten.md  premorten_build_plan.md
config/            thresholds, similarity, risk types, keywords, llm
packages/core/     pure TS engine + Vitest tests
app/               Forge app (manifest, backend, UI Kit frontend, prompts, icon, vendor, tests)
scripts/           data import, backtest, judge eval, vendor sync, forge.sh wrapper
skills/            open-source agent skill for external MCP clients
data/              public-jira-epics.json (145 real epics), provenance.json, feasibility.json,
                   backtest.json, judge-eval.json
docs/              backtest-report.md, judge-eval.md, spikes.md, limits.md, marketplace.md,
                   submission.md, devpost-form.md
.cache/            gitignored raw Apache Jira cache from the importer
.tools/            gitignored project-local Node 24 used by scripts/forge.sh
```

## Scripts

| Script | Purpose |
|---|---|
| `npm run check` | typecheck + tests + build/vendor sync |
| `npm test` | run all Vitest suites |
| `npm run build` | compile core to `dist/` and copy to `app/src/vendor` + data/config |
| `npm run import:data` | re-import public Apache Jira epics (rate-limited, cached) |
| `npm run backtest` | write `data/backtest.json` and `docs/backtest-report.md` |
| `npm run judge-eval` | write `data/judge-eval.json` and `docs/judge-eval.md` |
| `scripts/forge.sh ...` | run the Forge CLI with a project-local Node 24 (auto-bootstraps if missing); runs in `app/` |

## License

MIT — see [LICENSE](LICENSE). Apache Jira data is attributed in [Data sources, provenance and citation](#data-sources-provenance-and-citation).
