import { type Citation, type Dimension, type EpicRecord, type EvidencePack, type Risk, type StructuralFinding } from "./schema.js";
import { type OutcomeResult } from "./signals.js";
import { type PremortemConfig } from "./config.js";
export type ChallengeOptions = {
    /** Timestamp recorded as generatedAt (defaults to asOf for deterministic replay). */
    now?: string;
};
export declare function buildHitCitations(candidate: EpicRecord, type: Dimension, res: OutcomeResult, asOfIso: string, config: PremortemConfig): Citation[];
/**
 * Run the evidence engine for `epic` as of `asOfIso`, using only history that was closed
 * strictly before `asOfIso` as precedent. This is the single code path used by live
 * challenges, replay backtests and MCP review.
 */
export declare function challengeAt(epic: EpicRecord, asOfIso: string, history: EpicRecord[], config: PremortemConfig, options?: ChallengeOptions): EvidencePack;
/** Priority order of dimensions for interrogation: strongest evidence first. */
export declare function dimensionPriority(pack: EvidencePack, config: PremortemConfig): Dimension[];
export declare function riskFor(pack: EvidencePack, type: Dimension): Risk | undefined;
export declare function allCitationMap(pack: EvidencePack): Map<string, Citation>;
export declare function structuralFindingsFor(pack: EvidencePack, type: Dimension): StructuralFinding[];
