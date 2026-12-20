import { describe, expect, it } from "vitest";
import {
  buildShortlist,
  challengeAt,
  closedFeatures,
  computeTier,
  dimensionPriority,
  jaccard,
  planningCutoffIso,
  scoreFeatures,
  sizeBand,
  snapshotEpic,
  targetFeatures,
  tierLabel,
} from "../src/index.js";
import type { EpicRecord } from "../src/index.js";
import { CONFIG, T, makeChild, makeEpic, makeLink, precedentHistory, targetEpic } from "./fixtures.js";

describe("similarity", () => {
  it("computes jaccard with empty sets never counting as similarity", () => {
    expect(jaccard([], [])).toBe(0);
    expect(jaccard(["Search"], ["search"])).toBe(1);
    expect(jaccard(["A", "b"], ["a"])).toBe(0.5);
    expect(jaccard(["a"], ["b"])).toBe(0);
  });

  it("bands epic size", () => {
    expect(sizeBand(4, [5, 13])).toBe(0);
    expect(sizeBand(5, [5, 13])).toBe(1);
    expect(sizeBand(12, [5, 13])).toBe(1);
    expect(sizeBand(13, [5, 13])).toBe(2);
  });

  it("scores features with the configured weights", () => {
    const target = {
      projectKey: "SEARCH",
      components: ["search"],
      labels: ["rollback"],
      people: ["alice", "bob"],
      linkedPages: ["page-1"],
      childCount: 2,
    };
    const candidate = { ...target, childCount: 3 };
    const r = scoreFeatures(target, candidate, CONFIG.similarity);
    expect(r.score).toBeCloseTo(1, 6);
    expect(r.parts.project).toBe(1);
    expect(r.sharedComponents).toEqual(["search"]);
    expect(r.sharedLabels).toEqual(["rollback"]);

    const partial = scoreFeatures(
      target,
      { components: ["search"], labels: [], people: [], linkedPages: [], childCount: 20 },
      CONFIG.similarity,
    );
    expect(partial.score).toBeCloseTo(0.3, 6);
    expect(partial.parts.project).toBe(0);
    expect(partial.parts.sizeBand).toBe(0);

    // Same project is a comparability signal even when components differ.
    const sameProject = scoreFeatures(
      target,
      { projectKey: "search", components: [], labels: [], people: [], linkedPages: [], childCount: 20 },
      CONFIG.similarity,
    );
    expect(sameProject.parts.project).toBe(1);
    expect(sameProject.score).toBeCloseTo(0.2, 6);
  });

  it("uses the planning cutoff when a baseline became known after kickoff", () => {
    const epic = makeEpic("E-LATE", {
      kickoffAt: "2024-01-01T00:00:00.000Z",
      baselineAt: "2024-03-01T00:00:00.000Z",
      baselineDue: "2024-04-01T00:00:00.000Z",
      resolvedAt: "2024-06-01T00:00:00.000Z",
    });
    expect(planningCutoffIso(epic)).toBe("2024-03-01T00:00:00.000Z");
    const before = snapshotEpic(epic, "2024-02-01T00:00:00.000Z");
    expect(before.baselineDue).toBeUndefined();
    expect(before.baselineSource).toBe("none");
    const after = snapshotEpic(epic, "2024-03-02T00:00:00.000Z");
    expect(after.baselineDue).toBe("2024-04-01T00:00:00.000Z");
    // A baseline known only at/after resolution never becomes the replay cutoff.
    const afterResolve = makeEpic("E-2", {
      kickoffAt: "2024-01-01T00:00:00.000Z",
      baselineAt: "2024-06-01T00:00:00.000Z",
      baselineDue: "2024-07-01T00:00:00.000Z",
      resolvedAt: "2024-06-01T00:00:00.000Z",
    });
    expect(planningCutoffIso(afterResolve)).toBe("2024-01-01T00:00:00.000Z");
  });

  it("ranks and caps the shortlist deterministically", () => {
    const target = { components: ["search"], labels: ["rollback"], people: ["alice"], linkedPages: [], childCount: 2 };
    const candidates: EpicRecord[] = [];
    for (let i = 0; i < 12; i++) {
      candidates.push(
        makeEpic(`H-${String(i).padStart(2, "0")}`, {
          components: i < 10 ? ["search"] : ["unrelated"],
          labels: [],
          people: [],
          children: [makeChild(`H-${i}-1`)],
          resolvedAt: "2023-12-01T00:00:00.000Z",
        }),
      );
    }
    const first = buildShortlist(target, candidates, CONFIG);
    const second = buildShortlist(target, candidates, CONFIG);
    expect(first).toEqual(second);
    expect(first.length).toBeLessThanOrEqual(CONFIG.thresholds.max_shortlist);
    expect(first[0].id).toBe("H-00");
    // All shortlisted candidates must clear the similarity floor.
    for (const entry of first) expect(entry.score).toBeGreaterThanOrEqual(CONFIG.thresholds.min_similarity);
    // Unrelated component epics with no other shared features are excluded.
    expect(first.some((e) => e.id >= "H-10")).toBe(false);
  });
});

describe("challengeAt (evidence engine)", () => {
  it("emits precedent risks with citations when enough comparable history exists", () => {
    const history = precedentHistory();
    const target = targetEpic();
    const pack = challengeAt(target, target.kickoffAt, history, CONFIG);

    expect(pack.mode).toBe("precedent");
    expect(pack.history.shortlistCount).toBe(6);
    expect(pack.history.totalClosed).toBe(6);
    expect(pack.history.sourceSummary["public-dataset"]).toBe(6);

    const dep = pack.risks.find((r) => r.type === "dependencies");
    expect(dep).toBeDefined();
    expect(dep!.basis).toBe("precedent");
    expect(dep!.rate).toBe(1);
    expect(dep!.nEvaluable).toBe(6);
    expect(dep!.nUnknown).toBe(0);
    expect(dep!.citations.length).toBeGreaterThan(0);
    expect(dep!.citations.length).toBeLessThanOrEqual(CONFIG.thresholds.citations_limit);
    const historyKeys = new Set([
      ...history.map((h) => h.id),
      ...history.flatMap((h) => h.links.map((l) => l.key)),
    ]);
    for (const c of dep!.citations) {
      expect(historyKeys.has(c.key)).toBe(true);
      expect(c.signal.length).toBeGreaterThan(0);
      expect(c.url).toBeTruthy();
    }
    // Structural findings are attached to the precedent risk too.
    expect(dep!.structuralFindings.some((f) => f.code === "no_cross_component_links")).toBe(true);
  });

  it("falls back to structural-only mode below min_precedent and never emits precedent risks", () => {
    const history = precedentHistory().slice(0, 3);
    const target = targetEpic({
      children: [makeChild("EP-1", { createdAt: T.apr20, assignee: null, assigneeHistory: [] })],
      owner: null,
      baselineDue: undefined,
      baselineSource: "none",
    });
    const pack = challengeAt(target, target.kickoffAt, history, CONFIG);
    expect(pack.mode).toBe("structural");
    expect(pack.history.shortlistCount).toBe(3);
    expect(pack.risks.every((r) => r.basis === "structural")).toBe(true);
    expect(pack.risks.length).toBeGreaterThan(0);
    const ownership = pack.risks.find((r) => r.type === "ownership");
    expect(ownership).toBeDefined();
    expect(ownership!.structuralFindings.map((f) => f.code)).toContain("no_owner");
    expect(ownership!.structuralFindings.map((f) => f.code)).toContain("unassigned_children");
    for (const stat of Object.values(pack.typeStats)) {
      expect(stat.rate).toBeNull();
    }
  });

  it("never uses an epic closed after asOf as precedent (leak guard)", () => {
    const history = precedentHistory();
    const future = makeEpic("FUTURE-1", {
      kickoffAt: "2023-11-01T00:00:00.000Z",
      baselineDue: "2023-11-15T00:00:00.000Z",
      resolvedAt: "2024-06-01T00:00:00.000Z", // after target kickoff (2024-05-01)
      components: ["search"],
      labels: ["rollback"],
      owner: "alice",
      reporter: "bob",
      children: [
        makeChild("FUTURE-1-1", {
          createdAt: "2023-11-02T00:00:00.000Z",
          assignee: "alice",
        }),
      ],
      links: [
        makeLink("EXT-FUTURE", {
          type: "is blocked by",
          targetComponent: "platform",
          createdAt: "2023-11-10T00:00:00.000Z",
        }),
      ],
    });
    const target = targetEpic();
    const pack = challengeAt(target, target.kickoffAt, [...history, future], CONFIG);
    expect(pack.history.totalClosed).toBe(6);
    expect(pack.shortlist.some((s) => s.id === "FUTURE-1")).toBe(false);
    for (const risk of pack.risks) {
      for (const c of risk.citations) {
        expect(c.key).not.toBe("FUTURE-1");
        expect(c.key).not.toBe("EXT-FUTURE");
      }
    }
  });

  it("projects the target as of asOf so future children are not counted", () => {
    const target = targetEpic({
      children: [
        makeChild("EP-1", { createdAt: "2024-05-02T00:00:00.000Z" }),
        makeChild("EP-2", { createdAt: "2024-05-03T00:00:00.000Z" }),
        makeChild("EP-3", { createdAt: "2024-06-01T00:00:00.000Z" }), // after asOf
      ],
    });
    const asOf = "2024-05-10T00:00:00.000Z";
    const snap = snapshotEpic(target, asOf);
    expect(snap.children.map((c) => c.key)).toEqual(["EP-1", "EP-2"]);
    const pack = challengeAt(target, asOf, precedentHistory(), CONFIG);
    expect(pack.target.childCount).toBe(2);
  });

  it("shows unknowns separately and never treats them as hits", () => {
    const history = precedentHistory().map((e, idx) =>
      idx < 2
        ? { ...e, baselineDue: undefined, baselineSource: "none" as const }
        : e,
    );
    const target = targetEpic();
    const pack = challengeAt(target, target.kickoffAt, history, CONFIG);
    const dep = pack.risks.find((r) => r.type === "dependencies")!;
    expect(dep.nEvaluable).toBe(4);
    expect(dep.nUnknown).toBe(2);
    expect(dep.rate).toBe(1);
    expect(pack.typeStats.dependencies.unknowns).toBe(2);
  });

  it("is deterministic for the same input", () => {
    const history = precedentHistory();
    const target = targetEpic();
    const a = challengeAt(target, target.kickoffAt, history, CONFIG);
    const b = challengeAt(target, target.kickoffAt, history, CONFIG);
    expect(a).toEqual(b);
  });

  it("prioritises dimensions with the strongest evidence", () => {
    const target = targetEpic();
    const pack = challengeAt(target, target.kickoffAt, precedentHistory(), CONFIG);
    const order = dimensionPriority(pack, CONFIG);
    expect(order[0]).toBe("dependencies");
    expect(new Set(order).size).toBe(5);
  });

  it("supports overridden thresholds (stricter flag threshold suppresses the risk)", () => {
    const strict = {
      ...CONFIG,
      thresholds: { ...CONFIG.thresholds, flag_threshold: 1.01 },
    };
    const target = targetEpic();
    const pack = challengeAt(target, target.kickoffAt, precedentHistory(), strict);
    expect(pack.risks.some((r) => r.basis === "precedent")).toBe(false);
    // Structural findings still exist.
    expect(pack.risks.every((r) => r.basis === "structural")).toBe(true);
  });

  it("throws on an invalid asOf timestamp", () => {
    expect(() => challengeAt(targetEpic(), "not-a-date", [], CONFIG)).toThrow();
  });
});

describe("tiers", () => {
  it("requires enough graded predictions before assigning a tier", () => {
    expect(computeTier({ hits: 5, misses: 0 }, 0.2, CONFIG)).toBe("unproven");
    expect(tierLabel("unproven")).toBe("Unproven");
  });

  it("labels reliable when lift clears the configured threshold", () => {
    expect(computeTier({ hits: 6, misses: 2 }, 0.5, CONFIG)).toBe("reliable"); // 0.75 / 0.5 = 1.5
    expect(computeTier({ hits: 4, misses: 4 }, 0.5, CONFIG)).toBe("weak"); // lift 1.0
    expect(computeTier({ hits: 2, misses: 6 }, 0.5, CONFIG)).toBe("unproven"); // lift 0.5
  });

  it("never labels reliable without a base-rate comparison", () => {
    expect(computeTier({ hits: 8, misses: 0 }, null, CONFIG)).toBe("weak");
  });

  it("handles a zero base rate conservatively", () => {
    expect(computeTier({ hits: 4, misses: 4 }, 0, CONFIG)).toBe("reliable");
    expect(computeTier({ hits: 2, misses: 6 }, 0, CONFIG)).toBe("weak");
  });
});

describe("closedFeatures", () => {
  it("derives people from owner, reporter, and child assignee history", () => {
    const epic = makeEpic("E-1", {
      owner: "alice",
      reporter: "bob",
      children: [
        makeChild("E-1-1", {
          createdAt: T.jan3,
          assignee: "carol",
          assigneeHistory: [
            { at: T.jan3, to: "alice" },
            { at: T.jan5, to: "carol" },
          ],
        }),
      ],
    });
    const f = closedFeatures(epic);
    expect(new Set(f.people)).toEqual(new Set(["alice", "bob", "carol"]));
  });

  it("targetFeatures respects the as-of snapshot", () => {
    const epic = targetEpic({
      children: [
        makeChild("EP-1", {
          createdAt: "2024-05-02T00:00:00.000Z",
          assignee: "alice",
          assigneeHistory: [{ at: "2024-05-02T00:00:00.000Z", to: "alice" }],
        }),
        makeChild("EP-3", {
          createdAt: "2024-06-01T00:00:00.000Z",
          assignee: "zoe",
          assigneeHistory: [{ at: "2024-06-01T00:00:00.000Z", to: "zoe" }],
        }),
      ],
    });
    const snap = snapshotEpic(epic, "2024-05-10T00:00:00.000Z");
    const f = targetFeatures(snap, "2024-05-10T00:00:00.000Z");
    expect(f.childCount).toBe(1);
    expect(f.people).not.toContain("zoe");
  });
});
