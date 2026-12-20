import type {
  Citation,
  ConfidenceTier,
  Dimension,
  EvidenceMode,
  EvidencePack,
  RiskBasis,
  ShortlistEntry,
  StructuralFinding,
  TypeStats,
  Verdict,
} from "./schema.js";
import type { PremortemConfig } from "./config.js";
import { riskTypeInfo } from "./config.js";
import { pct } from "./signals.js";
import { tierLabel } from "./tiers.js";
import { formatDateTime } from "./dates.js";

export const PROVENANCE_LABELS = {
  live: "Live",
  backtestReplayed: "Backtest (replayed)",
  backtestPublicData: "Backtest (public data)",
  synthetic: "Synthetic",
} as const;

export type BriefVerdict = {
  dimension: Dimension;
  verdict: Verdict;
  reason?: string;
  questionText?: string;
  answer?: string;
};

export type BriefRiskDecision = {
  type: Dimension;
  decision: "approved" | "dismissed" | "pending";
  summary?: string;
  description?: string;
  assignee?: { accountId: string; displayName: string } | null;
  dismissalReason?: string;
};

export type BriefDimensionRow = {
  dimension: Dimension;
  label: string;
  verdict: Verdict | null;
  accepted: boolean;
  score: string;
  reason?: string;
  question?: string;
  answer?: string;
};

export type BriefRiskRow = {
  type: Dimension;
  label: string;
  basis: RiskBasis;
  title: string;
  detail: string;
  rate?: number;
  nEvaluable?: number;
  nUnknown?: number;
  nHits?: number;
  tier?: ConfidenceTier;
  citations: Citation[];
  structuralFindings: StructuralFinding[];
  decision: "approved" | "dismissed" | "pending";
  summary: string;
  description: string;
  assignee?: { accountId: string; displayName: string } | null;
  dismissalReason?: string;
};

export type BriefModel = {
  epicId: string;
  epicTitle: string;
  mode: EvidenceMode;
  asOf: string;
  generatedAt: string;
  provenanceLabel: string;
  dataSourceLabel: string;
  dimensions: BriefDimensionRow[];
  readiness: Record<Dimension, string>;
  openItems: Array<{ dimension: Dimension; label: string; verdict: Verdict | null; reason?: string }>;
  risks: BriefRiskRow[];
  shortlist: ShortlistEntry[];
  thresholds: Record<string, number>;
  typeStats: Record<Dimension, TypeStats>;
  evidenceCounts: { totalClosed: number; shortlistCount: number; minPrecedent: number };
};

export function readinessFromVerdicts(
  verdicts: Partial<Record<Dimension, BriefVerdict>> | BriefVerdict[] | null | undefined,
  config: PremortemConfig,
): {
  dimensions: BriefDimensionRow[];
  readiness: Record<Dimension, string>;
  openItems: Array<{ dimension: Dimension; label: string; verdict: Verdict | null; reason?: string }>;
} {
  const byType = new Map<Dimension, BriefVerdict>();
  if (Array.isArray(verdicts)) {
    for (const v of verdicts) byType.set(v.dimension, v);
  } else if (verdicts) {
    for (const [k, v] of Object.entries(verdicts)) {
      if (v) byType.set(k as Dimension, v);
    }
  }
  const dimensions: BriefDimensionRow[] = [];
  const readiness = {} as Record<Dimension, string>;
  const openItems: Array<{ dimension: Dimension; label: string; verdict: Verdict | null; reason?: string }> = [];
  for (const info of config.riskTypes) {
    const v = byType.get(info.id) ?? null;
    const accepted = v?.verdict === "accepted";
    const score = accepted ? "1/1" : "0/1";
    readiness[info.id] = score;
    dimensions.push({
      dimension: info.id,
      label: info.label,
      verdict: v?.verdict ?? null,
      accepted,
      score,
      reason: v?.reason,
      question: v?.questionText,
      answer: v?.answer,
    });
    if (!accepted) {
      openItems.push({
        dimension: info.id,
        label: info.label,
        verdict: v?.verdict ?? null,
        reason: v?.reason ?? "Not answered.",
      });
    }
  }
  return { dimensions, readiness, openItems };
}

export function buildBriefModel(input: {
  pack: EvidencePack;
  config: PremortemConfig;
  verdicts?: Partial<Record<Dimension, BriefVerdict>> | BriefVerdict[] | null;
  decisions?: BriefRiskDecision[];
  tierByType?: Partial<Record<Dimension, ConfidenceTier>>;
  provenanceLabel: string;
  dataSourceLabel: string;
  generatedAt?: string;
}): BriefModel {
  const { pack, config } = input;
  const decisionMap = new Map<Dimension, BriefRiskDecision>();
  for (const d of input.decisions ?? []) decisionMap.set(d.type, d);

  const { dimensions, readiness, openItems } = readinessFromVerdicts(input.verdicts, config);

  const risks: BriefRiskRow[] = pack.risks.map((r) => {
    const d = decisionMap.get(r.type);
    return {
      type: r.type,
      label: riskTypeInfo(config, r.type).label,
      basis: r.basis,
      title: r.title,
      detail: r.detail,
      rate: r.rate,
      nEvaluable: r.nEvaluable,
      nUnknown: r.nUnknown,
      nHits: r.nHits,
      tier: input.tierByType?.[r.type],
      citations: r.citations,
      structuralFindings: r.structuralFindings,
      decision: d?.decision ?? "approved",
      summary: d?.summary ?? r.title,
      description: d?.description ?? r.detail,
      assignee: d?.assignee ?? null,
      dismissalReason: d?.dismissalReason,
    };
  });

  return {
    epicId: pack.target.id,
    epicTitle: pack.target.title,
    mode: pack.mode,
    asOf: pack.target.asOf,
    generatedAt: input.generatedAt ?? pack.generatedAt,
    provenanceLabel: input.provenanceLabel,
    dataSourceLabel: input.dataSourceLabel,
    dimensions,
    readiness,
    openItems,
    risks,
    shortlist: pack.shortlist,
    thresholds: pack.thresholds,
    typeStats: pack.typeStats,
    evidenceCounts: {
      totalClosed: pack.history.totalClosed,
      shortlistCount: pack.history.shortlistCount,
      minPrecedent: pack.history.minPrecedent,
    },
  };
}

function escapeHtml(value: string | undefined | null): string {
  if (value === null || value === undefined) return "";
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function linkFor(key: string, url: string | undefined, issueBaseUrl: string | undefined): string {
  const href = url ?? (issueBaseUrl ? `${issueBaseUrl.replace(/\/$/, "")}/browse/${encodeURIComponent(key)}` : undefined);
  const label = escapeHtml(key);
  return href ? `<a href="${escapeHtml(href)}">${label}</a>` : `<code>${label}</code>`;
}

export function renderBriefHtml(model: BriefModel, opts: { issueBaseUrl?: string } = {}): string {
  const parts: string[] = [];
  const issueBaseUrl = opts.issueBaseUrl;
  parts.push(`<h1>Premortem readiness brief: ${escapeHtml(model.epicId)}</h1>`);
  parts.push(`<p><strong>${escapeHtml(model.epicTitle)}</strong></p>`);
  parts.push(
    `<p><strong>Mode:</strong> ${
      model.mode === "precedent"
        ? "Precedent-based (evidence from comparable closed epics)"
        : "Structural only: insufficient precedent"
    }<br/><strong>Provenance:</strong> ${escapeHtml(model.provenanceLabel)}<br/><strong>Data source:</strong> ${escapeHtml(
      model.dataSourceLabel,
    )}<br/><strong>As of:</strong> ${escapeHtml(model.asOf)}<br/><strong>Generated:</strong> ${escapeHtml(
      formatDateTime(model.generatedAt),
    )}</p>`,
  );
  if (model.mode === "structural") {
    parts.push(
      `<p><em>Fewer than ${model.evidenceCounts.minPrecedent} comparable closed epics were available, so no precedent-based risks were emitted. Only structural checks were run.</em></p>`,
    );
  }

  parts.push(`<h2>Readiness</h2>`);
  parts.push(
    `<table><tbody><tr><th>Dimension</th><th>Score</th><th>Verdict</th><th>Reason</th></tr>${model.dimensions
      .map(
        (d) =>
          `<tr><td>${escapeHtml(d.dimension)}</td><td>${escapeHtml(d.score)}</td><td>${escapeHtml(
            d.verdict ?? "unanswered",
          )}</td><td>${escapeHtml(d.reason ?? "")}</td></tr>`,
      )
      .join("")}</tbody></table>`,
  );

  parts.push(`<h2>Open items</h2>`);
  if (model.openItems.length === 0) {
    parts.push(`<p>No open items: every readiness dimension was answered with a specific owner, date, or mechanism.</p>`);
  } else {
    parts.push(
      `<ul>${model.openItems
        .map(
          (o) =>
            `<li><strong>${escapeHtml(o.dimension)}</strong> — ${escapeHtml(o.verdict ?? "unanswered")}: ${escapeHtml(
              o.reason ?? "Not answered.",
            )}</li>`,
        )
        .join("")}</ul>`,
    );
  }

  parts.push(`<h2>Risks</h2>`);
  if (model.risks.length === 0) {
    parts.push(`<p>No risks were flagged for this epic.</p>`);
  }
  for (const risk of model.risks) {
    const basisLabel =
      risk.basis === "precedent"
        ? `Precedent${risk.rate !== undefined ? ` — ${pct(risk.rate)} of ${risk.nEvaluable} comparable epics` : ""}`
        : "Structural, no precedent";
    parts.push(`<h3>${escapeHtml(risk.label)} — ${escapeHtml(risk.summary)}</h3>`);
    parts.push(`<p><strong>Basis:</strong> ${escapeHtml(basisLabel)}`);
    if (risk.tier) parts.push(` | <strong>Confidence tier:</strong> ${escapeHtml(tierLabel(risk.tier))}`);
    parts.push(` | <strong>Decision:</strong> ${escapeHtml(risk.decision)}</p>`);
    parts.push(`<p>${escapeHtml(risk.description)}</p>`);
    if (risk.basis === "precedent" && risk.rate !== undefined && risk.nEvaluable !== undefined) {
      parts.push(
        `<p>Hit ${risk.nHits ?? 0} of ${risk.nEvaluable} evaluable epics (${pct(risk.rate)}); ${
          risk.nUnknown ?? 0
        } had insufficient data and count as unknown, never as hits.</p>`,
      );
    }
    if (risk.structuralFindings.length) {
      parts.push(
        `<p><strong>Structural checks:</strong></p><ul>${risk.structuralFindings
          .map((f) => `<li>${escapeHtml(f.label)}: ${escapeHtml(f.detail)}</li>`)
          .join("")}</ul>`,
      );
    }
    if (risk.citations.length) {
      parts.push(
        `<p><strong>Evidence:</strong></p><ul>${risk.citations
          .map((c) => `<li>${linkFor(c.key, c.url, issueBaseUrl)} — ${escapeHtml(c.signal)}</li>`)
          .join("")}</ul>`,
      );
    }
    if (risk.assignee) {
      parts.push(`<p><strong>Owner:</strong> ${escapeHtml(risk.assignee.displayName)}</p>`);
    }
  }

  const dismissed = model.risks.filter((r) => r.decision === "dismissed");
  if (dismissed.length) {
    parts.push(
      `<h2>Dismissed risks</h2><ul>${dismissed
        .map(
          (r) =>
            `<li><strong>${escapeHtml(r.type)}</strong>: ${escapeHtml(r.summary)} — ${escapeHtml(
              r.dismissalReason ?? "No reason recorded.",
            )}</li>`,
        )
        .join("")}</ul>`,
    );
  }

  if (model.shortlist.length) {
    parts.push(`<h2>Comparable closed epics</h2>`);
    parts.push(
      `<table><tbody><tr><th>Epic</th><th>Title</th><th>Similarity</th><th>Why</th></tr>${model.shortlist
        .map(
          (s) =>
            `<tr><td>${linkFor(s.id, s.sourceUrl, issueBaseUrl)}</td><td>${escapeHtml(s.title)}</td><td>${escapeHtml(
              String(s.score),
            )}</td><td>${escapeHtml(s.reason)}</td></tr>`,
        )
        .join("")}</tbody></table>`,
    );
  }

  parts.push(`<h2>Method and limits</h2>`);
  parts.push(
    `<p>Premortem does not train on a corpus of failed projects. It compares this epic with closed epics in the available Jira history, using only epics resolved before the as-of time${
      model.mode === "precedent" ? "" : " (here, too little precedent was available)"
    }. A precedent risk is flagged when its observed failure rate is at least ${pct(
      model.thresholds.flag_threshold,
    )} across at least ${model.thresholds.min_evaluable} evaluable epics. Unknown outcomes are excluded from the rate and counted separately; they are never treated as hits. Answer acceptance requires a verified owner, concrete date, or named mechanism; length never counts.</p>`,
  );
  parts.push(
    `<p>History used: ${model.evidenceCounts.totalClosed} closed epics; shortlist: ${model.evidenceCounts.shortlistCount} comparable epics. Predictions will be graded when the epic closes using the same outcome signals.</p>`,
  );

  return parts.join("\n");
}
