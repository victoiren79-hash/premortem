---
name: premortem
description: Cross-examine a Jira epic against the organization's own closed-epic history before planning or building. Use when planning work for a Jira component or epic, or when the user asks what has failed before, wants a pre-mortem, or asks for an epic readiness review.
---

# Premortem MCP skill

Premortem exposes two read-only tools through the Atlassian MCP server for the Premortem Forge app:

- `get_risk_patterns({ component, limit? })`
- `premortem_review({ epic })`

## Prerequisites

1. A Jira Cloud site with the Premortem Forge app installed and history available (the site's project page **Premortem track record** has **Import public backtest data** and **Backfill closed epics from {PROJECT}**).
2. A site admin must enable the app's MCP tools in the Atlassian Rovo/MCP admin settings.
3. Point your MCP client at `https://mcp.atlassian.com/forge/<appId>` using the installed Premortem app's id.

## How to use it

1. **Before planning work on a component, call `get_risk_patterns`** with the Jira component name. Read the returned `mode`, `patterns`, `tier`, `base_rate`, `n_evaluable`, `n_unknown`, and `citations`.
   - If `mode` is `insufficient_precedent`, say so plainly. Do not infer a failure rate. Ask for or run structural checks instead.
   - Treat `citations[].key` as real issue keys from the organization's history. You may reference only keys, rates, and counts returned by the tool; never invent issue keys or numbers.
   - Use `base_rate` and `lift` honestly: a `tier` of `unproven` or `weak` means the pattern is not yet proven.
2. **Call `premortem_review` for the epic** before writing a plan or starting implementation. It returns `mode`, per-dimension `readiness`, `topRisks` with citations or structural findings, `openItems`, and `briefUrl` when a readiness brief exists.
3. **Turn the review into concrete plan changes**, for example:
   - Add a named owner and landing date for every external dependency (and cite the comparable past epics that slipped).
   - Freeze scope with an explicit out-of-scope list.
   - Add a rollback/feature-flag step with an owner and a test date.
   - Add release-gating tests and assign owners.
4. **Answer only what the evidence supports.** If `topRisks` is empty or `mode` is structural, list the structural findings rather than claiming historical failure rates. `unknown` outcomes are not wins.
5. **Do not create or modify Jira issues or Confluence pages through this skill.** Premortem's MCP tools are read-only. Creating the readiness brief and risk issues happens only in the Jira issue panel after a human reviews and confirms them.

## Example flow

```text
User: We are about to start the Payments migration epic. What should we watch?
Agent:
  1) calls get_risk_patterns({ component: "Payments" })
  2) calls premortem_review({ epic: "PAY-123" })
  3) summarizes: mode, readiness gaps, top risks with real citations, open questions
  4) proposes plan changes: assign dependency owner (with date), freeze scope, add rollback flag + test date, add release-gating tests
  5) tells the user to open the Premortem issue panel on PAY-123 to answer the questions, review risks, and confirm the brief
```
