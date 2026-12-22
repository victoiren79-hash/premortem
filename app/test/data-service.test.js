import { describe, it, expect } from "vitest";
import {
  buildLiveEpicFixture,
  buildPrecedentHistory,
  closeLiveEpicFixture,
  createFakeConfluence,
  createFakeJira,
  createMemoryStore,
  jiraUser,
  makeCtx,
  rawIssue,
} from "./fakes.js";
import {
  backfillProjectHistory,
  calibrateLivePredictions,
  getTrackRecord,
  importPublicHistory,
  listSpaces,
  searchUsers,
  selectCalibrationEntries,
  setLlmEnabled,
} from "../src/services/dataService.js";
import { startChallenge, skipQuestion, confirmReview } from "../src/services/challengeService.js";
import { replaceHistorySource } from "../src/services/storage.js";

const KEY = "PROJ-100";

describe("backfillProjectHistory", () => {
  it("imports resolved site epics, skips open ones, does not re-import the same epics, and records meta", async () => {
    const alex = jiraUser("Alex Owner", "acct-alex");
    const rae = jiraUser("Rae Reporter", "acct-rae");
    const closedEpic = rawIssue({
      id: "500",
      key: "PROJ-50",
      summary: "Historical payments epic",
      issuetype: "Epic",
      created: "2025-06-01T09:00:00.000Z",
      resolutiondate: "2025-08-01T10:00:00.000Z",
      status: "Done",
      assignee: alex,
      reporter: rae,
      components: ["Payments"],
      labels: ["payments"],
      duedate: "2025-07-15",
      description: "Old payments epic.",
    });
    const child = rawIssue({
      id: "501",
      key: "PROJ-51",
      summary: "Payments child",
      created: "2025-06-02T10:00:00.000Z",
      resolutiondate: "2025-07-30T10:00:00.000Z",
      status: "Done",
      assignee: alex,
      reporter: rae,
      components: ["Payments"],
    });
    const openEpic = rawIssue({
      id: "600",
      key: "PROJ-60",
      summary: "Still open epic",
      issuetype: "Epic",
      created: "2025-07-01T09:00:00.000Z",
      status: "In Progress",
      components: ["Payments"],
    });

    const jira = createFakeJira({
      epicIssue: null,
      otherIssues: [closedEpic, openEpic],
      childrenByEpic: { "PROJ-50": [child] },
      closedEpicKeys: ["PROJ-50", "PROJ-60"],
      users: [alex, rae],
    });
    const confluence = createFakeConfluence();
    const store = createMemoryStore();
    const ctx = makeCtx({ store, jira, confluence, now: "2026-02-15T12:00:00.000Z" });

    const res = await backfillProjectHistory(ctx, { projectKey: "PROJ" });
    expect(res.projectKey).toBe("PROJ");
    expect(res.scanned).toBe(2);
    expect(res.imported).toBe(1);
    expect(res.skippedOpen).toBe(1);
    expect(res.errors).toBe(0);
    expect(res.hasMore).toBe(false);
    expect(res.history.total).toBe(1);
    expect(res.history.bySource["jira-live"]).toBe(1);

    const again = await backfillProjectHistory(ctx, { projectKey: "PROJ" });
    expect(again.imported).toBe(0);
    expect(again.alreadyImported).toBe(1);
    expect(again.skippedOpen).toBe(1);
    expect(again.history.total).toBe(1);

    const record = await getTrackRecord(ctx, { projectKey: "PROJ" });
    expect(record.history.total).toBe(1);
    expect(record.history.bySource["jira-live"]).toBe(1);
    expect(record.meta.lastBackfillAt).toBe("2026-02-15T12:00:00.000Z");
    expect(record.meta.backfillProjects).toEqual(["PROJ"]);

    await expect(backfillProjectHistory(ctx, { projectKey: "bad key!" })).rejects.toThrow(
      /Invalid project key/,
    );
  });

  it("fetches the next batch of unseen closed epics on later runs instead of repeating the first five", async () => {
    const epics = Array.from({ length: 7 }, (_, index) =>
      rawIssue({
        id: String(700 + index),
        key: `PROJ-${70 + index}`,
        summary: `Closed epic ${index + 1}`,
        issuetype: "Epic",
        created: `2025-0${index + 1}-01T09:00:00.000Z`,
        resolutiondate: `2025-0${index + 1}-20T10:00:00.000Z`,
        status: "Done",
        components: ["Payments"],
        labels: ["payments"],
        duedate: `2025-0${index + 1}-15`,
      }),
    );
    const jira = createFakeJira({
      epicIssue: null,
      otherIssues: epics,
      closedEpicKeys: epics.map((epic) => epic.key),
    });
    const ctx = makeCtx({
      store: createMemoryStore(),
      jira,
      confluence: createFakeConfluence(),
      now: "2026-02-15T12:00:00.000Z",
    });

    const first = await backfillProjectHistory(ctx, { projectKey: "PROJ" });
    expect(first.scanned).toBe(7);
    expect(first.alreadyImported).toBe(0);
    expect(first.imported).toBe(5);
    expect(first.hasMore).toBe(true);
    expect(first.history.total).toBe(5);

    const second = await backfillProjectHistory(ctx, { projectKey: "PROJ" });
    expect(second.alreadyImported).toBe(5);
    expect(second.imported).toBe(2);
    expect(second.hasMore).toBe(false);
    expect(second.history.total).toBe(7);

    const third = await backfillProjectHistory(ctx, { projectKey: "PROJ" });
    expect(third.alreadyImported).toBe(7);
    expect(third.imported).toBe(0);
    expect(third.hasMore).toBe(false);
    expect(third.history.total).toBe(7);
  });
});

describe("selectCalibrationEntries", () => {
  it("prioritizes never-checked and least-recently-checked live groups within the batch limit", () => {
    const entries = [
      { key: "a", epicKey: "P-3", origin: "live", lastCheckedAt: "2026-02-15T10:00:00.000Z" },
      { key: "b", epicKey: "P-1", origin: "live", lastCheckedAt: "2026-02-15T08:00:00.000Z" },
      { key: "c", epicKey: "P-2", origin: "live" },
      { key: "d", epicKey: "B-1", origin: "backtest", lastCheckedAt: "2020-01-01T00:00:00.000Z" },
      { key: "e", epicKey: "P-9", origin: "live", lastCheckedAt: "2026-02-14T08:00:00.000Z" },
    ];
    expect(selectCalibrationEntries(entries, { limit: 2 }).map((e) => e.epicKey)).toEqual([
      "P-2",
      "P-9",
    ]);
    expect(selectCalibrationEntries(entries, { limit: 10 }).map((e) => e.epicKey)).toEqual([
      "P-2",
      "P-9",
      "P-1",
      "P-3",
    ]);
    expect(selectCalibrationEntries(entries, { limit: 2, epicKey: "P-1" }).map((e) => e.epicKey)).toEqual([
      "P-1",
    ]);
    expect(selectCalibrationEntries(entries, { limit: 2, epicKey: "MISSING-1" })).toEqual([]);
  });
});

describe("setLlmEnabled", () => {
  it("defaults Forge LLM off, persists opt-in, and reflects it in the track record meta", async () => {
    const ctx = makeCtx({
      store: createMemoryStore(),
      jira: createFakeJira(),
      confluence: createFakeConfluence(),
      now: "2026-02-15T12:00:00.000Z",
    });
    let record = await getTrackRecord(ctx, {});
    expect(record.meta.llmEnabled).toBe(false);

    expect(await setLlmEnabled(ctx, { enabled: true })).toEqual({ llmEnabled: true });
    record = await getTrackRecord(ctx, {});
    expect(record.meta.llmEnabled).toBe(true);

    expect(await setLlmEnabled(ctx, { enabled: false })).toEqual({ llmEnabled: false });
    record = await getTrackRecord(ctx, {});
    expect(record.meta.llmEnabled).toBe(false);

    expect(await setLlmEnabled(ctx, { enabled: "true" })).toEqual({ llmEnabled: true });
    expect(await setLlmEnabled(ctx, {})).toEqual({ llmEnabled: false });
    record = await getTrackRecord(ctx, {});
    expect(record.meta.llmEnabled).toBe(false);
  });
});

describe("listSpaces and searchUsers", () => {
  it("returns Confluence spaces and filtered active Jira users", async () => {
    const alex = jiraUser("Alex Owner", "acct-alex");
    const inactive = { ...jiraUser("Inactive User", "acct-old"), active: false };
    const jira = createFakeJira({ users: [alex, inactive] });
    const confluence = createFakeConfluence([
      { id: "space-1", key: "ENG", name: "Engineering" },
      { id: "space-2", key: "OPS", name: "Operations" },
    ]);
    const ctx = makeCtx({ store: createMemoryStore(), jira, confluence });

    const spaces = await listSpaces(ctx);
    expect(spaces.spaces.map((s) => s.key)).toEqual(["ENG", "OPS"]);

    const users = await searchUsers(ctx, { query: "user" });
    expect(users.users).toEqual([]);
    const matched = await searchUsers(ctx, { query: "alex" });
    expect(matched.users).toEqual([
      { accountId: "acct-alex", displayName: "Alex Owner", emailAddress: "acct-alex@example.com" },
    ]);
    expect((await searchUsers(ctx, { query: "" })).users).toEqual([]);
  });
});

describe("getTrackRecord with live predictions", () => {
  it("labels live predictions and scopes them by project; after calibration it reports graded outcomes", async () => {
    const fixture = buildLiveEpicFixture();
    const jira = createFakeJira(fixture);
    const confluence = createFakeConfluence();
    const store = createMemoryStore();
    await replaceHistorySource(store, "jira-live", buildPrecedentHistory());
    const ctx = makeCtx({ store, jira, confluence, now: "2026-02-15T12:00:00.000Z" });

    await startChallenge(ctx, { epicKey: KEY });

    // Unconfirmed challenges are not part of the track record yet.
    let record = await getTrackRecord(ctx, { projectKey: "PROJ" });
    expect(record.live.summary.total).toBe(0);
    expect(record.live.totalLivePredictions).toBe(0);
    expect(record.live.summary.pending).toBe(0);
    expect(record.predictions).toHaveLength(0);

    for (let i = 0; i < 5; i++) await skipQuestion(ctx, { epicKey: KEY });
    const confirmed = await confirmReview(ctx, { epicKey: KEY, spaceId: "space-1" });
    expect(confirmed.session.confirm.completed).toBe(true);

    record = await getTrackRecord(ctx, { projectKey: "PROJ" });
    expect(record.live.summary.total).toBe(3);
    expect(record.live.summary.graded).toBe(0);
    expect(record.live.summary.pending).toBe(3);
    expect(record.live.summary.precision).toBeNull();
    expect(record.live.projectPredictions).toBe(3);
    expect(record.live.totalLivePredictions).toBe(3);
    expect(record.predictions).toHaveLength(3);
    for (const p of record.predictions) {
      expect(p.origin).toBe("live");
      expect(p.originLabel).toBe("Live");
      expect(p.dataSourceLabel).toBe("Site Jira history");
      expect(p.epicKey).toBe(KEY);
      expect(p.projectKey).toBe("PROJ");
      expect(p.outcome).toBeUndefined();
      expect(Array.isArray(p.citations)).toBe(true);
      if (p.riskType === "dependencies") {
        expect(p.basis).toBe("precedent");
        expect(p.citations.length).toBeGreaterThan(0);
      }
    }
    expect(record.backtest).toBeNull();
    expect(record.docs.backtestReportUrl).toContain("backtest-report.md");
    expect(record.riskTypes).toHaveLength(5);
    expect(record.thresholds.flag_threshold).toBe(0.4);

    // Another project sees no live predictions, but the global count is retained.
    const other = await getTrackRecord(ctx, { projectKey: "OTHER" });
    expect(other.live.projectPredictions).toBe(0);
    expect(other.live.totalLivePredictions).toBe(3);
    expect(other.predictions).toHaveLength(0);

    // Close the epic and calibrate; the summary must count hit/miss and never unknown as hits.
    closeLiveEpicFixture(jira.state);
    ctx.setNow("2026-04-25T12:00:00.000Z");
    const run = await calibrateLivePredictions(ctx, { now: "2026-04-25T12:00:00.000Z" });
    expect(run.graded).toBe(3);

    record = await getTrackRecord(ctx, { projectKey: "PROJ" });
    expect(record.live.summary.total).toBe(3);
    expect(record.live.summary.graded).toBe(3);
    expect(record.live.summary.hits).toBe(2);
    expect(record.live.summary.misses).toBe(1);
    expect(record.live.summary.unknowns).toBe(0);
    expect(record.live.summary.pending).toBe(0);
    expect(record.live.summary.precision).toBeCloseTo(2 / 3, 5);
    expect(record.live.summary.unknownShare).toBe(0);
    const dep = record.live.summary.perType.find((t) => t.type === "dependencies");
    expect(dep.predicted).toBe(1);
    expect(dep.hits).toBe(1);
    expect(dep.precision).toBe(1);
    expect(dep.baseRate).toBeNull();
    expect(dep.lift).toBeNull();
    const ownership = record.live.summary.perType.find((t) => t.type === "ownership");
    expect(ownership.hits).toBe(1);
    expect(ownership.misses).toBe(0);
    const testing = record.live.summary.perType.find((t) => t.type === "testing");
    expect(testing.misses).toBe(1);
    expect(testing.hits).toBe(0);
    expect(testing.precision).toBe(0);
    expect(record.meta.lastCalibrationAt).toBe("2026-04-25T12:00:00.000Z");
    expect(record.meta.calibrationStatus).toMatchObject({ checked: 1, graded: 3, pending: 0, errors: 0 });
    expect(record.predictions.find((p) => p.riskType === "dependencies").outcome).toBe("hit");
    expect(record.predictions.find((p) => p.riskType === "testing").outcome).toBe("miss");
  });
});

describe("importPublicHistory and backtest track record", () => {
  it(
    "imports the bundled Apache Jira dataset, reruns the time-forward backtest in-app, and stores honest labels",
    async () => {
      const jira = createFakeJira();
      const confluence = createFakeConfluence();
      const store = createMemoryStore();
      const now = "2027-01-15T00:00:00.000Z";
      const ctx = makeCtx({ store, jira, confluence, now });

      const res = await importPublicHistory(ctx);
      expect(res.imported).toBe(145);
      expect(res.history.total).toBe(145);
      expect(res.history.bySource["public-dataset"]).toBe(145);
      expect(res.summary.meta.protocol).toBe("rolling");
      expect(res.summary.meta.testEpics).toBe(145);
      expect(res.summary.meta.precedentEpics).toBe(29);
      expect(res.summary.overall.flagged).toBe(55);
      expect(res.summary.overall.precision).toBeCloseTo(0.43636363636363634, 6);
      expect(res.summary.overall.baseRate).toBeCloseTo(0.2785714285714286, 6);
      expect(res.summary.overall.lift).toBeGreaterThan(1.5);
      expect(res.summary.overall.coverage).toBeCloseTo(0.2, 5);
      expect(res.summary.perType.dependencies.baseRate).not.toBeNull();
      expect(res.predictions).toBe(55);
      expect(res.provenance.dataset).toBeTruthy();
      expect(res.provenance.projects).toBeGreaterThan(0);

      // Public import must not create Jira or Confluence content.
      expect(jira.state.createIssueCalls).toHaveLength(0);
      expect(confluence.pages).toHaveLength(0);

      const record = await getTrackRecord(ctx, { projectKey: "PROJ" });
      expect(record.history.total).toBe(145);
      expect(record.history.bySource["public-dataset"]).toBe(145);
      expect(record.meta.lastPublicImportAt).toBe(now);
      expect(record.backtest).not.toBeNull();
      expect(record.backtest.meta.testEpics).toBe(145);
      expect(record.backtest.overall.flagged).toBe(55);
      expect(record.backtestPredictions.summary.total).toBe(55);
      expect(record.backtestPredictions.summary.graded).toBe(55);
      expect(record.backtestPredictions.summary.hits).toBe(24);
      expect(record.backtestPredictions.summary.misses).toBe(31);
      expect(record.backtestPredictions.summary.precision).toBeCloseTo(24 / 55, 5);
      expect(record.live.totalLivePredictions).toBe(0);
      expect(record.predictions).toHaveLength(55);
      for (const p of record.predictions) {
        expect(p.origin).toBe("backtest");
        expect(p.originLabel).toBe("Backtest (replayed)");
        expect(p.dataSourceLabel).toBe("Backtest (public data)");
        expect(p.sourceKind).toBe("public-dataset");
        expect(["hit", "miss", "unknown"]).toContain(p.outcome);
        expect(p.basis).toBe("precedent");
        expect(p.epicKey).toMatch(/^[A-Za-z][A-Za-z0-9_]*-\d+$/);
        for (const citation of p.citations) {
          expect(citation.key).toMatch(/^[A-Za-z][A-Za-z0-9_]*-\d+$/);
        }
      }

      // Re-import replaces backtest predictions rather than duplicating them.
      const again = await importPublicHistory(ctx);
      expect(again.predictions).toBe(55);
      const recordAgain = await getTrackRecord(ctx, {});
      expect(recordAgain.predictions).toHaveLength(55);
    },
    120000,
  );
});
