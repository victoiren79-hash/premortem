import { describe, expect, it } from "vitest";
import {
  backtestPredictions,
  challengeAt,
  computeRiskPatterns,
  computeTier,
  evaluateOutcome,
  gradePredictionsForEpic,
  predictionsFromEvidence,
  runBacktest,
  summarizePredictions,
} from "../src/index.js";
import type { EpicRecord, Prediction } from "../src/index.js";
import { CONFIG, T, makeChild, makeEpic, makeLink, precedentHistory, targetEpic } from "./fixtures.js";

const NOW = "2026-12-18T12:00:00.000Z";
const DAY = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString();

function monthlyEpic(
  id: string,
  monthIndex: number,
  o: { component: string; hit: boolean },
): EpicRecord {
  const kickoff = Date.UTC(2022, monthIndex, 15);
  const baseline = kickoff + 5 * DAY;
  const resolved = o.hit ? kickoff + 10 * DAY : baseline;
  return makeEpic(id, {
    kickoffAt: iso(kickoff),
    baselineDue: iso(baseline),
    resolvedAt: iso(resolved),
    components: [o.component],
    labels: ["release"],
    owner: "alice",
    reporter: "bob",
    children: [
      makeChild(`${id}-1`, {
        createdAt: iso(kickoff + DAY),
        resolvedAt: iso(kickoff + 8 * DAY),
        assignee: "alice",
        assigneeHistory: [{ at: iso(kickoff + DAY), to: "alice" }],
        reopenedCount: 0,
      }),
    ],
    links: o.hit
      ? [
          makeLink(`EXT-${id}`, {
            type: "is blocked by",
            targetComponent: "platform",
            createdAt: iso(kickoff + 2 * DAY),
            resolvedAt: null,
          }),
        ]
      : [],
  });
}

function backtestDataset(): EpicRecord[] {
  const items: Array<{ id: string; component: string; hit: boolean }> = [];
  for (let i = 0; i < 6; i++) items.push({ id: `S-E${i}`, component: "search", hit: true });
  for (let i = 0; i < 6; i++) items.push({ id: `B-E${i}`, component: "billing", hit: false });
  for (let i = 0; i < 4; i++) items.push({ id: `B-T${i}`, component: "billing", hit: false });
  items.push({ id: "S-T0", component: "search", hit: true });
  items.push({ id: "S-T1", component: "search", hit: true });
  items.push({ id: "S-T2", component: "search", hit: false });
  items.push({ id: "S-T3", component: "search", hit: true });
  return items.map((it, idx) => monthlyEpic(it.id, idx, { component: it.component, hit: it.hit }));
}

describe("predictions and grading", () => {
  it("converts evidence risks into deterministic prediction records", () => {
    const target = targetEpic();
    const pack = challengeAt(target, target.kickoffAt, precedentHistory(), CONFIG);
    const preds = predictionsFromEvidence(pack, {
      origin: "live",
      epicKey: target.id,
      projectKey: target.projectKey,
      source: target.source,
      createdAt: NOW,
    });
    expect(preds.length).toBe(pack.risks.length);
    expect(preds.map((p) => p.id)).toEqual(pack.risks.map((r) => `live:EP-1:${r.type}`));
    const dep = preds.find((p) => p.riskType === "dependencies")!;
    expect(dep.origin).toBe("live");
    expect(dep.basis).toBe("precedent");
    expect(dep.outcome).toBeUndefined();
    expect(dep.citations.length).toBeGreaterThan(0);
  });

  it("grades hit, miss, and unknown predictions correctly and idempotently", () => {
    const epic = makeEpic("G-1", {
      baselineDue: T.mar1,
      resolvedAt: T.mar15,
      links: [makeLink("EXT-G", { type: "is blocked by", targetComponent: "platform" })],
    });
    const mk = (riskType: Prediction["riskType"], id: string): Prediction => ({
      id,
      epicId: epic.id,
      epicKey: epic.id,
      source: epic.source,
      origin: "live",
      asOf: epic.kickoffAt,
      riskType,
      basis: "precedent",
      title: riskType,
      detail: "",
      citations: [],
      createdAt: NOW,
    });
    const preds = [mk("dependencies", "p-dep"), mk("rollback", "p-rb")];
    const res = gradePredictionsForEpic(epic, preds, NOW, CONFIG);
    const dep = res.predictions.find((p) => p.id === "p-dep")!;
    const rb = res.predictions.find((p) => p.id === "p-rb")!;
    expect(dep.outcome).toBe("hit");
    expect(dep.gradedAt).toBeTruthy();
    expect(dep.signalValues!.slip_days).toBe(14);
    expect(rb.outcome).toBe("miss");
    expect(rb.outcomeReason).toContain("No bug or incident");
    expect(res.pending).toHaveLength(0);

    // Second run: already graded predictions are untouched and no new grades are produced.
    const res2 = gradePredictionsForEpic(epic, res.predictions, NOW, CONFIG);
    expect(res2.grades).toHaveLength(0);
    expect(res2.predictions.map((p) => p.outcome)).toEqual(["hit", "miss"]);
  });

  it("grades unknown instead of guessing when baseline data is missing", () => {
    const epic = makeEpic("G-2", { baselineDue: undefined, baselineSource: "none" });
    const pred: Prediction = {
      id: "p",
      epicId: epic.id,
      epicKey: epic.id,
      source: epic.source,
      origin: "live",
      asOf: epic.kickoffAt,
      riskType: "dependencies",
      basis: "precedent",
      title: "Dependency risk",
      detail: "",
      citations: [],
      createdAt: NOW,
    };
    const res = gradePredictionsForEpic(epic, [pred], NOW, CONFIG);
    expect(res.predictions[0].outcome).toBe("unknown");
    expect(res.predictions[0].outcome).not.toBe("hit");
  });

  it("keeps predictions pending while the epic is open", () => {
    const epic = targetEpic(); // open
    const pred: Prediction = {
      id: "p",
      epicId: epic.id,
      epicKey: epic.id,
      source: epic.source,
      origin: "live",
      asOf: epic.kickoffAt,
      riskType: "scope",
      basis: "precedent",
      title: "Scope risk",
      detail: "",
      citations: [],
      createdAt: NOW,
    };
    const res = gradePredictionsForEpic(epic, [pred], NOW, CONFIG);
    expect(res.grades).toHaveLength(0);
    expect(res.pending).toHaveLength(1);
    expect(res.pending[0].pendingReason).toContain("not resolved");
    // The updated list must retain pending predictions so callers never drop them when saving.
    expect(res.predictions).toHaveLength(1);
    expect(res.predictions[0].id).toBe("p");
    expect(res.predictions[0].outcome).toBeUndefined();
    expect(res.predictions[0].pendingReason).toContain("not resolved");
  });

  it("keeps rollback predictions pending until the post-release window elapses", () => {
    const epic = makeEpic("G-3", { resolvedAt: "2026-12-15T00:00:00.000Z" });
    const pred: Prediction = {
      id: "p",
      epicId: epic.id,
      epicKey: epic.id,
      source: epic.source,
      origin: "live",
      asOf: epic.kickoffAt,
      riskType: "rollback",
      basis: "precedent",
      title: "Rollback risk",
      detail: "",
      citations: [],
      createdAt: NOW,
    };
    const res = gradePredictionsForEpic(epic, [pred], NOW, CONFIG);
    expect(res.grades).toHaveLength(0);
    expect(res.pending[0].pendingReason).toContain("window has not elapsed");
    expect(res.predictions).toHaveLength(1);
    expect(res.predictions[0].outcome).toBeUndefined();
    expect(res.predictions[0].pendingReason).toContain("window has not elapsed");

    const later = "2027-01-05T00:00:00.000Z";
    const res2 = gradePredictionsForEpic(epic, res.pending, later, CONFIG);
    expect(res2.grades).toHaveLength(1);
    expect(res2.predictions[0].outcome).toBe("miss");
  });

  it("summarizes predictions with unknown share and per-type tiers", () => {
    const base: Prediction = {
      id: "x",
      epicId: "E",
      epicKey: "E",
      source: "jira-live",
      origin: "live",
      asOf: NOW,
      riskType: "dependencies",
      basis: "precedent",
      title: "",
      detail: "",
      citations: [],
      createdAt: NOW,
    };
    const preds: Prediction[] = [
      { ...base, id: "1", outcome: "hit" },
      { ...base, id: "2", outcome: "hit" },
      { ...base, id: "3", outcome: "miss" },
      { ...base, id: "4", outcome: "unknown" },
      { ...base, id: "5", riskType: "scope" },
    ];
    const summary = summarizePredictions(preds, CONFIG, { dependencies: 0.5, scope: 0.2 });
    const dep = summary.perType.find((t) => t.type === "dependencies")!;
    expect(dep.hits).toBe(2);
    expect(dep.misses).toBe(1);
    expect(dep.unknowns).toBe(1);
    expect(dep.precision).toBeCloseTo(2 / 3, 6);
    expect(dep.baseRate).toBe(0.5);
    expect(dep.lift).toBeCloseTo((2 / 3) / 0.5, 6);
    expect(dep.tier).toBe("unproven"); // only 3 graded
    expect(summary.total).toBe(5);
    expect(summary.pending).toBe(1);
    expect(summary.unknownShare).toBeCloseTo(1 / 4, 6);
  });
});

describe("runBacktest", () => {
  const records = backtestDataset();

  it("replays every usable closed epic in rolling protocol", () => {
    const result = runBacktest(records, CONFIG, { now: NOW });
    expect(result.meta.protocol).toBe("rolling");
    expect(result.meta.usableClosedEpics).toBe(20);
    expect(result.meta.testEpics).toBe(20);
    expect(result.rows).toHaveLength(20 * 5);
    expect(result.meta.precedentEpics + result.meta.structuralOnlyEpics).toBe(20);
    expect(result.meta.precedentEpics).toBeGreaterThan(0);
    expect(result.overall.coverage).toBeCloseTo(result.meta.precedentEpics / 20, 6);
    // The earliest epics cannot have five precedents yet, so they run structural-only.
    const firstRows = result.rows.filter((r) => r.epicId === "S-E0");
    expect(firstRows.every((r) => r.mode === "structural" && !r.predicted)).toBe(true);
  });

  it("is strictly time-forward: every shortlist predecessor closed before the replay cutoff", () => {
    const result = runBacktest(records, CONFIG, { now: NOW });
    for (const row of result.rows) {
      expect(row.asOf).toBe(row.kickoffAt); // fixtures have no baselineAt
      const epic = records.find((r) => r.id === row.epicId)!;
      const pack = challengeAt(epic, row.asOf, records, CONFIG, { now: NOW });
      for (const s of pack.shortlist) {
        const cited = records.find((r) => r.id === s.id)!;
        expect(Date.parse(cited.resolvedAt!)).toBeLessThan(Date.parse(row.asOf));
      }
      if (row.predicted) expect(row.mode).toBe("precedent");
    }
  });

  it("computes metrics consistently from rows, comparing flagged precision to the precedent population", () => {
    const result = runBacktest(records, CONFIG, { now: NOW });
    const dep = result.perType.dependencies;
    const depRows = result.rows.filter((r) => r.type === "dependencies");
    const precedentRows = depRows.filter((r) => r.mode === "precedent");
    const baseHits = precedentRows.filter((r) => r.outcome === "hit").length;
    const baseMisses = precedentRows.filter((r) => r.outcome === "miss").length;
    const flagged = depRows.filter((r) => r.predicted);
    const fHits = flagged.filter((r) => r.outcome === "hit").length;
    const fMisses = flagged.filter((r) => r.outcome === "miss").length;

    expect(dep.baseHits).toBe(baseHits);
    expect(dep.baseMisses).toBe(baseMisses);
    expect(dep.baseEvaluable).toBe(baseHits + baseMisses);
    expect(dep.flagged).toBe(flagged.length);
    expect(dep.flaggedHits).toBe(fHits);
    expect(dep.flaggedMisses).toBe(fMisses);
    expect(dep.precision).toBeCloseTo(fHits / (fHits + fMisses), 6);
    expect(dep.baseRate).toBeCloseTo(baseHits / (baseHits + baseMisses), 6);
    expect(dep.lift).toBeCloseTo(
      (fHits / (fHits + fMisses)) / (baseHits / (baseHits + baseMisses)),
      6,
    );
    expect(dep.flagged).toBeGreaterThan(0);
    expect(dep.precision).toBeGreaterThan(dep.baseRate!);
    expect(dep.unknownShare).toBe(0);
    expect(dep.tier).toBe(computeTier({ hits: fHits, misses: fMisses }, dep.baseRate, CONFIG));

    // In this dataset only dependency predictions are flagged.
    const allFlagged = result.rows.filter((r) => r.predicted);
    expect(result.overall.flagged).toBe(allFlagged.length);
    expect(result.overall.flagged).toBe(dep.flagged);
    expect(result.overall.precision).toBeCloseTo(dep.precision!, 6);
  });

  it("supports an explicit holdout protocol on the most recent epics", () => {
    const result = runBacktest(records, CONFIG, { now: NOW, protocol: "holdout", testFraction: 0.3 });
    expect(result.meta.protocol).toBe("holdout");
    expect(result.meta.testEpics).toBe(6); // round(20 * 0.3)
    expect(result.rows).toHaveLength(30);
    const ids = new Set(result.rows.map((r) => r.epicId));
    expect(ids).toEqual(new Set(["B-T2", "B-T3", "S-T0", "S-T1", "S-T2", "S-T3"]));
    for (const row of result.rows) {
      const epic = records.find((r) => r.id === row.epicId)!;
      expect(Date.parse(row.asOf)).toBeLessThan(Date.parse(epic.resolvedAt!));
    }
  });

  it("is deterministic", () => {
    expect(runBacktest(records, CONFIG, { now: NOW })).toEqual(runBacktest(records, CONFIG, { now: NOW }));
  });

  it("converts predicted rows into stored predictions graded with outcomes", () => {
    const result = runBacktest(records, CONFIG, { now: NOW });
    const flagged = result.rows.filter((r) => r.predicted);
    const preds = backtestPredictions(result);
    expect(preds.length).toBe(flagged.length);
    expect(preds.length).toBeGreaterThanOrEqual(5);
    for (const p of preds) {
      expect(p.origin).toBe("backtest");
      expect(["hit", "miss"]).toContain(p.outcome);
      expect(p.gradedAt).toBeTruthy();
      expect(p.signalValues).toBeTruthy();
    }
    // Both hits and misses are represented honestly.
    const outcomes = new Set(preds.map((p) => p.outcome));
    expect(outcomes.has("hit")).toBe(true);
    expect(outcomes.has("miss")).toBe(true);
  });

  it("uses the baseline-known moment as the replay cutoff when it is later than kickoff", () => {
    const late = makeEpic("LATE-1", {
      projectKey: "DEMO",
      kickoffAt: iso(Date.UTC(2022, 30, 15)),
      baselineAt: iso(Date.UTC(2022, 30, 25)),
      baselineDue: iso(Date.UTC(2022, 31, 5)),
      resolvedAt: iso(Date.UTC(2022, 31, 20)),
      components: ["billing"],
      labels: ["release"],
      children: [makeChild("LATE-1-1", { createdAt: iso(Date.UTC(2022, 30, 16)) })],
      links: [],
    });
    const result = runBacktest([...records, late], CONFIG, { now: NOW });
    const lateRows = result.rows.filter((r) => r.epicId === "LATE-1");
    expect(lateRows.length).toBe(5);
    for (const r of lateRows) expect(r.asOf).toBe(late.baselineAt);
  });

  it("handles an empty dataset without fabricating metrics", () => {
    const result = runBacktest([], CONFIG, { now: NOW });
    expect(result.meta.testEpics).toBe(0);
    expect(result.rows).toHaveLength(0);
    expect(result.overall.precision).toBeNull();
    expect(result.overall.lift).toBeNull();
    for (const m of Object.values(result.perType)) {
      expect(m.precision).toBeNull();
      expect(m.baseRate).toBeNull();
      expect(m.tier).toBe("unproven");
    }
  });
});

describe("computeRiskPatterns", () => {
  function patternsDataset(): EpicRecord[] {
    const out: EpicRecord[] = [];
    for (let i = 0; i < 10; i++) {
      out.push(
        makeEpic(`S-${i}`, {
          components: ["search"],
          baselineDue: T.mar1,
          resolvedAt: T.mar15,
          links: [makeLink(`EXT-S-${i}`, { type: "is blocked by", targetComponent: "platform" })],
        }),
      );
    }
    for (let i = 0; i < 5; i++) {
      out.push(makeEpic(`B-${i}`, { components: ["billing"], baselineDue: T.mar1, resolvedAt: T.mar1 }));
    }
    return out;
  }

  it("returns insufficient_precedent below the minimum", () => {
    const res = computeRiskPatterns({
      component: "nonexistent",
      records: patternsDataset(),
      config: CONFIG,
      asOf: NOW,
    });
    expect(res.mode).toBe("insufficient_precedent");
    expect(res.patterns).toHaveLength(0);
    expect(res.n_precedent).toBe(0);
    expect(res.note).toContain("Insufficient precedent");
  });

  it("computes component failure rates, base rates, tiers and real citations", () => {
    const res = computeRiskPatterns({
      component: "search",
      records: patternsDataset(),
      config: CONFIG,
      asOf: NOW,
    });
    expect(res.mode).toBe("precedent");
    expect(res.n_precedent).toBe(10);
    const dep = res.patterns.find((p) => p.type === "dependencies")!;
    expect(dep.hits).toBe(10);
    expect(dep.misses).toBe(0);
    expect(dep.rate).toBe(1);
    expect(dep.n_evaluable).toBe(10);
    expect(dep.base_rate).toBeCloseTo(10 / 15, 6);
    expect(dep.lift).toBeCloseTo(1.5, 6);
    expect(dep.tier).toBe("reliable");
    expect(dep.citations.length).toBeGreaterThan(0);
    expect(dep.citations.length).toBeLessThanOrEqual(3);
    for (const c of dep.citations) {
      expect(c.key).toMatch(/^(S-\d+|EXT-S-\d+)$/);
      expect(c.signal.length).toBeGreaterThan(0);
    }
    // Other types: no failures, base rate 0 -> no fabricated lift.
    const scope = res.patterns.find((p) => p.type === "scope")!;
    expect(scope.rate).toBe(0);
    expect(scope.lift).toBeNull();
  });

  it("excludes unknown outcomes from rates and counts them separately", () => {
    const records = patternsDataset().map((r, idx) =>
      idx < 2 ? { ...r, baselineDue: undefined, baselineSource: "none" as const } : r,
    );
    const res = computeRiskPatterns({ component: "search", records, config: CONFIG, asOf: NOW });
    const dep = res.patterns.find((p) => p.type === "dependencies")!;
    expect(dep.hits).toBe(8);
    expect(dep.n_evaluable).toBe(8);
    expect(dep.unknowns).toBe(2);
    expect(dep.n_unknown).toBe(2);
    expect(dep.rate).toBe(1);
  });

  it("does not count a pending post-release window as a hit", () => {
    const recent = makeEpic("S-RECENT", {
      components: ["search"],
      kickoffAt: "2026-12-01T00:00:00.000Z",
      baselineDue: "2026-12-05T00:00:00.000Z",
      resolvedAt: "2026-12-15T00:00:00.000Z",
      links: [makeLink("EXT-R", { type: "is blocked by", targetComponent: "platform" })],
    });
    const records = [...patternsDataset(), recent];
    const res = computeRiskPatterns({ component: "search", records, config: CONFIG, asOf: NOW });
    const rb = res.patterns.find((p) => p.type === "rollback")!;
    expect(rb.hits).toBe(0);
    expect(rb.misses).toBe(10);
    expect(rb.unknowns).toBe(1);
  });
});
