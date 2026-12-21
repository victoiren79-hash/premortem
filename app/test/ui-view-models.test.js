import { describe, it, expect } from "vitest";
import {
  countPredictionOutcomes,
  derivePanelSummary,
  deriveRiskReview,
  deriveTrackRecordModel,
  emptySummary,
  filterPredictions,
  labelForDimension,
  riskTypeLabel,
} from "../src/frontend/viewModels.js";

function baseState(overrides = {}) {
  return {
    epicKey: "SCRUM-2",
    history: { total: 12, bySource: { "public-dataset": 10, "jira-live": 2 } },
    backtest: { overall: { precision: 0.44, baseRate: 0.28, lift: 1.57 } },
    settings: { llmEnabled: false },
    session: null,
    ...overrides,
  };
}

describe("derivePanelSummary", () => {
  it("returns null without state and an onboarding summary with no session", () => {
    expect(derivePanelSummary(null)).toBeNull();
    const s = derivePanelSummary(baseState());
    expect(s.phase).toBe("not_challenged");
    expect(s.statusLabel).toBe("Not challenged");
    expect(s.historyCount).toBe(12);
    expect(s.publicCount).toBe(10);
    expect(s.siteCount).toBe(2);
    expect(s.modeLabel).toBeNull();
  });

  it("summarizes the interview phase from real progress fields", () => {
    const s = derivePanelSummary(
      baseState({
        session: {
          status: "in_challenge",
          mode: "precedent",
          progress: { currentIndex: 1, total: 5, answered: 1, accepted: 1, currentDimension: "scope" },
          dimensions: [],
          risks: [],
          review: {},
          predictions: [],
        },
      }),
    );
    expect(s.phase).toBe("interview");
    expect(s.statusLabel).toBe("Interview");
    expect(s.modeLabel).toBe("Precedent-based");
    expect(s.progress).toMatchObject({
      current: 2,
      total: 5,
      answered: 1,
      accepted: 1,
      currentDimension: "scope",
      dimensionLabel: "Scope",
    });
  });

  it("summarizes the review phase from risks, decisions and unresolved dimensions", () => {
    const s = derivePanelSummary(
      baseState({
        session: {
          status: "briefed",
          mode: "structural",
          dimensions: [
            { dimension: "dependencies", label: "Dependencies", state: "accepted" },
            { dimension: "scope", label: "Scope", state: "unanswered", verdict: { verdict: "unanswered", reason: "Skipped." } },
          ],
          risks: [{ type: "dependencies" }, { type: "scope" }, { type: "testing" }],
          review: { scope: { decision: "dismissed" } },
          predictions: [],
          brief: { openItems: [{ dimension: "scope", label: "Scope", verdict: "unanswered", reason: "Skipped." }] },
        },
      }),
    );
    expect(s.phase).toBe("review");
    expect(s.statusLabel).toBe("Awaiting review");
    expect(s.riskCount).toBe(3);
    expect(s.approvedCount).toBe(2);
    expect(s.dismissedCount).toBe(1);
    expect(s.acceptedDimensions).toBe(1);
    expect(s.openItems).toHaveLength(1);
  });

  it("counts outcomes without ever folding unknown into hits", () => {
    const predictions = [
      { riskType: "dependencies", outcome: "hit" },
      { riskType: "scope", outcome: "miss" },
      { riskType: "ownership", outcome: "unknown" },
      { riskType: "rollback", outcome: "unknown" },
      { riskType: "testing", outcome: "unknown" },
      { riskType: "dependencies", outcome: null, pendingReason: "waiting" },
    ];
    const counts = countPredictionOutcomes(predictions);
    expect(counts).toEqual({ total: 6, graded: 5, hits: 1, misses: 1, unknowns: 3, pending: 1 });
    const s = derivePanelSummary(
      baseState({
        session: { status: "tracking", mode: "structural", predictions, risks: [], review: {} },
      }),
    );
    expect(s.phase).toBe("tracking");
    expect(s.counts.hits).toBe(1);
    expect(s.counts.unknowns).toBe(3);
    expect(s.statusLabel).toBe("Tracking");
  });

  it("marks a fully graded session as graded", () => {
    const s = derivePanelSummary(
      baseState({
        session: {
          status: "tracking",
          mode: "precedent",
          predictions: [{ outcome: "hit" }, { outcome: "miss" }, { outcome: "unknown" }],
          risks: [],
          review: {},
        },
      }),
    );
    expect(s.phase).toBe("graded");
    expect(s.statusLabel).toBe("Graded");
  });
});

describe("deriveRiskReview", () => {
  it("defaults risks to approved, keeps dismissals and reasons, and preserves dimension counts", () => {
    const session = {
      mode: "precedent",
      dimensions: [
        { dimension: "dependencies", label: "Dependencies", state: "accepted" },
        { dimension: "scope", label: "Scope", state: "unanswered", verdict: { verdict: "unanswered", reason: "Skipped." } },
      ],
      tierByType: { dependencies: "weak" },
      risks: [
        { type: "dependencies", basis: "precedent", title: "Dependency risk", detail: "Detail", rate: 0.4, nEvaluable: 10, citations: [] },
        { type: "scope", basis: "structural", title: "Scope risk", detail: "Detail", structuralFindings: [] },
      ],
      review: {
        scope: { decision: "dismissed", dismissalReason: "Already handled", summary: "Scope summary" },
      },
      brief: { openItems: [{ dimension: "scope", label: "Scope", verdict: "unanswered", reason: "Skipped." }] },
    };
    const model = deriveRiskReview(session);
    expect(model.riskCount).toBe(2);
    expect(model.approvedCount).toBe(1);
    expect(model.dismissedCount).toBe(1);
    expect(model.acceptedDimensions).toBe(1);
    expect(model.modeLabel).toBe("Precedent-based");
    expect(model.openItems).toHaveLength(1);
    expect(model.risks[0].decision).toBe("approved");
    expect(model.risks[0].tier).toBe("weak");
    expect(model.risks[0].label).toBe("Dependencies");
    expect(model.risks[1].decision).toBe("dismissed");
    expect(model.risks[1].summary).toBe("Scope summary");
    expect(model.risks[1].dismissalReason).toBe("Already handled");
  });
});

describe("deriveTrackRecordModel", () => {
  const data = {
    projectKey: "SCRUM",
    live: {
      summary: { total: 5, graded: 3, hits: 0, misses: 0, unknowns: 3, pending: 2, precision: null, unknownShare: 1, perType: [] },
      projectPredictions: 5,
      totalLivePredictions: 5,
    },
    backtestPredictions: {
      summary: { total: 55, graded: 55, hits: 24, misses: 31, unknowns: 0, pending: 0, precision: 24 / 55, unknownShare: 0, perType: [] },
    },
    backtest: {
      meta: { testEpics: 145, precedentEpics: 29 },
      overall: { coverage: 0.2, baseRate: 0.279, lift: 1.57, precision: 0.436 },
      perType: {},
    },
    history: { total: 146, bySource: { "public-dataset": 145, "jira-live": 1 } },
    meta: { lastPublicImportAt: "2026-12-20T00:00:00Z", llmEnabled: false },
    predictions: [],
    riskTypes: [{ id: "dependencies", label: "Dependencies" }],
    docs: { backtestReportUrl: "https://example.test/backtest" },
  };

  it("maps real stored summaries and history into the page model", () => {
    const model = deriveTrackRecordModel(data);
    expect(model.hasLive).toBe(true);
    expect(model.hasBacktest).toBe(true);
    expect(model.historyTotal).toBe(146);
    expect(model.publicCount).toBe(145);
    expect(model.siteCount).toBe(1);
    expect(model.liveSummary.total).toBe(5);
    expect(model.liveSummary.graded).toBe(3);
    expect(model.backtestSummary.total).toBe(55);
    expect(model.evaluatedEpics).toBe(145);
    expect(model.precedentEpics).toBe(29);
    expect(model.backtestBaseRate).toBe(0.279);
    expect(model.backtestLift).toBe(1.57);
    expect(model.backtestCoverage).toBe(0.2);
    expect(model.hasBacktest).toBe(true);
  });

  it("distinguishes an empty track record from a successful one", () => {
    const model = deriveTrackRecordModel({
      history: { total: 0, bySource: {} },
      live: { summary: emptySummary() },
      backtestPredictions: { summary: emptySummary() },
      predictions: [],
    });
    expect(model.hasLive).toBe(false);
    expect(model.hasBacktest).toBe(false);
    expect(model.historyTotal).toBe(0);
    expect(model.evaluatedEpics).toBeNull();
    expect(model.backtestBaseRate).toBeNull();
  });

  it("falls back through backtest meta field names", () => {
    const model = deriveTrackRecordModel({
      history: { total: 1, bySource: {} },
      backtest: { meta: { usableClosedEpics: 90 }, overall: {} },
      predictions: [],
    });
    expect(model.evaluatedEpics).toBe(90);
  });
});

describe("filterPredictions and labels", () => {
  const predictions = [
    { id: "1", origin: "live", sourceKind: "jira-live", riskType: "scope", dataSourceLabel: "Live" },
    { id: "2", origin: "backtest", sourceKind: "public-dataset", riskType: "scope", dataSourceLabel: "Backtest (public data)" },
    { id: "3", origin: "backtest", sourceKind: "jira-live", riskType: "dependencies", dataSourceLabel: "Site Jira history" },
  ];

  it("filters by origin and risk type without altering source labels", () => {
    expect(filterPredictions(predictions).map((p) => p.id)).toEqual(["1", "2", "3"]);
    expect(filterPredictions(predictions, { originFilter: "live" }).map((p) => p.id)).toEqual(["1"]);
    expect(filterPredictions(predictions, { originFilter: "backtest" }).map((p) => p.id)).toEqual(["2", "3"]);
    expect(filterPredictions(predictions, { originFilter: "public-data" }).map((p) => p.id)).toEqual(["2"]);
    expect(filterPredictions(predictions, { typeFilter: "scope" }).map((p) => p.id)).toEqual(["1", "2"]);
  });

  it("labels dimensions from config labels when available", () => {
    expect(labelForDimension("testing")).toBe("Testing");
    expect(riskTypeLabel([{ id: "scope", label: "Scope control" }], "scope")).toBe("Scope control");
    expect(riskTypeLabel([], "unknown_type")).toBe("unknown_type");
  });
});
