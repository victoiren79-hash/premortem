import type { ConfidenceTier, Dimension, EpicRecord } from "./schema.js";
import type { PremortemConfig, Thresholds } from "./config.js";
import { riskTypeInfo } from "./config.js";
import { evaluateOutcome } from "./signals.js";
import { buildHitCitations } from "./evidence.js";
import { computeTier } from "./tiers.js";
import { normalizeKey } from "./schema.js";
import { parseTime } from "./dates.js";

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
export function computeRiskPatterns(input: ComputeRiskPatternsInput): RiskPatternsResult {
  const { component, records, config } = input;
  const asOf = input.asOf ?? new Date().toISOString();
  const asOfT = parseTime(asOf) ?? Date.now();
  const limit = Math.max(1, Math.min(input.limit ?? 3, 10));
  const threshold = config.thresholds;

  const closed = records.filter((r) => {
    const t = parseTime(r.resolvedAt);
    return t !== null && t <= asOfT;
  });
  const comp = normalizeKey(component);
  const matching = closed.filter((r) => r.components.some((c) => normalizeKey(c) === comp));

  if (matching.length < threshold.min_precedent) {
    return {
      component,
      mode: "insufficient_precedent",
      n_precedent: matching.length,
      n_closed_history: closed.length,
      patterns: [],
      thresholds: { ...threshold },
      generatedAt: asOf,
      note: `Insufficient precedent: ${matching.length} closed epics match component "${component}" (need at least ${threshold.min_precedent}). Run structural checks instead of inferring patterns.`,
    };
  }

  // Organisation-wide base rates across all closed history.
  const orgStats: Record<Dimension, { hits: number; misses: number }> = {} as Record<
    Dimension,
    { hits: number; misses: number }
  >;
  for (const info of config.riskTypes) orgStats[info.id] = { hits: 0, misses: 0 };
  for (const record of closed) {
    for (const info of config.riskTypes) {
      const res = evaluateOutcome(record, info.id, asOf, config);
      if (res.outcome === "hit") orgStats[info.id].hits++;
      else if (res.outcome === "miss") orgStats[info.id].misses++;
    }
  }

  const order = config.riskTypes.map((r) => r.id);
  const patterns: RiskPattern[] = [];

  for (const info of config.riskTypes) {
    const type = info.id;
    const hitsList: Array<{ record: EpicRecord; result: ReturnType<typeof evaluateOutcome> }> = [];
    let hits = 0;
    let misses = 0;
    let unknowns = 0;
    for (const record of matching) {
      const res = evaluateOutcome(record, type, asOf, config);
      if (res.outcome === "hit") {
        hits++;
        hitsList.push({ record, result: res });
      } else if (res.outcome === "miss") misses++;
      else unknowns++;
    }
    const nEval = hits + misses;
    const rate = nEval > 0 ? hits / nEval : null;
    const org = orgStats[type];
    const orgN = org.hits + org.misses;
    const baseRate = orgN > 0 ? org.hits / orgN : null;
    const lift = rate !== null && baseRate !== null && baseRate > 0 ? rate / baseRate : null;

    // Most recent hit examples first.
    hitsList.sort((a, b) => {
      const ta = parseTime(a.record.resolvedAt) ?? 0;
      const tb = parseTime(b.record.resolvedAt) ?? 0;
      return tb - ta;
    });
    const citations: PatternCitation[] = [];
    for (const h of hitsList) {
      const cs = buildHitCitations(h.record, type, h.result, asOf, config);
      for (const c of cs) {
        if (citations.some((x) => x.key === c.key)) continue;
        citations.push({ key: c.key, url: c.url, signal: c.signal, epic: h.record.id });
        if (citations.length >= limit) break;
      }
      if (citations.length >= limit) break;
    }

    patterns.push({
      type,
      label: info.label,
      rate,
      hits,
      misses,
      unknowns,
      n_evaluable: nEval,
      n_unknown: unknowns,
      base_rate: baseRate,
      lift,
      tier: computeTier({ hits, misses }, baseRate, config),
      citations,
    });
  }

  patterns.sort((a, b) => {
    if (a.rate === null && b.rate === null) return order.indexOf(a.type) - order.indexOf(b.type);
    if (a.rate === null) return 1;
    if (b.rate === null) return -1;
    if (b.rate !== a.rate) return b.rate - a.rate;
    return order.indexOf(a.type) - order.indexOf(b.type);
  });

  return {
    component,
    mode: "precedent",
    n_precedent: matching.length,
    n_closed_history: closed.length,
    patterns,
    thresholds: { ...threshold },
    generatedAt: asOf,
    note: `Rates are computed over ${matching.length} closed epics with component "${component}". Base rate is the organisation-wide rate across ${closed.length} closed epics. Unknown outcomes are excluded from rates but counted, and are never treated as hits.`,
  };
}

export function patternLabel(pattern: RiskPattern, config: PremortemConfig): string {
  return riskTypeInfo(config, pattern.type).label;
}
