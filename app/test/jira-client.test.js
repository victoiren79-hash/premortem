import { describe, it, expect } from "vitest";
import { createJiraClient, fallbackStatusCategory } from "../src/services/jira.js";

describe("createJiraClient input validation", () => {
  it("rejects invalid issue and project keys before making any Forge API call", async () => {
    const jira = createJiraClient();
    await expect(jira.getIssue("bad key")).rejects.toThrow(/Invalid issue key/);
    await expect(jira.getIssueChangelog("NOPE")).rejects.toThrow(/Invalid issue key/);
    await expect(jira.getIssueBasic("123")).rejects.toThrow(/Invalid issue key/);
    await expect(jira.getRemoteLinks("bad key")).rejects.toThrow(/Invalid issue key/);
    await expect(jira.getChildren("bad key")).rejects.toThrow(/Invalid issue key/);
    await expect(jira.getStatusMap("bad key!")).rejects.toThrow(/Invalid project key/);
    await expect(jira.getIssueTypes("bad key!")).rejects.toThrow(/Invalid project key/);
    await expect(jira.searchClosedEpics("bad key!")).rejects.toThrow(/Invalid project key/);
  });
});

describe("fallbackStatusCategory", () => {
  it("maps common done/new status names and defaults to indeterminate", () => {
    expect(fallbackStatusCategory("Done")).toBe("done");
    expect(fallbackStatusCategory("Resolved")).toBe("done");
    expect(fallbackStatusCategory("Open")).toBe("new");
    expect(fallbackStatusCategory("To Do")).toBe("new");
    expect(fallbackStatusCategory("In Progress")).toBe("indeterminate");
  });
});
