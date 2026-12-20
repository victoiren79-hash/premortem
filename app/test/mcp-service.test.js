import { describe, it, expect } from "vitest";
import {
  buildLiveEpicFixture,
  buildPrecedentHistory,
  createFakeConfluence,
  createFakeJira,
  createMemoryStore,
  makeCtx,
} from "./fakes.js";
import { getRiskPatterns, premortemReview } from "../src/services/mcpService.js";
import {
  confirmReview,
  startChallenge,
  submitAnswer,
} from "../src/services/challengeService.js";
import { replaceHistorySource } from "../src/services/storage.js";

const KEY = "PROJ-100";

async function setup() {
  const fixture = buildLiveEpicFixture();
  const jira = createFakeJira(fixture);
  const confluence = createFakeConfluence();
  const store = createMemoryStore();
  await replaceHistorySource(store, "jira-live", buildPrecedentHistory());
  const ctx = makeCtx({ store, jira, confluence, now: "2026-02-15T12:00:00.000Z" });
  return { fixture, jira, confluence, store, ctx };
}

function allowedKeys(fixture, history) {
  const allowed = new Set();
  for (const record of history) {
    allowed.add(record.id);
    for (const c of record.children) allowed.add(c.key);
    for (const l of record.links) allowed.add(l.key);
  }
  allowed.add(fixture.epicIssue.key);
  for (const c of fixture.childIssues) allowed.add(c.key);
  for (const t of fixture.targetIssues) allowed.add(t.key);
  return allowed;
}

describe("mcpService.getRiskPatterns", () => {
  it("aggregates real failure rates with citations and labels the history source", async () => {
    const { fixture, ctx } = await setup();
    const allowed = allowedKeys(fixture, buildPrecedentHistory());
    const res = await getRiskPatterns(ctx, { component: "Payments", limit: 2 });
    expect(res.mode).toBe("precedent");
    expect(res.component).toBe("Payments");
    expect(res.n_precedent).toBe(6);
    expect(res.n_closed_history).toBe(6);
    expect(res.data_source).toMatch(/history/i);
    expect(res.summary).toMatch(/Dependencies/);
    expect(res.summary).toContain("67% (4/6, 0 unknown)");

    const dep = res.patterns.find((p) => p.type === "dependencies");
    expect(dep.hits).toBe(4);
    expect(dep.misses).toBe(2);
    expect(dep.unknowns).toBe(0);
    expect(dep.n_evaluable).toBe(6);
    expect(dep.rate).toBeCloseTo(4 / 6, 5);
    expect(dep.tier).toBeTruthy();
    expect(dep.citations.length).toBeGreaterThan(0);
    expect(dep.citations.length).toBeLessThanOrEqual(2);
    for (const citation of dep.citations) {
      expect(allowed.has(citation.key)).toBe(true);
      expect(citation.signal).toBeTruthy();
    }
    // Unknowns are never hits.
    for (const pattern of res.patterns) {
      expect(pattern.hits + pattern.misses + pattern.unknowns).toBe(6);
    }
  });

  it("returns insufficient_precedent honestly for an unseen component", async () => {
    const { ctx } = await setup();
    const res = await getRiskPatterns(ctx, { component: "NoSuchComponent" });
    expect(res.mode).toBe("insufficient_precedent");
    expect(res.n_precedent).toBe(0);
    expect(res.patterns).toEqual([]);
    expect(res.summary).toMatch(/Insufficient precedent/);
    expect(res.note).toMatch(/Run structural checks/);
  });

  it("requires a component", async () => {
    const { ctx } = await setup();
    await expect(getRiskPatterns(ctx, {})).rejects.toThrow(/component is required/);
  });
});

describe("mcpService.premortemReview", () => {
  it("returns an evidence-only preview for an epic that has not been challenged, without creating anything", async () => {
    const { fixture, jira, confluence, ctx } = await setup();
    const allowed = allowedKeys(fixture, buildPrecedentHistory());
    const res = await premortemReview(ctx, { epic: KEY });

    expect(res.epic).toBe(KEY);
    expect(res.mode).toBe("precedent");
    expect(res.provenance).toMatch(/Evidence preview/);
    expect(res.briefUrl).toBeNull();
    expect(res.history).toMatchObject({ n_shortlist: 6, min_precedent: 5 });
    expect(res.thresholds.flag_threshold).toBe(0.4);
    expect(res.connectedContext).toBeNull();

    for (const dim of ["dependencies", "scope", "ownership", "rollback", "testing"]) {
      expect(res.readiness[dim]).toBe("0/1");
    }
    expect(res.dimensions).toHaveLength(5);
    expect(res.openItems).toHaveLength(5);

    const dep = res.topRisks.find((r) => r.type === "dependencies");
    expect(dep.basis).toBe("precedent");
    expect(dep.n_evaluable).toBe(6);
    expect(dep.n_unknown).toBe(0);
    expect(dep.citations.length).toBeGreaterThan(0);
    for (const risk of res.topRisks) {
      for (const citation of risk.citations) {
        expect(allowed.has(citation.key)).toBe(true);
      }
    }
    expect(res.summary).toContain(KEY);
    expect(res.summary).toMatch(/precedent-based risk/);

    expect(jira.state.createIssueCalls).toHaveLength(0);
    expect(confluence.pages).toHaveLength(0);
  });

  it("attaches read-only Teamwork Graph context to an evidence preview when available", async () => {
    const fixture = buildLiveEpicFixture();
    const jira = createFakeJira(fixture);
    const confluence = createFakeConfluence();
    const store = createMemoryStore();
    await replaceHistorySource(store, "jira-live", buildPrecedentHistory());
    const graph = {
      async getIssue(externalId) {
        expect(externalId).toBe("10001");
        return {
          key: "PROJ-100",
          summary: "Payments revamp",
          status: { name: "In Progress" },
          issueType: { name: "Epic" },
          assignee: { name: "Graph Owner" },
        };
      },
    };
    const ctx = makeCtx({ store, jira, confluence, graph, now: "2026-02-15T12:00:00.000Z" });
    const res = await premortemReview(ctx, { epic: KEY });
    expect(res.connectedContext).toMatchObject({
      key: "PROJ-100",
      status: "In Progress",
      issueType: "Epic",
      assignee: "Graph Owner",
    });
    expect(res.provenance).toMatch(/Evidence preview/);
  });

  it("uses the stored challenge session, verdicts and brief link once a challenge exists", async () => {
    const { ctx } = await setup();
    let res = await startChallenge(ctx, { epicKey: KEY });
    const answer = "Alex Owner owns this; it will be done by 2026-03-27 and tracked as PROJ-103.";
    let guard = 0;
    while (res.session.status === "in_challenge") {
      guard += 1;
      expect(guard).toBeLessThanOrEqual(5);
      const dimension = res.session.question.dimension;
      res = await submitAnswer(ctx, { epicKey: KEY, dimension, answer });
      expect(res.session.verdicts[dimension].verdict).toBe("accepted");
    }
    expect(res.session.status).toBe("briefed");
    res = await confirmReview(ctx, { epicKey: KEY, spaceId: "space-1" });
    expect(res.session.confirm.completed).toBe(true);

    const review = await premortemReview(ctx, { epic: KEY });
    expect(review.provenance).toMatch(/Live challenge/);
    expect(review.briefUrl).toBe(res.session.confirm.pageUrl);
    expect(review.openItems).toHaveLength(0);
    for (const dim of ["dependencies", "scope", "ownership", "rollback", "testing"]) {
      expect(review.readiness[dim]).toBe("1/1");
    }
    expect(review.dimensions.every((d) => d.verdict === "accepted" && d.score === "1/1")).toBe(true);
    expect(review.mode).toBe("precedent");
    expect(review.topRisks.some((r) => r.type === "dependencies" && r.basis === "precedent")).toBe(true);
  });

  it("rejects invalid epic keys", async () => {
    const { ctx } = await setup();
    await expect(premortemReview(ctx, { epic: "not a key" })).rejects.toThrow(/Invalid issue key/);
  });
});

describe("challengeService Teamwork Graph enrichment", () => {
  it("attaches verified Teamwork Graph context when available and works without it", async () => {
    const { jira, confluence, store } = await setup();
    const graph = {
      async getIssue(externalId) {
        expect(externalId).toBe("10001");
        return {
          key: "PROJ-100",
          summary: "Payments revamp",
          webUrl: "https://example.atlassian.net/browse/PROJ-100",
          status: { name: "In Progress" },
          issueType: { name: "Epic" },
          assignee: { name: "Alex Owner" },
        };
      },
    };
    const ctx = makeCtx({ store, jira, confluence, graph, now: "2026-02-15T12:00:00.000Z" });
    const res = await startChallenge(ctx, { epicKey: KEY });
    expect(res.session.graphContext).toMatchObject({
      key: "PROJ-100",
      status: "In Progress",
      issueType: "Epic",
      assignee: "Alex Owner",
    });
  });
});
