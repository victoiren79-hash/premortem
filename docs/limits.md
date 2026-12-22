# Premortem: limits and honest status

This file lists what Premortem does not do, where its numbers come from, and what has and has not been verified.

## Verification status

Verified locally (this repository, December 2026):

- TypeScript core typecheck and **168 automated tests** across 14 files (107 core engine/signals/Judge/question guard/brief/calibration/backtest tests, 50 Forge service-flow tests with in-memory fakes for KVS, Jira, Confluence, LLM and Teamwork Graph, and 11 pure UI view-model tests).
- Time-forward replay backtest over real Apache Jira data: 145 closed epics replayed; results in `data/backtest.json` and `docs/backtest-report.md`.
- Judge evaluation: 55 hand-labeled answers (100% agreement), 5/5 long-but-empty gaming cases rejected, 6/6 LLM-safety fixtures (`docs/judge-eval.md`).
- Manifest schema validation and `forge lint` (0 errors; one future-dated `app.rovo` metadata warning — the installed manifest schema 13.11.0 rejects that field, and it is required from 5 Jan 2027).
- Backend and both UI entry points bundle cleanly; Forge deployment succeeded.
- **Live on Atlassian Cloud (verified 2026-12-20):** Jira issue panel onboarding, structural interview (Forge LLM off), deterministic Judge (vague rejected; specific date/mechanism accepted; skipped question flagged), review, confirm gate creating a Confluence readiness brief and Jira risk issues, project track-record page, public dataset import (145 real epics / 55 predictions / 44% vs 28% base rate / 1.57× lift), site history backfill, and calibration via both the `avi:jira:updated:issue` trigger and the hourly scheduled job (0 errors). Unknown outcomes were excluded from the hit rate and never counted as hits.

**Not yet verified live:** Rovo agent conversation, an external MCP client call, Teamwork Graph read, the Forge LLM toggle-on call path, and edit/dismiss modal interactions. These paths are implemented and covered by local tests; live availability of Rovo/MCP tools and Teamwork Graph depends on site admin permissions.

## Data provenance

- **Public precedent corpus:** 145 real, closed Epic issues from the Apache Software Foundation public Jira (`https://issues.apache.org/jira`, Jira Server REST API v2, anonymous public access). Related work: Montgomery, Lüders and Maalej, *The Public Jira Dataset* (MSR 2022). Apache and Apache project names are trademarks of The Apache Software Foundation. Every imported record carries its real issue key and a link to the public issue.
- **No synthetic data is used.** There is no seeded or generated history in the app or in the corpus. If a site has no imported public data and no backfilled site history, Premortem runs in **structural-only** mode and says "insufficient precedent".
- **Labels shown in the UI:** `Live` (predictions from challenges run on the site's own epics), `Backtest (replayed)` and `Backtest (public data)` (predictions produced by replaying the engine on the public corpus), `Site Jira history` (epics backfilled from the site's own Jira). `Synthetic` is reserved for a source kind that is not currently used. Labels are attached per prediction and per stored record; replayed rows are never presented as live.

## Backtest limits

From `docs/backtest-report.md`:

- **Coverage is 20.0%** (29 of 145 epics had at least five comparable closed epics at their planning cutoff). The other 116 correctly ran in structural mode and produced no precedent-based predictions. Coverage is bounded by the data: only 205 of 804 resolved Apache epics had a reconstructable baseline while open, and 145 of those had child issues.
- **Headline precision is 43.6%** (24 hits, 31 misses, 0 unknown) against a **27.9%** base rate (39 hits, 101 misses, 5 unknown) — lift **1.57×** on 55 flagged predictions. The size-only baseline is 31.3%. A 30% recency holdout (44 epics) gives 33.3% vs 25.3% (lift 1.32×).
- **Per type:** dependencies are directionally encouraging (20.0% vs 8.3% base) but rest on only **5 flagged predictions**, so the tier is Unproven. Scope (65.0% vs 62.1%), ownership (41.7% vs 34.5%) and testing (27.8% vs 24.1%) show weak lift and are labeled Weak. Rollback was never flagged because its base rate (6.9%) is far below the 40% flag threshold; it is Unproven.
- **Replay cutoff:** each epic is replayed at `max(kickoffAt, baselineAt)` (always strictly before resolution); only epics resolved strictly before that instant can be precedent. Target snapshots exclude children/links created later and hide a baseline that was not yet known. Leak tests fail if a future epic appears.
- **Similarity deviation:** the original five-signal similarity produced 4.5% coverage on real Apache history, so same-project comparability (0.20) was added with rebalanced weights before inspecting backtest precision.
- **No causal or novel-failure claim:** Premortem finds repeated patterns in existing history. It does not predict failures that have never happened before, and the backtest measures the evidence engine only, not the interview.

## Live product limits

- **Epic-parent relationships vary:** Jira children are fetched with JQL `parent = KEY`, falling back to `"Epic Link" = KEY`. Unusual project configurations or non-standard issue hierarchies may return fewer children, which weakens scope/ownership/testing signals.
- **Changelog detail:** assignee history and reopen counts come from Jira changelogs. Reopen detection depends on the workflow having a status transition out of a Done status category. The paginated changelog endpoint is tried first with an `expand=changelog` fallback; behaviour on very long histories is untested live.
- **Confluence links:** Confluence page ids for live epics are parsed from Jira remote links. The public Apache corpus has no such links, so `linkedPageIds` is empty for public records.
- **Risk issue types and linking:** Jira risk issues are created as `Task` first, with the epic as `parent` when the project accepts it, and a best-effort `Relates` link back to the epic; if the project rejects `Task` (HTTP 400), the app reads the project's creatable issue types and tries Task, Story, Risk, Action, Improvement, Bug, then any remaining non-subtask type. Projects with required custom fields or restricted issue types may reject creation; the error is surfaced and already-created items are kept so retrying is idempotent.
- **Confirm gate:** nothing is written to Jira or Confluence before the user clicks **Confirm & create**. The acting user's permissions apply. The Confluence page is created once at confirmation; if risk review changes after a partial failure, the page is not regenerated. Already-created issues and pages are stored on the session, so double clicks/retries do not duplicate them.
- **Dismissal feedback (P1) is not implemented:** dismissed risks and their reasons are stored and included in the Confluence brief and readiness summary, but they do not yet adjust future risk scoring. Confluence backfill of old plans and embedding-based similarity are also P1 and not implemented.
- **Rovo agent is read-only and conversational:** the agent can call `premortem_review` and `get_risk_patterns` and conduct the interrogation in chat, but chat answers are not stored as graded session verdicts; the issue panel is the primary challenge flow.
- **Forge LLM is optional and off by default:** Premortem makes no Forge LLM calls unless the installer turns on the "Use Forge LLM" toggle in the project page or issue panel. With it off, questions come from deterministic templates built from the evidence pack and the Judge uses its deterministic gate only. With it on, question generation and a semantic Judge pass use Atlassian-hosted Claude; the citation guard and deterministic validation still apply, and any LLM error falls back to templates/deterministic verdicts.
- **Forge storage size:** history is chunked below the 240 KiB KVS value limit. A challenge session is a single KVS record; an epic with hundreds of children could approach that limit. Typical epics (tens of children) are far below it.
- **Teamwork Graph:** optional, read-only, preview. It is queried by direct `jiraWorkItem` ARI lookup when available and silently skipped otherwise; it never affects risk rates, citations or grades. When a real response arrives, its status/issue type/assignee are shown in the challenge and review views, appended to the Confluence brief as "Connected context (Teamwork Graph)", returned as `connectedContext` by MCP `premortem_review`, and the verified graph assignee joins the Judge's known-people list. Teamwork Graph is preview and may not be enabled on every site; the app is fully functional without it.
- **MCP:** `get_risk_patterns` and `premortem_review` are read-only. The endpoint is `https://mcp.atlassian.com/forge/<appId>` and must be enabled by a site admin. If the public history has not been imported and no site history has been backfilled, `get_risk_patterns` returns `insufficient_precedent`; `premortem_review` still returns structural checks for a live epic.
- **Backfill batches:** each click imports up to 5 closed epics that are not already in the site history corpus, searching the 200 most recent closed epics in the project. Older epics beyond that pool are not fetched yet.
- **Manifest metadata:** `app.rovo` metadata is required from 5 January 2027 but is rejected by the installed manifest schema 13.11.0; add it when tooling supports it.

## Privacy and security

- The app stores epic summaries, child issue keys/titles/dates, assignee display names, labels, components, links, predictions, grades, challenge sessions and the confirming user's account ID in Forge storage for the installation. It does not send data to any external service (no external egress permissions are declared).
- Reads happen as the acting user in the issue panel and project page; scheduled calibration and issue-updated triggers run as the app with the manifest's granted scopes (`read:jira-work`, `write:jira-work`, `read:jira-user`, `read:space:confluence`, `write:page:confluence`, `read:graph:issue:jira`, `storage:app`).
- Jira searches and issue creation validate issue/project keys before calling the API. Generated questions are guarded against invented citations; LLM-extracted Judge evidence must be verified against the answer/directory.
