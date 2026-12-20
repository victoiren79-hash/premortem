# Premortem: full spec

Nobody can guarantee a win. This is built so every judging criterion has a concrete answer and nothing in the demo is faked.

## One line
Premortem cross-examines every Jira epic against your team's own history before work starts, then grades its own predictions when the epic closes.

## The problem
Teams plan epics optimistically and repeat the same failures: unscheduled dependencies, no rollback plan, scope that never got cut. The data to catch this already sits in Jira (slipped dates, reopened issues, bugs linked after launch), but nobody connects a new epic to the old ones that failed the same way.

**Who it's for:** engineering managers, tech leads, and PMs who kick off epics in Jira.

## How it works

**1. Challenge.** Assign an epic to the Premortem agent, or click "Challenge this epic" in the issue panel.

**2. Evidence.** The app pulls the epic, its child issues, and linked Confluence pages. It computes hard signals from closed epics: slip days, issues reopened, bugs linked after kickoff, children added after start. It finds similar past epics by shared components, labels, linked pages, and people. The LLM only judges the shortlist, never the whole history.

**3. Interrogator (Rovo agent).** Asks one question at a time, each citing real issue keys and numbers from those signals.

**4. Judge (separate structured pass).** Scores your answers on five dimensions: dependencies, scope, ownership, rollback, testing. An answer only counts if it names a specific owner, date, or mechanism. Vague answers score zero. Unanswered ones stay flagged.

**5. Output.** A readiness brief is written to Confluence. Proposed risk issues appear in Jira with owners. Nothing is created until a human confirms.

**6. Calibration.** When the epic closes, a scheduled job grades each predicted risk against what actually happened.

**7. MCP (`rovo:mcp`).** `get_risk_patterns(component)` and `premortem_review(epic)` let outside agents pull your org's failure patterns before they plan.

## Calibration rules (what makes grades honest)
Every risk gets a type, and every type has a mechanical outcome signal:

| Risk type | Counts as a **hit** if |
|---|---|
| Dependency | Epic slipped and a linked issue from another team/component was blocked or late |
| Scope | Children were added after kickoff beyond a set percentage |
| Ownership | Issues sat unassigned or were reassigned multiple times |
| Rollback | A bug or incident issue was linked after release |
| Testing | Reopened issues or post-release bugs exceeded a threshold |

- **Miss:** the signal never fired.
- **Unknown:** data is too thin to tell. It's shown as unknown and never counted as a win.

## Design

Built with Forge UI Kit so it looks native to Atlassian. Five surfaces:

1. **Epic panel:** one state at a time: Not challenged, In challenge, Briefed, Tracking, Graded.
2. **Challenge view:** a question card with evidence chips (issue key, slip days) on top, your answer below, and the Judge's verdict inline (accepted, vague, unanswered).
3. **Readiness brief:** the Confluence page, with a score per dimension, risks with citations, and open items.
4. **Risk review:** approve, edit, or dismiss with a reason. Dismissals feed future runs.
5. **Track record page (project page):** hit rate by risk type, a table of past predictions against outcomes, and the unknowns shown openly.

Rule for the whole UI: every number and chip comes from real data. No decorative scores.

## Edge cases it handles
- **Not enough history:** below a minimum number of closed similar epics, it says "insufficient precedent" and runs structural checks only (missing owner, no dependencies, no rollback plan). It never invents patterns.
- **Every risk is labeled:** cites evidence, or says "structural, no precedent".
- **Gaming the Judge:** a long answer without a named owner or date still fails.

## Atlassian pieces used
- Rovo agent + actions (`rovo:agent`, `rovo:action`)
- MCP server (`rovo:mcp`)
- Jira issue panel, project page, and Jira/Confluence APIs
- Forge triggers and scheduled triggers
- Forge storage for patterns, sessions, predictions, and grades
- Teamwork Graph for reading connected context

## Category and bonus prizes
**Category:** Apps for Software Teams.
**Bonus:** Rovo Agents, Rovo MCP, Teamwork Graph, and Marketplace (submit for listing, with the review ticket link).

## Why it wins, per criterion
- **Technological Implementation:** triggers, scheduled jobs, agent, MCP, and graph reads each do real work, and the loop closes on live data. It's not a wrapper, and there's no single hardcoded path.
- **Design:** one coherent flow from challenge to brief to track record, with five clear states.
- **Potential Impact:** it targets a specific, repeated cost, and its own track record proves value with numbers instead of claims.
- **Innovation:** an adversarial reviewer plus a predictor that grades itself. Most Forge apps summarize and suggest, and this one questions and gets measured.
- **Presentation:** the video ends on a past prediction landing, which is the strongest closing shot available.

## Demo (under 5 minutes)
| Time | Beat |
|---|---|
| 0:00-0:30 | Problem: an epic is about to start, and the team has failed like this before |
| 0:30-2:00 | Challenge: question cites real past epics, you answer, Judge accepts one and rejects a vague one |
| 2:00-2:45 | Brief in Confluence, risk issues proposed, you confirm |
| 2:45-3:30 | MCP: a coding agent calls `get_risk_patterns` and changes its plan |
| 3:30-4:30 | Track record: a closed epic's predictions graded hit, miss, unknown |
| 4:30-5:00 | Install link, bonus categories, limits |

## Limits stated in the submission
- The demo site is seeded with a realistic closed-epic history, and the submission says so. The grading runs on that data through the real code path.
- Predictions are only as good as the history available.
- Premortem flags patterns from your own data. It doesn't claim to predict novel failures.

## Verify before writing code
These three decide the build, and I haven't confirmed them:
1. What the Teamwork Graph API lets you read (and write).
2. How a Jira epic gets assigned to a Forge Rovo agent.
3. The exact tool schema for `rovo:mcp`.

If graph writes are limited, patterns stay in Forge storage and nothing else changes. If epic assignment doesn't work as expected, the issue panel button becomes the primary trigger.

## Build priority
- **P0:** evidence engine, Interrogator and Judge, readiness brief, risk review, one full demo run.
- **P0:** calibration job plus the track record page.
- **P0:** MCP with the two tools.
- **P1:** dismissal feedback loop, Confluence backfill of old plans.
- **Submission:** install link, instructions for judges, public YouTube video, bonus write-ups.

Aim to submit by Dec 21. The official cutoff is 12:00pm PT on Dec 22, which is earlier than the page's GMT+2 time.