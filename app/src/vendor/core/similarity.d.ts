import type { EpicRecord, EpicSnapshot, ShortlistEntry } from "./schema.js";
import type { PremortemConfig, SimilarityConfig } from "./config.js";
export type FeatureSet = {
    projectKey?: string;
    components: string[];
    labels: string[];
    people: string[];
    linkedPages: string[];
    childCount: number;
};
export type SimilarityParts = {
    components: number;
    labels: number;
    people: number;
    linkedPages: number;
    sizeBand: number;
    project: number;
};
export type SimilarityResult = {
    score: number;
    parts: SimilarityParts;
    sharedComponents: string[];
    sharedLabels: string[];
    sharedPeople: string[];
};
/** Jaccard similarity. Empty sets yield 0 so missing data never reads as similarity. */
export declare function jaccard(a: string[], b: string[]): number;
export declare function sizeBand(childCount: number, bands: [number, number]): number;
export declare function targetFeatures(snapshot: EpicSnapshot, asOfIso: string): FeatureSet;
export declare function closedFeatures(record: EpicRecord): FeatureSet;
export declare function scoreFeatures(target: FeatureSet, candidate: FeatureSet, config: SimilarityConfig): SimilarityResult;
export type RankedCandidate = {
    record: EpicRecord;
    similarity: SimilarityResult;
};
export declare function rankCandidates(target: FeatureSet, candidates: EpicRecord[], config: PremortemConfig): RankedCandidate[];
export declare function buildShortlist(target: FeatureSet, candidates: EpicRecord[], config: PremortemConfig): ShortlistEntry[];
