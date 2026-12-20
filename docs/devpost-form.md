# Devpost submission form — copy/paste answers

Hackathon: **Codegeist 2026: Build with context. Ship with confidence.**
Submission deadline on the page: **Dec 22, 2026, 10:00 pm GMT+2** (Official Rules: Dec 22, 2026, 12:00 pm Pacific Time).
Status: draft text ready. The app is registered (`ari:cloud:ecosystem::app/6007fe6b-a636-4cc1-b283-ab87f86ec006`), deployed to **development** (v2.11.0) and **production** (v2.4.0, 2026-12-20), installed for Jira + Confluence on `premorten.atlassian.net`, and live-verified end to end on 2026-12-20 (issue panel, structural interview, deterministic Judge, review/confirm gate creating the Confluence brief + SCRUM-3…SCRUM-7, track record, public import of 145 epics / 55 predictions / 44% vs 28% / 1.57×, backfill of SCRUM-2, and calibration via both triggers: 3 unknown, 2 pending, 0 errors). The judge installation link is created and live (Sharing with anyone, Jira + Confluence). Remaining **[TODO]** items are the recorded video and the Marketplace account. The finished code is pushed to public GitHub (commit `163b4cf`, 2026-12-20).

## Project fields

- **Project name:** Premortem
- **Elevator pitch (tagline):** Cross-examine every Jira epic against your team's own history before work starts — then grade your own predictions when it closes.
- **Category:** Apps for Software Teams
- **Bonus prizes to select:**
  - Best Agents – Rovo/Assignable agents (`rovo:agent` module + reusable `rovo:action` tools)
  - Best app with Atlassian MCP (`rovo:mcp` module exposing `get_risk_patterns` and `premortem_review`)
  - Best apps with Teamwork Graph integration (consumes the Teamwork Graph API read-only for connected context)
  - Best Marketplace published app — second app registration `premortem-marketplace` (`ari:cloud:ecosystem::app/1cd120b6-6f74-4427-9d44-72d4c1231492`) is production deployed for listing; **submission pending** (see `docs/marketplace-listing-steps.md`). Do not submit the judge app for listing — it would disable its installation link.
- **"Try it out" / installation link:** https://developer.atlassian.com/console/install/6007fe6b-a636-4cc1-b283-ab87f86ec006?signature=AYABeOvqgmHPG%2FiJDlcFSrBu9yAAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBYVa1ryogM6dM2yq8BFnzfwAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDKh3LHdd%2F02rDfd9vQIBEIA7pP0bw%2BGWk3Ut1yN0hBeBo7iwendyA9HyVovajKd63jT3jwTjRzAas9cVLAU5tpVfMtXyaCvMk%2FyaZBkAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgG7ztgJHaw1ZCzzLZzE1jT6AAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQM5S%2FnECwv0Plc8v5LAgEQgDtLR%2Fa5nyFn9AqTgho1PqTcQtHHnpV7c8EaTx5uWpsaKPLZEYKRnZrbtk2r64HE%2BaCdvuOise%2FozQ92LAAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAZUNZCgb65UuJspc87NEh4EAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAzsHFeElcMVtthPqv4CARCAO4BSXVR7FWwPul2Z5smwMPBKgRR6cvULTj6Qi51Fkabi%2BrQb3AZYoeu9ydaYK9E864%2BZa32oKAplWv9rAgAAAAAMAAAQAAAAAAAAAAAAAAAAACA%2F%2BDpuDb0aTxaQBujZtHv%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADJQM1RtjC%2FQf5VnirlLVRKkZRwywkLlcqQgTg6DBfn0RqqrJhGxk9lDLHhIcRvmq9MKqh2ny6UGGZtRmBCpR7RtJR4%3D&product=jira&product=confluence
- **Video demo link (public YouTube, under 5 minutes):** **[TODO: record from a tested deployed run ending on a graded prediction, labeled by source]**
- **Public repo:** https://github.com/victoiren79-hash/premorten (pushed 2026-12-20, commit `163b4cf`)
- **Built with (tags):** Atlassian Forge, Jira Cloud, Confluence Cloud, Rovo Agents, Rovo MCP, Teamwork Graph, TypeScript, React, Forge UI Kit, Node.js, Forge KVS, Jira REST API v3, Confluence REST API v2, Vitest

## Description

### Inspiration

Teams plan epics optimistically and repeat the same failures: an external dependency lands late, scope grows after kickoff, children sit unassigned, there is no rollback plan, and testing never actually gated release. The evidence to catch this already exists in Jira — slipped dates, children added after start, reopened issues, bugs linked after release, and the changelogs of similar closed epics — but nobody connects a new epic to the old ones that failed the same way. We built Premortem to cross-examine an epic against the organization's own history before work starts, and then to hold itself accountable by grading its predictions when the epic closes.

### What it does

Premortem is a Forge app with a Jira issue panel, a Jira project page, a Confluence readiness brief, a Rovo agent, and an Atlassian MCP server.

1. **Challenge.** From an epic's Premortem panel, click **Challenge this epic**. Premortem reads the epic, its children, links, remote links and changelogs as the acting user.
2. **Evidence.** It computes hard signals from comparable closed epics in the available history using deterministic rules: slip against a delivery baseline, children added after kickoff, ownership churn, reopened issues, post-release bugs, and late cross-component blockers. When fewer than five comparable closed epics exist, it says **insufficient precedent** and runs structural checks only (no owner, unassigned children, no baseline, no cross-component links, no children, no rollback plan, no test signal). It never invents failure rates.
3. **Interrogator.** It asks one question at a time across dependencies, scope, ownership, rollback and testing, ordered by the strongest evidence. Questions come from a structured evidence pack, generated by Atlassian-hosted LLM under a strict citation guard (every issue key and number in a question must exist in the pack; two failures fall back to a deterministic template). With Forge LLM off (the default), questions are deterministic templates built from the pack.
4. **Judge.** Each answer must contain a verified person (known from the epic or resolved via Jira user search), a concrete future date, or a named mechanism with a real identifier (ticket key, URL, named runbook/flag/test suite). Vague answers fail and skipped answers stay flagged. Long answers never score higher. An optional LLM pass can confirm deterministically verified evidence or downgrade an answer, but can never rescue an unverifiable one.
5. **Review and confirm gate.** The user sees a per-dimension readiness summary and proposed risks, and can approve, edit or dismiss each risk with a reason and an optional owner. **Nothing is written to Jira or Confluence until the user clicks Confirm & create.** Confirming creates a readiness brief page in Confluence and the approved risk issues in Jira, idempotently (retries and double clicks cannot duplicate them).
6. **Calibration and track record.** Predictions are stored when the challenge starts. An hourly scheduled Forge trigger and a Jira issue-updated trigger grade them hit, miss or unknown using the same mechanical signals; the user can also click **Check calibration now**. Unknown is never counted as a hit. The project page shows Live predictions, Backtest (replayed) predictions and Backtest (public data) predictions with hit rate, base rate, lift, confidence tiers, unknowns and real issue citations.
7. **Rovo agent and MCP.** `get_risk_patterns(component, limit?)` and `premortem_review(epic)` are shared by the Rovo agent ("Premortem Interrogator") and the `rovo:mcp` server. Both are read-only. An external coding agent can pull the organization's failure patterns and an epic's readiness review before planning.

### Design and user experience

Premortem is built with Forge UI Kit 2 and Atlassian Design System components. The Jira issue panel is one guided workspace with four visible stages (Evidence → Interview → Review → Track record) and five states: onboarding, interview, risk review, tracking, and graded. Onboarding explains the flow in three numbered steps before the primary action. During the interview, a progress bar and per-dimension state lozenges show exactly what is accepted and what stays flagged; every risk card carries a basis badge (Precedent with rate, or Structural), a confidence tier, evidence citations, and approve/edit/dismiss controls. The Confirm & create button stays disabled until a Confluence space is chosen, and the panel states that nothing is written before that click. Loading, empty, error and success states are explicit. The Jira project page turns the track record into summary cards, per-type tables with hit rate / base rate / lift / tiers, source filters (Live, Backtest replayed, Backtest public data), prediction cards with real citations, and explicit provenance and limits. Colour is never the only signal; every status has text and an icon or label. The Rovo agent and MCP tools reuse the same read-only evidence model.

### How we built it

- **Pure TypeScript core (`packages/core`)** with zero Forge imports: canonical epic schema, deterministic signals, weighted-Jaccard similarity and shortlist, structural checks, evidence pack (`challengeAt` is the single code path used by live challenges, MCP previews and the backtest), confidence tiers, Judge, question guard, calibration, backtest, risk patterns and Confluence brief XHTML. Compiled and vendored into the Forge app.
- **Forge app (`app/`)**: Jira issue panel and project page built with Forge UI Kit 2; resolvers run as the acting user; `rovo:agent`, `rovo:mcp`, two `rovo:action` tools, five functions, an hourly `scheduledTrigger`, an `avi:jira:updated:issue` trigger filtered to epics, a single `llm` module (opt-in at runtime), and seven scopes. Storage uses Forge KVS: history is chunked below the 240 KiB value limit; sessions, predictions and grades are separate records. Jira REST v3 (enhanced `search/jql`, paginated changelog with expand fallback, remote links, user search, issue creation) and Confluence REST v2 (spaces, storage-format page creation).
- **Data**: 145 real, closed epics imported from the Apache Software Foundation public Jira REST API (24 projects, 80 components, 2,396 children, 897 linked issues). No synthetic data. Baselines are reconstructed from due dates or the first fixVersion release date known while the epic was open; epics without a baseline while open were excluded so slip is never guessed.
- **Testing**: 152 automated tests (106 core + 46 Forge-service tests with in-memory fakes for KVS, Jira, Confluence, Teamwork Graph and LLM), including future-data leak tests and determinism tests. Separate 55-case hand-labeled Judge evaluation (`docs/judge-eval.md`) and a gaming test.

### Challenges we ran into

- **Real Jira data is sparse.** Only 205 of 804 resolved Apache epics had a usable delivery baseline while open, and only 145 of those had children. We reconstructed the baseline-known moment from changelogs and restricted the corpus honestly rather than guessing. Coverage of precedent mode is 20%; that is reported, not hidden.
- **Similarity on real Jira.** Jira component names are granular, so the original five-signal similarity gave only 4.5% coverage. We added same-project comparability (0.20) with rebalanced weights before inspecting backtest precision, raising coverage to 20% without changing the leak boundary.
- **Preventing future-data leakage.** Every replay runs at `max(kickoffAt, baselineAt)`, strictly before resolution; only earlier-resolved epics enter precedent; target snapshots exclude later-created children/links and hide a not-yet-known baseline. Unit tests fail if a future epic appears.
- **LLM reliability.** Questions are validated against the evidence pack by a citation guard; Judge LLM evidence must be verified against the answer and directory. We also fixed a subtle bug where the LLM could inject a future date absent from the answer, and made Forge LLM calls opt-in (off by default) so testing never incurs LLM charges.
- **Calibration safety.** We found and fixed a bug where pending predictions could be dropped during an open-epic calibration run, and added batch rotation so more than 25 tracked epics cannot starve each other in the hourly job.

### Accomplishments we are proud of

- A complete, honest self-grading loop: predictions stored at challenge time are graded mechanically when the epic closes; unknowns are shown and excluded from hit rates.
- A time-forward backtest on real public Jira history: **145 epics replayed, 55 flagged predictions, 43.6% precision vs 27.9% base rate (1.57× lift)**. Per-type tiers are deliberately strict: dependencies are Unproven (only 5 flagged rows), scope/ownership/testing are Weak, rollback was never flagged.
- A Judge that resists gaming: 55/55 agreement on hand-labeled cases, 5/5 verbose long-but-empty answers rejected, 6/6 LLM anti-hallucination fixtures passed.
- A real confirm gate with idempotent Confluence and Jira writes; nothing is created without a human clicking Confirm.

### What we learned

- Deterministic signals plus real citations beat fluent summaries: being able to point at the exact past issue keys that slipped is what makes a readiness review actionable.
- Honesty is a feature: showing misses, unknowns, weak tiers and insufficient-precedent mode makes the product more credible than a bold single score would.
- LLM output is most useful inside tight, verifiable boundaries (question phrasing and a semantic check), not as the source of truth.

### What's next

- Test the Rovo agent and MCP server on live sites, publish the Marketplace listing, and add the remaining P1 items: feeding dismissals back into future scoring, Confluence backfill of old plans, and embedding-based similarity.
- Live grading of dogfood epics and accumulating a site's own track record.

### How it meets the Atlassian Forge requirement

Premortem is a Forge app running on Forge's Node runtime with a Forge manifest declaring native modules across four Atlassian capabilities: Jira (`jira:issuePanel`, `jira:projectPage`, Jira REST APIs), Confluence (REST v2 brief creation), Rovo (`rovo:agent`, `rovo:action`, `rovo:mcp`), and Teamwork Graph (read-only connected-context lookup), plus Forge storage (KVS), a scheduled trigger and an event trigger. The built-in Forge LLM module is used only when the installer opts in; everything works without it.

### Data and honesty

Premortem does not train on a corpus of failed projects. It retrieves and measures patterns in existing Jira history. The precedent pool shipped for the demo is **145 real closed epics from the public Apache Software Foundation Jira** (`issues.apache.org/jira`), imported directly through the public REST API (the build plan permitted this alternative to the Zenodo Public Jira Dataset dump: Montgomery, Lüders and Maalej, MSR 2022). Every public record links to its real issue key; backtest predictions are labeled **Backtest (replayed)** / **Backtest (public data)** in the app; live predictions are labeled **Live**. No synthetic data is used. Backtest coverage is 20% (29 of 145 epics had at least 5 comparable closed precedents at their planning cutoff); rollback never reached the 40% flag threshold; weak/unproven types are labeled as such. Predictions are only as good as the available history; Premortem does not claim to predict novel failures. Full limits: `docs/limits.md`.

### Testing instructions for judges

Prerequisites: a Jira Cloud site with **Confluence** enabled (a free Atlassian Cloud developer site works), and admin permission to install the app. Site history is per-installation and starts empty.

1. Open the installation link above and install on your site (Jira and Confluence). Grant the requested scopes.
2. **Structural-only run (fresh install):** open an epic that has child issues → open the **Premortem** issue panel. The intro shows 0 closed epics and explains structural checks. Click **Challenge this epic**. The mode badge reads "Structural only". Answer the five questions — try a specific answer ("Alex Owner owns … by 2027-01-15 under PROJ-123") and a vague one ("we will manage scope as we go") to see Accepted vs Vague, or skip. Review the proposed risks (edit one, dismiss one with a reason), choose a Confluence space, and click **Confirm & create**. Verify nothing was created before that click, and that the Confluence brief and approved Jira risk issues exist afterwards.
3. **Seeded run (public backtest history):** open any project → **More** → **Premortem track record** → click **Import public backtest data**. This stores the bundled 145 real closed Apache Jira epics (labeled public data) and reruns the time-forward backtest in-app. The track record shows 55 backtest predictions and the metrics above.
4. **Site history run:** on the project page click **Backfill closed epics from {PROJECT}** (up to 5 previously unseen resolved epics per click; clicking again fetches the next batch). Challenge an epic in the same project/component to see precedent-based risks with real citations to your own closed epics.
5. **Calibration:** complete and confirm a challenge on a test epic, resolve the epic, then click **Check calibration now** in the issue panel (or wait for the hourly trigger). Predictions become Hit/Miss/Unknown with reasons.
6. **Rovo agent / MCP:** site admins enable the app's actions/MCP tools in Rovo/MCP settings. Ask Rovo "Challenge epic PROJ-123", or point an MCP client at `https://mcp.atlassian.com/forge/<appId>` and call `get_risk_patterns` / `premortem_review`. Both are read-only.
7. **Optional:** turn on "Use Forge LLM" on the project page (off by default; deterministic templates and Judge rules work without it). Teamwork Graph context appears automatically when the preview permission is available; nothing depends on it.

Configuration notes: `get_risk_patterns` honestly returns `insufficient_precedent` until history is imported/backfilled; the bundled public import makes it useful immediately. Public backtest predictions are always labeled as replayed/public data and are never shown as live.

## Bonus prize write-ups

### Best Agents – Rovo/Assignable agents

Premortem declares a `rovo:agent` ("Premortem Interrogator") with a resource prompt (`app/prompts/interrogator.txt`) and two reusable `rovo:action` tools shared with MCP: `premortem_review(epic)` and `get_risk_patterns(component, limit?)`. The prompt makes the agent call `premortem_review` first, ask one question at a time in priority order, cite only keys/numbers present in tool output, state when only structural checks ran (insufficient precedent), and judge strictly against verified owners, future dates, or named mechanisms. The agent is intentionally read-only: creating briefs and Jira issues happens in the issue panel behind a human confirm gate and idempotent writes. Because Forge provides no automatic epic-to-agent assignment, the issue panel is the primary challenge entry point and the agent is the conversational front end over the same evidence engine and Judge rules.

### Best app with Atlassian MCP

Premortem exposes a `rovo:mcp` server (`premortem-mcp`) with two read-only tools shared with its Rovo actions:

- `get_risk_patterns(component, limit?)` → component failure patterns from closed history with rates, organization base rate, lift, confidence tier, thresholds and real issue citations (`key`, `url`, `signal`, `epic`); returns `insufficient_precedent` honestly when the sample is too small.
- `premortem_review(epic)` → evidence mode, per-dimension readiness (`n/m`), top risks with citations or structural findings, open items, brief link, provenance and optional Teamwork Graph connected context.

Endpoint: `https://mcp.atlassian.com/forge/<appId>` (admin enables the tools). The repo also includes an open-source agent skill at `skills/premortem/SKILL.md` explaining how a third-party coding agent should use the two tools before planning work (and how not to invent citations or claim unproven rates). Demo beat: an external coding agent calls `get_risk_patterns("<component>")` before planning and changes its plan by adding a named dependency owner/date and a rollback step.

### Best apps with Teamwork Graph integration

Premortem consumes the Teamwork Graph API read-only during a challenge and during MCP evidence previews. It performs a direct `jiraWorkItem` lookup by ARI (`ari:cloud:jira:{cloudId}:issue/{issueId}`) using `api.asUser().requestTeamworkGraph` with the `read:graph:issue:jira` scope, and guards every field because Teamwork Graph is in preview. Verified connected context (status, issue type, assignee) is shown in the challenge and review views, included in the Confluence readiness brief as a "Connected context (Teamwork Graph)" section, and returned by MCP `premortem_review` as `connectedContext`. The verified Teamwork Graph assignee is also added to the Judge's known-people list, so an owner name confirmed by the graph can satisfy the deterministic owner check. If the preview permission or fields are unavailable, the lookup returns null and the app behaves identically; all persistent patterns and grades stay in Forge storage (Teamwork Graph has no write API).

### Best Marketplace published app

Listing draft, scopes justification, reviewer test script and pre-submission checklist: `docs/marketplace.md`. The judge app (`ari:cloud:ecosystem::app/6007fe6b-a636-4cc1-b283-ab87f86ec006`) is registered, installed for development on `premorten.atlassian.net`, live-verified end to end, deployed to production (v2.4.0), and shared via an installation link (2026-12-20); it must remain unlisted. The separate Marketplace app (`premortem-marketplace`, `ari:cloud:ecosystem::app/1cd120b6-6f74-4427-9d44-72d4c1231492`) is production deployed (v2.3.0) and ready for listing submission. **[TODO: submit the Marketplace app for listing and paste the listing or review-ticket link here.]**

## Rules checklist mapping

| Official requirement | How this project meets it | Status |
|---|---|---|
| Built on Forge and integrates ≥1 Atlassian product/capability | Forge manifest with Jira issue panel + project page, Confluence brief, Rovo agent/actions, Rovo MCP, Teamwork Graph, triggers, KVS, optional Forge LLM | Implemented, deployed to development, installed on `premorten.atlassian.net`, and live-verified end to end (panel, challenge, Judge, confirm gate, Confluence brief, Jira issues, track record, import, backfill, event + scheduled calibration) |
| Category: Apps for Software Teams | Epic readiness + engineering risk patterns for dev teams | Selected |
| Installable in judge environment via installation link | Production deployed (v2.4.0); Sharing with anyone for Jira + Confluence; link at the top of this document | **Link created 2026-12-20**; fresh-account install test pending |
| Under-5-minute public YouTube video showing the app working | Script in `docs/submission.md`; record from a tested deployed run; ends on a graded prediction labeled by source | **[TODO]** |
| Instructions for all configuration steps/integrations | Above + `README.md`, `docs/marketplace.md` (enable MCP tools/admin, Confluence site, optional Teamwork Graph/LLM) | Written; core steps live-verified |
| Explanation of how project meets main technology requirement | "How it meets the Atlassian Forge requirement" section above | Written |
| Original work, no third-party IP violation | Original code (MIT). Public Apache Jira data used with attribution; no third-party trademarks/logos/music in the app or video; Apache and Jira issue keys are referenced factually | OK |
| Eligible for bonuses | Best Agents (`rovo:agent` + `rovo:action`), MCP (`rovo:mcp`), Teamwork Graph (API consumer), Marketplace (listing/review ticket) | Marketplace + live checks pending |

## Exact steps still needed from the account owner

Done already: Atlassian account + Jira Cloud site with Confluence (`premorten.atlassian.net`), Forge CLI login saved on this machine, Developer Space **Premortem**, app registered, lint passed, development deploy v2.11.0, development install for Jira and Confluence, production deploy v2.4.0 (2026-12-20), and live end-to-end verification on test epic SCRUM-2 (including Confluence brief, Jira risk issues SCRUM-3…SCRUM-7, public backtest import, backfill, and trigger + scheduled calibration).

Still needed:

1. ~~Production deploy, sharing link, git push~~ — done 2026-12-20 (production v2.4.0; installation link created; code pushed at commit `163b4cf`).
2. **Optional:** create a fresh epic with 2–3 child issues if you want extra footage for the video (edit/dismiss risk modal, precedent-based risks).
3. **Record the video** from the live site in Chrome; upload publicly to YouTube (under 5 minutes).
4. **Marketplace bonus (optional, if time):** a second app registration is needed so submitting for Marketplace listing does not disable the judge installation link (see `docs/submission.md` → "Installation link vs Marketplace listing").
5. **Paste the video link and repo link into Devpost**, check eligibility/original-work declaration, and submit before **Dec 22, 2026, 10:00 pm GMT+2** (12:00 pm PT).
