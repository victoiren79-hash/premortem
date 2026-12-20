import type { Dimension } from "./schema.js";
export type Thresholds = {
    post_release_bug_window_days: number;
    post_release_bug_threshold: number;
    kickoff_grace_days: number;
    post_kickoff_children_pct_threshold: number;
    reopened_count_threshold: number;
    unassigned_days_threshold: number;
    reassignment_count_threshold: number;
    churn_share_threshold: number;
    slip_days_min: number;
    flag_threshold: number;
    min_evaluable: number;
    min_precedent: number;
    max_shortlist: number;
    min_similarity: number;
    citations_limit: number;
    tier_min_evaluable: number;
    tier_reliable_lift: number;
    tier_reliable_min_rate: number;
    backtest_test_fraction: number;
};
export type SimilarityWeights = {
    components: number;
    labels: number;
    people: number;
    linkedPages: number;
    sizeBand: number;
    project: number;
};
export type SimilarityConfig = {
    weights: SimilarityWeights;
    size_bands: [number, number];
};
export type KeywordsConfig = {
    rollback_terms: string[];
    test_terms: string[];
    mechanism_terms: string[];
    bug_issue_types: string[];
};
export type RiskTypeInfo = {
    id: Dimension;
    label: string;
    description: string;
    outcomeRule: string;
    structuralChecks: string[];
};
export type PremortemConfig = {
    thresholds: Thresholds;
    similarity: SimilarityConfig;
    keywords: KeywordsConfig;
    riskTypes: RiskTypeInfo[];
};
export declare const DEFAULT_THRESHOLDS: Thresholds;
export declare const DEFAULT_SIMILARITY: SimilarityConfig;
export declare const DEFAULT_KEYWORDS: KeywordsConfig;
export declare const DEFAULT_RISK_TYPES: RiskTypeInfo[];
export declare const DEFAULT_CONFIG: PremortemConfig;
export declare function makeConfig(overrides?: {
    thresholds?: Partial<Thresholds>;
    similarity?: Partial<SimilarityConfig>;
    keywords?: Partial<KeywordsConfig>;
}): PremortemConfig;
export declare function riskTypeInfo(config: PremortemConfig, type: Dimension): RiskTypeInfo;
