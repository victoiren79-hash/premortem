# Premortem status

Last updated: 2026-12-20

## Summary

The full product is implemented in this repository: pure-TypeScript evidence engine, real Apache Jira dataset import and time-forward backtest, deterministic + opt-in LLM Judge with citation guard, Forge app (Jira issue panel, Jira project page, Rovo agent, Rovo MCP server, actions, scheduled + event triggers), Confluence brief with confirm gate, calibration and track record, UI Kit 2 surfaces, tests, and the submission documentation package for **Codegeist 2026** (see `docs/devpost-form.md` for copy/paste Devpost answers).

**Live setup completed on 2026-12-19:**
- Forge CLI login verified on this machine (`whoami` → Victoire NADJITIESSEM GONDJE, account `712020:c499696c-c5a2-418b-bf71-65a251ae0f81`). Credentials are stored outside the repo in `%USERPROFILE%\.premorten-forge-env` and loaded automatically by `scripts/forge.sh`.
- Developer Space **Premortem** created (`5ac2b621-399d-40f8-9a80-a64dc2cbc6a5`).
- App registered as `premortem`; `app/manifest.yml` app id is `ari:cloud:ecosystem::app/6007fe6b-a636-4cc1-b283-ab87f86ec006`.
- Logged-in `scripts/forge.sh lint`: **0 errors**, 1 warning (`app.rovo` metadata required from 5 Jan 2027; installed manifest schema 13.11.0 rejects it).
- Deployed **version 2.12.0** to the **development** environment and installed for **Jira** and **Confluence** on `premorten.atlassian.net`.
- Deployed **version 2.5.0** to the **production** environment on 2026-12-20 and generated the **installation link** in the Developer Console (Sharing with anyone; Jira + Confluence; link in `docs/devpost-form.md`).
- Pushed the finished tree to public GitHub `main` (commit `163b4cf`, 2026-12-20; includes `docs/privacy.md` and `docs/terms.md`; later commits record the installation link and copy-paste sheet).
- Registered a **second app** for the Marketplace bonus (`premortem-marketplace`, app id `ari:cloud:ecosystem::app/1cd120b6-6f74-4427-9d44-72d4c1231492`), deployed it to production (v2.3.0, 2026-12-20), and restored `app/manifest.yml` to the judge app id. Listing submission is a browser step (`docs/marketplace-listing-steps.md`); the judge app must never be submitted for listing.
- Deployment and runtime logs caught and fixed several issues local tests had missed: `@forge/api` 8.6.1 exports `asApp`/`asUser` (not `api`); Confluence v2 needs `read:space:confluence` and `write:page:confluence`; `timeoutSeconds` is only permitted on consumer/scheduled-trigger functions; `@forge/resolver` 2.0.2's default export was bundled as a namespace object (`new Resolver()` threw at module load in the scheduled trigger), so `resolvers.js` now implements the documented resolver contract directly; Rovo actions/MCP tools read platform identity from the second `(payload, context)` argument as well as nested `payload.context` (with `payload.context.jira.issueKey` fallback); project backfill now fetches the next batch of unseen closed epics instead of re-reading the first five; child lookup tolerates a JQL failure on `parent = KEY` before trying `"Epic Link"`; UI clears stale load errors.

**Live verification completed on 2026-12-20 (development install, `premorten.atlassian.net`, project SCRUM):**
- Test epic **SCRUM-2** ("Checkout migration") was created and the **Premortem issue panel** loaded (onboarding: 0 history, structural mode, Forge LLM off, `DEV` badge).
- **Challenge this epic** worked: 5 structural dimensions, deterministic template question, 0/5 → 5/5 progress. Vague answer rejected; specific date + mechanism answers accepted; **Scope** skipped and stayed flagged (0/1).
- **Review screen** listed 5 structural risks. **Confirm & create** created the Confluence brief page **"Premortem readiness brief: SCRUM-2 — Checkout migration"** (content verified, including readiness table, open item, all risks, method/limits) and 5 Jira risk issues **SCRUM-3…SCRUM-7**; session moved to **Tracking** with 5 pending predictions. Nothing was created before Confirm (UI states observed before/after).
- **Project page / Premortem track record** loaded via the horizontal project navigation tab. **Import public backtest data** stored 145 public epics and 55 predictions (24 hits, 31 misses; 44% vs 28%; 1.57×; 145 evaluated closed epics; per-type table; real citations; labels "Backtest (replayed)"/"Backtest (public data)"). **Backfill closed epics from SCRUM** imported the closed SCRUM-2 epic (`Scanned 1 closed epic in SCRUM: imported 1`; corpus 146 = 145 public + 1 site history; backfilled projects: SCRUM).
- **Calibration:** after SCRUM-2 was moved to **Done**, the Jira issue-updated trigger logged `epic updated calibration SCRUM-2 {"checked":1,"graded":3,"pending":2,"errors":0}`; the scheduled job also logged runs (`checked 1, graded 0, pending 2, errors 0`) and earlier ran with zero errors. The panel and track record show 3 **Unknown** (excluded from hit rate, never hits) and 2 **Pending** for the 14-day post-release window; live hit rate is `—`, unknown share 100%, live summary 5 predictions / 3 graded.
- Live bugs found and fixed through v2.12.0: missing `assertIssueKey` local binding in `jira.js` (added regression tests); Confluence-spaces loading effect cancelling itself in the issue panel; wrong backtest metadata field (`evaluated closed epics` showed `—`); misleading pending wording. The final deployed version is **2.12.0** (152 tests).
- UI/UX polish deployed in 2.12.0 (judge app development + production; Marketplace app production): a four-stage progress strip in the issue panel, a three-step "What happens when you challenge" onboarding summary, header tagline, and a track-record badge.

**Not yet verified live:** Rovo agent conversation, external MCP call, Teamwork Graph read, Forge LLM toggle-on call path, editing/dismissing a risk in the modal (backend saveRiskReview is unit-tested), and installing via the judge link on a clean account/site. Production deploy, judge installation link and git push are done; Marketplace listing, video and Devpost submission have not been done.

## What the account owner needs to provide

1. ~~Atlassian account + Jira Cloud dev site with Confluence enabled~~ — done: `premorten.atlassian.net` (admin on site), Confluence present, Scrum space created.
2. ~~Forge CLI login on this machine~~ — done (saved in `%USERPROFILE%\.premorten-forge-env`; do not commit or share that file).
3. ~~A test epic in Jira for live verification~~ — done: SCRUM-2 was created, challenged, confirmed, closed and graded live. (A fresh epic with children could be used later for edit/dismiss modal checks or a richer demo video.)
4. **Approval** for any remaining external actions: registering a second app id and submitting the Marketplace listing, publishing the video, and submitting the Devpost entry.
5. **Browser access** to the Atlassian Developer Console (Distribution → Sharing) and Marketplace vendor portal.
6. **YouTube account** to publish the under-5-minute demo video publicly.
7. **Optional:** a fresh epic with 2–3 child issues if we want to exercise risk Edit/Dismiss modals and a precedent-based run citing backfilled site history.

## Completed work

### Engine and data
- [x] Canonical schema, config (thresholds, similarity, risk types, keywords, LLM), deterministic signals, similarity, structural checks, evidence engine with the single `challengeAt` path, confidence tiers, calibration/grading, rolling+holdout backtest, risk-pattern aggregation, Confluence brief model/HTML.
- [x] Real Apache Jira REST import: 804 resolved epics examined → 205 baseline-known-while-open → 145 with children imported (24 projects, 80 components, 2,396 children, 897 links). Baseline reconstructed from due date / first fixVersion while open; no synthetic records. Provenance and feasibility files written.
- [x] Time-forward backtest: 145 replayed, 29 precedent (20.0%), 55 flagged, precision 43.6% vs base 27.9% (lift 1.57×), size baseline 31.3%, 30% holdout 33.3% vs 25.3%; per-type tiers Unproven/Weak. Report in `docs/backtest-report.md`; machine-readable in `data/backtest.json`.
- [x] Question generation: dimension priority, LLM JSON question with strict citation guard (keys + numbers must exist in the pack; risk citations must be surfaced; 2 attempts → deterministic template). Forge LLM calls are gated by `meta.llmEnabled` (default false) and the `setLlmEnabled` resolver.
- [x] Judge: deterministic owner/date/mechanism verification, optional Jira directory resolution for owner candidates, verified Teamwork Graph assignee added to known people, LLM pass validated against the answer/directory (accept only with deterministic confirmation; may downgrade); **LLM-invented dates not present in the answer are rejected** and **multi-line/verbose gaming answers fail** (both fixed during this build).
- [x] Judge evaluation: 55 hand-labeled cases → 55/55 deterministic agreement; long-but-empty gaming 5/5 rejected; LLM safety fixtures 6/6 (`docs/judge-eval.md`, `data/judge-eval.json`).
- [x] Core bug fixed during app tests: `gradePredictionsForEpic` used to omit pending predictions from its returned list, which caused open-epic calibration to drop stored predictions; fixed and regression-tested.
- [x] Teamwork Graph usage deepened: context shown in challenge and review views, appended to the Confluence brief ("Connected context (Teamwork Graph)"), returned by MCP `premortem_review` previews as `connectedContext`, and graph assignee used in Judge owner verification.

### Forge app
- [x] `app/manifest.yml`: `jira:issuePanel`, `jira:projectPage`, `rovo:agent`, `rovo:mcp`, two `rovo:action`s, five functions, hourly `scheduledTrigger` (120s timeout), `avi:jira:updated:issue` trigger with Epic filter, `llm` module, scopes `read:jira-work`, `write:jira-work`, `read:jira-user`, `read:space:confluence`, `write:page:confluence`, `read:graph:issue:jira`, `storage:app`. `app.rovo` omitted because manifest schema 13.11.0 rejects it (required from Jan 5, 2027).
- [x] Services: KVS storage (chunked history, sessions, prediction index/groups, meta with `llmEnabled` default false), Jira client (enhanced search, children via parent with Epic Link fallback, paginated changelog with fallback, remote links, user search, issue types, create issue), Confluence client (v2 spaces, v2 create page), live epic mapper, Teamwork Graph optional lookup + `graphContextFromItem`, challenge service (start/resume, answers, skip/next, opt-in LLM gating, risk review, idempotent confirm gate, brief + graph section + Jira risk issues with issue-type fallback), data service (spaces/users, `setLlmEnabled`, public import + in-app backtest, project backfill with next-batch pagination, calibration with rotation by `lastCheckedAt`, track record), MCP service (preview graph context), validation (`assertIssueKey`, `assertProjectKey`, `resolveInvocationIdentifiers`).
- [x] Rovo agent prompt (`app/prompts/interrogator.txt`) and icon.
- [x] Calibration reliability fix: batch selection rotates never/least-recently-checked live groups so open epics cannot starve others beyond the 25-per-run limit.
- [x] UI Kit 2 frontend: shared helpers (`ui.jsx`), issue panel (`index.jsx`, `IssuePanelApp.jsx`) with Not challenged / In challenge / Briefed / Tracking / Graded states, evidence chips/citations, inline verdicts, Forge LLM toggle (default off) in onboarding, connected-context lines, risk edit/dismiss modals with owner search, Confluence space selection, confirm gate, tracked predictions and calibration; project page (`project-page.jsx`, `ProjectPageApp.jsx`) with summary cards, per-type tables, filters (All / Live / Backtest (replayed) / Backtest (public data)), prediction cards, import/backfill/calibrate actions, Forge LLM toggle, loading/empty/error/success states and provenance notes. No raw HTML or React fragments; `ForgeReconciler.render` entry contract.
- [x] Runtime fixes from deployment + logs: `@forge/api` named imports `asApp`/`asUser` in `jira.js`, `confluence.js`, `context.js`; actual scopes required by Confluence v2; valid timeout placement; custom resolver handler in `resolvers.js` (removed broken default import of `@forge/resolver`); Rovo/MCP/action context resolution from the function `(payload, context)` argument; event/scheduled cloudId resolution in `jobs.js`; live fixes: missing `assertIssueKey` import binding in `jira.js` (regression tests), Confluence-space loading effect cancellation in `IssuePanelApp.jsx`, wrong backtest metadata field (`testEpics`) in `ProjectPageApp.jsx`, pending-window wording.
- [x] Tests for app services with in-memory fakes: full challenge → interview → review → confirm (nothing created before confirm; idempotent retries; issue type fallback) → calibration (open/closed/fetch error; hit/miss/unknown never hit) → track record → backfill/import (including next-batch pagination) → MCP tools → Teamwork Graph context (preview, Judge owner verification, brief section) → Forge LLM opt-in (zero LLM calls by default) → invocation-context resolution.

### Verification run
- [x] `npm run typecheck` — clean.
- [x] `npm test` — **152 passed / 13 files** (106 core, 46 app-service).
- [x] `npm run judge-eval` — 55/55 deterministic, gaming 5/5, LLM safety 6/6.
- [x] `npm run build` — core compiled, vendor + data synced.
- [x] Offline manifest schema validation — `success: true`, 0 errors.
- [x] Logged-in `scripts/forge.sh lint` — **0 errors**, 1 warning (`app.rovo`, future date).
- [x] `scripts/forge.sh deploy -e development` — version **2.12.0** deployed.
- [x] `scripts/forge.sh deploy -e production` — version **2.5.0** deployed (2026-12-20).
- [x] Developer Console Distribution → Sharing with anyone, Jira + Confluence — installation link created (2026-12-20).
- [x] Git commit `163b4cf` pushed to `origin/main` (2026-12-20).
- [x] `scripts/forge.sh install` — Jira and Confluence installed on `premorten.atlassian.net` (development).
- [x] Live verification (2026-12-20): onboarding, challenge, deterministic Judge (accept/vague/skip), review, confirm gate + Confluence brief + 5 Jira risk issues, track record import of 145 public epics / 55 predictions, backfill of SCRUM-2, epic-updated trigger calibration and scheduled job calibration (3 unknown, 2 pending, 0 errors), live panel/track-record state verified against Forge logs.
- [x] Store the login outside the repo; `scripts/forge.sh` loads it automatically. `FORGE-LOGIN.cmd` end-to-end flow verified with fake CLI.
- [x] Offline Forge CLI 16.2.0 runs through `scripts/forge.sh` using a project-local Node 24 in `.tools/` (gitignored).

### Documentation
- [x] `README.md` (architecture, install, judge instructions, data provenance/citation, thresholds, backtest results, Judge evaluation, MCP/Rovo, Teamwork Graph & Forge LLM opt-in, testing, limits, live deployment status).
- [x] `docs/backtest-report.md`, `docs/judge-eval.md` (generated), `docs/spikes.md`, `docs/limits.md`, `docs/marketplace.md`, `docs/submission.md`, `docs/devpost-form.md`.
- [x] `skills/premortem/SKILL.md` open-source agent skill for external MCP clients.

## Remaining blockers

1. **Optional paths not yet live-tested:** Rovo agent conversation, external MCP call, Teamwork Graph context read, Forge LLM toggle-on call path, and edit/dismiss modal interactions. Core issue-panel, confirm-gate, track-record, backfill, event-trigger, scheduled-trigger and calibration flows are live-verified.
2. **`app.rovo` metadata** (tag, description, keywords) is required from 2027-01-05 per Atlassian docs, but the installed manifest schema rejects it; add it when the CLI supports it before that date.
3. **Installation link vs Marketplace listing:** production is deployed (v2.5.0) and the judge installation link is live. Once an app is submitted for Marketplace listing it can no longer be shared via an installation link. Plan: keep the current unlisted app id for judges + register a second app id for Marketplace listing, same source. Requires browser access to the Developer Console and Marketplace vendor portal.
4. **Submission-only items requiring the user's accounts/approval:** clean-account install test, public YouTube video, Marketplace listing/review ticket (optional second app), Devpost submission.

## Next concrete tasks (in order)

1. **Judge access:** test the installation link on a clean account/site (Jira + Confluence). Do not submit this app for Marketplace listing (it would disable the installation link).
2. **Marketplace bonus (optional, time permitting):** register a second app id for the same source, deploy to production, submit for Marketplace listing in the vendor portal, save the review-ticket/listing link, paste into `docs/marketplace.md` and Devpost.
3. **Optional live checks if time allows:** enable the app's Rovo/MCP tools in site admin and call `get_risk_patterns` / `premortem_review` from Rovo or an external MCP client; toggle Forge LLM on for one new epic to verify the call path, then turn it back off; create a fresh epic to exercise Edit/Dismiss modals and, if desired, a precedent-based run.
4. **If Teamwork Graph preview is enabled:** grant `read:graph:issue:jira` and verify the connected-context line, brief section and MCP `connectedContext`; otherwise confirm the app behaves identically without it.
5. **Add `app.rovo` metadata** when supported; re-run `scripts/forge.sh lint`, deploy.
6. **Submission pack:** fill `docs/devpost-form.md`, record the under-5-minute video from the live deployed site (Chrome, SCRUM-2 flow + track record), publish on YouTube, publish install link, verify fresh-account install, open Marketplace ticket if not already, commit/push only with explicit approval, submit before **Dec 22, 2026 10:00 pm GMT+2** (12:00 pm PT).

## Known unshipped P1 items (intentionally deferred by the plan)

- Dismissal feedback loop into future evidence scoring (dismissals are stored with reasons and included in the brief).
- Confluence backfill of old plans.
- Text-embedding similarity.

## Notes for the next session

- `app/src/vendor/` is generated by `npm run build`; edit `packages/core/src` or `config/`, never vendor files.
- Tests live in `packages/core/test` and `app/test`; run everything with `npm test`.
- `config/llm.json` sets the question/judge model (`claude-haiku-4-5-20251001`); if a site rejects that model id, update `config/llm.json` and run `npm run build`.
- The Forge runtime requires `ForgeReconciler.render(...)` in both frontend entry files (already done).
- `scripts/forge.sh logs` streams app logs (useful during live smoke testing).
