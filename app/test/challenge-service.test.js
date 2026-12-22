import { describe, it, expect } from "vitest";
import {
  buildPrecedentHistory,
  buildLiveEpicFixture,
  closeLiveEpicFixture,
  createFakeConfluence,
  createFakeJira,
  createMemoryStore,
  makeCtx,
} from "./fakes.js";
import {
  startChallenge,
  getEpicState,
  submitAnswer,
  skipQuestion,
  nextQuestion,
  saveRiskReview,
  confirmReview,
} from "../src/services/challengeService.js";
import { calibrateLivePredictions } from "../src/services/dataService.js";
import {
  getMeta,
  getPredictionGroup,
  getSession,
  replaceHistorySource,
  saveMeta,
} from "../src/services/storage.js";

const KEY = "PROJ-100";
const FIRST_ANSWER =
  "Alex Owner owns the Platform migration dependency; it lands by 2026-03-20 and is tracked in PLAT-700.";
const ROLLBACK_ANSWER =
  "Rae Reporter owns the rollback runbook and will validate it by 2026-03-25 under PROJ-103.";
const TESTING_ANSWER =
  "Alex Owner will gate release with PROJ-101 and PLAT-700 by 2026-03-28.";

async function setup(options = {}) {
  const fixture = buildLiveEpicFixture();
  const jira = createFakeJira(fixture);
  const confluence = createFakeConfluence();
  const store = createMemoryStore();
  await replaceHistorySource(store, "jira-live", buildPrecedentHistory());
  const ctx = makeCtx({ store, jira, confluence, llm: options.llm ?? null, now: options.now });
  if (options.llmEnabled) {
    await saveMeta(store, { ...(await getMeta(store)), llmEnabled: true });
  }
  return { fixture, jira, confluence, store, ctx };
}

/** Answer the first question with a strong answer, then vague / skipped / accepted / accepted. */
async function runInterview(ctx, { firstAnswer = FIRST_ANSWER } = {}) {
  let res = await startChallenge(ctx, { epicKey: KEY });
  expect(res.session.status).toBe("in_challenge");
  expect(res.session.question.dimension).toBe("dependencies");

  res = await submitAnswer(ctx, {
    epicKey: KEY,
    dimension: res.session.question.dimension,
    answer: firstAnswer,
  });
  expect(res.session.verdicts.dependencies.verdict).toBe("accepted");
  expect(res.session.progress.currentIndex).toBe(1);

  // Second question: blank submit must not advance, then a vague answer must be rejected, then continue flagged.
  const dimB = res.session.question.dimension;
  res = await submitAnswer(ctx, { epicKey: KEY, dimension: dimB, answer: "   " });
  expect(res.session.verdicts[dimB].verdict).toBe("unanswered");
  expect(res.session.progress.currentIndex).toBe(1);
  expect(res.session.question.dimension).toBe(dimB);

  res = await submitAnswer(ctx, {
    epicKey: KEY,
    dimension: dimB,
    answer: "We will figure it out later as a team.",
  });
  expect(res.session.verdicts[dimB].verdict).toBe("vague");
  expect(res.session.progress.currentIndex).toBe(1);

  res = await nextQuestion(ctx, { epicKey: KEY });
  expect(res.session.progress.currentIndex).toBe(2);

  // Third question: skip.
  const dimC = res.session.question.dimension;
  res = await skipQuestion(ctx, { epicKey: KEY });
  expect(res.session.verdicts[dimC].verdict).toBe("unanswered");
  expect(res.session.verdicts[dimC].skipped).toBe(true);
  expect(res.session.progress.currentIndex).toBe(3);

  // Fourth question: accepted answer.
  const dimD = res.session.question.dimension;
  res = await submitAnswer(ctx, { epicKey: KEY, dimension: dimD, answer: ROLLBACK_ANSWER });
  expect(res.session.verdicts[dimD].verdict).toBe("accepted");
  expect(res.session.progress.currentIndex).toBe(4);

  // Fifth question: accepted answer completes the interview.
  const dimE = res.session.question.dimension;
  res = await submitAnswer(ctx, { epicKey: KEY, dimension: dimE, answer: TESTING_ANSWER });
  expect(res.session.verdicts[dimE].verdict).toBe("accepted");
  expect(res.session.status).toBe("briefed");
  expect(res.session.question).toBeNull();
  expect(res.session.progress.accepted).toBe(3);
  return res;
}

describe("challengeService.startChallenge", () => {
  it("builds a precedent evidence pack from comparable closed epics without creating Jira or Confluence content", async () => {
    const { jira, confluence, store, ctx } = await setup();
    const res = await startChallenge(ctx, { epicKey: KEY });

    expect(res.session.status).toBe("in_challenge");
    expect(res.session.mode).toBe("precedent");
    expect(res.session.evidence.history.shortlistCount).toBe(6);
    expect(res.session.evidence.history.minPrecedent).toBe(5);
    expect(res.session.evidence.sourceLabel).toMatch(/site history/i);

    const dependency = res.session.risks.find((r) => r.type === "dependencies");
    expect(dependency.basis).toBe("precedent");
    expect(dependency.nHits).toBe(4);
    expect(dependency.nEvaluable).toBe(6);
    expect(dependency.rate).toBeCloseTo(4 / 6, 5);
    expect(dependency.nUnknown).toBe(0);
    expect(dependency.tier).toBeDefined();
    expect(dependency.citations.length).toBeGreaterThan(0);
    for (const citation of dependency.citations) {
      expect(citation.key).toMatch(/^[A-Z][A-Z0-9]{1,9}-\d+$/);
      expect(citation.signal).toBeTruthy();
    }
    expect(dependency.citations.some((c) => c.key.startsWith("PLAT-"))).toBe(true);

    const riskTypes = res.session.risks.map((r) => r.type).sort();
    expect(riskTypes).toEqual(["dependencies", "ownership", "testing"]);
    const ownership = res.session.risks.find((r) => r.type === "ownership");
    expect(ownership.basis).toBe("structural");
    expect(ownership.structuralFindings.some((f) => f.code === "unassigned_children")).toBe(true);
    const testing = res.session.risks.find((r) => r.type === "testing");
    expect(testing.basis).toBe("structural");
    expect(testing.structuralFindings.some((f) => f.code === "no_test_signal")).toBe(true);

    expect(res.session.question).toBeTruthy();
    expect(res.session.question.dimension).toBe("dependencies");
    expect(res.session.question.source).toBe("template");
    expect(res.session.question.citations.length).toBeGreaterThan(0);
    expect(res.session.question.text).toContain(KEY);

    // Predictions stored for calibration, none graded yet.
    const group = await getPredictionGroup(store, "live", KEY);
    expect(group.origin).toBe("live");
    expect(group.source).toBe("jira-live");
    expect(group.projectKey).toBe("PROJ");
    expect(group.predictions.map((p) => p.riskType).sort()).toEqual(riskTypes);
    expect(group.predictions.every((p) => !p.outcome)).toBe(true);
    expect(res.session.predictions).toHaveLength(3);
    expect(res.session.predictions.every((p) => p.outcome === null)).toBe(true);

    // Nothing created before confirmation.
    expect(jira.state.createIssueCalls).toHaveLength(0);
    expect(confluence.pages).toHaveLength(0);
  });

  it("resumes an existing session instead of overwriting it", async () => {
    const { ctx } = await setup();
    const first = await startChallenge(ctx, { epicKey: KEY });
    const second = await startChallenge(ctx, { epicKey: KEY });
    expect(second.session.createdAt).toBe(first.session.createdAt);
    expect(second.session.status).toBe("in_challenge");
  });

  it("rejects invalid issue keys", async () => {
    const { ctx } = await setup();
    await expect(startChallenge(ctx, { epicKey: "not a key" })).rejects.toThrow(/Invalid issue key/);
  });

  it("falls back to template questions when the LLM invents citations", async () => {
    let calls = 0;
    const hallucinating = async () => {
      calls += 1;
      return JSON.stringify({
        question: "Did FAKE-999 block a similar epic, and who owns it for PROJ-100?",
        citation_keys: ["FAKE-999"],
      });
    };
    const { ctx } = await setup({ llm: hallucinating, llmEnabled: true });
    const res = await startChallenge(ctx, { epicKey: KEY });
    expect(calls).toBe(2);
    expect(res.session.question.source).toBe("template");
    expect(res.session.question.text).not.toContain("FAKE-999");
    for (const citation of res.session.question.citations) {
      expect(citation.key).toMatch(/^[A-Z][A-Z0-9]{1,9}-\d+$/);
    }
  });

  it("accepts LLM questions only when their citations exist in the evidence pack", async () => {
    let receivedRealKey = null;
    const grounded = async (messages) => {
      const user = messages.find((m) => m.role === "user")?.content ?? "";
      const start = user.indexOf('"dimensionRisks":[');
      const slice = start >= 0 ? user.slice(start) : user;
      const match = slice.match(/"key":"([A-Z][A-Z0-9]{1,9}-\d+)"/);
      receivedRealKey = match?.[1] ?? null;
      return JSON.stringify({
        question:
          "A comparable closed epic hit this dependency failure. Which named owner is accountable for the Platform dependency, and by what date will it land?",
        citation_keys: receivedRealKey ? [receivedRealKey] : [],
      });
    };
    const { ctx } = await setup({ llm: grounded, llmEnabled: true });
    const res = await startChallenge(ctx, { epicKey: KEY });
    expect(receivedRealKey).toBeTruthy();
    expect(res.session.question.source).toBe("llm");
    expect(res.session.question.text).toContain("Platform dependency");
    expect(res.session.question.citations.length).toBeGreaterThan(0);
    expect(res.session.question.citations.some((c) => c.key === receivedRealKey)).toBe(true);
  });

  it("does not call Forge LLM when the opt-in toggle is off (default)", async () => {
    let calls = 0;
    const llm = async () => {
      calls += 1;
      return JSON.stringify({ question: "Should never be used?", citation_keys: [] });
    };
    const { ctx } = await setup({ llm });
    const res = await startChallenge(ctx, { epicKey: KEY });
    expect(calls).toBe(0);
    expect(res.settings.llmEnabled).toBe(false);
    expect(res.session.question.source).toBe("template");

    const dimension = res.session.question.dimension;
    const after = await submitAnswer(ctx, {
      epicKey: KEY,
      dimension,
      answer: FIRST_ANSWER,
    });
    expect(calls).toBe(0);
    expect(after.session.verdicts[dimension].verdict).toBe("accepted");
    expect(after.session.verdicts[dimension].llmUsed).toBe(false);
    expect(after.session.question.source).toBe("template");
  });
});

describe("Teamwork Graph context usage", () => {
  it("uses a verified graph assignee for Judge owner matching and includes connected context in the brief", async () => {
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
    let res = await startChallenge(ctx, { epicKey: KEY });
    expect(res.session.graphContext).toMatchObject({
      key: "PROJ-100",
      status: "In Progress",
      issueType: "Epic",
      assignee: "Graph Owner",
    });

    // "Graph Owner" is absent from Jira fields and from the Jira user directory; only the
    // verified Teamwork Graph context can confirm this owner. No date or mechanism is present.
    const firstDimension = res.session.question.dimension;
    res = await submitAnswer(ctx, {
      epicKey: KEY,
      dimension: firstDimension,
      answer: "Graph Owner is accountable for the Platform dependency.",
    });
    expect(res.session.verdicts[firstDimension].verdict).toBe("accepted");
    expect(res.session.verdicts[firstDimension].checks.owner_ok).toBe(true);
    expect(res.session.verdicts[firstDimension].evidence.owner).toBe("Graph Owner");

    let guard = 0;
    while (res.session.status === "in_challenge") {
      guard += 1;
      expect(guard).toBeLessThanOrEqual(5);
      const dimension = res.session.question.dimension;
      res = await submitAnswer(ctx, {
        epicKey: KEY,
        dimension,
        answer: "Alex Owner owns this; it lands by 2027-01-15 under PROJ-103.",
      });
      expect(res.session.verdicts[dimension].verdict).toBe("accepted");
    }
    res = await confirmReview(ctx, { epicKey: KEY, spaceId: "space-1" });
    expect(confluence.pages).toHaveLength(1);
    const html = confluence.pages[0].html;
    expect(html).toContain("<h2>Connected context (Teamwork Graph)</h2>");
    expect(html).toContain("Graph Owner");
    expect(html).toContain("In Progress");
    expect(html).toContain("Read-only context verified via Teamwork Graph for PROJ-100");
  });
});

describe("challengeService interview and review gate", () => {
  it("blocks confirmation while the interview is in progress and creates nothing", async () => {
    const { jira, confluence, ctx } = await setup();
    await startChallenge(ctx, { epicKey: KEY });
    await expect(confirmReview(ctx, { epicKey: KEY, spaceId: "space-1" })).rejects.toThrow(
      /Answer or skip all five questions/,
    );
    expect(confluence.pages).toHaveLength(0);
    expect(jira.state.createIssueCalls).toHaveLength(0);
  });

  it("grades answers strictly and advances only accepted or explicitly continued dimensions", async () => {
    const { ctx, jira, confluence } = await setup();
    const res = await runInterview(ctx);
    expect(res.session.status).toBe("briefed");
    expect(res.session.verdicts.dependencies.checks.owner_ok).toBe(true);
    expect(res.session.verdicts.dependencies.checks.date_ok).toBe(true);
    expect(res.session.verdicts.dependencies.checks.mechanism_ok).toBe(true);
    expect(res.session.dimensions.filter((d) => d.state === "accepted")).toHaveLength(3);
    expect(res.session.dimensions.filter((d) => d.state === "flagged")).toHaveLength(1);
    expect(res.session.dimensions.filter((d) => d.state === "unanswered")).toHaveLength(1);
    expect(res.session.brief).toBeTruthy();
    expect(res.session.brief.readiness).toBeDefined();
    // Still nothing created by the interview itself.
    expect(jira.state.createIssueCalls).toHaveLength(0);
    expect(confluence.pages).toHaveLength(0);
  });

  it("requires a rejection reason, stores edits, creates brief and issues once, and is idempotent", async () => {
    const { ctx, jira, confluence, store } = await setup();
    const interviewed = await runInterview(ctx);
    const types = interviewed.session.risks.map((r) => r.type).sort();
    expect(types).toEqual(["dependencies", "ownership", "testing"]);

    await expect(
      saveRiskReview(ctx, { epicKey: KEY, type: "dependencies", decision: "dismissed" }),
    ).rejects.toThrow(/reason is required/i);

    let res = await saveRiskReview(ctx, {
      epicKey: KEY,
      type: "dependencies",
      decision: "dismissed",
      dismissalReason: "Platform migration already shipped and verified in staging.",
    });
    expect(res.session.review.dependencies.decision).toBe("dismissed");
    expect(res.session.review.dependencies.dismissalReason).toMatch(/Platform migration/);

    res = await saveRiskReview(ctx, {
      epicKey: KEY,
      type: "ownership",
      summary: "Owners for refunds UI are still unclear",
      description: "Line one about refunds.\nLine two about ownership.",
      assignee: { accountId: "acct-sam", displayName: "Sam Support" },
    });
    expect(res.session.review.ownership.summary).toBe("Owners for refunds UI are still unclear");
    expect(res.session.review.ownership.assignee).toEqual({ accountId: "acct-sam", displayName: "Sam Support" });

    // Nothing has been created yet.
    expect(jira.state.createIssueCalls).toHaveLength(0);
    expect(confluence.pages).toHaveLength(0);

    res = await confirmReview(ctx, { epicKey: KEY, spaceId: "space-1" });
    expect(res.session.status).toBe("tracking");
    expect(res.session.confirm.completed).toBe(true);
    expect(res.session.confirm.pageId).toBe("page-1");
    expect(res.session.confirm.pageUrl).toBe("https://example.atlassian.net/wiki/spaces/ENG/pages/page-1");

    // Brief page.
    expect(confluence.pages).toHaveLength(1);
    const page = confluence.pages[0];
    expect(page.spaceId).toBe("space-1");
    expect(page.title).toContain("Premortem readiness brief: PROJ-100");
    expect(page.html).toContain("<h1>Premortem readiness brief: PROJ-100</h1>");
    expect(page.html).toContain("<h2>Readiness</h2>");
    expect(page.html).toContain("<h2>Open items</h2>");
    expect(page.html).toContain("<h2>Dismissed risks</h2>");
    expect(page.html).toContain("Platform migration already shipped and verified in staging.");
    expect(page.html).toContain("Owners for refunds UI are still unclear");
    expect(page.html).toContain("Line one about refunds.");
    expect(page.html).toContain("Sam Support");
    expect(page.html).toContain("Precedent");
    expect(page.html).toContain("PLAT-");
    expect(page.html).toContain("<h2>Comparable closed epics</h2>");

    // Jira risk issues: only approved risks (ownership, testing). Dependencies was dismissed.
    expect(jira.state.createIssueCalls).toHaveLength(2);
    const [ownershipCall, testingCall] = jira.state.createIssueCalls;
    expect(ownershipCall.project).toEqual({ key: "PROJ" });
    expect(ownershipCall.issuetype).toEqual({ name: "Task" });
    expect(ownershipCall.parent).toEqual({ key: KEY });
    expect(ownershipCall.summary).toBe("Owners for refunds UI are still unclear");
    expect(ownershipCall.labels).toEqual(["premortem", "premortem-risk", "premortem-ownership"]);
    expect(ownershipCall.assignee).toEqual({ accountId: "acct-sam" });
    const ownershipAdf = JSON.stringify(ownershipCall.description);
    expect(ownershipAdf).toContain("Line one about refunds.");
    expect(ownershipAdf).toContain("Line two about ownership.");
    expect(ownershipAdf).toContain("Basis: Structural, no precedent");
    expect(ownershipAdf).toContain("Unknown is never counted as a hit");
    expect(testingCall.labels).toEqual(["premortem", "premortem-risk", "premortem-testing"]);
    expect(testingCall.summary).toBe("No test child or test label");
    expect(testingCall.assignee).toBeUndefined();
    expect(JSON.stringify(testingCall.description)).toContain("No test child or test label");

    expect(res.session.confirm.createdIssues.map((i) => i.type).sort()).toEqual(["ownership", "testing"]);
    for (const issue of res.session.confirm.createdIssues) {
      expect(issue.key).toMatch(/^PROJ-\d+$/);
      expect(issue.url).toBe(`https://example.atlassian.net/browse/${issue.key}`);
    }
    expect(jira.state.linkIssueCalls).toHaveLength(2);
    expect(jira.state.linkIssueCalls).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ targetKey: KEY }),
      ]),
    );
    for (const link of jira.state.linkIssueCalls) {
      expect(link.targetKey).toBe(KEY);
      expect(res.session.confirm.createdIssues.some((issue) => issue.key === link.issueKey)).toBe(true);
    }

    // Idempotent retry creates nothing new.
    const again = await confirmReview(ctx, { epicKey: KEY, spaceId: "space-1" });
    expect(again.session.confirm.createdIssues).toHaveLength(2);
    expect(jira.state.createIssueCalls).toHaveLength(2);
    expect(confluence.pages).toHaveLength(1);

    // Final state remains readable and reviews are locked.
    await expect(
      saveRiskReview(ctx, { epicKey: KEY, type: "testing", decision: "dismissed", dismissalReason: "Late" }),
    ).rejects.toThrow(/already confirmed/i);
    const state = await getEpicState(ctx, { epicKey: KEY });
    expect(state.session.confirm.createdIssues).toHaveLength(2);

    const stored = await getSession(store, KEY);
    expect(stored.confirm.completed).toBe(true);
  });

  it("falls back to another issue type when Task is rejected by the project", async () => {
    const { ctx, jira } = await setup();
    await runInterview(ctx);
    jira.state.failIssueTypeNames = ["Task"];
    const res = await confirmReview(ctx, { epicKey: KEY, spaceId: "space-1" });
    expect(res.session.confirm.createdIssues).toHaveLength(3);
    const attempts = jira.state.createIssueCalls.map((c) => c.issuetype.name);
    expect(attempts).toEqual(["Task", "Story", "Task", "Story", "Task", "Story"]);
    expect(res.session.confirm.createdIssues.every((i) => /^PROJ-\d+$/.test(i.key))).toBe(true);
  });

  it("creates the risk issue without a parent when the project rejects the parent field and still links it to the epic", async () => {
    const { ctx, jira } = await setup();
    await runInterview(ctx);
    jira.state.failParentField = true;
    const res = await confirmReview(ctx, { epicKey: KEY, spaceId: "space-1" });
    expect(res.session.confirm.createdIssues).toHaveLength(3);
    const createdWithoutParent = jira.state.createIssueCalls.filter((c) => !c.parent);
    expect(createdWithoutParent).toHaveLength(3);
    expect(jira.state.linkIssueCalls).toHaveLength(3);
    expect(jira.state.linkIssueCalls.every((l) => l.targetKey === KEY)).toBe(true);
  });

  it("explains a past date and an owner who is not on the site", async () => {
    const { ctx } = await setup();
    let res = await startChallenge(ctx, { epicKey: KEY });
    const dim = res.session.question.dimension;
    res = await submitAnswer(ctx, {
      epicKey: KEY,
      dimension: dim,
      answer: "We will finish this by 2026-01-15.",
    });
    expect(res.session.verdicts[dim].verdict).toBe("vague");
    expect(res.session.verdicts[dim].reason).toMatch(/2026-01-15 is in the past/i);

    res = await submitAnswer(ctx, {
      epicKey: KEY,
      dimension: dim,
      answer: "Owner: Kwame Osei will handle it.",
    });
    expect(res.session.verdicts[dim].verdict).toBe("vague");
    expect(res.session.verdicts[dim].reason).toMatch(/Kwame Osei.*not found on this Jira site/i);
  });

  it("rejects reviews before the interview is finished", async () => {
    const { ctx } = await setup();
    await startChallenge(ctx, { epicKey: KEY });
    await expect(
      saveRiskReview(ctx, { epicKey: KEY, type: "ownership", summary: "Nope" }),
    ).rejects.toThrow(/Finish the challenge/);
  });
});

describe("calibration", () => {
  it("keeps predictions pending while the epic is open and grades hit/miss when it closes", async () => {
    const { ctx, jira, store } = await setup();
    await runInterview(ctx);
    let res = await confirmReview(ctx, { epicKey: KEY, spaceId: "space-1" });
    expect(res.session.status).toBe("tracking");

    // Open epic: nothing is graded, predictions stay pending.
    ctx.setNow("2026-02-16T09:00:00.000Z");
    const openRun = await calibrateLivePredictions(ctx, { epicKey: KEY });
    expect(openRun.checked).toBe(1);
    expect(openRun.graded).toBe(0);
    expect(openRun.pending).toBe(3);
    expect(openRun.errors).toBe(0);
    let group = await getPredictionGroup(store, "live", KEY);
    expect(group.predictions.every((p) => !p.outcome)).toBe(true);
    expect(group.predictions.every((p) => /not resolved/i.test(p.pendingReason))).toBe(true);
    expect((await getSession(store, KEY)).status).toBe("tracking");

    // Close the epic late, with an open cross-component blocker and a post-release bug.
    closeLiveEpicFixture(jira.state);
    ctx.setNow("2026-04-25T12:00:00.000Z");
    const closedRun = await calibrateLivePredictions(ctx, { epicKey: KEY });
    expect(closedRun.graded).toBe(3);
    expect(closedRun.pending).toBe(0);
    expect(closedRun.errors).toBe(0);

    group = await getPredictionGroup(store, "live", KEY);
    const byType = Object.fromEntries(group.predictions.map((p) => [p.riskType, p]));
    expect(byType.dependencies.outcome).toBe("hit");
    expect(byType.dependencies.outcomeReason).toMatch(/slipped \d+ day/);
    expect(byType.dependencies.outcomeReason).toMatch(/cross-component/);
    expect(byType.ownership.outcome).toBe("hit");
    expect(byType.ownership.outcomeReason).toMatch(/33%/);
    expect(byType.ownership.outcomeReason).toMatch(/unassigned too long/);
    expect(byType.testing.outcome).toBe("miss");
    expect(byType.testing.outcomeReason).toMatch(/0 reopened children and 0 post-release bug/);

    const session = await getSession(store, KEY);
    expect(session.status).toBe("graded");
    const state = await getEpicState(ctx, { epicKey: KEY });
    expect(state.session.status).toBe("graded");
    expect(state.session.predictions.find((p) => p.riskType === "dependencies").outcome).toBe("hit");
    expect(state.session.predictions.every((p) => p.gradedAt)).toBe(true);

    // Re-running calibration does not alter already graded predictions.
    const before = JSON.stringify(group.predictions);
    const again = await calibrateLivePredictions(ctx, { epicKey: KEY });
    expect(again.graded).toBe(0);
    expect(again.pending).toBe(0);
    expect(JSON.stringify((await getPredictionGroup(store, "live", KEY)).predictions)).toBe(before);
  });

  it("reports a fetch error without losing stored predictions", async () => {
    const { ctx, jira, store } = await setup();
    await runInterview(ctx);
    await confirmReview(ctx, { epicKey: KEY, spaceId: "space-1" });
    const original = jira.getIssue;
    jira.getIssue = async () => {
      throw new Error("Jira is temporarily unavailable");
    };
    const run = await calibrateLivePredictions(ctx, { epicKey: KEY, now: "2026-04-25T12:00:00.000Z" });
    expect(run.errors).toBe(1);
    expect(run.graded).toBe(0);
    const group = await getPredictionGroup(store, "live", KEY);
    expect(group.predictions).toHaveLength(3);
    expect(group.predictions.every((p) => !p.outcome)).toBe(true);
    expect(group.predictions.some((p) => /temporarily unavailable/.test(p.pendingReason))).toBe(true);
    jira.getIssue = original;
  });
});
