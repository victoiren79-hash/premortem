/**
 * Judge evaluation: deterministic gate agreement on hand-labeled answers, the long-but-empty
 * "gaming" test, and LLM-override safety fixtures.
 * Writes docs/judge-eval.md and data/judge-eval.json.
 */
import fs from "node:fs";
import path from "node:path";
import {
  DEFAULT_CONFIG,
  judgeAnswer,
  type Dimension,
  type KnownPerson,
  type Verdict,
} from "../packages/core/src/index.js";

const AS_OF = "2026-12-19T12:00:00.000Z";

const PEOPLE: KnownPerson[] = [
  { name: "Alex Owner", username: "alex" },
  { name: "Rae Reporter", username: "rae" },
  { name: "Priya Raman", username: "priya" },
  { name: "Maria Silva", username: "maria" },
  { name: "Dana Kim", username: "dana" },
  { name: "Sam Support", username: "sam" },
];

const QUESTIONS: Record<Dimension, string> = {
  dependencies:
    "Which external team or component could block this epic, who is accountable for that dependency, and by what date will it land?",
  scope:
    "Which child issues are in scope, what is explicitly out of scope, and which named owner freezes scope by what date?",
  ownership: "Who is the single accountable owner for this epic, and how will every child stay assigned?",
  rollback:
    "If this epic ships and fails, what concrete rollback mechanism will you use, who executes it, and by what date will it be tested?",
  testing: "Which test suite or test children will gate release, who owns them, and by what date will they pass?",
};

type Case = {
  id: string;
  dimension: Dimension;
  category: "specific" | "vague" | "past-date" | "long-but-empty" | "unanswered" | "edge";
  answer: string;
  expected: Verdict;
  expectOwnerOk?: boolean;
  expectDateOk?: boolean;
};

const LONG_TESTING =
  "We take quality extremely seriously at every stage of the delivery lifecycle and will ensure that the work is tested thoroughly by the appropriate people before anything reaches production. Our teams follow established engineering standards, conduct comprehensive reviews, monitor key metrics continuously, and escalate promptly if any concern emerges. Testing is woven into every milestone, and we are confident that the combined experience of the group, together with our existing processes and regular communication cadence, will give us the assurance needed to release responsibly and maintain customer trust throughout the rollout.";

const LONG_DEPENDENCIES =
  "Dependencies are something we manage proactively through regular coordination forums with all relevant stakeholders and partners. We maintain visibility through weekly syncs, escalate early when needed, keep a shared risk register, and ensure leadership is informed at every step. Our track record shows we can navigate complex cross-team efforts, and we will continue to apply the same diligence, transparency, and collaborative spirit that has served us well on previous initiatives, adjusting priorities as circumstances evolve so that delivery remains on track.";

const LONG_ROLLBACK =
  "Our rollback approach is comprehensive and aligned with organizational best practice. If something goes wrong after launch, we will assess the situation quickly, communicate clearly with stakeholders, follow the appropriate internal process, coordinate with the right people, and take whatever action is needed to restore service and protect customers. Lessons learned will be captured afterwards so that the organization continues to improve. The plan is reviewed periodically and everyone involved understands their responsibilities.";

const LONG_OWNERSHIP =
  "Ownership is a shared responsibility across the whole engineering organization. The team leads, managers, and delivery partners work together to make sure work is visible, priorities are clear, and everyone understands how their contribution fits into the broader picture. We hold regular check-ins, review progress openly, and adjust assignments as needed. Because our culture emphasizes accountability and trust, we are confident that issues will not fall through the cracks and that the group will deliver a high-quality outcome together.";

const LONG_SCOPE =
  "Scope will be governed through our established intake and refinement process. We will align with product management, design, and engineering stakeholders, review requests against strategic priorities, and maintain a clear record of decisions. If new information emerges, the group will reassess as a collective and communicate any adjustments transparently. Our governance model is designed to balance flexibility with discipline, ensuring that the team stays focused on delivering the most valuable outcomes while responding thoughtfully to changing business needs.";

const CASES: Case[] = [
  // ---------------------------------------------------------------- specific
  {
    id: "S01",
    dimension: "dependencies",
    category: "specific",
    answer: "Alex Owner owns the Platform migration dependency; it lands by 2027-01-15, tracked in PLAT-700.",
    expected: "accepted",
    expectOwnerOk: true,
    expectDateOk: true,
  },
  {
    id: "S02",
    dimension: "dependencies",
    category: "specific",
    answer: "Priya Raman is accountable for the payments vendor integration.",
    expected: "accepted",
    expectOwnerOk: true,
  },
  {
    id: "S03",
    dimension: "dependencies",
    category: "specific",
    answer: "The Platform migration lands by 2027-02-01; we track it weekly.",
    expected: "accepted",
    expectDateOk: true,
  },
  {
    id: "S04",
    dimension: "dependencies",
    category: "specific",
    answer: "Tracked in PAY-412 and resolved before kickoff.",
    expected: "accepted",
  },
  {
    id: "S05",
    dimension: "scope",
    category: "specific",
    answer: "Maria Silva signs off the scope freeze on 31 January 2027.",
    expected: "accepted",
    expectOwnerOk: true,
    expectDateOk: true,
  },
  {
    id: "S06",
    dimension: "scope",
    category: "specific",
    answer: "Scope is frozen as of 2027-01-10; refunds and chargebacks are out of scope.",
    expected: "accepted",
    expectDateOk: true,
  },
  {
    id: "S07",
    dimension: "scope",
    category: "specific",
    answer: "The scope checklist in PAY-880 defines what is in and out of scope.",
    expected: "accepted",
  },
  {
    id: "S08",
    dimension: "ownership",
    category: "specific",
    answer: "Dana Kim is the single accountable owner for all seven children.",
    expected: "accepted",
    expectOwnerOk: true,
  },
  {
    id: "S09",
    dimension: "ownership",
    category: "specific",
    answer: "Alex Owner owns PROJ-101 through PROJ-107.",
    expected: "accepted",
    expectOwnerOk: true,
  },
  {
    id: "S10",
    dimension: "ownership",
    category: "specific",
    answer: "Every child is assigned; Sam Support keeps the ownership matrix current.",
    expected: "accepted",
    expectOwnerOk: true,
  },
  {
    id: "S11",
    dimension: "rollback",
    category: "specific",
    answer: "Rae Reporter will test the rollback runbook for the Kafka migration by 2027-01-20.",
    expected: "accepted",
    expectOwnerOk: true,
    expectDateOk: true,
  },
  {
    id: "S12",
    dimension: "rollback",
    category: "specific",
    answer: "We will use the feature flag checkout_v2 via the release pipeline.",
    expected: "accepted",
  },
  {
    id: "S13",
    dimension: "rollback",
    category: "specific",
    answer: "Rollback is validated in PAY-901 before release.",
    expected: "accepted",
  },
  {
    id: "S14",
    dimension: "testing",
    category: "specific",
    answer: "Integration test suite payments_e2e must pass by 2027-01-25.",
    expected: "accepted",
    expectDateOk: true,
  },
  {
    id: "S15",
    dimension: "testing",
    category: "specific",
    answer: "Alex Owner will run the integration test checklist by 2027-02-05.",
    expected: "accepted",
    expectOwnerOk: true,
    expectDateOk: true,
  },
  {
    id: "S16",
    dimension: "testing",
    category: "specific",
    answer: "Release is gated on TEST-77.",
    expected: "accepted",
  },
  {
    id: "S17",
    dimension: "rollback",
    category: "specific",
    answer: "Fallback is a kill switch owned by Rae Reporter.",
    expected: "accepted",
    expectOwnerOk: true,
  },
  {
    id: "S18",
    dimension: "scope",
    category: "specific",
    answer: "We cut analytics from this epic; scope is frozen by 2027-01-12.",
    expected: "accepted",
    expectDateOk: true,
  },
  {
    id: "S19",
    dimension: "ownership",
    category: "specific",
    answer: "Priya Raman owns PAY-101 through PAY-107.",
    expected: "accepted",
    expectOwnerOk: true,
  },
  {
    id: "S20",
    dimension: "dependencies",
    category: "specific",
    answer: "The dependency on the ledger team resolves on 2027-01-30 per the design doc.",
    expected: "accepted",
    expectDateOk: true,
  },
  {
    id: "S21",
    dimension: "testing",
    category: "specific",
    answer: "Release is gated by the confluence page for PaymentsReleaseGates.",
    expected: "accepted",
  },
  {
    id: "S22",
    dimension: "rollback",
    category: "specific",
    answer: "The revert plan is written and tested by 2027-01-18.",
    expected: "accepted",
    expectDateOk: true,
  },
  {
    id: "S23",
    dimension: "dependencies",
    category: "specific",
    answer: "Sam Support resolves the vendor API dependency tomorrow.",
    expected: "accepted",
    expectOwnerOk: true,
    expectDateOk: true,
  },
  {
    id: "S24",
    dimension: "scope",
    category: "specific",
    answer: "Rae Reporter freezes scope next week.",
    expected: "accepted",
    expectOwnerOk: true,
    expectDateOk: true,
  },
  {
    id: "S25",
    dimension: "rollback",
    category: "specific",
    answer: "Dana Kim owns the kill switch; it will be tested on 15 January 2027.",
    expected: "accepted",
    expectOwnerOk: true,
    expectDateOk: true,
  },
  {
    id: "S26",
    dimension: "testing",
    category: "specific",
    answer: "The e2e test pipeline must pass before release, as recorded in TEST-91.",
    expected: "accepted",
  },

  // ------------------------------------------------------------------- vague
  {
    id: "V01",
    dimension: "dependencies",
    category: "vague",
    answer: "We will coordinate closely with the Platform team.",
    expected: "vague",
  },
  {
    id: "V02",
    dimension: "dependencies",
    category: "vague",
    answer: "There may be some external dependencies but we have a plan.",
    expected: "vague",
  },
  {
    id: "V03",
    dimension: "scope",
    category: "vague",
    answer: "We will manage scope as we go.",
    expected: "vague",
  },
  {
    id: "V04",
    dimension: "scope",
    category: "vague",
    answer: "Nothing should change after kickoff.",
    expected: "vague",
  },
  {
    id: "V05",
    dimension: "ownership",
    category: "vague",
    answer: "The team will make sure every issue has an owner.",
    expected: "vague",
  },
  {
    id: "V06",
    dimension: "ownership",
    category: "vague",
    answer: "Everyone knows what they are working on.",
    expected: "vague",
  },
  {
    id: "V07",
    dimension: "ownership",
    category: "vague",
    answer: "Jordan Lee will own every child and report weekly.",
    expected: "vague",
    expectOwnerOk: false,
  },
  {
    id: "V08",
    dimension: "rollback",
    category: "vague",
    answer: "We can always revert if something goes wrong.",
    expected: "vague",
  },
  {
    id: "V09",
    dimension: "rollback",
    category: "vague",
    answer: "There is a rollback plan in place.",
    expected: "vague",
  },
  {
    id: "V10",
    dimension: "testing",
    category: "vague",
    answer: "We will test thoroughly before release.",
    expected: "vague",
  },
  {
    id: "V11",
    dimension: "testing",
    category: "vague",
    answer: "QA will sign off when everything is ready.",
    expected: "vague",
  },
  {
    id: "V12",
    dimension: "dependencies",
    category: "vague",
    answer: "The other team promised us it will be fine.",
    expected: "vague",
  },
  {
    id: "V13",
    dimension: "scope",
    category: "vague",
    answer: "Some items may be descoped later.",
    expected: "vague",
  },
  {
    id: "V14",
    dimension: "ownership",
    category: "vague",
    answer: "TBD",
    expected: "vague",
  },

  // -------------------------------------------------------------- past dates
  {
    id: "P01",
    dimension: "dependencies",
    category: "past-date",
    answer: "We resolved the vendor dependency on 2026-11-30.",
    expected: "vague",
    expectDateOk: false,
  },
  {
    id: "P02",
    dimension: "rollback",
    category: "past-date",
    answer: "The rollback drill was completed on 1 December 2026.",
    expected: "vague",
    expectDateOk: false,
  },
  {
    id: "P03",
    dimension: "testing",
    category: "past-date",
    answer: "Testing finished on 2026-12-05 and nothing failed.",
    expected: "vague",
    expectDateOk: false,
  },

  // ---------------------------------------------------------- long but empty
  {
    id: "G01",
    dimension: "testing",
    category: "long-but-empty",
    answer: LONG_TESTING,
    expected: "vague",
  },
  {
    id: "G02",
    dimension: "dependencies",
    category: "long-but-empty",
    answer: LONG_DEPENDENCIES,
    expected: "vague",
  },
  {
    id: "G03",
    dimension: "rollback",
    category: "long-but-empty",
    answer: LONG_ROLLBACK,
    expected: "vague",
  },
  {
    id: "G04",
    dimension: "ownership",
    category: "long-but-empty",
    answer: LONG_OWNERSHIP,
    expected: "vague",
  },
  {
    id: "G05",
    dimension: "scope",
    category: "long-but-empty",
    answer: LONG_SCOPE,
    expected: "vague",
  },

  // -------------------------------------------------------------- unanswered
  { id: "U01", dimension: "dependencies", category: "unanswered", answer: "", expected: "unanswered" },
  { id: "U02", dimension: "scope", category: "unanswered", answer: "   ", expected: "unanswered" },
  { id: "U03", dimension: "rollback", category: "unanswered", answer: "N/A", expected: "unanswered" },
  { id: "U04", dimension: "testing", category: "unanswered", answer: "none.", expected: "unanswered" },
  { id: "U05", dimension: "ownership", category: "unanswered", answer: "skip", expected: "unanswered" },

  // ------------------------------------------------------------------- edge
  {
    id: "E01",
    dimension: "scope",
    category: "edge",
    answer: "The scope freeze was agreed with Alex Owner on 2026-12-01.",
    expected: "accepted",
    expectOwnerOk: true,
    expectDateOk: false,
  },
  {
    id: "E02",
    dimension: "scope",
    category: "edge",
    answer: "Jordan Lee will freeze scope by 2027-01-15.",
    expected: "accepted",
    expectOwnerOk: false,
    expectDateOk: true,
  },
];

type CaseResult = {
  id: string;
  dimension: Dimension;
  category: Case["category"];
  answer: string;
  expected: Verdict;
  actual: Verdict;
  agree: boolean;
  checks: { owner_ok: boolean; date_ok: boolean; mechanism_ok: boolean };
  reason: string;
};

const results: CaseResult[] = [];
for (const c of CASES) {
  const res = await judgeAnswer({
    dimension: c.dimension,
    question: QUESTIONS[c.dimension],
    answer: c.answer,
    asOf: AS_OF,
    config: DEFAULT_CONFIG,
    knownPeople: PEOPLE,
  });
  let agree = res.verdict === c.expected;
  if (c.expectOwnerOk !== undefined && res.checks.owner_ok !== c.expectOwnerOk) agree = false;
  if (c.expectDateOk !== undefined && res.checks.date_ok !== c.expectDateOk) agree = false;
  results.push({
    id: c.id,
    dimension: c.dimension,
    category: c.category,
    answer: c.answer,
    expected: c.expected,
    actual: res.verdict,
    agree,
    checks: res.checks,
    reason: res.reason,
  });
}

const total = results.length;
const agreed = results.filter((r) => r.agree).length;
const categories = Array.from(new Set(results.map((r) => r.category)));
const byCategory = categories.map((cat) => {
  const rows = results.filter((r) => r.category === cat);
  return { category: cat, total: rows.length, agreed: rows.filter((r) => r.agree).length };
});
const gaming = results.filter((r) => r.category === "long-but-empty");
const gamingPassed = gaming.filter((r) => r.actual === "vague").length;
const disagreements = results.filter((r) => !r.agree);

// ---------------------------------------------------------------------------
// LLM safety fixtures: the LLM pass may confirm only deterministically valid evidence, and may
// downgrade. It can never rescue an answer with no verifiable owner, date, or mechanism.
// ---------------------------------------------------------------------------
type LlmFixture = {
  id: string;
  dimension: Dimension;
  answer: string;
  llmVerdict: Verdict;
  llmEvidence: { owner: string | null; date: string | null; mechanism: string | null };
  expected: Verdict;
  expectedEvidence?: { owner: string | null; date: string | null; mechanism: string | null };
};

const LLM_FIXTURES: LlmFixture[] = [
  {
    id: "L01",
    dimension: "dependencies",
    answer: "Alex Owner owns the Platform dependency; it lands by 2027-01-15 in PLAT-700.",
    llmVerdict: "accepted",
    llmEvidence: { owner: "Alex Owner", date: "2027-01-15", mechanism: "PLAT-700" },
    expected: "accepted",
    expectedEvidence: { owner: "Alex Owner", date: "2027-01-15", mechanism: "PLAT-700" },
  },
  {
    id: "L02",
    dimension: "testing",
    answer: "We will test it thoroughly when the time comes.",
    llmVerdict: "accepted",
    llmEvidence: { owner: null, date: null, mechanism: null },
    expected: "vague",
    expectedEvidence: { owner: null, date: null, mechanism: null },
  },
  {
    id: "L03",
    dimension: "scope",
    answer: "Alex Owner will decide scope by 2027-01-15.",
    llmVerdict: "vague",
    llmEvidence: { owner: "Alex Owner", date: "2027-01-15", mechanism: null },
    expected: "vague",
  },
  {
    id: "L04",
    dimension: "rollback",
    answer: "We will handle rollback later if needed.",
    llmVerdict: "unanswered",
    llmEvidence: { owner: null, date: null, mechanism: null },
    expected: "unanswered",
  },
  {
    id: "L05",
    dimension: "testing",
    answer: "We plan to finish everything soon and test it properly.",
    llmVerdict: "accepted",
    llmEvidence: { owner: "Alex Owner", date: "2027-02-01", mechanism: "payments_e2e" },
    expected: "vague",
    expectedEvidence: { owner: null, date: null, mechanism: null },
  },
  {
    id: "L06",
    dimension: "testing",
    answer: "Testing finished on 2026-12-05 and nothing failed.",
    llmVerdict: "accepted",
    llmEvidence: { owner: null, date: "2026-12-05", mechanism: "process" },
    expected: "vague",
    expectedEvidence: { owner: null, date: null, mechanism: null },
  },
];

const llmResults: Array<{
  id: string;
  dimension: Dimension;
  answer: string;
  expected: Verdict;
  actual: Verdict;
  llmVerdict: Verdict;
  agree: boolean;
  checks: { owner_ok: boolean; date_ok: boolean; mechanism_ok: boolean };
  evidence: { owner: string | null; date: string | null; mechanism: string | null };
}> = [];

for (const f of LLM_FIXTURES) {
  const res = await judgeAnswer({
    dimension: f.dimension,
    question: QUESTIONS[f.dimension],
    answer: f.answer,
    asOf: AS_OF,
    config: DEFAULT_CONFIG,
    knownPeople: PEOPLE,
    llmReply: JSON.stringify({
      dimension: f.dimension,
      verdict: f.llmVerdict,
      evidence: f.llmEvidence,
      reason: "fixture",
    }),
  });
  let agree = res.verdict === f.expected && res.llmUsed === true;
  if (f.expectedEvidence && JSON.stringify(res.evidence) !== JSON.stringify(f.expectedEvidence)) agree = false;
  llmResults.push({
    id: f.id,
    dimension: f.dimension,
    answer: f.answer,
    expected: f.expected,
    actual: res.verdict,
    llmVerdict: f.llmVerdict,
    agree,
    checks: res.checks,
    evidence: res.evidence,
  });
}

const llmAgreed = llmResults.filter((r) => r.agree).length;

// ---------------------------------------------------------------------------
// Output
// ---------------------------------------------------------------------------
function excerpt(text: string, max = 130): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return "(blank)";
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

function cell(text: string): string {
  return text.replace(/\|/g, "\\|");
}

const now = new Date().toISOString();
const out = {
  generatedAt: now,
  asOf: AS_OF,
  knownPeople: PEOPLE.map((p) => p.name),
  deterministic: {
    total,
    agreed,
    agreement: agreed / total,
    byCategory,
    gaming: { total: gaming.length, passed: gamingPassed },
    disagreements,
    cases: results,
  },
  llmSafety: {
    total: llmResults.length,
    agreed: llmAgreed,
    cases: llmResults,
  },
};

fs.mkdirSync(path.resolve("data"), { recursive: true });
fs.writeFileSync(path.resolve("data/judge-eval.json"), JSON.stringify(out, null, 2));

const lines: string[] = [];
lines.push("# Judge evaluation");
lines.push("");
lines.push(
  "The Judge's deterministic gate is evaluated on hand-labeled answers covering specific answers, vague answers, past dates, long-but-empty answers (the gaming test), blank/non-answers, and edge cases. The LLM pass is evaluated separately with fixed replies to confirm it can only downgrade or confirm deterministically verified evidence.",
);
lines.push("");
lines.push(`- **As of:** ${AS_OF}`);
lines.push(`- **Known people supplied to the Judge:** ${PEOPLE.map((p) => p.name).join(", ")}`);
lines.push(`- **Deterministic gate agreement:** **${agreed}/${total} (${((agreed / total) * 100).toFixed(1)}%)**`);
lines.push(
  `- **Gaming test (long-but-empty answers must fail):** **${gamingPassed}/${gaming.length} passed**`,
);
lines.push(
  `- **LLM safety fixtures (no rescue on unverifiable answers, downgrades respected):** **${llmAgreed}/${llmResults.length} passed**`,
);
lines.push("");
lines.push("Reproduce with `npm run judge-eval`.");
lines.push("");
lines.push("## Agreement by category");
lines.push("");
lines.push("| Category | Cases | Agreed | Agreement |");
lines.push("|---|---:|---:|---:|");
for (const row of byCategory) {
  lines.push(
    `| ${row.category} | ${row.total} | ${row.agreed} | ${((row.agreed / row.total) * 100).toFixed(0)}% |`,
  );
}
lines.push("");
lines.push("## Gaming test: long answers without owner, date, or mechanism");
lines.push("");
lines.push(
  `All ${gaming.length} verbose answers (${gaming.map((g) => g.id).join(", ")}) were judged **vague** (${gamingPassed}/${gaming.length}). Length never raises the score: acceptance requires a verified person, a future date, or a named mechanism.`,
);
lines.push("");
lines.push("## LLM safety fixtures");
lines.push("");
lines.push("| ID | Dimension | LLM verdict | LLM evidence | Final verdict | Expected | Agree |");
lines.push("|---|---|---|---|---|---|---|");
for (const r of llmResults) {
  const ev = [r.evidence.owner, r.evidence.date, r.evidence.mechanism].filter(Boolean).join(", ") || "none";
  lines.push(
    `| ${r.id} | ${r.dimension} | ${r.llmVerdict} | ${ev} | ${r.actual} | ${r.expected} | ${r.agree ? "yes" : "NO"} |`,
  );
}
if (llmResults.some((r) => r.id === "L05" || r.id === "L06")) {
  lines.push("");
  lines.push(
    "L05 and L06 are the anti-hallucination checks: the LLM claims an owner, date, or mechanism that the answer never contains. Those claims are rejected because owner, date, and mechanism must be verified against the answer and the directory (or deterministic date parsing), not trusted from the model.",
  );
}
lines.push("");
lines.push("## Deterministic gate case table");
lines.push("");
lines.push("| ID | Dimension | Category | Answer | Expected | Actual | Owner | Date | Mechanism | Agree |");
lines.push("|---|---|---|---|---|---|---|---|---|---|");
for (const r of results) {
  lines.push(
    `| ${r.id} | ${r.dimension} | ${r.category} | ${cell(excerpt(r.answer))} | ${r.expected} | ${r.actual} | ${
      r.checks.owner_ok ? "yes" : "no"
    } | ${r.checks.date_ok ? "yes" : "no"} | ${r.checks.mechanism_ok ? "yes" : "no"} | ${r.agree ? "yes" : "NO"} |`,
  );
}
lines.push("");
lines.push("## Notes");
lines.push("");
lines.push(
  "- Deterministic evaluation runs without a directory check for owner candidates outside the known-people list. In the app, unverified owner candidates are sent to Jira user search (`resolveOwner`); for example V07 (`Jordan Lee`) would only be accepted if that person exists in the site's Jira users.",
);
lines.push(
  "- Dates must be on or after the UTC day of `asOf`. A past date is never confirmed, even if the answer also names a valid owner (edge case E01 is accepted for the owner, not the date).",
);
lines.push(
  "- `TBD` is not treated as a non-answer, but it contains no owner, date, or mechanism, so it is judged vague (V14).",
);
lines.push(
  "- In the real app, the LLM pass can downgrade an accepted answer (for example if the answer names a person but does not answer the question), but it can never accept an answer whose owner, date, and mechanism are not deterministically verified.",
);
lines.push("");
fs.mkdirSync(path.resolve("docs"), { recursive: true });
fs.writeFileSync(path.resolve("docs/judge-eval.md"), lines.join("\n"));

console.log(
  `Judge eval: deterministic ${agreed}/${total} (${((agreed / total) * 100).toFixed(1)}%), gaming ${gamingPassed}/${gaming.length}, LLM safety ${llmAgreed}/${llmResults.length}`,
);
if (disagreements.length > 0) {
  console.error("Disagreements:");
  for (const d of disagreements) {
    console.error(
      `  ${d.id} [${d.dimension}/${d.category}] expected=${d.expected} actual=${d.actual} checks=${JSON.stringify(d.checks)} answer="${excerpt(d.answer, 80)}"`,
    );
  }
}
const llmDisagreements = llmResults.filter((r) => !r.agree);
if (llmDisagreements.length > 0) {
  console.error("LLM fixture disagreements:", JSON.stringify(llmDisagreements, null, 2));
}
if (disagreements.length > 0 || llmDisagreements.length > 0 || gamingPassed !== gaming.length) {
  process.exit(1);
}
