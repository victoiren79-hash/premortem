export const DEFAULT_THRESHOLDS = {
    post_release_bug_window_days: 14,
    post_release_bug_threshold: 1,
    kickoff_grace_days: 14,
    post_kickoff_children_pct_threshold: 0.35,
    reopened_count_threshold: 1,
    unassigned_days_threshold: 7,
    reassignment_count_threshold: 3,
    churn_share_threshold: 0.3,
    slip_days_min: 1,
    flag_threshold: 0.4,
    min_evaluable: 4,
    min_precedent: 5,
    max_shortlist: 8,
    min_similarity: 0.15,
    citations_limit: 5,
    tier_min_evaluable: 8,
    tier_reliable_lift: 1.25,
    tier_reliable_min_rate: 0.4,
    backtest_test_fraction: 0.3,
};
export const DEFAULT_SIMILARITY = {
    weights: {
        components: 0.3,
        labels: 0.15,
        people: 0.15,
        linkedPages: 0.1,
        sizeBand: 0.1,
        project: 0.2,
    },
    size_bands: [5, 13],
};
export const DEFAULT_KEYWORDS = {
    rollback_terms: [
        "rollback",
        "roll-back",
        "roll back",
        "revert",
        "backout",
        "back-out",
        "fallback",
        "kill switch",
        "feature flag",
        "runbook",
    ],
    test_terms: ["test", "qa", "verification", "e2e", "unit test", "integration test"],
    mechanism_terms: [
        "runbook",
        "playbook",
        "rollback plan",
        "rollback script",
        "revert plan",
        "feature flag",
        "flag",
        "kill switch",
        "canary",
        "test suite",
        "integration test",
        "e2e test",
        "load test",
        "checklist",
        "dashboard",
        "alert",
        "pipeline",
        "confluence page",
        "design doc",
        "rollback runbook",
        "script",
    ],
    bug_issue_types: ["Bug", "Incident", "Defect", "Regression"],
};
export const DEFAULT_RISK_TYPES = [
    {
        id: "dependencies",
        label: "Dependencies",
        description: "Cross-team or cross-component dependencies that can block delivery.",
        outcomeRule: "Hit when the epic slipped and a linked issue in another component was blocked or late.",
        structuralChecks: ["no_baseline", "no_cross_component_links"],
    },
    {
        id: "scope",
        label: "Scope",
        description: "Work added or changed after kickoff beyond the agreed plan.",
        outcomeRule: "Hit when children added after kickoff exceed the configured share of all children.",
        structuralChecks: ["no_children"],
    },
    {
        id: "ownership",
        label: "Ownership",
        description: "Clear, stable accountability for the epic and every child issue.",
        outcomeRule: "Hit when the share of children that sat unassigned too long or were reassigned repeatedly exceeds the threshold.",
        structuralChecks: ["no_owner", "unassigned_children"],
    },
    {
        id: "rollback",
        label: "Rollback",
        description: "A tested way to undo or contain a failed release.",
        outcomeRule: "Hit when a bug or incident was linked within the post-release window.",
        structuralChecks: ["no_rollback_plan"],
    },
    {
        id: "testing",
        label: "Testing",
        description: "Concrete test coverage that gates release.",
        outcomeRule: "Hit when children were reopened or post-release bugs exceeded the threshold.",
        structuralChecks: ["no_test_signal"],
    },
];
export const DEFAULT_CONFIG = {
    thresholds: DEFAULT_THRESHOLDS,
    similarity: DEFAULT_SIMILARITY,
    keywords: DEFAULT_KEYWORDS,
    riskTypes: DEFAULT_RISK_TYPES,
};
export function makeConfig(overrides) {
    return {
        thresholds: { ...DEFAULT_THRESHOLDS, ...(overrides?.thresholds ?? {}) },
        similarity: {
            weights: { ...DEFAULT_SIMILARITY.weights, ...(overrides?.similarity?.weights ?? {}) },
            size_bands: overrides?.similarity?.size_bands ?? DEFAULT_SIMILARITY.size_bands,
        },
        keywords: { ...DEFAULT_KEYWORDS, ...(overrides?.keywords ?? {}) },
        riskTypes: DEFAULT_RISK_TYPES,
    };
}
export function riskTypeInfo(config, type) {
    return config.riskTypes.find((r) => r.id === type) ?? DEFAULT_RISK_TYPES.find((r) => r.id === type);
}
