import type { Citation, ConfidenceTier, Dimension, EvidenceMode, EvidencePack, RiskBasis, ShortlistEntry, StructuralFinding, TypeStats, Verdict } from "./schema.js";
import type { PremortemConfig } from "./config.js";
export declare const PROVENANCE_LABELS: {
    readonly live: "Live";
    readonly backtestReplayed: "Backtest (replayed)";
    readonly backtestPublicData: "Backtest (public data)";
    readonly synthetic: "Synthetic";
};
export type BriefVerdict = {
    dimension: Dimension;
    verdict: Verdict;
    reason?: string;
    questionText?: string;
    answer?: string;
};
export type BriefRiskDecision = {
    type: Dimension;
    decision: "approved" | "dismissed" | "pending";
    summary?: string;
    description?: string;
    assignee?: {
        accountId: string;
        displayName: string;
    } | null;
    dismissalReason?: string;
};
export type BriefDimensionRow = {
    dimension: Dimension;
    label: string;
    verdict: Verdict | null;
    accepted: boolean;
    score: string;
    reason?: string;
    question?: string;
    answer?: string;
};
export type BriefRiskRow = {
    type: Dimension;
    label: string;
    basis: RiskBasis;
    title: string;
    detail: string;
    rate?: number;
    nEvaluable?: number;
    nUnknown?: number;
    nHits?: number;
    tier?: ConfidenceTier;
    citations: Citation[];
    structuralFindings: StructuralFinding[];
    decision: "approved" | "dismissed" | "pending";
    summary: string;
    description: string;
    assignee?: {
        accountId: string;
        displayName: string;
    } | null;
    dismissalReason?: string;
};
export type BriefModel = {
    epicId: string;
    epicTitle: string;
    mode: EvidenceMode;
    asOf: string;
    generatedAt: string;
    provenanceLabel: string;
    dataSourceLabel: string;
    dimensions: BriefDimensionRow[];
    readiness: Record<Dimension, string>;
    openItems: Array<{
        dimension: Dimension;
        label: string;
        verdict: Verdict | null;
        reason?: string;
    }>;
    risks: BriefRiskRow[];
    shortlist: ShortlistEntry[];
    thresholds: Record<string, number>;
    typeStats: Record<Dimension, TypeStats>;
    evidenceCounts: {
        totalClosed: number;
        shortlistCount: number;
        minPrecedent: number;
    };
};
export declare function readinessFromVerdicts(verdicts: Partial<Record<Dimension, BriefVerdict>> | BriefVerdict[] | null | undefined, config: PremortemConfig): {
    dimensions: BriefDimensionRow[];
    readiness: Record<Dimension, string>;
    openItems: Array<{
        dimension: Dimension;
        label: string;
        verdict: Verdict | null;
        reason?: string;
    }>;
};
export declare function buildBriefModel(input: {
    pack: EvidencePack;
    config: PremortemConfig;
    verdicts?: Partial<Record<Dimension, BriefVerdict>> | BriefVerdict[] | null;
    decisions?: BriefRiskDecision[];
    tierByType?: Partial<Record<Dimension, ConfidenceTier>>;
    provenanceLabel: string;
    dataSourceLabel: string;
    generatedAt?: string;
}): BriefModel;
export declare function renderBriefHtml(model: BriefModel, opts?: {
    issueBaseUrl?: string;
}): string;
