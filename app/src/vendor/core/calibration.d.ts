import type { Citation, ConfidenceTier, Dimension, EpicRecord, EvidencePack, Grade, Outcome, Prediction, Risk, SourceKind, ProvenanceOrigin } from "./schema.js";
import type { PremortemConfig } from "./config.js";
/** Convert the risk flags produced by the evidence engine into stored predictions. */
export declare function predictionsFromEvidence(pack: EvidencePack, opts: {
    origin: ProvenanceOrigin;
    epicKey: string;
    projectKey?: string;
    source: SourceKind;
    createdAt: string;
}): Prediction[];
export declare function predictionFromBacktestRow(row: {
    epicId: string;
    source: SourceKind;
    asOf: string;
    type: Dimension;
    basis: "precedent";
    rate?: number;
    nEvaluable?: number;
    nUnknown?: number;
    title?: string;
    detail?: string;
    citations?: Citation[];
    outcome: Outcome;
    reason: string;
    signalValues: Record<string, number | boolean | null>;
}, createdAt: string): Prediction;
export type GradeEpicResult = {
    predictions: Prediction[];
    grades: Grade[];
    pending: Prediction[];
};
/**
 * Grade stored predictions for one closed epic. Idempotent: already-graded predictions are kept.
 * Predictions whose post-release window has not elapsed stay pending so a later run can grade them.
 */
export declare function gradePredictionsForEpic(epic: EpicRecord, predictions: Prediction[], asOfIso: string, config: PremortemConfig): GradeEpicResult;
export type TypeSummary = {
    type: Dimension;
    predicted: number;
    hits: number;
    misses: number;
    unknowns: number;
    pending: number;
    precision: number | null;
    baseRate: number | null;
    lift: number | null;
    tier: ConfidenceTier;
};
export type TrackRecordSummary = {
    total: number;
    graded: number;
    hits: number;
    misses: number;
    unknowns: number;
    pending: number;
    precision: number | null;
    unknownShare: number | null;
    perType: TypeSummary[];
};
export declare function summarizePredictions(predictions: Prediction[], config: PremortemConfig, baseRates?: Partial<Record<Dimension, number | null>>): TrackRecordSummary;
export declare function riskFromPack(pack: EvidencePack, type: Dimension): Risk | undefined;
export declare function emptyOutcomeByType(): Record<Dimension, Outcome>;
