/**
 * Pure view-model helpers for the Premortem UI.
 *
 * Keeping state derivation here makes every number and label testable without rendering Forge UI Kit
 * components. Components only render what these helpers return; they never invent metrics.
 */

export const DIMENSION_LABELS = {
  dependencies: "Dependencies",
  scope: "Scope",
  ownership: "Ownership",
  rollback: "Rollback",
  testing: "Testing",
};

export function labelForDimension(dimension, fallback = null) {
  return fallback ?? DIMENSION_LABELS[dimension] ?? String(dimension ?? "Risk");
}

export function emptySummary() {
  return {
    total: 0,
    graded: 0,
    hits: 0,
    misses: 0,
    unknowns: 0,
    pending: 0,
    precision: null,
    unknownShare: null,
    perType: [],
  };
}

/** Counts prediction outcomes from stored prediction rows. Unknown is never folded into hits. */
export function countPredictionOutcomes(predictions = []) {
  const rows = Array.isArray(predictions) ? predictions : [];
  let hits = 0;
  let misses = 0;
  let unknowns = 0;
  let pending = 0;
  for (const p of rows) {
    if (p?.outcome === "hit") hits += 1;
    else if (p?.outcome === "miss") misses += 1;
    else if (p?.outcome === "unknown") unknowns += 1;
    else pending += 1;
  }
  return {
    total: rows.length,
    graded: hits + misses + unknowns,
    hits,
    misses,
    unknowns,
    pending,
  };
}

function modeLabel(mode) {
  return mode === "precedent" ? "Precedent-based" : "Structural only";
}

/** Compact issue-panel status derived exclusively from getEpicState output. */
export function derivePanelSummary(state) {
  if (!state || typeof state !== "object") return null;
  const session = state.session ?? null;
  const history = state.history ?? { total: 0, bySource: {} };
  const historyCount = Number(history.total ?? 0);
  const publicCount = Number(history.bySource?.["public-dataset"] ?? 0);
  const siteCount = Number(history.bySource?.["jira-live"] ?? 0);
  const base = {
    historyCount,
    publicCount,
    siteCount,
    llmEnabled: state.settings?.llmEnabled === true,
    epicKey: state.epicKey ?? null,
  };

  if (!session) {
    return {
      ...base,
      phase: "not_challenged",
      statusLabel: "Not challenged",
      statusAppearance: "default",
      modeLabel: null,
      progress: null,
      counts: null,
      risks: [],
      openItems: [],
    };
  }

  const mode = modeLabel(session.mode);
  if (session.status === "in_challenge") {
    const progress = session.progress ?? {};
    const currentDimension = progress.currentDimension ?? null;
    return {
      ...base,
      phase: "interview",
      statusLabel: "Interview",
      statusAppearance: "information",
      modeLabel: mode,
      progress: {
        current: Math.min(Number(progress.currentIndex ?? 0) + 1, Number(progress.total ?? 5)),
        total: Number(progress.total ?? 5),
        answered: Number(progress.answered ?? 0),
        accepted: Number(progress.accepted ?? 0),
        currentDimension,
        dimensionLabel: currentDimension ? labelForDimension(currentDimension) : "Next question",
      },
      counts: null,
      risks: [],
      openItems: [],
    };
  }

  if (session.status === "briefed") {
    const risks = session.risks ?? [];
    const review = session.review ?? {};
    const approved = risks.filter((r) => (review[r.type]?.decision ?? "approved") === "approved").length;
    const dismissed = risks.filter((r) => review[r.type]?.decision === "dismissed").length;
    const dimensions = session.dimensions ?? [];
    const accepted = dimensions.filter((d) => d.state === "accepted").length;
    const openItems = session.brief?.openItems ?? dimensions.filter((d) => d.state !== "accepted").map((d) => ({
      dimension: d.dimension,
      label: d.label,
      verdict: d.verdict?.verdict ?? null,
      reason: d.verdict?.reason ?? "Not answered.",
    }));
    return {
      ...base,
      phase: "review",
      statusLabel: "Awaiting review",
      statusAppearance: "warning",
      modeLabel: mode,
      progress: {
        current: dimensions.length,
        total: dimensions.length || 5,
        answered: dimensions.length,
        accepted,
        currentDimension: null,
        dimensionLabel: "Review",
      },
      counts: null,
      risks,
      openItems,
      riskCount: risks.length,
      approvedCount: approved,
      dismissedCount: dismissed,
      acceptedDimensions: accepted,
      dimensionCount: dimensions.length || 5,
    };
  }

  // tracking or graded
  const counts = countPredictionOutcomes(session.predictions ?? []);
  const allGraded = counts.total > 0 && counts.pending === 0 && counts.graded === counts.total;
  return {
    ...base,
    phase: allGraded || session.status === "graded" ? "graded" : "tracking",
    statusLabel: allGraded || session.status === "graded" ? "Graded" : "Tracking",
    statusAppearance: allGraded || session.status === "graded" ? "success" : "new",
    modeLabel: mode,
    progress: null,
    counts,
    risks: session.risks ?? [],
    openItems: [],
  };
}

/** Risk review summary for the focused review workspace. */
export function deriveRiskReview(session) {
  const risks = session?.risks ?? [];
  const review = session?.review ?? {};
  const dimensions = session?.dimensions ?? [];
  const acceptedDimensions = dimensions.filter((d) => d.state === "accepted").length;
  const openItems =
    session?.brief?.openItems ??
    dimensions
      .filter((d) => d.state !== "accepted")
      .map((d) => ({
        dimension: d.dimension,
        label: d.label,
        verdict: d.verdict?.verdict ?? null,
        reason: d.verdict?.reason ?? "Not answered.",
      }));
  const cards = risks.map((risk) => {
    const decision = review?.[risk.type]?.decision ?? "approved";
    return {
      risk,
      decision,
      dismissed: decision === "dismissed",
      summary: review?.[risk.type]?.summary || risk.title,
      description: review?.[risk.type]?.description || risk.detail,
      assignee: review?.[risk.type]?.assignee ?? risk.assignee ?? null,
      dismissalReason: review?.[risk.type]?.dismissalReason ?? "",
      label: labelForDimension(risk.type),
      tier: session?.tierByType?.[risk.type] ?? risk.tier ?? "unproven",
    };
  });
  return {
    risks: cards,
    riskCount: cards.length,
    approvedCount: cards.filter((c) => !c.dismissed).length,
    dismissedCount: cards.filter((c) => c.dismissed).length,
    acceptedDimensions,
    dimensionCount: dimensions.length || 0,
    openItems,
    mode: session?.mode ?? "structural",
    modeLabel: modeLabel(session?.mode),
  };
}

/** Track-record page model derived exclusively from getTrackRecord output. */
export function deriveTrackRecordModel(data) {
  if (!data || typeof data !== "object") return null;
  const liveSummary = data.live?.summary ?? emptySummary();
  const backtestSummary = data.backtestPredictions?.summary ?? emptySummary();
  const backtestOverall = data.backtest?.overall ?? null;
  const backtestMeta = data.backtest?.meta ?? null;
  const history = data.history ?? { total: 0, bySource: {} };
  const bySource = history.bySource ?? {};
  const predictions = Array.isArray(data.predictions) ? data.predictions : [];
  const riskTypes = Array.isArray(data.riskTypes) ? data.riskTypes : [];
  const meta = data.meta ?? {};
  const live = data.live ?? {};
  const hasBacktest = Number(backtestSummary.total ?? 0) > 0;
  const hasLive = Number(liveSummary.total ?? 0) > 0;
  return {
    projectKey: data.projectKey ?? null,
    liveSummary,
    backtestSummary,
    backtestOverall,
    backtestMeta,
    predictions,
    riskTypes,
    meta,
    docs: data.docs ?? {},
    history,
    publicCount: Number(bySource["public-dataset"] ?? 0),
    siteCount: Number(bySource["jira-live"] ?? 0),
    historyTotal: Number(history.total ?? 0),
    hasBacktest,
    hasLive,
    liveTotalAllProjects: Number(live.totalLivePredictions ?? liveSummary.total ?? 0),
    liveProjectPredictions: Number(live.projectPredictions ?? liveSummary.total ?? 0),
    backtestCoverage: backtestOverall?.coverage ?? null,
    backtestBaseRate: backtestOverall?.baseRate ?? null,
    backtestLift: backtestOverall?.lift ?? null,
    evaluatedEpics:
      backtestMeta?.testEpics ?? backtestMeta?.usableClosedEpics ?? backtestMeta?.closedEpics ?? null,
    precedentEpics: backtestMeta?.precedentEpics ?? null,
    llmEnabled: meta.llmEnabled === true,
  };
}

/** Filter predictions for the track-record list without mutating or hiding source labels. */
export function filterPredictions(predictions = [], { originFilter = "all", typeFilter = "all" } = {}) {
  return (Array.isArray(predictions) ? predictions : []).filter((p) => {
    if (originFilter === "public-data") {
      if (p?.sourceKind !== "public-dataset" && p?.dataSourceLabel !== "Backtest (public data)") return false;
    } else if (originFilter !== "all" && p?.origin !== originFilter) {
      return false;
    }
    if (typeFilter !== "all" && p?.riskType !== typeFilter) return false;
    return true;
  });
}

export function riskTypeLabel(riskTypes = [], type) {
  return riskTypes.find((r) => r.id === type)?.label ?? labelForDimension(type);
}
