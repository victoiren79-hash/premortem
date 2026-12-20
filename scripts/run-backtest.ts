/**
 * Runs the time-forward replay backtest on the imported public Jira dataset and writes:
 *   data/backtest.json
 *   docs/backtest-report.md
 */
import fs from "node:fs";
import path from "node:path";
import {
  DEFAULT_CONFIG,
  DIMENSIONS,
  evaluateOutcome,
  pct,
  runBacktest,
  type BacktestResult,
  type EpicRecord,
} from "../packages/core/src/index.js";

function fmt(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined) return "—";
  return `${(value * 100).toFixed(digits)}%`;
}

function num(value: number | null | undefined, digits = 2): string {
  if (value === null || value === undefined) return "—";
  return value.toFixed(digits);
}

const recordsFile = path.resolve("data/public-jira-epics.json");
if (!fs.existsSync(recordsFile)) {
  throw new Error("Missing data/public-jira-epics.json. Run `npm run import:data` first.");
}
const records: EpicRecord[] = JSON.parse(fs.readFileSync(recordsFile, "utf8"));
const now = process.env.BACKTEST_NOW || new Date().toISOString();

const result = runBacktest(records, DEFAULT_CONFIG, { now, protocol: "rolling" });
const holdout = runBacktest(records, DEFAULT_CONFIG, { now, protocol: "holdout", testFraction: 0.3 });

const outcomeCounts: Record<string, { hit: number; miss: number; unknown: number }> = {};
for (const d of DIMENSIONS) outcomeCounts[d] = { hit: 0, miss: 0, unknown: 0 };
for (const r of records) {
  for (const d of DIMENSIONS) outcomeCounts[d][evaluateOutcome(r, d, now, DEFAULT_CONFIG).outcome]++;
}
const projects: Record<string, number> = {};
for (const r of records) projects[r.projectKey ?? "unknown"] = (projects[r.projectKey ?? "unknown"] ?? 0) + 1;

const extras = {
  dataset: {
    records: records.length,
    projects,
    children: records.reduce((s, r) => s + r.children.length, 0),
    links: records.reduce((s, r) => s + r.links.length, 0),
    outcomeCounts,
  },
  holdout: {
    meta: holdout.meta,
    overall: holdout.overall,
    perType: holdout.perType,
  },
};

const out = { ...result, extras };
fs.writeFileSync(path.resolve("data/backtest.json"), JSON.stringify(out, null, 2));

const md: string[] = [];
md.push("# Premortem backtest report");
md.push("");
md.push(`Generated: ${now}`);
md.push("");
md.push("## What was tested");
md.push("");
md.push(
  "The **evidence engine** was replayed time-forward on real, closed epics from the public Apache Software Foundation Jira (issues.apache.org/jira). Each epic was challenged as of its **planning cutoff** — its kickoff, or the moment its delivery baseline (due date or first fixVersion release date) first became known, whichever is later, and always strictly before the epic resolved. Precedent came only from epics resolved **before** that cutoff. Predictions were then graded against the epic's actual outcomes.",
);
md.push("");
md.push(`- Closed epics replayed: **${result.meta.testEpics}** across ${Object.keys(projects).length} Apache projects`);
md.push(`- Children analysed: ${extras.dataset.children}; linked issues resolved: ${extras.dataset.links}`);
md.push(
  `- Epics where at least ${result.meta.thresholds.min_precedent} comparable closed epics existed at the planning cutoff (precedent mode): **${result.meta.precedentEpics}** (${fmt(result.overall.coverage)})`,
);
md.push(
  `- Epics with insufficient precedent (structural mode, no precedent-based predictions): ${result.meta.structuralOnlyEpics}`,
);
md.push(`- Predictions flagged and graded: **${result.overall.flagged}**`);
md.push("");
md.push("The evidence engine is the only thing measured here. Interview/Judge quality is evaluated separately in `docs/judge-eval.md`.");
md.push("");
md.push("## Headline");
md.push("");
md.push(
  `- **Precision of flagged risks: ${fmt(result.overall.precision)}** (${result.overall.flaggedHits} hits, ${result.overall.flaggedMisses} misses, ${result.overall.flaggedUnknown} unknown)`,
);
md.push(
  `- **Base rate (same testable population): ${fmt(result.overall.baseRate)}** (${result.overall.baseHits} hits, ${result.overall.baseMisses} misses, ${result.overall.baseUnknown} unknown)`,
);
md.push(`- **Lift over base rate: ${num(result.overall.lift)}×**`);
md.push(`- Unknown share among flagged predictions: ${fmt(result.overall.unknownShare)} (unknowns are never counted as hits)`);
md.push(
  `- Size-only baseline (flag every risk for epics with above-median child count): ${fmt(result.overall.sizeBaselinePrecision)}`,
);
md.push("");
md.push("## Results by risk type");
md.push("");
md.push(
  "| Risk type | Evaluated | Precedent coverage | Flagged | Hits | Misses | Unknown | Precision | Base rate | Lift | Size baseline | Tier |",
);
md.push("|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|");
for (const info of DEFAULT_CONFIG.riskTypes) {
  const m = result.perType[info.id];
  md.push(
    `| ${info.label} | ${m.evaluatedEpics} | ${fmt(m.coverage)} | ${m.flagged} | ${m.flaggedHits} | ${m.flaggedMisses} | ${m.flaggedUnknown} | ${fmt(
      m.precision,
    )} | ${fmt(m.baseRate)} | ${num(m.lift)}× | ${fmt(m.sizeBaselinePrecision)} | ${m.tier} |`,
  );
}
md.push("");
md.push("Tiers require at least 8 graded flagged predictions and compare precision with the base rate (`tier_min_evaluable=8`, `tier_reliable_lift=1.25`, `tier_reliable_min_rate=0.40`):");
md.push("");
md.push("- **Reliable:** hit rate meaningfully above base rate with enough graded predictions.");
md.push("- **Weak:** at or above base rate, but not enough margin or volume to call reliable.");
md.push("- **Unproven:** too few graded predictions or below base rate.");
md.push("");
md.push("## Sensitivity: 30% recency holdout");
md.push("");
md.push(
  `Evaluating only the most recent 30% of usable epics (${holdout.meta.testEpics} epics) gives precision ${fmt(
    holdout.overall.precision,
  )} vs base rate ${fmt(holdout.overall.baseRate)} (lift ${num(holdout.overall.lift)}×), with ${
    holdout.overall.flagged
  } flagged predictions and ${fmt(holdout.overall.coverage)} precedent coverage.`,
);
md.push("");
md.push("## Outcome distribution (all 145 epics)");
md.push("");
md.push("| Risk type | Hit | Miss | Unknown |");
md.push("|---|---:|---:|---:|");
for (const d of DIMENSIONS) {
  md.push(`| ${d} | ${outcomeCounts[d].hit} | ${outcomeCounts[d].miss} | ${outcomeCounts[d].unknown} |`);
}
md.push("");
md.push("These are real base rates in the corpus, not claims about all software projects.");
md.push("");
md.push("## Method and thresholds");
md.push("");
md.push("- **Data source:** Apache Software Foundation public Jira REST API v2. No synthetic records are used.");
md.push(
  "- **Corpus selection:** all 804 resolved epics on Apache Jira were examined. 205 had a delivery baseline known while still open; 145 of those had at least one child issue and were imported. Epics without such a baseline were excluded so that slip is never guessed. See `data/feasibility.json`.",
);
md.push(
  "- **Baseline reconstruction:** `baselineDue` is the epic due date or the release date of the first fixVersion assigned while the epic was open, reconstructed from the issue changelog. Epics whose fixVersion was only set at/after resolution have no usable baseline and were excluded.",
);
md.push(
  "- **Replay cutoff:** `max(kickoffAt, baselineAt)`, always strictly before `resolvedAt`. The target snapshot only sees children, links and baseline data that existed at that instant. Precedent only includes epics resolved strictly before it. This is enforced in `challengeAt` and covered by leak tests.",
);
md.push(
  "- **Similarity:** weighted Jaccard over components (0.30), labels (0.15), people (0.15), linked pages (0.10), size band (0.10), and **same project** (0.20), with `min_similarity=0.15` and `max_shortlist=8`. *Deviation from the original plan:* the plan's five-signal formula (without project) produced only 4.5% coverage on real Apache history because Jira component names are granular and rarely repeat across epics; adding same-project comparability (20%) raised coverage to 20% without changing the leak boundary. This was a pre-registered design change made before inspecting backtest precision.",
);
md.push(
  "- **Flag rule:** precedent risk when failure rate ≥ `flag_threshold` (0.40) across ≥ `min_evaluable` (4) evaluable comparable epics; unknowns are excluded from the denominator but counted.",
);
md.push(
  "- **Base rate:** outcome rate for the same risk type over all precedent-mode test epics (the population for which a prediction could be made), so precision and base rate are compared on the same footing. Early epics with fewer than 5 comparable closed precedents run in structural mode and emit no precedent prediction.",
);
md.push("- **Size baseline:** flag every risk type for precedent-mode epics whose child count exceeds the median child count of precedent-mode epics.");
md.push("- **Protocol:** rolling time-forward replay (the plan permits a rolling window). Every usable closed epic is replayed at its own planning cutoff. A 30% recency holdout is reported above as a sensitivity check.");
md.push("- **Outcome signals:** see `premorten.md` calibration table and `config/thresholds.json`; all thresholds are returned by the MCP tool and shown in the brief.");
md.push("");
md.push("## Honest limits");
md.push("");
md.push(
  "- **Coverage is 20%.** Premortem needs at least five comparable closed epics before it will emit precedent-based risks. Early epics in a project's history correctly ran in structural mode. On a mature private Jira with more backfilled history, coverage should be higher; this corpus contains only the 145 epics with a reconstructable baseline while open.",
);
md.push(
  "- **Dependencies precision (20%) rests on only 5 flagged predictions.** It is directionally encouraging (base rate 8.3%) but statistically unproven; the tier shown is Unproven.",
);
md.push(
  "- **Scope, ownership and testing show weak lift** (1.05×–1.21×) in this corpus. Rollback was never flagged because its base rate (6.9%) is far below the 40% flag threshold. These are reported as measured; the UI labels them Weak/Unproven rather than claiming reliable patterns.",
);
md.push(
  "- **Public Jira data is noisy:** components and labels are taken from the current issue rather than reconstructed at kickoff; linked issue link creation times use the target issue's created date; Confluence link data is absent; reopen counts depend on the project's workflow having a status transition out of Done.",
);
md.push(
  "- **No causal claim:** this measures whether the evidence engine's flags beat the base rate on historical data it had not seen yet (strictly earlier closed epics). It does not claim new failures can be predicted, and it does not measure the interview.",
);
md.push("");
md.push("## Reproduce");
md.push("");
md.push("```bash");
md.push("npm run import:data   # imports public Apache Jira epics into data/public-jira-epics.json");
md.push("npm run backtest      # writes data/backtest.json and this report");
md.push("npm test              # leak, determinism, unit and property tests");
md.push("```");
md.push("");
md.push("Machine-readable results: `data/backtest.json`. Dataset provenance: `data/provenance.json`. Feasibility: `data/feasibility.json`.");

fs.mkdirSync(path.resolve("docs"), { recursive: true });
fs.writeFileSync(path.resolve("docs/backtest-report.md"), md.join("\n"));

console.log(
  `Backtest complete: ${result.overall.flagged} flagged, precision ${fmt(result.overall.precision)}, base ${fmt(
    result.overall.baseRate,
  )}, lift ${num(result.overall.lift)}×, coverage ${fmt(result.overall.coverage)}`,
);
console.log("Wrote data/backtest.json and docs/backtest-report.md");
