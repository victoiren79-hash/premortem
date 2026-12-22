import { DEFAULT_CONFIG, collectPeople } from "../src/vendor/core/index.js";
import { createKvsStore } from "../src/services/storage.js";

/** In-memory stand-in for @forge/kvs with the same read/write/batch semantics. */
export function createMemoryKvs() {
  const map = new Map();
  return {
    map,
    async get(key) {
      return map.has(key) ? structuredClone(map.get(key)) : null;
    },
    async set(key, value) {
      map.set(key, structuredClone(value));
    },
    async delete(key) {
      map.delete(key);
    },
    async batchGet(items) {
      const successfulKeys = [];
      const failedKeys = [];
      for (const { key } of items ?? []) {
        if (map.has(key)) successfulKeys.push({ key, value: structuredClone(map.get(key)) });
        else failedKeys.push({ key });
      }
      return { successfulKeys, failedKeys };
    },
    async batchSet(items) {
      for (const { key, value } of items ?? []) map.set(key, structuredClone(value));
      return { failedKeys: [] };
    },
  };
}

export function createMemoryStore() {
  return createKvsStore(createMemoryKvs());
}

export function makeCtx({
  store,
  jira = {},
  confluence = {},
  graph = null,
  llm = null,
  now = "2026-02-15T12:00:00.000Z",
  accountId = "acct-user",
  cloudId = "11111111-2222-3333-4444-555555555555",
} = {}) {
  let currentNow = now;
  return {
    store,
    jira,
    confluence,
    graph,
    llm,
    llmModels: { question: "test-question-model", judge: "test-judge-model" },
    config: DEFAULT_CONFIG,
    nowIso: () => (typeof currentNow === "function" ? currentNow() : currentNow),
    setNow(value) {
      currentNow = value;
    },
    cloudId,
    accountId,
    asApp: false,
  };
}

export function jiraUser(displayName, accountId) {
  return {
    displayName,
    accountId,
    emailAddress: `${accountId}@example.com`,
    active: true,
  };
}

export function rawIssue({
  id,
  key,
  summary = key,
  issuetype = "Task",
  created,
  resolutiondate = null,
  status = "To Do",
  assignee = null,
  reporter = null,
  projectKey = "PROJ",
  components = [],
  labels = [],
  duedate = null,
  fixVersions = [],
  description = "",
  issuelinks = [],
} = {}) {
  return {
    id: String(id ?? key),
    key,
    self: `https://example.atlassian.net/rest/api/3/issue/${encodeURIComponent(String(id ?? key))}`,
    fields: {
      project: { key: projectKey },
      summary,
      issuetype: { name: issuetype },
      created,
      resolutiondate,
      status: { name: status },
      assignee,
      reporter,
      components: components.map((name) => ({ name })),
      labels,
      duedate,
      fixVersions: fixVersions.map((v) => (typeof v === "string" ? { name: v, releaseDate: null } : v)),
      description: description
        ? {
            type: "doc",
            version: 1,
            content: [{ type: "paragraph", content: [{ type: "text", text: description }] }],
          }
        : null,
      issuelinks,
    },
    changelog: { histories: [] },
  };
}

export function outwardLink(targetKey, opts = {}) {
  return {
    type: {
      outward: opts.outward ?? "blocks",
      inward: opts.inward ?? "is blocked by",
    },
    outwardIssue: {
      key: targetKey,
      fields: {
        summary: opts.summary ?? targetKey,
        issuetype: { name: opts.targetType ?? "Task" },
      },
    },
  };
}

export function createFakeJira(initial = {}) {
  const state = {
    epicIssue: initial.epicIssue ?? null,
    childIssues: initial.childIssues ?? [],
    childrenByEpic: initial.childrenByEpic ?? {},
    targetIssues: initial.targetIssues ?? [],
    otherIssues: initial.otherIssues ?? [],
    childChangelogs: initial.childChangelogs ?? {},
    remoteLinks: initial.remoteLinks ?? [],
    statusMap: initial.statusMap ?? {
      "to do": "new",
      open: "new",
      "in progress": "indeterminate",
      done: "done",
      resolved: "done",
      closed: "done",
    },
    issueTypes: initial.issueTypes ?? [
      { name: "Epic", subtask: false },
      { name: "Task", subtask: false },
      { name: "Story", subtask: false },
      { name: "Bug", subtask: false },
    ],
    closedEpicKeys: initial.closedEpicKeys ?? [],
    users: initial.users ?? [],
    failIssueTypeNames: initial.failIssueTypeNames ?? [],
    failParentField: initial.failParentField ?? false,
    createIssueCalls: [],
    linkIssueCalls: [],
    nextIssueNumber: 900,
  };

  function allIssues() {
    return [
      state.epicIssue,
      ...state.childIssues,
      ...Object.values(state.childrenByEpic).flat(),
      ...state.targetIssues,
      ...state.otherIssues,
    ].filter(Boolean);
  }

  function byKey() {
    const map = new Map();
    for (const issue of allIssues()) map.set(issue.key, issue);
    return map;
  }

  const jira = {
    state,
    async getIssue(key) {
      const found = byKey().get(key);
      if (!found) throw new Error(`Issue not found: ${key}`);
      return structuredClone(found);
    },
    async getIssueBasic(key) {
      return jira.getIssue(key);
    },
    async getIssueChangelog(key) {
      const histories = state.childChangelogs[key];
      return histories ? structuredClone(histories) : [];
    },
    async getStatusMap() {
      return { ...state.statusMap };
    },
    async getChildren(epicKey) {
      if (state.childrenByEpic[epicKey]) return structuredClone(state.childrenByEpic[epicKey]);
      if (state.epicIssue && epicKey === state.epicIssue.key) return structuredClone(state.childIssues);
      return [];
    },
    async getIssuesByKeys(keys) {
      const map = byKey();
      return (keys ?? [])
        .map((k) => map.get(k))
        .filter(Boolean)
        .map((issue) => structuredClone(issue));
    },
    async getRemoteLinks() {
      return structuredClone(state.remoteLinks);
    },
    async searchUsers(query) {
      const q = String(query ?? "").toLowerCase();
      return state.users
        .filter((u) =>
          [u.displayName, u.emailAddress, u.accountId]
            .filter(Boolean)
            .some((v) => String(v).toLowerCase().includes(q)),
        )
        .map((u) => ({ ...u }));
    },
    async getIssueTypes() {
      return state.issueTypes.map((t) => ({ ...t }));
    },
    async createIssue(fields) {
      state.createIssueCalls.push(structuredClone(fields));
      if (state.failParentField && fields.parent) {
        const err = new Error("Field 'parent' cannot be set");
        err.status = 400;
        throw err;
      }
      const typeName = fields.issuetype?.name ?? "";
      if (state.failIssueTypeNames.includes(typeName)) {
        const err = new Error(`Issue type '${typeName}' is not valid for this project`);
        err.status = 400;
        throw err;
      }
      state.nextIssueNumber += 1;
      const projectKey = fields.project?.key ?? "PROJ";
      const key = `${projectKey}-${state.nextIssueNumber}`;
      return {
        id: `id-${state.nextIssueNumber}`,
        key,
        self: `https://example.atlassian.net/rest/api/3/issue/id-${state.nextIssueNumber}`,
      };
    },
    async linkIssues(issueKey, targetKey, linkTypeName = "Relates") {
      state.linkIssueCalls.push({ issueKey, targetKey, linkTypeName });
      return true;
    },
    async searchClosedEpics(projectKey, limit = 5) {
      const map = byKey();
      return state.closedEpicKeys
        .filter((k) => k.startsWith(`${projectKey}-`))
        .slice(0, limit)
        .map((k) => map.get(k))
        .filter(Boolean)
        .map((issue) => ({ key: issue.key, id: issue.id, fields: structuredClone(issue.fields) }));
    },
  };
  return jira;
}

export function createFakeConfluence(spaces = [{ id: "space-1", key: "ENG", name: "Engineering" }]) {
  const pages = [];
  return {
    pages,
    async listSpaces() {
      return spaces.map((s) => ({ ...s }));
    },
    async createPage({ spaceId, title, html }) {
      const id = `page-${pages.length + 1}`;
      const url = `https://example.atlassian.net/wiki/spaces/ENG/pages/${id}`;
      pages.push({ id, spaceId, title, html, url });
      return { id, title, url };
    },
  };
}

// ---------------------------------------------------------------------------
// Canonical history records (deterministic synthetic test fixtures)
// ---------------------------------------------------------------------------

export function canonicalChild({ key, createdAt, resolvedAt = null, assignee = "Alex Owner", type = "Task" }) {
  return {
    key,
    type,
    createdAt,
    resolvedAt,
    assignee,
    assigneeHistory: [{ at: createdAt, to: assignee }],
    reopenedCount: 0,
    labels: [],
    components: [],
  };
}

export function makeHistoryEpic({
  id,
  projectKey = "PROJ",
  components = ["Payments"],
  labels = ["payments"],
  owner = "Alex Owner",
  reporter = "Rae Reporter",
  kickoffAt,
  baselineDue,
  resolvedAt,
  children,
  links = [],
  linkedPageIds = ["123456"],
  title,
}) {
  const record = {
    id,
    source: "jira-live",
    projectKey,
    title: title ?? `Closed epic ${id}`,
    components,
    labels,
    linkedPageIds,
    owner,
    reporter,
    people: [],
    kickoffAt,
    baselineDue,
    baselineSource: baselineDue ? "due-date" : "none",
    baselineAt: kickoffAt,
    resolvedAt,
    status: "closed",
    children,
    events: [],
    links,
  };
  record.people = collectPeople(record);
  return record;
}

/**
 * Six closed epics comparable with PROJ-100. Four hit the dependency failure signal
 * (resolved late with a late cross-component blocker); two resolved early (misses).
 * Other dimensions are clean misses.
 */
export function buildPrecedentHistory() {
  const epics = [];
  for (let i = 1; i <= 6; i++) {
    const id = `PROJ-${10 + i}`;
    const hit = i <= 4;
    const kickoffAt = `2025-01-0${i}T09:00:00.000Z`;
    const baselineDue = "2025-03-01T23:59:59.000Z";
    const resolvedAt = hit ? `2025-03-1${i}T12:00:00.000Z` : `2025-02-2${i}T12:00:00.000Z`;
    const children = [
      canonicalChild({
        key: `PROJ-${(10 + i) * 10 + 1}`,
        createdAt: `2025-01-0${i}T10:00:00.000Z`,
        resolvedAt: resolvedAt,
      }),
      canonicalChild({
        key: `PROJ-${(10 + i) * 10 + 2}`,
        createdAt: `2025-01-0${i}T11:00:00.000Z`,
        resolvedAt: resolvedAt,
      }),
      canonicalChild({
        key: `PROJ-${(10 + i) * 10 + 3}`,
        createdAt: `2025-01-0${Math.min(i + 1, 9)}T10:00:00.000Z`,
        resolvedAt: resolvedAt,
      }),
    ];
    const links = [
      {
        key: `PLAT-${i}`,
        type: "is blocked by",
        targetType: "Task",
        targetComponent: "Platform",
        targetSummary: `Platform dependency ${i}`,
        createdAt: kickoffAt,
        resolvedAt: hit ? `2025-03-1${i}T09:00:00.000Z` : "2025-02-10T09:00:00.000Z",
        url: `https://example.atlassian.net/browse/PLAT-${i}`,
      },
    ];
    epics.push(
      makeHistoryEpic({
        id,
        kickoffAt,
        baselineDue,
        resolvedAt,
        children,
        links,
      }),
    );
  }
  return epics;
}

/** Raw Jira API shapes for a live open epic PROJ-100 used in challenge tests. */
export function buildLiveEpicFixture() {
  const alex = jiraUser("Alex Owner", "acct-alex");
  const rae = jiraUser("Rae Reporter", "acct-rae");
  const epicIssue = rawIssue({
    id: "10001",
    key: "PROJ-100",
    summary: "Payments revamp",
    issuetype: "Epic",
    created: "2026-01-05T09:00:00.000Z",
    status: "In Progress",
    assignee: alex,
    reporter: rae,
    components: ["Payments"],
    labels: ["payments"],
    duedate: "2026-03-31",
    description: "Revamp the payments flow for the new checkout.",
    issuelinks: [outwardLink("PLAT-700", { summary: "Platform migration work", targetType: "Task" })],
  });
  const children = [
    rawIssue({
      id: "10002",
      key: "PROJ-101",
      summary: "Build checkout API",
      created: "2026-01-06T10:00:00.000Z",
      status: "In Progress",
      assignee: alex,
      reporter: rae,
      components: ["Payments"],
      labels: ["payments"],
    }),
    rawIssue({
      id: "10003",
      key: "PROJ-102",
      summary: "Wire refunds UI",
      created: "2026-01-21T10:00:00.000Z",
      status: "To Do",
      assignee: null,
      reporter: rae,
      components: ["Payments"],
      labels: ["payments"],
    }),
    rawIssue({
      id: "10004",
      key: "PROJ-103",
      summary: "Migrate stored cards",
      created: "2026-01-07T10:00:00.000Z",
      status: "In Progress",
      assignee: rae,
      reporter: rae,
      components: ["Payments"],
      labels: ["payments"],
    }),
  ];
  const platform = rawIssue({
    id: "20001",
    key: "PLAT-700",
    summary: "Platform migration work",
    created: "2026-01-10T08:00:00.000Z",
    status: "In Progress",
    projectKey: "PLAT",
    components: ["Platform"],
  });
  const remoteLinks = [
    {
      object: {
        url: "https://example.atlassian.net/wiki/spaces/ENG/pages/123456/Payments+revamp+design",
        title: "Payments revamp design",
      },
    },
  ];
  const users = [alex, rae, jiraUser("Sam Support", "acct-sam")];
  return { epicIssue, childIssues: children, targetIssues: [platform], remoteLinks, users };
}

/** Simulate PROJ-100 closing: late vs baseline with the cross-component blocker still open. */
export function closeLiveEpicFixture(state) {
  state.epicIssue.fields.resolutiondate = "2026-04-05T10:00:00.000Z";
  state.epicIssue.fields.status = { name: "Done" };
  for (const child of state.childIssues) {
    child.fields.resolutiondate = "2026-04-04T10:00:00.000Z";
    child.fields.status = { name: "Done" };
  }
}
