import type { Child, Dimension, EpicRecord, Outcome } from "./schema.js";
import type { PremortemConfig, Thresholds } from "./config.js";
import { addDaysIso } from "./dates.js";
export type SignalEpic = Pick<EpicRecord, "components" | "children" | "links" | "kickoffAt" | "baselineDue" | "resolvedAt">;
export type Signals = {
    slip_days: number | null;
    reopened_count: number | null;
    /** Share of all children created after kickoff + grace window (0..1). */
    post_kickoff_children_pct: number | null;
    post_release_bugs: number | null;
    /** Share of children unassigned too long or reassigned too often (0..1). */
    unassigned_or_churn_share: number | null;
    unassigned_children: number | null;
    churn_children: number | null;
    cross_component_block: boolean | null;
    children_total: number;
    children_late: number;
};
export type AssignmentEval = {
    unassigned: boolean;
    churn: boolean;
    reassignments: number;
    finalAssignee: string | null;
    hasHistory: boolean;
};
/**
 * Evaluate a child's ownership at `asOf`.
 *
 * Contract for `assigneeHistory`: when non-empty, the first entry is the initial state at (or before)
 * child creation, and later entries are state changes.
 */
export declare function evaluateChildAssignment(child: Child, asOfT: number, thresholds: Thresholds): AssignmentEval;
export declare function computeSignals(epic: SignalEpic, asOfIso: string, config: PremortemConfig): Signals;
export declare function pct(value: number | null | undefined, digits?: number): string;
export declare function signalSummary(type: Dimension, s: Signals, config: PremortemConfig): string;
export type OutcomeResult = {
    type: Dimension;
    outcome: Outcome;
    reason: string;
    signals: Signals;
};
export declare function evaluateOutcome(epic: SignalEpic, type: Dimension, asOfIso: string, config: PremortemConfig): OutcomeResult;
export declare function signalValuesForStorage(s: Signals): Record<string, number | boolean | null>;
export { addDaysIso };
