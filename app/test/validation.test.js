import { describe, it, expect } from "vitest";
import {
  assertIssueKey,
  assertProjectKey,
  resolveInvocationIdentifiers,
} from "../src/services/validation.js";

describe("resolveInvocationIdentifiers", () => {
  it("reads the nested context from a Jira-context Rovo action payload", () => {
    const payload = {
      epic: "PROJ-123",
      context: {
        cloudId: "cloud-123",
        moduleKey: "premortem-review",
        accountId: "acct-nested",
        jira: { issueKey: "PROJ-123" },
      },
    };
    expect(resolveInvocationIdentifiers(payload, {})).toEqual({
      cloudId: "cloud-123",
      accountId: "acct-nested",
    });
  });

  it("falls back to the Forge function context (principal and installation contexts)", () => {
    const payload = { component: "Payments" };
    const context = {
      principal: { accountId: "acct-principal" },
      installation: {
        contexts: [{ resourceOwner: "jira", cloudId: "cloud-installed" }],
      },
    };
    expect(resolveInvocationIdentifiers(payload, context)).toEqual({
      cloudId: "cloud-installed",
      accountId: "acct-principal",
    });
  });

  it("prefers the platform principal over a nested accountId and tolerates empty input", () => {
    expect(
      resolveInvocationIdentifiers(
        { context: { cloudId: "cloud-1", accountId: "acct-untrusted" } },
        { principal: { accountId: "acct-principal" } },
      ),
    ).toEqual({ cloudId: "cloud-1", accountId: "acct-principal" });
    expect(resolveInvocationIdentifiers(undefined, undefined)).toEqual({
      cloudId: null,
      accountId: null,
    });
  });
});

describe("key validation", () => {
  it("accepts Jira issue and project keys and rejects invalid values", () => {
    expect(assertIssueKey(" PROJ-123 ")).toBe("PROJ-123");
    expect(assertProjectKey("PROJ")).toBe("PROJ");
    expect(() => assertIssueKey("not-a-key")).toThrow(/Invalid issue key/);
    expect(() => assertProjectKey("PROJ-X")).toThrow(/Invalid project key/);
  });
});
