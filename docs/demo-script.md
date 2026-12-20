# Premortem demo video script (under 5 minutes)

Record in Chrome on `premorten.atlassian.net`. Keep the mouse movement slow and narrate what
you are showing. No music, no logos, no other people's content.

Target length: **2:45–3:30**. Judges do not watch beyond 5:00.

## Preparation (before recording)

- Close unrelated tabs and bookmarks bar.
- Open these three tabs:
  1. `https://premorten.atlassian.net/browse/SCRUM-2`
  2. The Confluence page **Premortem readiness brief: SCRUM-2 — Checkout migration** (open it from the Premortem panel before recording so the tab is ready).
  3. Project **SCRUM** → **More** → **Premortem track record**.
- Optional: create one fresh epic for a live-run segment (see the end of this file).
- Start recording with `Win + Alt + R` (Xbox Game Bar). The MP4 is saved in `C:\Users\VIGO\Videos\Captures`.

## Script

### 0:00–0:20 — The problem

**On screen:** the Jira board or issue `SCRUM-2` with the Premortem panel visible.

**Say:**
> Hi, I'm Victoire. This is Premortem, a Forge app for Jira and Confluence. Teams repeat the same delivery failures — late dependencies, scope growth, ownership churn, no rollback plan, testing at the end. The evidence is already in Jira. Premortem cross-examines a new epic against your own history before work starts, and then grades its predictions when the epic closes.

### 0:20–1:00 — The tracked epic and the confirm gate

**On screen:** `SCRUM-2` "Checkout migration", Premortem panel above Activity.

**Show:**
- the **Tracking** state with 5 tracked predictions,
- **3 Unknown** — "Unknown is never counted as a hit" — and **2 Pending** for the post-release window,
- the created risk issues **SCRUM-3 … SCRUM-7**,
- the link to the Confluence brief.

**Say:**
> This epic was challenged before work started. Premortem stored five predictions. After the epic closed, three were graded Unknown — and Unknown is never counted as a hit — while two are still pending because the post-release window hasn't elapsed. Nothing was created in Jira or Confluence until a human clicked Confirm and create. That created these five risk issues and the Confluence readiness brief.

### 1:00–1:30 — The readiness brief

**On screen:** click the Confluence brief link.

**Show:** the readiness table, the risks with evidence, and the method/limits section.

**Say:**
> The brief records the readiness summary, every proposed risk with its evidence, and its limits. When there isn't enough comparable history, Premortem says "insufficient precedent" and only runs structural checks — it never invents failure rates or citations.

### 1:30–2:30 — Track record and honest backtest

**On screen:** switch to the **Premortem track record** project page.

**Show:**
- the **Live predictions** card (5 predictions, 3 graded, Unknown share excluded from the hit rate),
- the **Backtest (replayed on public data)** card: **55 predictions, 44% vs 28% base rate, 1.57× lift**,
- the per-type table, including the honest **Weak** / **Unproven** tiers,
- scroll to **All predictions** and show a prediction with a real evidence citation (click one public issue link if you like).

**Say:**
> The project page keeps Premortem honest. Live predictions come from challenges run on this site. Alongside them, Premortem replays the same evidence engine time-forward on 145 real closed epics from the public Apache Jira dataset — only using history that existed before each epic's planning cutoff. It produced 55 predictions with a 44% hit rate against a 28% base rate: a 1.57× lift. Per-type results are deliberately strict — dependencies are labeled Unproven because only five were flagged, and rollback never reached the threshold. Every prediction has a real citation and a source label.

### 2:30–2:50 — Close

**On screen:** scroll back to the top of the track record page or show the panel.

**Say:**
> Premortem is a real Forge app: Jira issue panel and project page, Confluence brief, an hourly and event-driven calibration job, a Rovo agent, and a read-only MCP server exposing the same two tools to external coding agents. Forge LLM is optional and off by default. The code, tests and installation link are in the submission — thanks for watching.

Stop recording.

## Optional 60-second live-run segment (best for Presentation scoring)

If you want the video to show the app working from a fresh epic, record this before the track-record segment:

1. In the SCRUM project, create an epic, for example **"Mobile checkout launch"**.
2. Open its **Premortem** issue panel. Say: *"With no site history yet, Premortem runs structural checks only and says so."*
3. Click **Challenge this epic**. The mode badge reads **Structural only**.
4. Answer the questions with specific answers — for example:
   - Dependencies: `Dependency tracked in SCRUM-2; owner will confirm by 2027-01-15`
   - Scope: skip it (to show a skipped question stays flagged) or answer `Scope frozen by 2027-01-20 in SCRUM-2`
   - Ownership: `SCRUM-2 owns this by 2027-02-01`
   - Rollback: `rollback runbook ready by 2027-02-10`
   - Testing: `test suite must pass by 2027-02-20`
   One vague answer such as `we will manage it as we go` shows **Vague — not accepted**.
5. On Review, show that no Confluence page or Jira issue exists yet. Pick the Confluence space and click **Confirm & create**.
6. Open the created brief and show the created Jira risk issues.

This shows the full loop live: evidence → interview → Judge → review → confirm gate → Confluence brief + Jira issues.
