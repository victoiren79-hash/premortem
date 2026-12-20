import type { ConfidenceTier, Dimension, EpicRecord } from "./schema.js";
import type { PremortemConfig, Thresholds } from "./config.js";
export type PatternCitation = {
    key: string;
    url?: string;
    signal: string;
    epic?: string;
};
export type RiskPattern = {
    type: Dimension;
    label: string;
    rate: number | null;
    hits: number;
    misses: number;
    unknowns: number;
    n_evaluable: number;
    n_unknown: number;
    base_rate: number | null;
    lift: number | null;
    tier: ConfidenceTier;
    citations: PatternCitation[];
};
export type RiskPatternsResult = {
    component: string;
    mode: "precedent" | "insufficient_precedent";
    n_precedent: number;
    n_closed_history: number;
    patterns: RiskPattern[];
    thresholds: Thresholds;
    generatedAt: string;
    note: string;
};
export type ComputeRiskPatternsInput = {
    component: string;
    limit?: number;
    asOf?: string;
    records: EpicRecord[];
    config: PremortemConfig;
};
/**
 * Aggregate historical failure rates for a component from closed epics.
 * Read-only. Never emits patterns below the minimum precedent count.
 */
export declare function computeRiskPatterns(input: ComputeRiskPatternsInput): RiskPatternsResult;
export declare function patternLabel(pattern: RiskPattern, config: PremortemConfig): string;
