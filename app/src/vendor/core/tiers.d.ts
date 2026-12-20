import type { ConfidenceTier } from "./schema.js";
import type { PremortemConfig } from "./config.js";
export type TierStats = {
    hits: number;
    misses: number;
};
/**
 * Confidence tier for a risk type, derived from graded predictions and the base rate.
 * - reliable: enough graded predictions, rate >= min, and lift >= configured lift
 * - weak: enough graded predictions and at/above the base rate but below reliable lift
 * - unproven: too few graded predictions or below the base rate
 */
export declare function computeTier(stats: TierStats, baseRate: number | null | undefined, config: PremortemConfig): ConfidenceTier;
export declare function tierLabel(tier: ConfidenceTier | undefined): string;
export declare function tierDescription(tier: ConfidenceTier | undefined, config: PremortemConfig): string;
