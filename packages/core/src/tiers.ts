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
export function computeTier(
  stats: TierStats,
  baseRate: number | null | undefined,
  config: PremortemConfig,
): ConfidenceTier {
  const th = config.thresholds;
  const n = stats.hits + stats.misses;
  if (n < th.tier_min_evaluable) return "unproven";
  const rate = stats.hits / n;
  if (baseRate === null || baseRate === undefined) {
    return rate >= th.tier_reliable_min_rate ? "weak" : "unproven";
  }
  if (baseRate <= 0) {
    return stats.hits >= 3 && rate >= th.tier_reliable_min_rate ? "reliable" : "weak";
  }
  const lift = rate / baseRate;
  if (lift >= th.tier_reliable_lift && rate >= th.tier_reliable_min_rate) return "reliable";
  if (lift >= 1) return "weak";
  return "unproven";
}

export function tierLabel(tier: ConfidenceTier | undefined): string {
  switch (tier) {
    case "reliable":
      return "Reliable";
    case "weak":
      return "Weak";
    case "unproven":
      return "Unproven";
    default:
      return "Unproven";
  }
}

export function tierDescription(tier: ConfidenceTier | undefined, config: PremortemConfig): string {
  const th = config.thresholds;
  switch (tier) {
    case "reliable":
      return `Hit rate beats the base rate by at least ${Math.round((th.tier_reliable_lift - 1) * 100)}% across ${th.tier_min_evaluable}+ graded predictions.`;
    case "weak":
      return `Positive but not clearly better than the base rate yet (${th.tier_min_evaluable}+ graded predictions).`;
    default:
      return `Not enough graded predictions (${th.tier_min_evaluable} required) or below the base rate.`;
  }
}
