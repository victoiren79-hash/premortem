import { asApp as forgeAsApp, asUser as forgeAsUser, route } from "@forge/api";
import { assertIssueKey, assertProjectKey } from "./validation.js";

const CHILD_FIELDS = [
  "key",
  "summary",
  "issuetype",
  "created",
  "resolutiondate",
  "status",
  "assignee",
  "reporter",
  "components",
  "labels",
  "issuelinks",
  "parent",
];

const FALLBACK_DONE = new Set(["resolved", "closed", "done", "complete", "completed", "fixed"]);
const FALLBACK_NEW = new Set(["open", "reopened", "to do", "new", "backlog", "unresolved"]);

export { assertIssueKey, assertProjectKey };

export function fallbackStatusCategory(name) {
  const k = String(name ?? "").trim().toLowerCase();
  if (FALLBACK_DONE.has(k)) return "done";
  if (FALLBACK_NEW.has(k)) return "new";
  return "indeterminate";
}

async function errorFromResponse(res, label) {
  let detail = "";
  try {
    const text = await res.text();
    try {
      const json = JSON.parse(text);
      const messages = [
        ...(Array.isArray(json.errorMessages) ? json.errorMessages : []),
        ...(json.errors ? Object.entries(json.errors).map(([k, v]) => `${k}: ${v}`) : []),
        json.message,
      ].filter(Boolean);
      detail = messages.join("; ");
    } catch {
      detail = text;
    }
  } catch {
    detail = "";
  }
  const err = new Error(`${label} failed (HTTP ${res.status})${detail ? `: ${detail.slice(0, 300)}` : ""}`);
  err.status = res.status;
  err.detail = detail;
  return err;
}

export function createJiraClient({ asApp = false } = {}) {
  const client = () => (asApp ? forgeAsApp() : forgeAsUser());
  const statusMapCache = new Map();
  let siteBasePromise = null;

  async function parseJson(res) {
    if (res.status === 204) return null;
    try {
      return await res.json();
    } catch {
      return null;
    }
  }

  async function postIssueLink(inwardIssue, outwardIssue, typeName) {
    const res = await client().requestJira(route`/rest/api/3/issueLink`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        type: { name: typeName },
        inwardIssue: { key: inwardIssue },
        outwardIssue: { key: outwardIssue },
      }),
    });
    if (!res.ok) throw await errorFromResponse(res, "Linking Jira issues");
  }

  async function searchAll(jql, fields, maxResults = 100) {
    const issues = [];
    let nextPageToken;
    for (let page = 0; page < 20; page++) {
      const body = { jql, maxResults, fields };
      if (nextPageToken) body.nextPageToken = nextPageToken;
      const res = await client().requestJira(route`/rest/api/3/search/jql`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw await errorFromResponse(res, "Jira search");
      const json = await parseJson(res);
      const issuesPage = json?.issues ?? [];
      issues.push(...issuesPage);
      nextPageToken = json?.nextPageToken;
      if (!nextPageToken || issuesPage.length === 0) break;
    }
    return issues;
  }

  return {
    asApp,

    async getSiteBase() {
      if (!siteBasePromise) {
        siteBasePromise = (async () => {
          try {
            const res = await client().requestJira(route`/rest/api/3/serverInfo`);
            if (!res.ok) return "";
            const json = await parseJson(res);
            const base = String(json?.baseUrl ?? "").trim().replace(/\/+$/, "");
            return /^https?:\/\//i.test(base) ? base : "";
          } catch {
            return "";
          }
        })();
      }
      return await siteBasePromise;
    },

    async getIssue(issueKey) {
      const key = assertIssueKey(issueKey);
      const res = await client().requestJira(
        route`/rest/api/3/issue/${key}?fields=summary,description,created,resolutiondate,duedate,components,labels,fixVersions,assignee,reporter,status,issuetype,issuelinks,project,parent&expand=changelog`,
      );
      if (!res.ok) throw await errorFromResponse(res, `Loading issue ${key}`);
      return await parseJson(res);
    },

    async getIssueChangelog(issueKey) {
      const key = assertIssueKey(issueKey);
      // Prefer the paginated changelog endpoint so long histories are not truncated at 100 entries.
      // Fall back to the single-issue expand when the endpoint is unavailable or returns no pages.
      try {
        const histories = [];
        let startAt = 0;
        let total = null;
        for (let page = 0; page < 10; page++) {
          const res = await client().requestJira(
            route`/rest/api/3/issue/${key}/changelog?startAt=${startAt}&maxResults=100`,
          );
          if (!res.ok) break;
          const json = await parseJson(res);
          const values = Array.isArray(json?.values) ? json.values : null;
          if (!values) break;
          histories.push(...values);
          if (json.isLast === true) return histories;
          if (values.length === 0) return histories;
          if (Number.isFinite(json.total)) total = json.total;
          if (total !== null && histories.length >= total) return histories;
          startAt += values.length;
        }
        if (histories.length > 0) return histories;
      } catch {
        // fall back to expand=changelog below
      }
      const keyRes = await client().requestJira(route`/rest/api/3/issue/${key}?fields=key&expand=changelog`);
      if (!keyRes.ok) throw await errorFromResponse(keyRes, `Loading changelog for ${key}`);
      const json = await parseJson(keyRes);
      return json?.changelog?.histories ?? [];
    },

    async getIssueBasic(issueKey) {
      const key = assertIssueKey(issueKey);
      const res = await client().requestJira(
        route`/rest/api/3/issue/${key}?fields=summary,issuetype,created,resolutiondate,components,status`,
      );
      if (!res.ok) throw await errorFromResponse(res, `Loading linked issue ${key}`);
      return await parseJson(res);
    },

    async getIssuesByKeys(keys) {
      const clean = Array.from(new Set((keys ?? []).map((k) => assertIssueKey(k))));
      if (clean.length === 0) return [];
      return await searchAll(`key IN (${clean.join(",")})`, [
        "summary",
        "issuetype",
        "created",
        "resolutiondate",
        "components",
        "status",
      ]);
    },

    async getRemoteLinks(issueKey) {
      const key = assertIssueKey(issueKey);
      const res = await client().requestJira(route`/rest/api/3/issue/${key}/remotelink`);
      if (!res.ok) return [];
      const json = await parseJson(res);
      return Array.isArray(json) ? json : [];
    },

    async getStatusMap(projectKey) {
      const key = assertProjectKey(projectKey);
      if (statusMapCache.has(key)) return statusMapCache.get(key);
      const res = await client().requestJira(route`/rest/api/3/project/${key}/statuses`);
      const map = {};
      if (res.ok) {
        const json = await parseJson(res);
        for (const issueType of Array.isArray(json) ? json : []) {
          for (const status of issueType?.statuses ?? []) {
            const name = String(status?.name ?? "").trim().toLowerCase();
            const category = String(status?.statusCategory?.key ?? status?.statusCategory?.name ?? "").toLowerCase();
            if (name && category) map[name] = category;
          }
        }
      }
      statusMapCache.set(key, map);
      return map;
    },

    async getChildren(epicKey) {
      const key = assertIssueKey(epicKey);
      let issues = [];
      // Team-managed / new Jira spaces use parent links; classic projects may use Epic Link.
      try {
        issues = await searchAll(`parent = ${key} ORDER BY created ASC`, CHILD_FIELDS);
      } catch (err) {
        if (err?.status !== 400) throw err;
      }
      if (issues.length === 0) {
        try {
          issues = await searchAll(`"Epic Link" = ${key} ORDER BY created ASC`, CHILD_FIELDS);
        } catch (err) {
          if (err?.status !== 400) throw err;
        }
      }
      return issues;
    },

    async searchClosedEpics(projectKey, limit = 10) {
      const key = assertProjectKey(projectKey);
      const issues = await searchAll(
        `project = "${key}" AND issuetype = Epic AND resolution IS NOT EMPTY ORDER BY created DESC`,
        ["key", "summary", "issuetype", "created", "resolutiondate", "project"],
        100,
      );
      return issues.slice(0, Math.max(1, limit));
    },

    async searchUsers(query) {
      const text = String(query ?? "").trim();
      if (!text) return [];
      const res = await client().requestJira(route`/rest/api/3/user/search?query=${text}&maxResults=10`);
      if (!res.ok) return [];
      const json = await parseJson(res);
      return (Array.isArray(json) ? json : []).map((u) => ({
        accountId: u.accountId,
        displayName: u.displayName ?? u.emailAddress ?? u.accountId,
        emailAddress: u.emailAddress ?? null,
        active: u.active !== false,
      }));
    },

    async getIssueTypes(projectKey) {
      const key = assertProjectKey(projectKey);
      const res = await client().requestJira(
        route`/rest/api/3/issue/createmeta/${key}/issuetypes?maxResults=100`,
      );
      if (!res.ok) throw await errorFromResponse(res, "Loading issue types");
      const json = await parseJson(res);
      const list = json?.issueTypes ?? json?.values ?? [];
      return list.map((t) => ({ id: t.id, name: t.name, subtask: Boolean(t.subtask) }));
    },

    async createIssue(fields) {
      const res = await client().requestJira(route`/rest/api/3/issue`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ fields }),
      });
      if (!res.ok) throw await errorFromResponse(res, "Creating Jira issue");
      return await parseJson(res);
    },

    async linkIssues(issueKey, targetKey, linkTypeName = "Relates") {
      const inward = assertIssueKey(issueKey);
      const outward = assertIssueKey(targetKey);
      try {
        await postIssueLink(inward, outward, linkTypeName);
      } catch (err) {
        if (err?.status !== 400) throw err;
        // Some sites rename or customise the issue link types; look up the closest match once.
        const res = await client().requestJira(route`/rest/api/3/issueLinkType`);
        if (!res.ok) throw err;
        const json = await parseJson(res);
        const types = Array.isArray(json?.issueLinkTypes) ? json.issueLinkTypes : [];
        const match =
          types.find((t) => /relat/i.test(String(t?.name ?? ""))) ??
          types.find((t) => t?.name && !t?.subtask);
        if (!match?.name || String(match.name).toLowerCase() === String(linkTypeName).toLowerCase()) {
          throw err;
        }
        await postIssueLink(inward, outward, match.name);
      }
      return true;
    },
  };
}
