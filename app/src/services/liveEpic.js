import { collectPeople } from "../vendor/core/index.js";
import {
  adfToText,
  assigneeChangeName,
  dateOnlyToEndOfDayUtc,
  isAssigneeItem,
  isFixVersionItem,
  isStatusItem,
  iso,
  parseNames,
  prettyName,
  sortHistories,
  statusCategory,
} from "./fields.js";

/** Convert a Jira Cloud child issue + changelog histories into a canonical Child. */
export function convertCloudChild(issue, histories, statusMap) {
  const fields = issue?.fields ?? {};
  const created = iso(fields.created) ?? new Date(0).toISOString();
  const resolved = iso(fields.resolutiondate);
  const sorted = sortHistories(histories);
  let reopenedCount;
  const assigneeHistory = [];

  if (sorted) {
    reopenedCount = 0;
    let initial = prettyName(fields.assignee);
    for (let i = sorted.length - 1; i >= 0; i--) {
      for (const item of sorted[i].items) {
        if (isAssigneeItem(item)) initial = assigneeChangeName(item, "from");
      }
    }
    assigneeHistory.push({ at: created, to: initial });
    for (const history of sorted) {
      for (const item of history.items) {
        if (isAssigneeItem(item)) {
          const next = assigneeChangeName(item, "to");
          const last = assigneeHistory[assigneeHistory.length - 1].to ?? null;
          if (next !== last) assigneeHistory.push({ at: new Date(history.t).toISOString(), to: next });
        }
        if (isStatusItem(item)) {
          const fromCat = statusCategory(statusMap, item.fromString ?? item.from ?? "");
          const toCat = statusCategory(statusMap, item.toString ?? item.to ?? "");
          if (fromCat === "done" && toCat !== "done") reopenedCount++;
        }
      }
    }
  }

  return {
    key: issue.key,
    title: fields.summary,
    type: fields.issuetype?.name ?? "Task",
    createdAt: created,
    resolvedAt: resolved,
    assignee: prettyName(fields.assignee),
    assigneeHistory,
    reopenedCount,
    labels: Array.isArray(fields.labels) ? fields.labels : [],
    components: (fields.components ?? []).map((c) => c?.name).filter(Boolean),
  };
}

function normalizeLinkType(relation) {
  const r = String(relation ?? "").toLowerCase().trim();
  if (r.includes("blocked by") || r === "is blocked") return "is blocked by";
  if (r === "blocks" || r.endsWith(" blocks")) return "blocks";
  if (r.includes("caused by")) return "caused by";
  if (r.includes("relat")) return "relates";
  return "other";
}

export function collectRawLinks(issues, ownKeys) {
  const out = [];
  const seen = new Set();
  for (const issue of issues) {
    for (const link of issue?.fields?.issuelinks ?? []) {
      let target;
      let relation = "";
      if (link.outwardIssue) {
        target = link.outwardIssue;
        relation = link.type?.outward ?? "";
      } else if (link.inwardIssue) {
        target = link.inwardIssue;
        relation = link.type?.inward ?? "";
      } else {
        continue;
      }
      const key = target?.key;
      if (!key || ownKeys.has(key)) continue;
      const type = normalizeLinkType(relation);
      const sig = `${key}|${type}`;
      if (seen.has(sig)) continue;
      seen.add(sig);
      out.push({
        key,
        type,
        targetType: target.fields?.issuetype?.name,
        summary: target.fields?.summary,
        relation: String(relation ?? "").toLowerCase(),
      });
    }
  }
  return out;
}

function linkPriority(link) {
  if (link.type === "is blocked by" || link.type === "blocks") return 0;
  if (/bug|incident|defect|regression/i.test(String(link.targetType ?? ""))) return 1;
  if (link.type === "caused by") return 2;
  return 3;
}

export function parseConfluencePageIds(remoteLinks) {
  const ids = [];
  for (const link of remoteLinks ?? []) {
    const url = link?.object?.url ?? link?.url ?? "";
    if (!url) continue;
    const patterns = [/\/pages\/(\d+)/i, /[?&]pageId=(\d+)/i, /\/pageId\/(\d+)/i, /\/wiki\/spaces\/[^/]+\/pages\/(\d+)/i];
    for (const re of patterns) {
      const match = String(url).match(re);
      if (match && !ids.includes(match[1])) ids.push(match[1]);
    }
  }
  return ids;
}

function normalizeSiteBase(value) {
  const base = String(value ?? "").trim().replace(/\/+$/, "");
  if (!base) return "";
  // Forge's requestJira returns self links through the API gateway
  // (api.atlassian.com/ex/jira/{cloudId}/...), which is not a browser URL.
  if (/^https?:\/\/api\.atlassian\.com\/ex\/jira\//i.test(base)) return "";
  return base;
}

export function deriveSiteBase(issue, fallbackBase = "") {
  const fallback = normalizeSiteBase(fallbackBase);
  if (fallback) return fallback;
  const self = issue?.self ?? "";
  const idx = self.indexOf("/rest/api/");
  if (idx > 0) return normalizeSiteBase(self.slice(0, idx));
  return "";
}

/**
 * Pure mapping from Jira Cloud API data to Premortem's canonical EpicRecord.
 * `childChangelogs` maps child key -> histories array (or undefined when unavailable).
 */
export function mapLiveEpic({
  epicIssue,
  childIssues = [],
  childChangelogs = new Map(),
  targetIssues = new Map(),
  remoteLinks = [],
  statusMap = {},
  siteBase = "",
}) {
  const fields = epicIssue?.fields ?? {};
  const key = epicIssue.key;
  const projectKey = fields.project?.key;
  const resolvedSiteBase = deriveSiteBase(epicIssue, siteBase);
  const created = iso(fields.created) ?? new Date(0).toISOString();
  const resolvedAt = iso(fields.resolutiondate);

  const children = childIssues.map((child) => {
    const histories = childChangelogs instanceof Map ? childChangelogs.get(child.key) : childChangelogs?.[child.key];
    return convertCloudChild(child, histories, statusMap);
  });

  const ownKeys = new Set([key, ...children.map((c) => c.key)]);
  const rawLinks = collectRawLinks([epicIssue, ...childIssues], ownKeys);
  rawLinks.sort((a, b) => linkPriority(a) - linkPriority(b));
  const links = [];
  for (const raw of rawLinks) {
    const target = targetIssues instanceof Map ? targetIssues.get(raw.key) : targetIssues?.[raw.key];
    if (!target) continue;
    const tf = target.fields ?? {};
    links.push({
      key: raw.key,
      type: raw.type,
      targetType: tf.issuetype?.name ?? raw.targetType ?? "Issue",
      targetComponent: (tf.components ?? [])[0]?.name,
      targetSummary: tf.summary ?? raw.summary,
      createdAt: iso(tf.created) ?? created,
      resolvedAt: iso(tf.resolutiondate) ?? null,
      url: resolvedSiteBase ? `${resolvedSiteBase}/browse/${raw.key}` : undefined,
    });
  }

  // Baseline: due date first, then earliest fixVersion release date.
  let baselineDue = dateOnlyToEndOfDayUtc(fields.duedate);
  let baselineSource = baselineDue ? "due-date" : "none";
  if (!baselineDue) {
    const releases = (fields.fixVersions ?? [])
      .map((v) => dateOnlyToEndOfDayUtc(v?.releaseDate))
      .filter(Boolean)
      .sort();
    if (releases.length) {
      baselineDue = releases[0];
      baselineSource = "fix-version";
    }
  }

  const histories = sortHistories(epicIssue?.changelog?.histories) ?? [];
  const events = [];
  for (const history of histories) {
    for (const item of history.items) {
      if (isFixVersionItem(item)) {
        events.push({
          at: new Date(history.t).toISOString(),
          kind: "fixVersion",
          from: parseNames(item.fromString).join(", "),
          to: parseNames(item.toString).join(", "),
        });
      }
    }
  }

  const owner = prettyName(fields.assignee);
  const reporter = prettyName(fields.reporter);
  const record = {
    id: key,
    source: "jira-live",
    sourceUrl: resolvedSiteBase ? `${resolvedSiteBase}/browse/${key}` : undefined,
    externalId: epicIssue.id ? String(epicIssue.id) : undefined,
    projectKey,
    title: fields.summary ?? key,
    description: adfToText(fields.description).slice(0, 1500) || undefined,
    components: (fields.components ?? []).map((c) => c?.name).filter(Boolean),
    labels: Array.isArray(fields.labels) ? fields.labels : [],
    linkedPageIds: parseConfluencePageIds(remoteLinks),
    owner,
    reporter,
    people: [],
    kickoffAt: created,
    baselineDue,
    baselineSource,
    resolvedAt,
    status: resolvedAt ? "closed" : "open",
    children,
    events: events.slice(0, 40),
    links: links.slice(0, 120),
  };
  record.people = collectPeople(record);
  return record;
}

async function mapWithConcurrency(items, limit, fn) {
  const results = [];
  let index = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (index < items.length) {
      const current = index++;
      results[current] = await fn(items[current], current);
    }
  });
  await Promise.all(workers);
  return results;
}

/** Fetch a live Jira Cloud epic (or any issue) and build its canonical EpicRecord as the user. */
export async function fetchLiveEpic(jira, issueKey, options = {}) {
  const maxChildChangelogs = options.maxChildChangelogs ?? 30;
  const maxTargets = options.maxTargets ?? 25;
  const epicIssue = await jira.getIssue(issueKey);
  const fields = epicIssue?.fields ?? {};
  const projectKey = fields.project?.key;
  if (!projectKey) throw new Error(`Issue ${issueKey} has no project`);

  let statusMap = {};
  try {
    statusMap = await jira.getStatusMap(projectKey);
  } catch (err) {
    console.warn("[premortem] status map unavailable", err?.message);
  }

  let childIssues = [];
  try {
    childIssues = await jira.getChildren(issueKey);
  } catch (err) {
    console.warn("[premortem] child lookup failed", err?.message);
  }

  const childChangelogs = new Map();
  const detailSlice = childIssues.slice(0, maxChildChangelogs);
  await mapWithConcurrency(detailSlice, 4, async (child) => {
    try {
      const histories = await jira.getIssueChangelog(child.key);
      childChangelogs.set(child.key, histories);
    } catch (err) {
      console.warn("[premortem] child changelog unavailable", child.key, err?.message);
      childChangelogs.set(child.key, undefined);
    }
  });

  const ownKeys = new Set([issueKey, ...childIssues.map((c) => c.key)]);
  const rawLinks = collectRawLinks([epicIssue, ...childIssues], ownKeys);
  rawLinks.sort((a, b) => linkPriority(a) - linkPriority(b));
  const targetKeys = Array.from(new Set(rawLinks.map((l) => l.key))).slice(0, maxTargets);

  const targetIssues = new Map();
  if (targetKeys.length > 0) {
    try {
      const targets = await jira.getIssuesByKeys(targetKeys);
      for (const target of targets) targetIssues.set(target.key, target);
    } catch (err) {
      console.warn("[premortem] linked target lookup failed", err?.message);
    }
  }

  let remoteLinks = [];
  try {
    remoteLinks = await jira.getRemoteLinks(issueKey);
  } catch (err) {
    console.warn("[premortem] remote links unavailable", err?.message);
  }

  let siteBase = "";
  if (!deriveSiteBase(epicIssue)) {
    try {
      if (typeof jira.getSiteBase === "function") siteBase = await jira.getSiteBase();
    } catch (err) {
      console.warn("[premortem] site base lookup unavailable", err?.message);
    }
  }

  return mapLiveEpic({
    epicIssue,
    childIssues,
    childChangelogs,
    targetIssues,
    remoteLinks,
    statusMap,
    siteBase,
  });
}
