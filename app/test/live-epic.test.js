import { describe, it, expect, vi } from "vitest";
import {
  createFakeJira,
  jiraUser,
  outwardLink,
  rawIssue,
} from "./fakes.js";
import {
  collectRawLinks,
  convertCloudChild,
  fetchLiveEpic,
  mapLiveEpic,
  parseConfluencePageIds,
} from "../src/services/liveEpic.js";

const STATUS_MAP = { "in progress": "indeterminate", done: "done", "to do": "new" };

describe("convertCloudChild", () => {
  it("reconstructs assignee history and reopened count from changelog histories", () => {
    const child = rawIssue({
      id: "100",
      key: "PROJ-101",
      summary: "Child",
      created: "2026-01-01T00:00:00.000Z",
      assignee: jiraUser("Carol", "acct-carol"),
      reporter: jiraUser("Rae Reporter", "acct-rae"),
      components: ["Payments"],
      labels: ["payments"],
      status: "In Progress",
    });
    const histories = [
      { created: "2026-01-02T10:00:00.000Z", items: [{ fieldId: "assignee", fromString: "Alice", toString: "Bob" }] },
      { created: "2026-01-05T10:00:00.000Z", items: [{ fieldId: "assignee", fromString: "Bob", toString: "Carol" }] },
      { created: "2026-01-06T10:00:00.000Z", items: [{ fieldId: "status", fromString: "In Progress", toString: "Done" }] },
      { created: "2026-01-08T10:00:00.000Z", items: [{ fieldId: "status", fromString: "Done", toString: "In Progress" }] },
      { created: "2026-01-09T10:00:00.000Z", items: [{ fieldId: "status", fromString: "Done", toString: "In Progress" }] },
    ];
    const converted = convertCloudChild(child, histories, STATUS_MAP);
    expect(converted.key).toBe("PROJ-101");
    expect(converted.type).toBe("Task");
    expect(converted.createdAt).toBe("2026-01-01T00:00:00.000Z");
    expect(converted.resolvedAt).toBeUndefined();
    expect(converted.assignee).toBe("Carol");
    expect(converted.assigneeHistory).toEqual([
      { at: "2026-01-01T00:00:00.000Z", to: "Alice" },
      { at: "2026-01-02T10:00:00.000Z", to: "Bob" },
      { at: "2026-01-05T10:00:00.000Z", to: "Carol" },
    ]);
    expect(converted.reopenedCount).toBe(2);
    expect(converted.labels).toEqual(["payments"]);
    expect(converted.components).toEqual(["Payments"]);
  });

  it("handles missing histories honestly", () => {
    const child = rawIssue({
      key: "PROJ-102",
      created: "2026-01-01T00:00:00.000Z",
      assignee: null,
    });
    const converted = convertCloudChild(child, undefined, STATUS_MAP);
    expect(converted.assigneeHistory).toEqual([]);
    expect(converted.reopenedCount).toBeUndefined();
    expect(converted.assignee).toBeNull();
  });
});

describe("mapLiveEpic", () => {
  it("maps a Jira Cloud epic to the canonical record with fixVersion baseline, links and page ids", () => {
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
      description: "Revamp the payments flow.",
      fixVersions: [
        { name: "v2.1", releaseDate: "2026-03-10" },
        { name: "v2.0", releaseDate: "2026-03-01" },
      ],
      issuelinks: [outwardLink("PLAT-700", { summary: "Platform work", targetType: "Task" })],
    });
    epicIssue.changelog.histories = [
      {
        created: "2026-01-10T10:00:00.000Z",
        items: [{ fieldId: "fixVersions", fromString: "", toString: "v2.0" }],
      },
    ];
    const child = rawIssue({
      id: "10002",
      key: "PROJ-101",
      created: "2026-01-06T10:00:00.000Z",
      assignee: alex,
      reporter: rae,
      components: ["Payments"],
    });
    const target = rawIssue({
      id: "20001",
      key: "PLAT-700",
      summary: "Platform work",
      created: "2026-01-10T08:00:00.000Z",
      resolutiondate: "2026-03-20T08:00:00.000Z",
      projectKey: "PLAT",
      components: ["Platform"],
    });

    const record = mapLiveEpic({
      epicIssue,
      childIssues: [child],
      childChangelogs: new Map([["PROJ-101", []]]),
      targetIssues: new Map([["PLAT-700", target]]),
      remoteLinks: [
        { object: { url: "https://example.atlassian.net/wiki/spaces/ENG/pages/123456/Design" } },
        { url: "https://example.atlassian.net/wiki/pages/viewpage.action?pageId=987" },
        { object: { url: "https://example.atlassian.net/wiki/spaces/ENG/pages/123456/Design" } },
      ],
      statusMap: STATUS_MAP,
    });

    expect(record.id).toBe("PROJ-100");
    expect(record.source).toBe("jira-live");
    expect(record.externalId).toBe("10001");
    expect(record.sourceUrl).toBe("https://example.atlassian.net/browse/PROJ-100");
    expect(record.projectKey).toBe("PROJ");
    expect(record.title).toBe("Payments revamp");
    expect(record.description).toContain("Revamp the payments flow.");
    expect(record.components).toEqual(["Payments"]);
    expect(record.labels).toEqual(["payments"]);
    expect(record.owner).toBe("Alex Owner");
    expect(record.reporter).toBe("Rae Reporter");
    expect(record.kickoffAt).toBe("2026-01-05T09:00:00.000Z");
    expect(record.baselineDue).toBe("2026-03-01T23:59:59.000Z");
    expect(record.baselineSource).toBe("fix-version");
    expect(record.resolvedAt).toBeUndefined();
    expect(record.status).toBe("open");
    expect(record.linkedPageIds).toEqual(["123456", "987"]);
    expect(record.people).toEqual(expect.arrayContaining(["Alex Owner", "Rae Reporter"]));
    expect(record.events).toHaveLength(1);
    expect(record.events[0]).toMatchObject({ kind: "fixVersion", to: "v2.0" });
    expect(record.children).toHaveLength(1);
    expect(record.children[0].assigneeHistory).toEqual([
      { at: "2026-01-06T10:00:00.000Z", to: "Alex Owner" },
    ]);
    expect(record.links).toEqual([
      {
        key: "PLAT-700",
        type: "blocks",
        targetType: "Task",
        targetComponent: "Platform",
        targetSummary: "Platform work",
        createdAt: "2026-01-10T08:00:00.000Z",
        resolvedAt: "2026-03-20T08:00:00.000Z",
        url: "https://example.atlassian.net/browse/PLAT-700",
      },
    ]);
  });

  it("prefers an explicit due date over fixVersion release dates", () => {
    const epicIssue = rawIssue({
      key: "PROJ-101",
      summary: "Due-dated epic",
      issuetype: "Epic",
      created: "2026-01-05T09:00:00.000Z",
      duedate: "2026-02-28",
      fixVersions: [{ name: "v1", releaseDate: "2026-02-01" }],
    });
    const record = mapLiveEpic({ epicIssue, statusMap: STATUS_MAP });
    expect(record.baselineDue).toBe("2026-02-28T23:59:59.000Z");
    expect(record.baselineSource).toBe("due-date");
  });

  it("drops links whose targets were not retrieved and marks missing baselines as none", () => {
    const epicIssue = rawIssue({
      key: "PROJ-102",
      summary: "No baseline",
      issuetype: "Epic",
      created: "2026-01-05T09:00:00.000Z",
      issuelinks: [outwardLink("PLAT-999")],
    });
    const record = mapLiveEpic({ epicIssue, targetIssues: new Map(), statusMap: STATUS_MAP });
    expect(record.links).toEqual([]);
    expect(record.baselineDue).toBeUndefined();
    expect(record.baselineSource).toBe("none");
  });

  it("ignores the Forge API gateway self address and uses the site base for browse links", () => {
    const epicIssue = rawIssue({
      key: "PROJ-100",
      summary: "Gateway epic",
      issuetype: "Epic",
      created: "2026-01-05T09:00:00.000Z",
      issuelinks: [outwardLink("PLAT-700")],
    });
    epicIssue.self = "https://api.atlassian.com/ex/jira/11111111-2222-3333-4444-555555555555/rest/api/3/issue/10001";
    const target = rawIssue({
      id: "20001",
      key: "PLAT-700",
      summary: "Platform work",
      created: "2026-01-10T08:00:00.000Z",
      resolutiondate: "2026-03-20T08:00:00.000Z",
      projectKey: "PLAT",
      components: ["Platform"],
    });
    const record = mapLiveEpic({
      epicIssue,
      targetIssues: new Map([["PLAT-700", target]]),
      statusMap: STATUS_MAP,
      siteBase: "https://example.atlassian.net/",
    });
    expect(record.sourceUrl).toBe("https://example.atlassian.net/browse/PROJ-100");
    expect(record.links[0].url).toBe("https://example.atlassian.net/browse/PLAT-700");
  });
});

describe("link and page helpers", () => {
  it("deduplicates links across issues and skips own keys", () => {
    const epicIssue = rawIssue({
      key: "PROJ-100",
      created: "2026-01-05T09:00:00.000Z",
      issuelinks: [
        outwardLink("PROJ-101"),
        outwardLink("PLAT-700", { outward: "is blocked by", inward: "blocks" }),
      ],
    });
    const child = rawIssue({
      key: "PROJ-101",
      created: "2026-01-06T00:00:00.000Z",
      issuelinks: [outwardLink("PLAT-700", { outward: "is blocked by", inward: "blocks" })],
    });
    const links = collectRawLinks([epicIssue, child], new Set(["PROJ-100", "PROJ-101"]));
    expect(links).toHaveLength(1);
    expect(links[0]).toMatchObject({ key: "PLAT-700", type: "is blocked by" });
  });

  it("extracts unique Confluence page ids from remote link URLs", () => {
    expect(
      parseConfluencePageIds([
        { object: { url: "https://x.atlassian.net/wiki/spaces/ENG/pages/111/Title" } },
        { url: "https://x.atlassian.net/wiki/pages/viewpage.action?pageId=222" },
        { url: "https://x.atlassian.net/wiki/pageId/333" },
        { object: { url: "https://x.atlassian.net/wiki/spaces/ENG/pages/111/Title" } },
        { object: { url: "https://example.com/no-page-id" } },
        {},
      ]),
    ).toEqual(["111", "222", "333"]);
  });
});

describe("fetchLiveEpic", () => {
  it("tolerates failing optional Jira endpoints and still returns the epic record", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const alex = jiraUser("Alex Owner", "acct-alex");
    const epicIssue = rawIssue({
      id: "10001",
      key: "PROJ-100",
      summary: "Payments revamp",
      issuetype: "Epic",
      created: "2026-01-05T09:00:00.000Z",
      assignee: alex,
      duedate: "2026-03-31",
      components: ["Payments"],
      issuelinks: [outwardLink("PLAT-700")],
    });
    const child = rawIssue({
      id: "10002",
      key: "PROJ-101",
      summary: "Child",
      created: "2026-01-06T10:00:00.000Z",
      assignee: alex,
    });
    const jira = createFakeJira({
      epicIssue,
      childIssues: [child],
      targetIssues: [
        rawIssue({ id: "20001", key: "PLAT-700", created: "2026-01-10T00:00:00.000Z", projectKey: "PLAT" }),
      ],
    });
    jira.getStatusMap = async () => {
      throw new Error("status map unavailable");
    };
    jira.getIssueChangelog = async () => {
      throw new Error("changelog unavailable");
    };
    jira.getIssuesByKeys = async () => {
      throw new Error("search unavailable");
    };
    jira.getRemoteLinks = async () => {
      throw new Error("remote links unavailable");
    };

    const record = await fetchLiveEpic(jira, "PROJ-100");
    expect(record.id).toBe("PROJ-100");
    expect(record.owner).toBe("Alex Owner");
    expect(record.children).toHaveLength(1);
    expect(record.children[0].assigneeHistory).toEqual([]);
    expect(record.children[0].reopenedCount).toBeUndefined();
    expect(record.links).toEqual([]);
    expect(record.linkedPageIds).toEqual([]);
    expect(record.baselineDue).toBe("2026-03-31T23:59:59.000Z");
    warn.mockRestore();
  });

  it("asks Jira for the site base URL when the issue self address is the API gateway", async () => {
    const epicIssue = rawIssue({
      id: "10001",
      key: "PROJ-100",
      summary: "Gateway epic",
      issuetype: "Epic",
      created: "2026-01-05T09:00:00.000Z",
    });
    epicIssue.self = "https://api.atlassian.com/ex/jira/11111111-2222-3333-4444-555555555555/rest/api/3/issue/10001";
    const jira = createFakeJira({ epicIssue });
    jira.getSiteBase = async () => "https://site.example.atlassian.net";
    const record = await fetchLiveEpic(jira, "PROJ-100");
    expect(record.sourceUrl).toBe("https://site.example.atlassian.net/browse/PROJ-100");
  });
});
