import type { Citation, ConfidenceTier, Dimension, EpicRecord, EvidenceMode, Outcome, Prediction, RiskBasis, SourceKind } from "./schema.js";
import type { PremortemConfig, SimilarityConfig, Thresholds } from "./config.js";
export type BacktestProtocol = "rolling" | "holdout";
export type BacktestOptions = {
    now?: string;
    /**
     * "rolling" (default): replay every usable closed epic as of its own planning cutoff, using
     * only epics resolved earlier. "holdout": evaluate only the most recent testFraction of epics.
     */
    protocol?: BacktestProtocol;
    testFraction?: number;
};
export type BacktestRow = {
    epicId: string;
    epicTitle: string;
    projectKey?: string;
    source: SourceKind;
    sourceUrl?: string;
    kickoffAt: string;
    resolvedAt: string;
    /** The planning cutoff used for this replay (kickoff or when the delivery baseline became known). */
    asOf: string;
    type: Dimension;
    predicted: boolean;
    basis?: RiskBasis;
    riskTitle?: string;
    riskDetail?: string;
    rate?: number;
    nEvaluable?: number;
    nUnknown?: number;
    citations?: Citation[];
    outcome: Outcome;
    reason: string;
    signalValues: Record<string, number | boolean | null>;
    mode: EvidenceMode;
};
export type TypeBacktestMetrics = {
    type: Dimension;
    label: string;
    evaluatedEpics: number;
    baseEvaluable: number;
    baseHits: number;
    baseMisses: number;
    baseUnknown: number;
    baseRate: number | null;
    flagged: number;
    flaggedHits: number;
    flaggedMisses: number;
    flaggedUnknown: number;
    precision: number | null;
    lift: number | null;
    unknownShare: number | null;
    /** Share of evaluated epics where precedent mode was available (at least min_precedent comparable epics). */
    coverage: number;
    sizeBaselineFlagged: number;
    sizeBaselineEvaluable: number;
    sizeBaselinePrecision: number | null;
    tier: ConfidenceTier;
};
export type BacktestOverall = {
    testEpics: number;
    precedentEpics: number;
    flagged: number;
    flaggedHits: number;
    flaggedMisses: number;
    flaggedUnknown: number;
    precision: number | null;
    /** Outcome counts over the precedent-mode test epics (the population a prediction could be made for). */
    baseEvaluable: number;
    baseHits: number;
    baseMisses: number;
    baseUnknown: number;
    baseRate: number | null;
    lift: number | null;
    unknownShare: number | null;
    coverage: number;
    sizeBaselinePrecision: number | null;
};
export type BacktestResult = {
    meta: {
        generatedAt: string;
        protocol: BacktestProtocol;
        closedEpics: number;
        usableClosedEpics: number;
        testEpics: number;
        testFraction: number;
        firstTestCutoff?: string;
        lastTestCutoff?: string;
        sources: Record<string, number>;
        precedentEpics: number;
        structuralOnlyEpics: number;
        thresholds: Thresholds;
        similarity: SimilarityConfig;
    };
    overall: BacktestOverall;
    perType: Record<Dimension, TypeBacktestMetrics>;
    rows: BacktestRow[];
};
export type BacktestSelection = {
    closed: EpicRecord[];
    usable: EpicRecord[];
    test: EpicRecord[];
    testFraction: number;
    protocol: BacktestProtocol;
    now: string;
};
/**
 * Select the epics to replay. Epics are ordered by their planning cutoff (kickoff, or the moment
 * their delivery baseline became known if later, always strictly before resolution).
 * - rolling: every usable closed epic is replayed at its own cutoff (no leakage by construction)
 * - holdout: only the most recent fraction of usable closed epics are replayed
 */
export declare function selectBacktestEpics(records: EpicRecord[], config: PremortemConfig, options?: BacktestOptions): BacktestSelection;
/**
 * Time-forward replay backtest.
 *
 * For every evaluated epic, Premortem runs as of the epic's planning cutoff using only epics closed
 * strictly before that moment (enforced inside challengeAt). Predictions are then graded against
 * the epic's actual outcomes. Epics with fewer than min_precedent comparable closed epics run in
 * structural mode and emit no precedent-based prediction; they are not counted in the base rate,
 * so flagged precision is compared with the base rate of the same testable population.
 */
export declare function runBacktest(records: EpicRecord[], config: PremortemConfig, options?: BacktestOptions): BacktestResult;
/** Convert predicted backtest rows into stored prediction records (origin: backtest). */
export declare function backtestPredictions(result: BacktestResult, createdAt?: string): Prediction[];
export declare function baseRatesFromBacktest(result: BacktestResult): Record<Dimension, number | null>;
