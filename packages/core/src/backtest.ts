import type {
  Citation,
  ConfidenceTier,
  Dimension,
  EpicRecord,
  EvidenceMode,
  Outcome,
  Prediction,
  RiskBasis,
  SourceKind,
} from "./schema.js";
import type { PremortemConfig, SimilarityConfig, Thresholds } from "./config.js";
import { challengeAt } from "./evidence.js";
import { evaluateOutcome, signalValuesForStorage } from "./signals.js";
import { computeTier } from "./tiers.js";
import { parseTime } from "./dates.js";
import { predictionFromBacktestRow } from "./calibration.js";
import { planningCutoffIso } from "./schema.js";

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
export function selectBacktestEpics(
  records: EpicRecord[],
  config: PremortemConfig,
  options: BacktestOptions = {},
): BacktestSelection {
  const now = options.now ?? new Date().toISOString();
  const protocol: BacktestProtocol = options.protocol ?? "rolling";
  const closed = records.filter(
    (r) => r.resolvedAt && parseTime(r.resolvedAt) !== null && parseTime(r.kickoffAt) !== null,
  );
  const usable = closed.filter((r) => {
    const k = parseTime(r.kickoffAt);
    const res = parseTime(r.resolvedAt);
    if (k === null || res === null || res < k || r.children.length === 0) return false;
    // The replay moment must be strictly before resolution, or the outcome would already be known.
    return parseTime(planningCutoffIso(r))! < res;
  });
  const sorted = [...usable].sort((a, b) => {
    const d = parseTime(planningCutoffIso(a))! - parseTime(planningCutoffIso(b))!;
    if (d !== 0) return d;
    return a.id.localeCompare(b.id);
  });
  let test = sorted;
  let testFraction = 1;
  if (protocol === "holdout") {
    testFraction = options.testFraction ?? config.thresholds.backtest_test_fraction;
    const testCount = Math.max(1, Math.min(sorted.length, Math.round(sorted.length * testFraction)));
    test = testCount > 0 ? sorted.slice(sorted.length - testCount) : [];
  }
  return { closed, usable: sorted, test, testFraction, protocol, now };
}

function rateOf(hits: number, misses: number): number | null {
  const n = hits + misses;
  return n > 0 ? hits / n : null;
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 0 ? (s[mid - 1] + s[mid]) / 2 : s[mid];
}

/**
 * Time-forward replay backtest.
 *
 * For every evaluated epic, Premortem runs as of the epic's planning cutoff using only epics closed
 * strictly before that moment (enforced inside challengeAt). Predictions are then graded against
 * the epic's actual outcomes. Epics with fewer than min_precedent comparable closed epics run in
 * structural mode and emit no precedent-based prediction; they are not counted in the base rate,
 * so flagged precision is compared with the base rate of the same testable population.
 */
export function runBacktest(
  records: EpicRecord[],
  config: PremortemConfig,
  options: BacktestOptions = {},
): BacktestResult {
  const selection = selectBacktestEpics(records, config, options);
  const { test, now } = selection;
  const rows: BacktestRow[] = [];
  let precedentEpics = 0;

  for (const epic of test) {
    const asOf = planningCutoffIso(epic);
    const pack = challengeAt(epic, asOf, records, config, { now });
    if (pack.mode === "precedent") precedentEpics++;

    for (const info of config.riskTypes) {
      const type = info.id;
      const risk = pack.risks.find((r) => r.type === type && r.basis === "precedent");
      const predicted = pack.mode === "precedent" && Boolean(risk);
      const outcomeRes = evaluateOutcome(epic, type, now, config);
      rows.push({
        epicId: epic.id,
        epicTitle: epic.title,
        projectKey: epic.projectKey,
        source: epic.source,
        sourceUrl: epic.sourceUrl,
        kickoffAt: epic.kickoffAt,
        resolvedAt: epic.resolvedAt!,
        asOf,
        type,
        predicted,
        basis: predicted ? "precedent" : undefined,
        riskTitle: predicted ? risk?.title : undefined,
        riskDetail: predicted ? risk?.detail : undefined,
        rate: predicted ? risk?.rate : undefined,
        nEvaluable: predicted ? risk?.nEvaluable : undefined,
        nUnknown: predicted ? risk?.nUnknown : undefined,
        citations: predicted ? risk?.citations : undefined,
        outcome: outcomeRes.outcome,
        reason: outcomeRes.reason,
        signalValues: signalValuesForStorage(outcomeRes.signals),
        mode: pack.mode,
      });
    }
  }

  const testEpicCount = test.length;
  const precedentEpicIds = new Set(rows.filter((r) => r.mode === "precedent").map((r) => r.epicId));
  const precedentEpicRecords = test.filter((e) => precedentEpicIds.has(e.id));
  const medianChildren = median(precedentEpicRecords.map((e) => e.children.length));
  const largeEpicIds = new Set(
    precedentEpicRecords.filter((e) => e.children.length > medianChildren).map((e) => e.id),
  );

  const perType = {} as Record<Dimension, TypeBacktestMetrics>;
  for (const info of config.riskTypes) {
    const type = info.id;
    const typeRows = rows.filter((r) => r.type === type);
    const precedentRows = typeRows.filter((r) => r.mode === "precedent");

    const baseHits = precedentRows.filter((r) => r.outcome === "hit").length;
    const baseMisses = precedentRows.filter((r) => r.outcome === "miss").length;
    const baseUnknown = precedentRows.filter((r) => r.outcome === "unknown").length;
    const baseRate = rateOf(baseHits, baseMisses);

    const flagged = typeRows.filter((r) => r.predicted);
    const fHits = flagged.filter((r) => r.outcome === "hit").length;
    const fMisses = flagged.filter((r) => r.outcome === "miss").length;
    const fUnknown = flagged.filter((r) => r.outcome === "unknown").length;
    const precision = rateOf(fHits, fMisses);
    const lift = precision !== null && baseRate !== null && baseRate > 0 ? precision / baseRate : null;
    const unknownShare = flagged.length > 0 ? fUnknown / flagged.length : null;

    const sizeRows = precedentRows.filter((r) => largeEpicIds.has(r.epicId));
    const sbHits = sizeRows.filter((r) => r.outcome === "hit").length;
    const sbMisses = sizeRows.filter((r) => r.outcome === "miss").length;

    perType[type] = {
      type,
      label: info.label,
      evaluatedEpics: testEpicCount,
      baseEvaluable: baseHits + baseMisses,
      baseHits,
      baseMisses,
      baseUnknown,
      baseRate,
      flagged: flagged.length,
      flaggedHits: fHits,
      flaggedMisses: fMisses,
      flaggedUnknown: fUnknown,
      precision,
      lift,
      unknownShare,
      coverage: testEpicCount > 0 ? precedentEpics / testEpicCount : 0,
      sizeBaselineFlagged: sizeRows.length,
      sizeBaselineEvaluable: sbHits + sbMisses,
      sizeBaselinePrecision: rateOf(sbHits, sbMisses),
      tier: computeTier({ hits: fHits, misses: fMisses }, baseRate, config),
    };
  }

  const precedentRowsAll = rows.filter((r) => r.mode === "precedent");
  const flaggedRows = rows.filter((r) => r.predicted);
  const fHits = flaggedRows.filter((r) => r.outcome === "hit").length;
  const fMisses = flaggedRows.filter((r) => r.outcome === "miss").length;
  const fUnknown = flaggedRows.filter((r) => r.outcome === "unknown").length;
  const precision = rateOf(fHits, fMisses);

  const baseHits = precedentRowsAll.filter((r) => r.outcome === "hit").length;
  const baseMisses = precedentRowsAll.filter((r) => r.outcome === "miss").length;
  const baseUnknown = precedentRowsAll.filter((r) => r.outcome === "unknown").length;
  const baseRate = rateOf(baseHits, baseMisses);

  const largeRows = precedentRowsAll.filter((r) => largeEpicIds.has(r.epicId));
  const lbHits = largeRows.filter((r) => r.outcome === "hit").length;
  const lbMisses = largeRows.filter((r) => r.outcome === "miss").length;

  const overall: BacktestOverall = {
    testEpics: testEpicCount,
    precedentEpics,
    flagged: flaggedRows.length,
    flaggedHits: fHits,
    flaggedMisses: fMisses,
    flaggedUnknown: fUnknown,
    precision,
    baseEvaluable: baseHits + baseMisses,
    baseHits,
    baseMisses,
    baseUnknown,
    baseRate,
    lift: precision !== null && baseRate !== null && baseRate > 0 ? precision / baseRate : null,
    unknownShare: flaggedRows.length > 0 ? fUnknown / flaggedRows.length : null,
    coverage: testEpicCount > 0 ? precedentEpics / testEpicCount : 0,
    sizeBaselinePrecision: rateOf(lbHits, lbMisses),
  };

  const sources: Record<string, number> = {};
  for (const r of records) sources[r.source] = (sources[r.source] ?? 0) + 1;

  return {
    meta: {
      generatedAt: now,
      protocol: selection.protocol,
      closedEpics: selection.closed.length,
      usableClosedEpics: selection.usable.length,
      testEpics: testEpicCount,
      testFraction: selection.testFraction,
      firstTestCutoff: test[0] ? planningCutoffIso(test[0]) : undefined,
      lastTestCutoff: test[test.length - 1] ? planningCutoffIso(test[test.length - 1]) : undefined,
      sources,
      precedentEpics,
      structuralOnlyEpics: testEpicCount - precedentEpics,
      thresholds: { ...config.thresholds },
      similarity: config.similarity,
    },
    overall,
    perType,
    rows,
  };
}

/** Convert predicted backtest rows into stored prediction records (origin: backtest). */
export function backtestPredictions(result: BacktestResult, createdAt?: string): Prediction[] {
  const stamp = createdAt ?? result.meta.generatedAt;
  return result.rows
    .filter((r) => r.predicted && r.basis === "precedent")
    .map((r) =>
      predictionFromBacktestRow(
        {
          epicId: r.epicId,
          source: r.source,
          asOf: r.asOf,
          type: r.type,
          basis: "precedent",
          rate: r.rate,
          nEvaluable: r.nEvaluable,
          nUnknown: r.nUnknown,
          title: r.riskTitle,
          detail: r.riskDetail,
          citations: r.citations,
          outcome: r.outcome,
          reason: r.reason,
          signalValues: r.signalValues,
        },
        stamp,
      ),
    );
}

export function baseRatesFromBacktest(result: BacktestResult): Record<Dimension, number | null> {
  const out = {} as Record<Dimension, number | null>;
  for (const info of Object.values(result.perType)) out[info.type] = info.baseRate;
  return out;
}
