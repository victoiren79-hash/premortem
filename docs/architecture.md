# Premortem architecture

Premortem keeps all decision logic in a pure TypeScript core and puts Forge-specific code in a
thin app layer. The same evidence path (`challengeAt`) is used by live challenges, MCP previews
and the time-forward backtest, so the app cannot have one set of rules for customers and another
for its own track record.

```mermaid
flowchart LR
  subgraph Forge["Forge app (app/)"]
    UI["Jira issue panel + project page<br/>UI Kit 2"]
    RES["Resolvers (as user)"]
    ACT["Rovo actions + MCP tools<br/>(read-only)"]
    JOBS["Hourly + epic-updated<br/>calibration jobs (as app)"]
    JIRA["Jira REST v3 client"]
    CONF["Confluence REST v2 client"]
    KVS["Forge KVS<br/>history · sessions · predictions"]
    LLM["Forge LLM<br/>opt-in, off by default"]
    TWG["Teamwork Graph<br/>read-only, optional"]
  end

  subgraph Core["Pure TypeScript core (packages/core/)"]
    SIG["Deterministic signals<br/>slip · scope · ownership · reopen · post-release bugs"]
    SIM["Weighted similarity + shortlist"]
    EVI["challengeAt evidence engine<br/>+ confidence tiers"]
    JUDGE["Deterministic Judge<br/>+ optional validated LLM pass"]
    Q["Question guard + templates"]
    CAL["Calibration / grading<br/>hit · miss · unknown"]
    BT["Time-forward backtest<br/>leak boundary"]
    BRIEF["Brief model + Confluence XHTML"]
  end

  UI --> RES --> JIRA
  UI --> RES --> CONF
  UI --> RES --> KVS
  RES --> EVI
  ACT --> EVI
  JOBS --> CAL
  JOBS --> JIRA
  JOBS --> KVS
  EVI --> SIG
  EVI --> SIM
  EVI --> KVS
  EVI --> JUDGE
  JUDGE --> Q
  JUDGE --> LLM
  Q --> LLM
  RES --> BRIEF
  RES --> TWG
  BT --> EVI
  CAL --> SIG
```

## Trust boundaries and guarantees

- **Reads as the acting user.** Issue panel and project page resolvers call Jira/Confluence with
  `asUser()`; the user's Jira permissions decide what can be read or created.
- **Background work as the app.** The hourly scheduled trigger and the `avi:jira:updated:issue`
  trigger run as the app with the manifest's scopes to grade predictions after epics close.
- **One write gate.** Only `confirmReview` writes: it creates the Confluence page once and the
  approved Jira risk issues once, recording what was created so retries and double clicks are
  idempotent. No Rovo action, MCP tool, import or backfill writes to customer Jira/Confluence.
- **No future data.** `challengeAt(epic, asOf, history, config)` filters history to records
  resolved strictly before `asOf` and strips children/links created after `asOf`; replay cutoffs
  are strictly before resolution. Tests fail if a future record leaks in.
- **Evidence or structural, never invented.** Every precedent risk carries the issue keys that
  produced its rate. When fewer than five comparable epics exist, the app says
  `insufficient_precedent` and emits structural findings only.
- **Unknown is not a hit.** Calibration grades predictions `hit`, `miss`, `unknown` or `pending`.
  Unknown shares are shown and excluded from hit rates; the Judge evaluation and backtest reports
  use the same denominator.
- **LLM output is bounded.** Questions are checked by a citation guard against the evidence pack
  (keys and numbers must already exist in the pack; two failures fall back to a template). The LLM
  Judge pass can confirm or downgrade a deterministically verified answer, never rescue an
  unverifiable one. Forge LLM is off by default and every LLM error falls back deterministically.
- **Read-only context enrichment.** Teamwork Graph is queried as the user for the epic's status,
  issue type and assignee; any error or missing permission returns `null` and does not affect
  scores, citations or grades.
- **No external egress.** The app declares no external egress permissions; storage is Forge KVS.

## UI architecture

Premortem runs inside Jira; there is no standalone web app. The UI is Forge UI Kit 2 rendered
through two Forge surfaces, with all data coming from the existing resolvers and Forge storage:

| Surface | Forge module | Role |
|---|---|---|
| Jira issue panel | `jira:issuePanel` (`render: native`) | Compact status card and entry point: whether the epic is reviewed, readiness status, unresolved risks, workflow progress, and one primary next action. |
| Challenge & risk-review workspace | `Modal` (`width="fullscreen"`) opened from the issue panel | Focused, wide experience for the five-question interview and risk review. Never a separate backend path: it calls the same challenge resolvers as before. |
| Confluence readiness brief | Confluence REST v2 page created on confirmation | Structured long-form report: readiness, risks, evidence, open items, connected context, method and limits. |
| Jira project page | `jira:projectPage` (`render: native`) | Dedicated track-record view with Overview, Predictions and Data & settings tabs. |
| Rovo agent + MCP tools | `rovo:agent`, `rovo:action`, `rovo:mcp` | Read-only conversational/agent access to the same evidence engine. |

**Issue panel.** The main experience is deliberately *not* placed in an issue description or content
field. The panel is a progressive-disclosure status card: onboarding (with history readiness and
the explicit read-only-until-confirm statement), interview progress, review summary with top
proposed risks, or tracked prediction outcomes with the Confluence brief and Jira risk issues.
Each state has one clear primary action that opens the focused workspace or checks calibration.

**Challenge workspace.** A fullscreen UI Kit `Modal` contains the focused interview and review
flow. During the interview the workspace shows the evidence mode, progress, dimension states, the
current question, historical citations with real Jira links, the answer area, and the Judge verdict
inline. During review it shows readiness and unresolved concerns, proposed risk cards with
approve/edit/dismiss controls (edit and dismiss are in-place subviews, not nested modals), and a
confirm bar that stays disabled until a Confluence space is selected. Closing the workspace never
loses progress because all state lives in the existing challenge session in Forge KVS.

**Project track record.** The project page separates concerns into three tabs: Overview (live and
backtest performance, meaningful hit-rate vs base-rate bars, history corpus, per-risk tables),
Predictions (filters, source labels, citations, outcome evidence), and Data & settings (import,
backfill, calibration, Forge LLM toggle, provenance and limits). No decorative or invented charts
are used; every value comes from `getTrackRecord`.

**UI view models.** `app/src/frontend/viewModels.js` contains pure functions that derive panel,
risk-review and track-record view models from backend responses. They are unit-tested in
`app/test/ui-view-models.test.js` so counts, Unknown handling and empty states cannot drift.

## Data provenance labels

| Source kind | UI label | Meaning |
|---|---|---|
| `jira-live` | Live | A challenge run on this site's own epic, tracked until graded. |
| `public-dataset` | Backtest (replayed) / Backtest (public data) | A prediction replayed time-forward on a closed real Apache Jira epic. |
| `jira-live` (backfilled) | Site Jira history | A closed epic fetched from the site's own project for precedent. |
| `synthetic` | Synthetic | Reserved; not used. No synthetic data is shipped. |
