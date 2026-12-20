# Marketplace listing pack

Status: **draft only.** No Marketplace review ticket has been opened and the app has not been submitted for listing. Opening the ticket and submitting require the vendor's Atlassian account and explicit approval.

## Suggested listing metadata

- **Name:** Premortem
- **Tagline (≤ 80 chars):** Cross-examine Jira epics against your team's own history, then grade the predictions.
- **Category:** Apps for Software Teams (primary); also relevant to Project & Work Management and DevOps.
- **App key / id:** `ari:cloud:ecosystem::app/6007fe6b-a636-4cc1-b283-ab87f86ec006` (registered in the **Premortem** Developer Space; deployed to development as version 2.11.0 and live-verified end to end on `premorten.atlassian.net`, installed for Jira + Confluence).
- **Support:** repository issues at https://github.com/victoiren79-hash/premorten/issues
- **Docs / privacy:** link to this repository's `README.md`, `docs/limits.md` and `docs/spikes.md` (publish or attach as needed).

### Description (long)

Premortem is an adversarial readiness reviewer for Jira epics. Before work starts, it compares an epic and its children with your organization's closed Jira history, finds comparable past epics, and computes hard outcome signals from real changelogs: slip against the delivery baseline, scope added after kickoff, ownership churn, post-release bugs, and reopened issues.

It then interviews the epic owner one question at a time — dependencies, scope, ownership, rollback, testing — with questions grounded in the evidence pack. Answers are graded strictly: only a verified person, a concrete future date, or a named mechanism (ticket, page, feature flag, runbook, test suite) counts. Vague answers score zero and long answers never score higher.

After the interview, Premortem prepares a readiness summary and proposed risk issues. Nothing is created in Jira or Confluence until a human reviews the risks — approving, editing or dismissing them with a reason — and clicks Confirm. Confirming writes a readiness brief page to Confluence and creates the approved risk issues in Jira.

Premortem then tracks its own predictions. When the epic closes, hourly and event-driven calibration grades each prediction hit, miss, or unknown using the same deterministic signals as the backtest. Unknown is never counted as a hit. The project page shows the live track record alongside a time-forward backtest replayed on public Apache Jira epics, with per-type hit rate, base rate, lift, confidence tiers and every citation.

When there is too little comparable history, Premortem says "insufficient precedent" and runs structural checks only. It never invents failure rates or citations.

### Key features

- Jira issue panel with five states: Not challenged, In challenge, Briefed, Tracking, Graded.
- Project page track record with Live and Backtest (replayed / public data) filters, per-type metrics and citations.
- Rovo agent "Premortem Interrogator" (read-only) and Rovo MCP server exposing `get_risk_patterns` and `premortem_review`.
- Confluence readiness brief in native storage format.
- Risk review with approve/edit/dismiss (reason required) and an explicit confirm gate before any write.
- Idempotent Jira issue and Confluence page creation; hourly and epic-updated calibration jobs.
- Optional read-only Teamwork Graph connected-context enrichment.

## Permissions and data justification

| Scope / permission | Why it is needed |
|---|---|
| `read:jira-work` | Read epics, children, links, changelogs, projects and issue types; search for backfill and link enrichment. |
| `write:jira-work` | Create approved risk issues only after explicit confirmation. No other Jira writes. |
| `read:jira-user` | Resolve owner names in answers via Jira user search and offer an owner picker in risk review. |
| `read:space:confluence` | List Confluence spaces in the confirm screen (`GET /wiki/api/v2/spaces`). |
| `write:page:confluence` | Create the readiness brief page after explicit confirmation (`POST /wiki/api/v2/pages`). |
| `read:graph:issue:jira` | Optional read-only Teamwork Graph lookup for connected context; failures are ignored. |
| `storage:app` | Store history corpus, challenge sessions, predictions, grades and settings in Forge storage. |

No external egress (`permissions.external.fetch`) is declared. LLM calls, when enabled by the site, go through Atlassian-hosted `@forge/llm` ("Runs on Atlassian"). See `docs/limits.md` for the privacy/data summary.

## Reviewer test instructions

1. Install the app on a Jira site (the app adds the **Premortem** issue panel to issues and **Premortem track record** to project pages).
2. **Structural-only run (fresh site, no history):** open an epic that has children → open the Premortem issue panel → the intro shows 0 closed epics and explains structural mode → click **Challenge this epic**. The mode badge says "Structural only"; questions are structural checks; citations/keys come from the epic itself. Answer or skip all five; review proposed risks; confirm into a Confluence space. Verify the Confluence page and approved Jira issues were created only after Confirm.
3. **Seeded run (public backtest history):** on the project page, click **Import public backtest data**. This stores the bundled 145 real closed Apache Jira epics (public data, labeled) and reruns the time-forward backtest inside the installation. The track record then shows Backtest (public data) metrics (55 flagged predictions, 43.6% hit rate vs 27.9% base rate, 1.57× lift; see README for the full table).
4. **Site-history run:** on a project page, click **Backfill closed epics from {PROJECT}** one or more times to add up to 5 recently resolved epics per click to the site history corpus. Challenge a new epic in the same project/component to see precedent-based risks with real citations to those epics.
5. **Live calibration:** run a challenge on a test epic, confirm the brief, then close the epic (set resolution) and click **Check calibration now** in the issue panel (or wait for the hourly job). Predictions are graded hit/miss/unknown with reasons; unknown is excluded from the hit rate.
6. **MCP / Rovo:** enable the app's tools in the site's Rovo/MCP settings. Ask Rovo to "Challenge epic PROJ-123" or call `premortem_review` / `get_risk_patterns` from an MCP client using `https://mcp.atlassian.com/forge/<appId>`. Both are read-only. An agent skill is provided at `skills/premortem/SKILL.md`.
7. **Optional settings:** Forge LLM is **off by default** (no Forge LLM calls/charges on a fresh install); toggle "Use Forge LLM" on the project page or issue panel intro if you want AI question phrasing and the semantic Judge pass. Teamwork Graph context appears automatically when preview permission is granted; the app works without it.

## Review notes and known limitations to share with reviewers

- The bundled public corpus comes from Apache Software Foundation public Jira (`issues.apache.org/jira`) and is always labeled "Backtest (public data)" / "Backtest (replayed)". No synthetic data is used.
- Backtest coverage is 20% of the 145-epic corpus; only 55 predictions were flagged. Dependency precision rests on 5 flagged predictions and is labeled Unproven. Rollback was never flagged. Tiers reflect this honestly.
- The Rovo agent is read-only; creating briefs and issues happens in the issue panel after confirmation.
- Teamwork Graph enrichment is optional and never affects scores.
- See `docs/limits.md` for the complete list.

## Review ticket

- **Marketplace app registration:** `premortem-marketplace` (`ari:cloud:ecosystem::app/1cd120b6-6f74-4427-9d44-72d4c1231492`), production deployed (v2.3.0) on 2026-12-20 specifically for Marketplace listing. The judge app (`premortem`, `ari:cloud:ecosystem::app/6007fe6b-a636-4cc1-b283-ab87f86ec006`) remains unlisted with Sharing with anyone so the judge installation link stays valid. Step-by-step browser notes: `docs/marketplace-listing-steps.md`.
- **Ticket link:** _not opened yet_ (requires Marketplace vendor portal access and explicit approval).
- **Distribution conflict to handle first:** Atlassian's docs state that once an app is submitted for Marketplace listing it can no longer be shared via an installation link. Judges need an installation link, so plan to register **two apps** from the same source: one unlisted app (production deploy + Distribution → Sharing) for the judge installation link, and one Marketplace app (production deploy + listing submission) for the review ticket/listing link. See `docs/submission.md` → "Installation link vs Marketplace listing".
- **Pre-submission checklist:** verify the running development install live (UI challenge → review → confirm → calibration, project-page import/backfill) — done 2026-12-20; deploy to production — done (v2.4.0, 2026-12-20); generate the installation link — done 2026-12-20 (Sharing with anyone, Jira + Confluence; link in `docs/devpost-form.md`); verify install on a fresh account and site — pending; confirm Forge LLM is off by default for fresh installs; record the demo video; submit a second Marketplace app registration for listing (do not submit the judge app) and paste the review-ticket or listing link here.
