# Submission pack

Status: **submission pack, live-verified on development.** Code, tests, backtest, Judge evaluation, docs and manifest are complete. The app is registered (`ari:cloud:ecosystem::app/6007fe6b-a636-4cc1-b283-ab87f86ec006`), logged-in lint passes (0 errors, 1 future `app.rovo` warning), version 2.11.0 is deployed to the **development** environment and installed for Jira + Confluence on `premorten.atlassian.net`. Live verification on 2026-12-20 covered the issue panel, structural interview, deterministic Judge verdicts, review, confirm gate (Confluence brief + SCRUM-3…SCRUM-7), track record, public backtest import (145 epics / 55 predictions / 44% vs 28% / 1.57×), backfill of closed SCRUM-2, and calibration via both the epic-updated trigger and the scheduled job (3 unknown, 2 pending, errors 0). Production is deployed (first production deployment, 2026-12-20, v2.4.0); the judge installation link is created (Sharing with anyone, Jira + Confluence; link in `docs/devpost-form.md`) and the finished code is pushed to public GitHub (commit `163b4cf`). Still **not done:** fresh-account install test, Marketplace review ticket, public video, live Rovo/MCP/Teamwork Graph checks and Devpost submission — listed in `STATUS.md`. Copy/paste Devpost form answers and exact account steps are in [docs/devpost-form.md](devpost-form.md).

## Category and bonuses

- **Category:** Apps for Software Teams
- **Bonus prizes targeted:** Rovo Agents, Rovo MCP, Teamwork Graph, Marketplace (draft listing ready; review ticket not yet opened — see `docs/marketplace.md`).

## One-liner

Premortem cross-examines every Jira epic against your team's own history before work starts, then grades its own predictions when the epic closes.

## Elevator pitch

Teams repeat the same epic failures: unscheduled cross-team dependencies, scope added after kickoff, children nobody owns, no rollback plan, and testing that never gated release. The evidence already sits in Jira changelogs, links and children, but nobody connects a new epic to the old ones that failed the same way. Premortem finds comparable closed epics using deterministic signals, asks the owner one evidence-backed question per dimension, accepts only a verified owner, future date or named mechanism, and writes a readiness brief and proposed risk issues only after a human confirms. When the epic closes, it grades each prediction hit, miss or unknown using mechanical signals — and shows its hit rate against base rate and its misses in public.

## "Data and honesty" paragraph

Premortem is retrieval and measurement over an organization's own Jira history; it does not train on a corpus of failed projects. For this submission, the precedent pool is 145 real, closed Epics imported from the Apache Software Foundation public Jira (`issues.apache.org/jira`), labeled as public data in the app and in every stored prediction. (The build plan permitted querying public Jira REST APIs directly instead of restoring the ~5.8 GB Zenodo dump of The Public Jira Dataset — Montgomery, Lüders and Maalej, MSR 2022.) Each epic was replayed time-forward at its planning cutoff — its kickoff, or the moment its delivery baseline first became known while open, whichever is later and always strictly before resolution — using only epics resolved strictly earlier. Across 145 evaluated epics, 29 (20.0%) had enough comparable precedent to emit predictions; 55 risks were flagged. Flagged risks came true **43.6%** of the time (24 hits, 31 misses, 0 unknown) against a **27.9%** base rate (39 hits, 101 misses, 5 unknown), a **1.57×** lift; a size-only baseline scored 31.3%. A 30% recency holdout gives 33.3% vs 25.3% (1.32× lift). Per risk type, dependency precision (20.0% vs 8.3%) rests on only 5 flagged predictions and is labeled Unproven; scope, ownership and testing show weak lift and are labeled Weak; rollback was never flagged. Unknown outcomes are never counted as hits. When a site has too little history, Premortem says "insufficient precedent" and runs structural checks only. **Live dogfood on the demo site:** the test epic SCRUM-2 ("Checkout migration") was challenged, confirmed, closed and graded by the real triggers on 2026-12-20: 3 predictions graded Unknown (missing baseline/children/assignee history) and excluded from the hit rate, 2 kept Pending for the 14-day post-release window, with zero errors; the resulting Confluence brief and risk issues SCRUM-3…SCRUM-7 were verified.

## What was built

| Requirement | Implementation | Verification |
|---|---|---|
| Evidence engine | `packages/core/src/` — canonical schema, signals, similarity, tiers, structural checks, evidence pack, time-forward `challengeAt` | Core tests, leak/determinism tests, backtest |
| Interrogator | Deterministic dimension priority; opt-in Forge LLM question generation with strict citation guard (2 attempts) and template fallback; deterministic template questions (default when LLM off); Rovo agent prompt | Question guard tests incl. hallucinated-key rejection; default-off test proves zero LLM calls |
| Judge | Deterministic owner/date/mechanism gate + optional LLM pass that can only confirm verified evidence or downgrade; LLM-claimed dates must appear in the answer | 24 core tests + 55-case evaluation (`docs/judge-eval.md`) |
| Readiness brief | Confluence storage-format page via REST v2; per-dimension score, open items, risks with citations/structural findings, mode, tiers, thresholds, shortlist, dismissals, optional Teamwork Graph connected-context section | Brief tests + service tests asserting HTML content |
| Risk review + confirm gate | Approve/edit/dismiss (reason required), owner search, single confirm; idempotent Confluence/Jira writes stored on session | Service tests assert nothing is created before confirm and retries do not duplicate |
| Calibration | Mechanical outcome signals; hourly scheduled trigger + `avi:jira:updated:issue` trigger; manual check; rotating batches; unknown never hit | Core calibration tests + service tests for open/closed/fetch error, rotation helper |
| Track record | Project page: live + backtest summaries, per-type table, filters, prediction cards with citations/outcomes, data actions, Forge LLM toggle | `getTrackRecord` service tests with real dataset import and live grading |
| Rovo MCP | `rovo:mcp` module exposing `get_risk_patterns(component, limit?)` and `premortem_review(epic)`, shared with Rovo agent actions; open-source skill at `skills/premortem/SKILL.md` | Service tests with real citations; live MCP enablement pending live verification |
| Teamwork Graph | Optional read-only direct `jiraWorkItem` ARI query: shown in challenge/review, appended to Confluence brief, returned by MCP previews as `connectedContext`, and graph assignee added to Judge known-people; failures ignored | Unit + service tests for graph context, Judge owner verification, brief section, MCP preview; live preview access pending live check |
| Optional Forge LLM | `llm` module declared; runtime opt-in toggle (`meta.llmEnabled`, default false) via `setLlmEnabled` resolver/project page/issue panel; deterministic fallback everywhere | Tests prove default off makes zero LLM calls; LLM fixtures prove guard and downgrade rules |
| UI | Issue panel (Not challenged → In challenge → Briefed → Tracking → Graded) + project page, Forge UI Kit 2 | JSX syntax + esbuild bundles + Forge deploy bundling; live rendering check pending |

## Bonus write-up: Rovo Agents

The **Premortem Interrogator** (`rovo:agent` key `premortem-interrogator`) has a resource prompt at `app/prompts/interrogator.txt` and uses two `rovo:action` entries implemented once and shared with MCP:

- `premortem_review(epic)` returns the evidence mode, per-dimension readiness, top risks with real citations and structural findings, open items, brief link and connected context.
- `get_risk_patterns(component, limit?)` returns historical failure patterns for a component from closed epics, with rates, organization base rates, confidence tiers, thresholds and real issue citations; returns `insufficient_precedent` below the minimum sample.

The prompt instructs the agent to ask one question at a time in priority order, cite only keys/numbers present in tool output, state clearly when only structural checks ran, and judge strictly (verified person, future date, or named mechanism). The agent is **read-only by design**; challenge sessions, briefs and risk issues are handled by the issue panel where the human confirm gate and idempotent writes live. Forge has no module/trigger to assign a Jira epic to an agent automatically, so the issue panel button is the primary challenge entry point and the agent is the conversational front end over the same engine (`docs/spikes.md` S2).

Live verification still required: conversation quality and tool-call behaviour inside Rovo after deployment.

## Bonus write-up: Rovo MCP

The app declares one `rovo:mcp` server (`premortem-mcp`) exposing both actions as tools:

```
get_risk_patterns({ component: string, limit?: integer 1-10 })
  → { component, mode, n_precedent, n_closed_history, patterns: [{ type, label, rate,
      hits, misses, unknowns, n_evaluable, n_unknown, base_rate, lift, tier,
      citations: [{ key, url, signal, epic }] }], thresholds, generatedAt, note,
      data_source, summary }

premortem_review({ epic: string })
  → { epic, epicKey, title, mode, readiness: { dependencies: "n/m", ... },
      dimensions: [{ dimension, label, verdict, score, reason }],
      topRisks: [{ type, label, basis, title, detail, rate, n_evaluable, n_unknown,
                   tier, citations, structural_findings }],
      openItems, briefUrl, provenance,
      history: { n_closed_history, n_shortlist, min_precedent, by_source },
      thresholds, connectedContext, summary }
```

Both tools are read-only (`actionVerb: GET`), return structured JSON, and use the same citation objects as the UI. External endpoint: `https://mcp.atlassian.com/forge/<appId>`; a site admin must enable the app's tools. When no history has been imported, `get_risk_patterns` returns `mode: "insufficient_precedent"` and never invents rates. `premortem_review` uses the stored challenge session if present, otherwise computes an evidence preview from live Jira data. An open-source agent skill for third-party clients is in `skills/premortem/SKILL.md`; it documents the two tools, the honesty rules (do not invent keys/rates; state insufficient precedent), and tells the agent to turn risks into named owners, dates and rollback steps.

**Demo beat (repeatable):** in an IDE MCP client, a coding agent about to plan the `Payments` component calls `get_risk_patterns("Payments")`, reads the real citation keys and base rates, and adds a rollback step and a named dependency owner to its plan. Then it calls `premortem_review("PROJ-123")` to see the open dimensions. This requires a deployed app and an admin-enabled MCP server; it has not been run live here.

## Bonus write-up: Teamwork Graph

Teamwork Graph is used **read-only and optionally**. During a challenge and during MCP evidence previews, `app/src/services/teamworkGraph.js` issues a direct GraphQL lookup of the epic by ARI (`ari:cloud:jira:{cloudId}:issue/{issueId}`) using `api.asUser().requestTeamworkGraph` with the `read:graph:issue:jira` scope. If a `jiraWorkItem` is returned, its status, issue type and assignee are shown as "Connected context verified via Teamwork Graph" in the challenge and review views, appended to the Confluence brief as a "Connected context (Teamwork Graph)" section, and returned by MCP `premortem_review` as `connectedContext` (including evidence previews). The verified Teamwork Graph assignee is also added to the Judge's known-people list, so a graph-confirmed owner name satisfies the deterministic owner check; tests cover this path with a name that exists only in the graph. If the preview API, scope grant or field shape is unavailable, the lookup returns `null` and nothing else changes. Premortem does not write to Teamwork Graph — Atlassian exposes no graph write API — so all patterns, sessions, predictions and grades stay in Forge storage. Verified from docs and typings; live preview access still needs checking on the deployed site (`docs/spikes.md` S1).

## Bonus write-up: Marketplace

The listing draft, permission justifications and reviewer test script are in `docs/marketplace.md`. The app is README-complete, has no external egress, makes Forge LLM calls only when the installer opts in, and documents limits and data provenance. App id `ari:cloud:ecosystem::app/6007fe6b-a636-4cc1-b283-ab87f86ec006` is registered, installed for development on `premorten.atlassian.net`, live-verified end to end, deployed to production (v2.4.0), and shared via an installation link (2026-12-20). **Not done yet:** fresh-account install test, submitting the app for Marketplace listing (or publishing it), and pasting the listing or review-ticket link into `docs/marketplace.md`.

### Installation link vs Marketplace listing

Per Atlassian's distribution docs, a Forge app's installation link is created from the Developer Console after a `forge deploy --environment production` (`Distribution → Edit → Sharing or Sharing within organization`, select products, save, copy link). The same docs state that once an app is **submitted for listing on Marketplace**, it can no longer be shared via an installation link — to test such an app you copy the code into an unlicensed variant. Since judges must be able to install the app via an installation link (a hard submission requirement) while the Marketplace bonus needs a listing or review-ticket link, the plan is:

1. **Judge app (unlisted sharing):** app A is registered as `premortem` (`ari:cloud:ecosystem::app/6007fe6b-a636-4cc1-b283-ab87f86ec006`); production deployed (v2.4.0); **Sharing with anyone** enabled for Jira + Confluence on 2026-12-20; installation link at the top of `docs/devpost-form.md`. Do **not** submit app A for listing.
2. **Marketplace app:** a second Forge app id for the same source (`premortem-marketplace`, `ari:cloud:ecosystem::app/1cd120b6-6f74-4427-9d44-72d4c1231492`) is registered and production deployed (v2.3.0, 2026-12-20); submit it for Marketplace listing (`docs/marketplace-listing-steps.md`) and keep its review-ticket or listing link for the Marketplace bonus write-up. If the app is approved, judges can alternatively install that listing; if not approved by judging time, the judge app link still works.

Both registrations share the same source tree; only `app.id` in `app/manifest.yml` differs (managed locally at deploy time). The listing must not use a license field until sharing is no longer needed. This also has to be reflected in `docs/marketplace.md` when the review ticket is opened.

## Installation link and judge access

- **Deploy:** `scripts/forge.sh deploy -e production` (sharing links require production, not development).
- **Create link:** Atlassian Developer Console → your app → **Distribution** → **Edit** → choose **Sharing** (anyone with the link) or **Sharing within organization** (only same-org users) → select products **Jira and Confluence** (if both are selected, the installing user must install on a site running both — tell judges their site needs Jira and Confluence) → Save → copy the installation link.
- **Revoking:** generating a new link disables the previous one permanently; existing installs keep working.
- **Judge instructions** (also in `docs/devpost-form.md`): install via the link as a site admin; the site must have Jira and Confluence; open an epic panel for the structural-only run, or the project page's track record for the public backtest import and metrics.

## Demo video script (under 5 minutes; not yet recorded)

Every shot below must be recorded from a **tested deployed run** on a dev site with the public data imported. The closing shot uses real backtest rows from `data/backtest.json`; label the source in frame ("Backtest (replayed) · Backtest (public data)").

| Time | Beat | What to show |
|---|---|---|
| 0:00–0:30 | The repeated failure | Open an epic about to start; state the problem: teams repeat the same dependency/scope/ownership/rollback/testing failures and the evidence is already in Jira. |
| 0:30–2:00 | Challenge | Click **Challenge this epic** in the issue panel. Show the mode badge ("Precedent-based" or "Structural only: insufficient precedent") and the evidence chips with real issue keys. Answer one question with a specific owner + future date + mechanism → Judge shows **Accepted** with reason. Answer the next question vaguely → Judge shows **Vague — not accepted**; re-answer or continue with it flagged. Optionally show a skipped question staying flagged. |
| 2:00–2:45 | Brief + confirm gate | Review screen: approve, edit one risk with an owner, dismiss one with a reason. Show that nothing has been created yet. Pick a Confluence space and click **Confirm & create**. Open the Confluence brief and the created Jira risk issues. |
| 2:45–3:30 | MCP | In an external MCP client, call `get_risk_patterns("<component from the public corpus>")`; show real citation keys and base rates, then show the agent changing its plan (adds rollback step / assigns dependency owner). Call `premortem_review("<epic>")`. |
| 3:30–4:40 | Predictions landing | Track record page: Backtest (public data) filter → show real examples: **OAK-9036** (dependencies, flagged at 62.5% of 8 comparable epics, **Hit** — "Epic slipped 560 day(s) and a cross-component link was blocked or late", citations OAK-3287, OAK-4529, OAK-6020, OAK-2849, OAK-3560), **OAK-5056** (dependencies, flagged at 75% of 8, **Miss** — "Epic resolved on or before its baseline"), and an **Unknown** row from the corpus such as **AIRAVATA-1002** (dependencies, "No linked issues recorded" — structural mode, not flagged, counted as unknown, never as a hit). If a live epic has closed, end on its graded prediction too and state whether it was a hit, miss or unknown. |
| 4:40–5:00 | Install + limits | Install link, category (Apps for Software Teams), bonus categories, and the honest limits: public history labeled as public, 20% backtest coverage, weak/unproven types labeled, predictions bounded by available history, no novel-failure claims. |

## Likely judge questions

| Question | Answer |
|---|---|
| "Isn't the demo data fake?" | The precedent corpus is 145 real closed Apache Jira epics imported through the public Jira API and labeled "Backtest (public data)". Replayed predictions are labeled "Backtest (replayed)". Live predictions exist only when you challenge an epic yourself. No synthetic records are used. |
| "Is there future-data leakage?" | No. Each replay runs at `max(kickoffAt, baselineAt)`, strictly before resolution. Only epics resolved before that instant enter precedent; target snapshots exclude children/links created later and hide a baseline not yet known. Tests fail if a future epic appears. |
| "Does it just echo the base rate?" | We report precision against base rate and a size-only baseline, and show lift per risk type. Types that do not beat the base rate or have too little data are labeled Weak/Unproven. Headline lift is 1.57×; dependency lift is 2.40× on only 5 flagged rows (Unproven). |
| "What about a team with no history?" | It says "Insufficient precedent: structural only", emits no precedent-based rates, and asks structural questions from the epic's own gaps. |
| "Can the Judge be gamed?" | Acceptance requires a verified person, a concrete future date, or a named mechanism with an identifier. Length never helps: 5/5 long-but-empty answers were rejected in `docs/judge-eval.md`. The LLM pass can only downgrade or confirm deterministically valid evidence. |
| "Could the LLM invent citations?" | Questions are generated from a structured evidence pack and every issue key/number is validated against it before display; two failures fall back to a deterministic template. Hallucinated-key tests pass. |
| "What happens if the LLM is unavailable?" | Questions fall back to templates and the Judge uses its deterministic gate. The app stays functional. |
| "Will testing cost me Forge LLM credits?" | No by default. Forge LLM is opt-in and off on a fresh install (the hackathon note says Forge LLM usage is optional and not credited). With the toggle off, no Forge LLM calls are made; questions are deterministic templates and the Judge uses its deterministic gate. Turning the toggle on uses Atlassian-hosted `claude-haiku-4-5-20251001` with the same guards. |
| "Does it write to Jira/Confluence on its own?" | Never. Writes happen only after a human clicks Confirm & create in the issue panel, as the acting user. Retries are idempotent. |
| "Does it need Teamwork Graph or external egress?" | No. Teamwork Graph is optional read-only context; no external egress is declared; LLM calls go through Atlassian-hosted `@forge/llm`. |

## Submission checklist

- [x] Core app implementation, tests, backtest, Judge eval, manifest schema validation, docs
- [x] README with install, architecture, data sources/licence/citation, replay method, thresholds, limits
- [x] `docs/backtest-report.md` with N, hit rate, base rate, lift, unknown share, baselines
- [x] `docs/judge-eval.md` with agreement table, gaming test, LLM safety fixtures
- [x] `docs/spikes.md`, `docs/limits.md`, `docs/marketplace.md`, `docs/devpost-form.md`, `skills/premortem/SKILL.md`, `STATUS.md`
- [x] Log in to Forge CLI (saved outside the repo in `%USERPROFILE%\.premorten-forge-env`; loaded by `scripts/forge.sh`)
- [x] Create Developer Space **Premortem**, register app (`ari:cloud:ecosystem::app/6007fe6b-a636-4cc1-b283-ab87f86ec006`), run logged-in `scripts/forge.sh lint` (0 errors, 1 future `app.rovo` warning), deploy v2.11.0 to development, install for Jira + Confluence on `premorten.atlassian.net`
- [x] Live verification pass (development, 2026-12-20): issue panel rendering, Forge LLM default-off state, structural challenge flow, deterministic Judge verdicts, review, Confluence brief, Jira risk issues SCRUM-3…SCRUM-7, public backtest import (145 epics / 55 predictions / 44% vs 28% / 1.57×), backfill of closed SCRUM-2, calibration via epic-updated trigger and scheduled job (3 unknown, 2 pending, 0 errors)
- [x] Deploy v2.4.0 to production (2026-12-20)
- [x] Create the **installation link** in Developer Console → Distribution → Sharing (Sharing with anyone; Jira + Confluence selected; link in `docs/devpost-form.md`)
- [ ] Open the installation link on a clean account/site and install Jira + Confluence (fresh-install smoke test)
- [x] Push the finished tree to public GitHub (commit `163b4cf`, 2026-12-20)
- [ ] Optional live checks: Rovo agent conversation, external MCP call, Teamwork Graph read, Forge LLM toggle-on path, edit/dismiss modals
- [ ] Add `app.rovo` metadata when the manifest schema supports it (required from Jan 5, 2027)
- [ ] Marketplace bonus: submit the second app (`premortem-marketplace`, already production deployed) for listing, paste review-ticket/listing link (keep judge app unlisted so its installation link keeps working)
- [ ] Record public YouTube video under 5 minutes ending on a graded prediction, labeled by source
- [ ] Complete Devpost form using `docs/devpost-form.md`; add video, installation link, repo link, Marketplace link; submit before Dec 22, 2026 10:00 pm GMT+2 (12:00 pm PT)
