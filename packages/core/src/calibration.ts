import type {
  Citation,
  ConfidenceTier,
  Dimension,
  EpicRecord,
  EvidencePack,
  Grade,
  Outcome,
  Prediction,
  Risk,
  SourceKind,
  ProvenanceOrigin,
} from "./schema.js";
import { DIMENSIONS } from "./schema.js";
import type { PremortemConfig } from "./config.js";
import { evaluateOutcome, signalValuesForStorage } from "./signals.js";
import { parseTime } from "./dates.js";
import { computeTier } from "./tiers.js";

/** Convert the risk flags produced by the evidence engine into stored predictions. */
export function predictionsFromEvidence(
  pack: EvidencePack,
  opts: {
    origin: ProvenanceOrigin;
    epicKey: string;
    projectKey?: string;
    source: SourceKind;
    createdAt: string;
  },
): Prediction[] {
  const out: Prediction[] = [];
  for (const risk of pack.risks) {
    out.push({
      id: `${opts.origin}:${opts.epicKey}:${risk.type}`,
      epicId: opts.epicKey,
      epicKey: opts.epicKey,
      projectKey: opts.projectKey,
      source: opts.source,
      origin: opts.origin,
      asOf: pack.target.asOf,
      riskType: risk.type,
      basis: risk.basis,
      title: risk.title,
      detail: risk.detail,
      rate: risk.rate,
      nEvaluable: risk.nEvaluable,
      nUnknown: risk.nUnknown,
      citations: risk.citations,
      createdAt: opts.createdAt,
    });
  }
  return out;
}

export function predictionFromBacktestRow(
  row: {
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
  },
  createdAt: string,
): Prediction {
  const pred: Prediction = {
    id: `backtest:${row.epicId}:${row.type}`,
    epicId: row.epicId,
    epicKey: row.epicId,
    source: row.source,
    origin: "backtest",
    asOf: row.asOf,
    riskType: row.type,
    basis: row.basis,
    title: row.title ?? `${row.type} risk predicted`,
    detail: row.detail ?? "",
    rate: row.rate,
    nEvaluable: row.nEvaluable,
    nUnknown: row.nUnknown,
    citations: row.citations ?? [],
    createdAt,
    outcome: row.outcome,
    gradedAt: createdAt,
    signalValues: row.signalValues,
    outcomeReason: row.reason,
  };
  return pred;
}

export type GradeEpicResult = {
  predictions: Prediction[];
  grades: Grade[];
  pending: Prediction[];
};

/**
 * Grade stored predictions for one closed epic. Idempotent: already-graded predictions are kept.
 * Predictions whose post-release window has not elapsed stay pending so a later run can grade them.
 */
export function gradePredictionsForEpic(
  epic: EpicRecord,
  predictions: Prediction[],
  asOfIso: string,
  config: PremortemConfig,
): GradeEpicResult {
  const now = new Date().toISOString();
  const resolvedT = parseTime(epic.resolvedAt);
  const asOfT = parseTime(asOfIso) ?? Date.now();
  const grades: Grade[] = [];
  const pending: Prediction[] = [];
  const updated: Prediction[] = [];

  for (const p of predictions) {
    if (p.outcome) {
      updated.push(p);
      continue;
    }
    if (resolvedT === null) {
      const pendingPrediction = { ...p, pendingReason: "Epic is not resolved yet." };
      pending.push(pendingPrediction);
      updated.push(pendingPrediction);
      continue;
    }
    const windowElapsed =
      asOfT >= resolvedT + config.thresholds.post_release_bug_window_days * 86_400_000;
    const res = evaluateOutcome(epic, p.riskType, asOfIso, config);

    if (!windowElapsed && (p.riskType === "rollback" || p.riskType === "testing") && res.outcome !== "hit") {
      const pendingPrediction = { ...p, pendingReason: "Post-release window has not elapsed." };
      pending.push(pendingPrediction);
      updated.push(pendingPrediction);
      continue;
    }

    const grade: Grade = {
      predictionId: p.id,
      outcome: res.outcome,
      signalValues: signalValuesForStorage(res.signals),
      reason: res.reason,
      gradedAt: now,
    };
    grades.push(grade);
    updated.push({
      ...p,
      outcome: res.outcome,
      gradedAt: now,
      signalValues: grade.signalValues,
      outcomeReason: res.reason,
      pendingReason: undefined,
    });
  }

  return { predictions: updated, grades, pending };
}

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

export function summarizePredictions(
  predictions: Prediction[],
  config: PremortemConfig,
  baseRates?: Partial<Record<Dimension, number | null>>,
): TrackRecordSummary {
  const perType: TypeSummary[] = config.riskTypes.map((info) => {
    const rows = predictions.filter((p) => p.riskType === info.id);
    const hits = rows.filter((p) => p.outcome === "hit").length;
    const misses = rows.filter((p) => p.outcome === "miss").length;
    const unknowns = rows.filter((p) => p.outcome === "unknown").length;
    const pending = rows.filter((p) => !p.outcome).length;
    const evaluable = hits + misses;
    const precision = evaluable > 0 ? hits / evaluable : null;
    const baseRate = baseRates?.[info.id] ?? null;
    const lift = precision !== null && baseRate !== null && baseRate > 0 ? precision / baseRate : null;
    const tier = computeTier({ hits, misses }, baseRate, config);
    return {
      type: info.id,
      predicted: rows.length,
      hits,
      misses,
      unknowns,
      pending,
      precision,
      baseRate,
      lift,
      tier,
    };
  });
  const hits = perType.reduce((s, t) => s + t.hits, 0);
  const misses = perType.reduce((s, t) => s + t.misses, 0);
  const unknowns = perType.reduce((s, t) => s + t.unknowns, 0);
  const pending = perType.reduce((s, t) => s + t.pending, 0);
  const total = hits + misses + unknowns + pending;
  const evaluable = hits + misses;
  return {
    total,
    graded: hits + misses + unknowns,
    hits,
    misses,
    unknowns,
    pending,
    precision: evaluable > 0 ? hits / evaluable : null,
    unknownShare: hits + misses + unknowns > 0 ? unknowns / (hits + misses + unknowns) : null,
    perType,
  };
}

export function riskFromPack(pack: EvidencePack, type: Dimension): Risk | undefined {
  return pack.risks.find((r) => r.type === type);
}

export function emptyOutcomeByType(): Record<Dimension, Outcome> {
  const out = {} as Record<Dimension, Outcome>;
  for (const d of DIMENSIONS) out[d] = "unknown";
  return out;
}
