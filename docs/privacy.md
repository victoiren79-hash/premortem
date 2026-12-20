# Premortem privacy policy

Last updated: 20 December 2026

Premortem is an Atlassian Forge app for Jira and Confluence. This policy explains what data the app processes and where it is stored.

## What Premortem accesses

When a user challenges an epic or opens the Premortem project page, the app reads, on behalf of the acting user and within the scopes granted at installation:

- Jira epics, their child issues, issue links, remote links, labels, components, dates and changelogs — including assignee display names and, for issue creation, account IDs.
- Jira project and issue type information, and Jira user directory results used to resolve named owners.
- Confluence spaces and page metadata when creating a readiness brief.
- Optional read-only Teamwork Graph issue context (status, issue type, assignee) when that preview permission is available.

When the public backtest data is imported, the app stores the bundled public Apache Jira epic dataset shipped with the app.

## What Premortem stores

Premortem stores app data in Atlassian Forge storage (Forge key-value store) for the installation. This can include epic summaries, issue keys, child issue metadata, assignee display names, labels, components, links, predictions, grades, challenge answers, reviewer decisions and the confirmed creator's account ID. It does not send data to any external server; the app declares no external egress permissions.

No payment information, passwords, authentication tokens, private messages or Confluence page bodies are collected by the app.

## Retention and deletion

Data lives in Forge storage for the life of the installation. Uninstalling the app removes its Forge storage, subject to Atlassian's platform backup and retention practices. To request deletion or ask a question, open an issue at https://github.com/victoiren79-hash/premortem/issues.

## Optional Forge LLM

If an installer turns on the optional "Use Forge LLM" toggle, question generation and an optional Judge check are sent to Atlassian's hosted Forge LLM using the minimal evidence pack and answer text needed for that request. The toggle is off by default and can be turned off at any time. No other external AI service is called.

## Contact

https://github.com/victoiren79-hash/premortem/issues
