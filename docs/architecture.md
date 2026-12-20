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

## Data provenance labels

| Source kind | UI label | Meaning |
|---|---|---|
| `jira-live` | Live | A challenge run on this site's own epic, tracked until graded. |
| `public-dataset` | Backtest (replayed) / Backtest (public data) | A prediction replayed time-forward on a closed real Apache Jira epic. |
| `jira-live` (backfilled) | Site Jira history | A closed epic fetched from the site's own project for precedent. |
| `synthetic` | Synthetic | Reserved; not used. No synthetic data is shipped. |
