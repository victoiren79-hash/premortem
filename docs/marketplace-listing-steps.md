# Marketplace listing — submission notes

This project has two Forge app registrations of the same source:

| App | App id | Purpose | State |
|---|---|---|---|
| Judge app (`premortem`) | `ari:cloud:ecosystem::app/6007fe6b-a636-4cc1-b283-ab87f86ec006` | Judge installation link; **never submit for listing** | Production deployed (v2.4.0); Sharing with anyone for Jira + Confluence; installation link in `docs/devpost-form.md` |
| Marketplace app (`premortem-marketplace`) | `ari:cloud:ecosystem::app/1cd120b6-6f74-4427-9d44-72d4c1231492` | Submit for Marketplace listing; provide listing or review-ticket link for the bonus prize | Production deployed (v2.3.0) on 2026-12-20; listing not submitted yet |

`app/manifest.yml` in this repository points at the **judge app**. The Marketplace app was
registered and deployed to production separately with a temporary manifest swap, then the manifest
was restored. If you need to deploy Marketplace app changes later, temporarily change
`app.id` to the Marketplace app id for that deploy and restore it afterwards.

## Why two apps

Atlassian does not allow an app that has been submitted for Marketplace listing to be shared via
an installation link. Judges need the installation link, so the judge app stays unlisted and the
Marketplace app is the one submitted for listing.

## Steps to submit the Marketplace app (browser)

1. Open the Developer Console overview for the Marketplace app:
   `https://developer.atlassian.com/console/myapps/1cd120b6-6f74-4427-9d44-72d4c1231492/overview`
2. Open the **Listing** / Marketplace section and create/sign in to the Atlassian Marketplace
   vendor account if prompted.
3. Use the listing copy in `docs/marketplace.md`:
   - Name: **Premortem**
   - Tagline: **Cross-examine Jira epics against your team's own history, then grade the predictions.**
   - Category: **Apps for Software Teams** (Marketplace category: Software Development / Project Management)
   - Support: `https://github.com/victoiren79-hash/premortem/issues`
   - Privacy policy: `https://github.com/victoiren79-hash/premortem/blob/main/docs/privacy.md`
   - Terms: `https://github.com/victoiren79-hash/premortem/blob/main/docs/terms.md`
   - Docs: `https://github.com/victoiren79-hash/premortem`
   - Pricing: free (or free trial; no license field is declared in the manifest)
   - Description: **Description (long)** in `docs/marketplace.md`
4. Complete required partner/vendor details honestly as the individual developer (name and address
   as they appear on your account; do not invent a company).
5. Submit for review and copy the **review ticket link** (or the listing link if already live).
6. Paste that link into `docs/devpost-form.md` (Marketplace bonus field and checklist) and into
   the Devpost form under **Best Marketplace published app**.

Per the Codegeist 2026 rules, "published to the Marketplace or submitted for listing" both
qualify; provide the listing link or the Marketplace review ticket link. Marketplace review may
take longer than the hackathon deadline, so the review ticket is the expected link.
