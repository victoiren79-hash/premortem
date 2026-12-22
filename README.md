# Premortem

**Cross-examine every Jira epic against your team's own history before work starts — then grade your own predictions when it closes.**

![Premortem overview](docs/assets/premortem-card.png)

Premortem is a real Atlassian Forge app for **Jira Cloud** and **Confluence Cloud**, built for the **Atlassian Codegeist 2026** hackathon in the **Apps for Software Teams** category.

It compares an epic with your organization's closed Jira history, asks five strict evidence-backed questions, creates a Confluence readiness brief and Jira risk issues only after a human confirms, and then grades its own predictions when the epic closes.

---

## The problem

Teams repeat delivery failures they already have evidence for. An epic slips past its baseline, scope grows after kickoff, ownership churns, there is no rollback plan, and testing happens at the end. The evidence sits in Jira changelogs and linked issues, but nobody connects a new epic to the closed epics that failed the same way.

Current data shows why context matters:

- **Atlassian, State of Developer Experience 2025** (July 2025): developers spend only **16% of their time coding**; **50% lose 10+ hours per week** to non-coding work; **63%** say leaders don't understand their pain points. [Source](https://www.atlassian.com/blog/bitbucket/developer-experience-report-2025)
- **Google Cloud DORA 2024**: a **25% increase in AI adoption** was associated with a **1.5% decrease in delivery throughput** and a **7.2% reduction in delivery stability**; **39%** reported little or no trust in AI-generated code. [Source](https://cloud.google.com/blog/products/devops-sre/announcing-the-2024-dora-report)
- **Google Cloud DORA 2025**: **90%** of respondents use AI at work, while **30%** still report little or no trust in AI-generated code. [Source](https://cloud.google.com/blog/products/ai-machine-learning/announcing-the-2025-dora-report)
- **Our own replay of 145 real closed Apache Jira epics** (December 2026): scope risk appeared in **62.1%** of evaluable epics, ownership churn in **34.5%**, and testing gaps in **24.1%** (`docs/backtest-report.md`). Only 29 of the 145 epics had enough comparable precedent at their planning cutoff (20% coverage), which is why Premortem says "insufficient precedent" instead of guessing.

More speed and more AI do not ship with confidence unless teams use the context they already have. Premortem turns that context into a pre-flight check.

---

## What it does

1. **Challenge from Jira.** Open any epic → **Premortem** issue panel → **Challenge this epic**. The app reads the epic, children, links, remote links, labels, components, dates and changelogs as the acting user, and compares it with comparable closed epics in the available history.
2. **Evidence, not opinions.** Deterministic signals measure slip against a delivery baseline, children added after kickoff, ownership churn, reopened issues, post-release bugs, and late cross-component dependencies. Every precedent risk cites the real issue keys that produced its rate. Without enough comparable history, it says **insufficient precedent** and runs structural checks only.
3. **Strict interview + Judge.** Five questions — dependencies, scope, ownership, rollback, testing — ordered by the strongest evidence. An answer is accepted only with a verified person, a concrete future date, or a named mechanism (ticket key, URL, runbook, feature flag, test suite). Vague answers are rejected; skipped questions stay flagged; longer answers never score higher.
4. **Review, then confirm.** Review the readiness summary and proposed risks; approve, edit (including owner) or dismiss with a reason. **Nothing is written to Jira or Confluence until you click Confirm & create.** Confirming creates the Confluence readiness brief and the approved Jira risk issues, idempotently.
5. **Grade its own predictions.** Predictions are stored at challenge time and enter the track record only once the challenge is confirmed. An hourly Forge trigger and an `avi:jira:updated:issue` trigger grade them **hit**, **miss**, **unknown** or **pending** using the same deterministic signals as the backtest. **Unknown is never counted as a hit.**
6. **Track record.** The project page → **More** → **Premortem track record** shows live results next to a time-forward backtest on real public Jira history, with per-type hit rate, base rate, lift, confidence tiers, filters, provenance labels and real citations.

### Built for the place teams already work

- **Jira issue panel** (Forge UI Kit 2): a compact status and entry point — onboarding, interview progress, review summary with proposed risks, or tracking outcomes — with one clear next action. Detailed work happens in a dedicated fullscreen challenge/review workspace opened from the panel, not in an issue description.
- **Challenge workspace**: a focused UI Kit modal with a four-stage rail, progress, dimension states, one question at a time, historical evidence citations, answer area, inline Judge verdict, readiness summary, risk cards with approve/edit/dismiss subviews, and a confirm bar that stays disabled until a Confluence space is chosen.
- **Jira project page**: track record organized into **Overview**, **Predictions** and **Data & settings** tabs — live performance, backtest performance with hit-rate and base-rate bars, per-risk tables, filters, prediction cards, import/backfill/calibration actions, optional Forge LLM toggle, provenance and limits. Loading, empty, error and success states are explicit.
- **Confluence**: a native readiness brief page with the readiness table, open items, risks, evidence, optional connected context and method/limits.
- **Rovo + MCP**: `get_risk_patterns(component, limit?)` and `premortem_review(epic)` are shared by the "Premortem Interrogator" Rovo agent and a `rovo:mcp` server. Both are read-only. An open-source agent skill is in [`skills/premortem/SKILL.md`](skills/premortem/SKILL.md).
- **Teamwork Graph** (optional, read-only): verified issue status/type/assignee appears in the challenge and review views, the brief's "Connected context" section and MCP `connectedContext`; it never affects rates, citations or grades.
- **Forge LLM** (optional, off by default): when enabled, question phrasing and a semantic Judge pass use Atlassian-hosted Claude under a citation guard; deterministic checks still apply and any LLM failure falls back to templates.

![How Premortem works](docs/assets/premortem-flow.png)

---

## Try it (judge quick start)

The installation link is in the Devpost submission. Premortem installs into a Jira Cloud site that also has **Confluence** enabled (a free Atlassian Cloud developer site works). No credentials or extra configuration are required; the app acts with the permissions of the signed-in user.

1. **Install** from the installation link, selecting **Jira** and **Confluence** when prompted and granting the requested scopes.
2. **Structural-only run (fresh install):** open or create an Epic in Jira → open the **Premortem** issue panel (if needed: **•••** → **Premortem**) → **Challenge this epic**. It shows "Structural only" until history exists. Answer the five questions — try a specific answer like `Owner: Alex; date: 2027-01-15; mechanism: PROJ-123` and a vague one like `we'll manage scope as we go` — review risks, choose a Confluence space, and click **Confirm & create**. Verify nothing was created before that click and that the Confluence brief and approved Jira risk issues exist after it.
3. **See the public backtest:** open the project → **More** → **Premortem track record** → **Import public backtest data**. This stores the bundled 145 real closed Apache Jira epics (labeled public data) and replays the time-forward backtest in-app: **55 predictions, 44% hit rate vs 28% base rate, 1.57× lift**.
4. **Use your own project history (optional):** on the same page click **Backfill closed epics from {PROJECT}** (up to 5 previously unseen resolved epics per click; clicking again fetches the next batch), then challenge an epic with overlapping components/labels to see precedent risks citing your own closed epics.
5. **Calibration:** confirm a challenge on a test epic, resolve the epic, then click **Check calibration now** in the panel (or wait for the hourly/updated trigger). Predictions become Hit/Miss/Unknown with reasons; unknowns stay excluded from hit rates.
6. **Rovo / MCP (optional bonuses):** a site admin enables the app's actions/MCP tools in Rovo/MCP settings. Ask Rovo `Challenge epic PROJ-123`, or point an MCP client at `https://mcp.atlassian.com/forge/6007fe6b-a636-4cc1-b283-ab87f86ec006` and call `get_risk_patterns` / `premortem_review`. Both are read-only.
7. **Optional:** turn on **Use Forge LLM** in the panel or project page if you want AI question phrasing and a semantic Judge pass (off by default; no Forge LLM usage while off).

**Troubleshooting:** the app is an issue panel, not a standalone website. Open a Jira issue and look on the right side above Activity, or use the issue's **•••** menu. The project track-record page is under the project's **More** menu. If Confluence spaces cannot be loaded, confirm Confluence is installed on the site and the user has access to at least one space.

---

## Architecture

See [`docs/architecture.md`](docs/architecture.md) for the data-flow diagram, trust boundaries and provenance labels.

```text
packages/core/            Pure TypeScript, zero Forge imports — all business logic
  src/schema.ts           Canonical EpicRecord / Child / Link / EvidencePack / Prediction / Grade
  src/config.ts           Thresholds, similarity weights, risk types, keywords
  src/signals.ts          Deterministic outcome signals + evaluateOutcome
  src/similarity.ts       Weighted Jaccard similarity + shortlist
  src/structural.ts       Structural checks (owner, children, baseline, links, rollback, tests)
  src/evidence.ts         challengeAt(epic, asOf, history, config) — single evidence path
  src/tiers.ts            Confidence tiers (Unproven / Weak / Reliable)
  src/judge.ts            Deterministic answer gate + optional validated LLM pass
  src/questions.ts        Dimension priority, LLM question generation + citation guard, templates
  src/calibration.ts      Predictions, grading (hit/miss/unknown, pending), summaries
  src/backtest.ts         Rolling / holdout time-forward replay harness
  src/patterns.ts         Component risk patterns for MCP/Rovo
  src/brief.ts            Readiness brief model + Confluence storage XHTML

app/                      Forge app
  manifest.yml            Modules, functions, triggers, scopes, product/runtime
  src/frontend/           UI Kit 2 issue panel + project page (ForgeReconciler.render)
  src/services/           Challenge flow, Jira, Confluence, live epic mapping, KVS storage,
                          data/track-record service, MCP service, Teamwork Graph, validation
  src/resolvers.js        Resolver entry point (documented request contract, dispatch module)
  src/actions.js          Rovo action + MCP tool functions
  src/jobs.js             Hourly calibration + epic-updated event trigger
  src/vendor/             Generated: compiled core + bundled public data
  prompts/interrogator.txt  Rovo agent prompt
  test/                   Forge service-flow tests with in-memory fakes

config/                   Public thresholds, similarity weights, risk types, keywords, LLM config
data/                     Real Apache Jira corpus + backtest, judge-eval, provenance, feasibility
docs/                     Architecture, backtest report, Judge evaluation, limits, privacy, terms
scripts/                  Import, backtest, judge-eval, vendor sync, Forge CLI wrapper
skills/premortem/         Open-source MCP agent skill
```

**Manifest modules:** `jira:issuePanel`, `jira:projectPage`, `rovo:agent`, `rovo:mcp`, two `rovo:action` tools, five functions, hourly `scheduledTrigger`, `avi:jira:updated:issue` trigger (filtered to Epics, `ignoreSelf: true`), one `llm` module, and seven scopes: `read:jira-work`, `write:jira-work`, `read:jira-user`, `read:space:confluence`, `write:page:confluence`, `read:graph:issue:jira`, `storage:app`.

**Trust boundaries:** the panel/project page read as the acting user (`asUser()`); background calibration runs as the app; `confirmReview` is the only write path to Jira/Confluence; Rovo/MCP tools, imports and backfill are read-only toward customer Jira/Confluence; no external egress permissions are declared.

---

## Verification and tests

```bash
npm install
npm test            # 168 tests in 14 files (107 core + 61 Forge-service/UI-model flows)
npm run typecheck   # TypeScript core typecheck
npm run judge-eval  # regenerate data/judge-eval.json + docs/judge-eval.md
npm run backtest    # regenerate data/backtest.json + docs/backtest-report.md
npm run build       # compile core + sync vendor/data into app/
```

| Check | Result |
|---|---|
| Automated tests (`npm test`) | **168 passed** across 14 files (core engine, signals, Judge, questions, brief, calibration, backtest + Forge service flows and pure UI view models with in-memory KVS/Jira/Confluence/LLM/Graph fakes) |
| Core typecheck | clean |
| Manifest / lint | manifest schema validation passes; logged-in `forge lint`: 0 errors, 1 future-dated `app.rovo` metadata warning (the installed manifest schema 13.11.0 rejects that field; required from 5 Jan 2027) |
| Backtest over real Apache Jira data | 145 closed epics replayed, 29 precedent (20.0% coverage), 55 flagged predictions, 24 hits / 31 misses / 0 unknown, **43.6% precision vs 27.9% base rate (1.57× lift)**; 30% recency holdout 33.3% vs 25.3% (1.32×); per-type tiers honest (see below) |
| Judge evaluation | **55/55** deterministic agreement on hand-labeled cases; **5/5** long-but-empty gaming answers rejected; **6/6** LLM-safety fixtures passed (`docs/judge-eval.md`) |
| Live end-to-end on Atlassian Cloud | Tested on a real Jira + Confluence site: issue panel onboarding, structural interview, accepted/vague/skipped verdicts, review, confirm gate creating a Confluence brief + 5 Jira risk issues, track-record import, site backfill, and calibration via both the epic-updated trigger and scheduled job (0 errors; unknown outcomes excluded from hit rate) |

See [`docs/limits.md`](docs/limits.md) for what has not been verified live (Rovo conversation, external MCP client call, Teamwork Graph read, Forge LLM toggle-on path, edit/dismiss modals) and for product limits.

### Backtest highlights (`docs/backtest-report.md`)

- **Corpus:** 145 real closed Apache Jira epics (24 projects, 80 components, 2,396 children, 897 links) from the public Apache Jira REST API. No synthetic data.
- **Headline:** 55 flagged predictions, **43.6% precision vs 27.9% base rate** (1.57× lift). Size-only baseline 31.3%. A 30% recency holdout (44 epics) gives 33.3% vs 25.3% (1.32×).
- **Per type:** dependencies 20.0% vs 8.3% base (5 flagged; **Unproven** due to small sample); scope 65.0% vs 62.1% (Weak); ownership 41.7% vs 34.5% (Weak); testing 27.8% vs 24.1% (Weak); rollback never flagged (base 6.9% below the 40% threshold; **Unproven**).
- **Replay discipline:** each epic is replayed at `max(kickoffAt, baselineAt)` strictly before resolution; only resolution-strictly-earlier epics can be precedent; target snapshots hide later children/links/baselines. Leak tests fail if a future epic appears.
- Coverage is limited to **20%** because only 205 of 804 resolved Apache epics had a reconstructable baseline while open, and 145 of those had children. Epics without usable history run in structural-only mode and produce no invented rates.

---

## Data sources and provenance

- **Public precedent corpus:** 145 real, closed Epic issues from the Apache Software Foundation public Jira (`https://issues.apache.org/jira`, Jira Server REST API v2, anonymous access). Related work: Montgomery, Lüders and Maalej, *The Public Jira Dataset* (MSR 2022). Apache and Apache project names are trademarks of The Apache Software Foundation; every record carries its real issue key and link.
- **No synthetic data** is used anywhere. Source labels: `Live` (challenges run on this site), `Backtest (replayed)` / `Backtest (public data)` (time-forward replay), `Site Jira history` (backfilled closed epics). `Synthetic` is reserved and unused.
- **Privacy:** data stays in Forge storage for the installation; no external egress permissions. See [`docs/privacy.md`](docs/privacy.md) and [`docs/terms.md`](docs/terms.md).

---

## MCP and Rovo details

- **Rovo agent:** `rovo:agent` key `premortem-interrogator`, prompt `app/prompts/interrogator.txt`, actions `get_risk_patterns` and `premortem_review`.
- **MCP:** `rovo:mcp` key `premortem-mcp`, server endpoint `https://mcp.atlassian.com/forge/6007fe6b-a636-4cc1-b283-ab87f86ec006`. A site admin must enable the app's Rovo/MCP tools. Tools are read-only.
  - `get_risk_patterns(component, limit?)` → component failure patterns with rates, base rate, lift, confidence tier, thresholds and real issue citations; returns `insufficient_precedent` below the minimum sample.
  - `premortem_review(epic)` → evidence mode, per-dimension readiness (`n/m`), top risks with citations or structural findings, open items, brief link, provenance and optional Teamwork Graph connected context.
- **Skill file:** [`skills/premortem/SKILL.md`](skills/premortem/SKILL.md) explains how an external coding agent should use both tools before planning and not invent citations or claim unproven rates.

## Local development

Prerequisites: Node.js 20+, Forge CLI 16.x (`npm install -g @forge/cli`). The Windows wrapper `scripts/forge.sh` uses a project-local Node 24 when present because Forge CLI 16.2.0 rejects Node 25.

```bash
npm install
npm test
npm run build
scripts/forge.sh login
scripts/forge.sh lint
scripts/forge.sh deploy -e development
```

`app/manifest.yml` declares `app.id`; replace it with your own Forge app id if you deploy your own copy. `app/src/vendor/` is generated by `npm run build` — edit `packages/core/src`, `config/` or `data/` and rebuild, never edit vendor files directly.

## Limits

Read [`docs/limits.md`](docs/limits.md). In short: Premortem finds repeated patterns in existing history; it does not predict novel failures; coverage on real public data is 20%; several per-type tiers are deliberately marked Weak/Unproven; Confluence backfill of old plans, dismissal feedback into scoring, and embedding similarity are planned P1 follow-ups; Rovo/MCP/Teamwork Graph enrichment is optional and depends on site permissions.

## License

MIT — see [`LICENSE`](LICENSE).
