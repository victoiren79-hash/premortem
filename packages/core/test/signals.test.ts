import { describe, expect, it } from "vitest";
import {
  computeSignals,
  evaluateChildAssignment,
  evaluateOutcome,
  makeConfig,
} from "../src/index.js";
import { CONFIG, T, history, makeChild, makeEpic, makeLink } from "./fixtures.js";

describe("computeSignals", () => {
  it("computes slip days from due date and release date", () => {
    const epic = makeEpic("E-1", { baselineDue: T.mar1, resolvedAt: T.mar15 });
    expect(computeSignals(epic, T.jun1, CONFIG).slip_days).toBe(14);

    const early = makeEpic("E-2", { baselineDue: T.mar15, resolvedAt: T.mar1 });
    expect(computeSignals(early, T.jun1, CONFIG).slip_days).toBe(0);

    const noBaseline = makeEpic("E-3", { baselineDue: undefined, baselineSource: "none" });
    expect(computeSignals(noBaseline, T.jun1, CONFIG).slip_days).toBeNull();
  });

  it("sums reopened counts only when every child has reopen data", () => {
    const epic = makeEpic("E-1", {
      children: [
        makeChild("E-1-1", { reopenedCount: 2 }),
        makeChild("E-1-2", { reopenedCount: 1 }),
      ],
    });
    expect(computeSignals(epic, T.jun1, CONFIG).reopened_count).toBe(3);

    const partial = makeEpic("E-4", {
      children: [
        makeChild("E-4-1", { reopenedCount: 1 }),
        makeChild("E-4-2", { reopenedCount: undefined }),
      ],
    });
    expect(computeSignals(partial, T.jun1, CONFIG).reopened_count).toBeNull();
  });

  it("measures children added after the kickoff grace window", () => {
    const epic = makeEpic("E-1", {
      kickoffAt: T.jan1,
      children: [
        makeChild("E-1-1", { createdAt: T.jan10 }), // within 14-day grace
        makeChild("E-1-2", { createdAt: T.jan20 }), // late
        makeChild("E-1-3", { createdAt: T.feb1 }), // late
      ],
    });
    const s = computeSignals(epic, T.jun1, CONFIG);
    expect(s.children_total).toBe(3);
    expect(s.children_late).toBe(2);
    expect(s.post_kickoff_children_pct).toBeCloseTo(2 / 3, 6);
  });

  it("counts bug links inside the post-release window only", () => {
    const epic = makeEpic("E-1", {
      baselineDue: T.mar1,
      resolvedAt: T.mar1,
      links: [
        makeLink("BUG-1", { targetType: "Bug", createdAt: T.mar5, resolvedAt: T.mar6 }),
        makeLink("BUG-2", { targetType: "Bug", createdAt: T.mar20, resolvedAt: T.mar21 }), // outside 14d
        makeLink("TASK-1", { targetType: "Task", createdAt: T.mar5 }),
      ],
    });
    const s = computeSignals(epic, T.jun1, CONFIG);
    expect(s.post_release_bugs).toBe(1);

    // Window has not elapsed 9 days after release.
    const sEarly = computeSignals(epic, T.mar10, CONFIG);
    expect(sEarly.post_release_bugs).toBeNull();
  });

  it("detects long-unassigned and churned children", () => {
    const threshold = CONFIG.thresholds;
    const churned = makeChild("C-1", {
      createdAt: T.jan3,
      resolvedAt: T.mar1,
      assignee: "dave",
      assigneeHistory: history([
        [T.jan3, "alice"],
        [T.jan5, "bob"],
        [T.jan8, "carol"],
        [T.jan12, "dave"],
      ]),
    });
    const ev = evaluateChildAssignment(churned, Date.parse(T.mar1), threshold);
    expect(ev.reassignments).toBe(3);
    expect(ev.churn).toBe(true);
    expect(ev.unassigned).toBe(false);

    const longUnassigned = makeChild("C-2", {
      createdAt: T.jan3,
      resolvedAt: T.mar1,
      assignee: "alice",
      assigneeHistory: history([
        [T.jan3, null],
        [T.jan20, "alice"],
      ]),
    });
    const ev2 = evaluateChildAssignment(longUnassigned, Date.parse(T.mar1), threshold);
    expect(ev2.unassigned).toBe(true);
    expect(ev2.churn).toBe(false);

    const fine = makeChild("C-3", {
      createdAt: T.jan3,
      resolvedAt: T.mar1,
      assignee: "alice",
      assigneeHistory: history([
        [T.jan3, "alice"],
        [T.jan10, "bob"],
      ]),
    });
    const ev3 = evaluateChildAssignment(fine, Date.parse(T.mar1), threshold);
    expect(ev3.unassigned).toBe(false);
    expect(ev3.churn).toBe(false);
  });

  it("computes unassigned/churn share and returns unknown without history", () => {
    const epic = makeEpic("E-1", {
      children: [
        makeChild("E-1-1", {
          createdAt: T.jan3,
          resolvedAt: T.mar1,
          assignee: "dave",
          assigneeHistory: history([
            [T.jan3, "alice"],
            [T.jan4, "bob"],
            [T.jan5, "carol"],
            [T.jan6, "dave"],
          ]),
        }),
        makeChild("E-1-2", {
          createdAt: T.jan3,
          resolvedAt: T.mar1,
          assignee: "alice",
          assigneeHistory: history([[T.jan3, "alice"]]),
        }),
      ],
    });
    const s = computeSignals(epic, T.jun1, CONFIG);
    expect(s.unassigned_or_churn_share).toBe(0.5);
    expect(s.churn_children).toBe(1);

    const noHistory = makeEpic("E-2", {
      children: [
        makeChild("E-2-1", { assigneeHistory: [], assignee: "alice" }),
        makeChild("E-2-2", { assigneeHistory: [], assignee: null }),
      ],
    });
    expect(computeSignals(noHistory, T.jun1, CONFIG).unassigned_or_churn_share).toBeNull();
  });

  it("detects a late cross-component blocker only when the epic slipped", () => {
    const base = {
      baselineDue: T.mar1,
      resolvedAt: T.mar15,
      components: ["search"],
    };
    const blocked = makeEpic("E-1", {
      ...base,
      links: [makeLink("EXT-1", { type: "is blocked by", targetComponent: "platform" })],
    });
    expect(computeSignals(blocked, T.jun1, CONFIG).cross_component_block).toBe(true);

    const sameComp = makeEpic("E-2", {
      ...base,
      links: [makeLink("EXT-2", { type: "is blocked by", targetComponent: "search" })],
    });
    expect(computeSignals(sameComp, T.jun1, CONFIG).cross_component_block).toBe(false);

    const resolvedInTime = makeEpic("E-3", {
      ...base,
      links: [
        makeLink("EXT-3", {
          type: "is blocked by",
          targetComponent: "platform",
          resolvedAt: "2024-02-20T00:00:00.000Z",
        }),
      ],
    });
    expect(computeSignals(resolvedInTime, T.jun1, CONFIG).cross_component_block).toBe(false);

    const noLinks = makeEpic("E-4", { ...base, links: [] });
    expect(computeSignals(noLinks, T.jun1, CONFIG).cross_component_block).toBeNull();

    const noSlip = makeEpic("E-5", {
      ...base,
      resolvedAt: T.mar1,
      links: [makeLink("EXT-5", { type: "is blocked by", targetComponent: "platform" })],
    });
    expect(computeSignals(noSlip, T.jun1, CONFIG).cross_component_block).toBe(false);

    const noBaseline = makeEpic("E-6", {
      ...base,
      baselineDue: undefined,
      links: [makeLink("EXT-6", { type: "is blocked by", targetComponent: "platform" })],
    });
    expect(computeSignals(noBaseline, T.jun1, CONFIG).cross_component_block).toBeNull();
  });
});

describe("evaluateOutcome", () => {
  it("grades dependency as hit, miss, or unknown", () => {
    const hit = makeEpic("E-1", {
      baselineDue: T.mar1,
      resolvedAt: T.mar15,
      links: [makeLink("EXT-1", { type: "is blocked by", targetComponent: "platform" })],
    });
    expect(evaluateOutcome(hit, "dependencies", T.jun1, CONFIG).outcome).toBe("hit");

    const miss = makeEpic("E-2", {
      baselineDue: T.mar1,
      resolvedAt: T.mar1,
      links: [],
    });
    expect(evaluateOutcome(miss, "dependencies", T.jun1, CONFIG).outcome).toBe("miss");

    const unknown = makeEpic("E-3", { baselineDue: undefined, baselineSource: "none" });
    expect(evaluateOutcome(unknown, "dependencies", T.jun1, CONFIG).outcome).toBe("unknown");
  });

  it("grades scope against the configured threshold", () => {
    const hit = makeEpic("E-1", {
      kickoffAt: T.jan1,
      children: [
        makeChild("E-1-1", { createdAt: T.jan3 }),
        makeChild("E-1-2", { createdAt: T.feb15 }), // 50% late
      ],
    });
    expect(evaluateOutcome(hit, "scope", T.jun1, CONFIG).outcome).toBe("hit");

    const miss = makeEpic("E-2", {
      kickoffAt: T.jan1,
      children: [
        makeChild("E-2-1", { createdAt: T.jan3 }),
        makeChild("E-2-2", { createdAt: T.jan4 }),
        makeChild("E-2-3", { createdAt: T.jan5 }),
        makeChild("E-2-4", { createdAt: T.feb15 }), // 25% late
      ],
    });
    expect(evaluateOutcome(miss, "scope", T.jun1, CONFIG).outcome).toBe("miss");

    const unknown = makeEpic("E-3", { children: [] });
    expect(evaluateOutcome(unknown, "scope", T.jun1, CONFIG).outcome).toBe("unknown");
  });

  it("grades rollback and testing with unknowns never counted as hits", () => {
    const noData = makeEpic("E-1", {
      resolvedAt: T.mar1,
      children: [makeChild("E-1-1", { reopenedCount: undefined })],
      links: [],
    });
    const rbEarly = evaluateOutcome(noData, "rollback", T.mar10, CONFIG);
    expect(rbEarly.outcome).toBe("unknown");
    const testUnknown = evaluateOutcome(noData, "testing", T.jun1, CONFIG);
    expect(testUnknown.outcome).toBe("unknown");

    const reopened = makeEpic("E-2", {
      resolvedAt: T.mar1,
      children: [makeChild("E-2-1", { reopenedCount: 1 })],
      links: [],
    });
    expect(evaluateOutcome(reopened, "testing", T.jun1, CONFIG).outcome).toBe("hit");

    const clean = makeEpic("E-3", {
      resolvedAt: T.mar1,
      children: [makeChild("E-3-1", { reopenedCount: 0 })],
      links: [],
    });
    expect(evaluateOutcome(clean, "testing", T.jun1, CONFIG).outcome).toBe("miss");
    expect(evaluateOutcome(clean, "rollback", T.jun1, CONFIG).outcome).toBe("miss");
  });

  it("does not evaluate signals using children created after asOf", () => {
    const epic = makeEpic("E-1", {
      kickoffAt: T.jan1,
      children: [
        makeChild("E-1-1", { createdAt: T.jan3 }),
        makeChild("E-1-2", { createdAt: T.feb1 }),
      ],
    });
    const early = computeSignals(epic, T.jan10, CONFIG);
    expect(early.children_total).toBe(1);
    expect(early.children_late).toBe(0);
  });

  it("uses a stricter config when thresholds are overridden", () => {
    const strict = makeConfig({ thresholds: { flag_threshold: 0.9, min_evaluable: 10 } });
    expect(strict.thresholds.min_evaluable).toBe(10);
    expect(CONFIG.thresholds.min_evaluable).toBe(4);
  });
});
