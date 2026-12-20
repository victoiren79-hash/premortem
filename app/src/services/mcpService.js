import {
  challengeAt,
  computeRiskPatterns,
  readinessFromVerdicts,
  riskTypeInfo,
} from "../vendor/core/index.js";
import { assertIssueKey } from "./validation.js";
import { fetchLiveEpic } from "./liveEpic.js";
import { graphContextFromItem } from "./teamworkGraph.js";
import { attachTiersToPack, historySourceLabel } from "./challengeService.js";
import {
  getBacktestSummary,
  getHistoryManifest,
  getSession,
  loadHistory,
} from "./storage.js";

function formatRate(value) {
  return value === null || value === undefined ? "n/a" : `${Math.round(value * 100)}%`;
}

/**
 * MCP tool: get_risk_patterns(component, limit?)
 * Aggregates real failure rates over closed epics that contain the component. Read-only.
 */
export async function getRiskPatterns(ctx, payload = {}) {
  const component = String(payload.component ?? "").trim();
  if (!component) throw new Error("component is required");
  const rawLimit = Number(payload.limit);
  const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(10, Math.floor(rawLimit))) : 3;
  const asOf = ctx.nowIso();

  const records = await loadHistory(ctx.store);
  const result = computeRiskPatterns({ component, limit, asOf, records, config: ctx.config });
  const manifest = await getHistoryManifest(ctx.store);

  let summary;
  if (result.mode === "insufficient_precedent") {
    summary = `${result.note} The site currently has ${manifest.total} closed epic(s) in Premortem history.`;
  } else {
    const parts = result.patterns.map(
      (p) => `${p.label}: ${formatRate(p.rate)} (${p.hits}/${p.n_evaluable}, ${p.n_unknown} unknown)`,
    );
    summary = `Across ${result.n_precedent} closed epics with component "${component}": ${parts.join("; ")}. Rates exclude unknown outcomes, which are never counted as hits.`;
  }

  return {
    ...result,
    data_source: historySourceLabel(manifest.bySource, manifest.total),
    n_closed_history: manifest.total,
    summary,
  };
}

/**
 * MCP tool: premortem_review(epic)
 * Returns the evidence-based readiness review for an epic, using a stored challenge session when
 * one exists (with answers/verdicts/brief link), otherwise an evidence-only preview. Read-only.
 */
export async function premortemReview(ctx, payload = {}) {
  const epicKey = assertIssueKey(payload.epic ?? payload.epicKey ?? payload.issueKey);
  const now = ctx.nowIso();
  const backtest = await getBacktestSummary(ctx.store);
  const session = await getSession(ctx.store, epicKey);

  let pack;
  let title;
  let verdicts = null;
  let briefUrl = null;
  let provenance;
  let connectedContext = session?.graphContext ?? null;

  if (session && session.pack) {
    pack = session.pack;
    title = session.epicRecord?.title ?? epicKey;
    verdicts = session.verdicts ?? null;
    briefUrl = session.confirm?.pageUrl ?? null;
    provenance = "Live challenge (stored session)";
  } else {
    const history = await loadHistory(ctx.store);
    const epic = await fetchLiveEpic(ctx.jira, epicKey, {
      maxChildChangelogs: 20,
      maxTargets: 20,
    });
    pack = challengeAt(epic, now, history, ctx.config, { now });
    attachTiersToPack(pack, backtest, ctx.config);
    title = epic.title;
    provenance = "Evidence preview (epic has not been challenged in Premortem yet)";
    if (ctx.graph?.getIssue && epic.externalId) {
      try {
        const graphItem = await ctx.graph.getIssue(epic.externalId);
        connectedContext = graphContextFromItem(graphItem, epicKey, now);
      } catch {
        connectedContext = null;
      }
    }
  }

  const readiness = readinessFromVerdicts(verdicts, ctx.config);
  const risks = pack.risks.map((r) => ({
    type: r.type,
    label: riskTypeInfo(ctx.config, r.type).label,
    basis: r.basis,
    title: r.title,
    detail: r.detail,
    rate: r.rate ?? null,
    n_evaluable: r.nEvaluable ?? null,
    n_unknown: r.nUnknown ?? null,
    tier: r.tier ?? "unproven",
    citations: (r.citations ?? []).map((c) => ({ key: c.key, url: c.url ?? null, signal: c.signal })),
    structural_findings: (r.structuralFindings ?? []).map((f) => ({
      code: f.code,
      label: f.label,
      detail: f.detail,
    })),
  }));
  const openItems = readiness.openItems.map((o) => ({
    dimension: o.dimension,
    label: o.label,
    verdict: o.verdict,
    reason: o.reason ?? null,
  }));

  const precedentRisks = pack.risks.filter((r) => r.basis === "precedent").length;
  const summary =
    pack.mode === "precedent"
      ? `${epicKey}: ${precedentRisks} precedent-based risk(s) flagged from ${pack.history.shortlistCount} comparable closed epics. Readiness: ${Object.entries(
          readiness.readiness,
        )
          .map(([k, v]) => `${k} ${v}`)
          .join(", ")}. ${openItems.length} open item(s).`
      : `${epicKey}: ${pack.history.shortlistCount} comparable closed epics available (minimum ${pack.history.minPrecedent} required), so only structural checks ran. Readiness: ${Object.entries(
          readiness.readiness,
        )
          .map(([k, v]) => `${k} ${v}`)
          .join(", ")}. ${openItems.length} open item(s).`;

  return {
    epic: epicKey,
    epicKey,
    title,
    mode: pack.mode,
    readiness: readiness.readiness,
    dimensions: readiness.dimensions.map((d) => ({
      dimension: d.dimension,
      label: d.label,
      verdict: d.verdict,
      score: d.score,
      reason: d.reason ?? null,
    })),
    topRisks: risks,
    openItems,
    briefUrl,
    provenance,
    history: {
      n_closed_history: pack.history.totalClosed,
      n_shortlist: pack.history.shortlistCount,
      min_precedent: pack.history.minPrecedent,
      by_source: pack.history.sourceSummary,
    },
    thresholds: pack.thresholds,
    connectedContext,
    summary,
  };
}
