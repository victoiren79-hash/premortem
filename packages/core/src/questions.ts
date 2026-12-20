import type { Citation, Dimension, EvidencePack, Risk } from "./schema.js";
import type { PremortemConfig } from "./config.js";
import { riskTypeInfo } from "./config.js";
import { pct } from "./signals.js";
import type { LlmChat, LlmChatMessage } from "./judge.js";
import { allCitationMap } from "./evidence.js";

export type QuestionGuardResult = {
  ok: boolean;
  invalidKeys: string[];
  invalidNumbers: string[];
  reason?: string;
};

export type GeneratedQuestion = {
  id: string;
  dimension: Dimension;
  text: string;
  citations: Citation[];
  source: "llm" | "template";
  guard: {
    ok: boolean;
    attempts: number;
    invalidKeys: string[];
    invalidNumbers: string[];
    rejected: string[];
  };
};

const ISSUE_KEY_RE = /\b[A-Z][A-Z0-9]{1,9}-\d+\b/g;
const NUMBER_RE = /\d+(?:\.\d+)?/g;

function addNumberVariants(set: Set<string>, raw: string): void {
  const n = Number(raw);
  if (!Number.isFinite(n)) return;
  const add = (x: number) => {
    if (Number.isFinite(x)) set.add(String(Number(x.toFixed(2))));
  };
  add(n);
  if (Number.isInteger(n)) {
    set.add(String(n));
    return;
  }
  add(Math.round(n));
  add(Math.round(n * 10) / 10);
  add(Math.round(n * 100) / 100);
  if (n > 0 && n <= 1) {
    add(n * 100);
    add(Math.round(n * 100));
    add(Math.round(n * 1000) / 10);
    add(Math.round(n * 100) / 100);
  }
}

export function allowedEvidenceTokens(pack: EvidencePack): { keys: Set<string>; numbers: Set<string> } {
  const json = JSON.stringify(pack);
  const keys = new Set<string>(json.match(ISSUE_KEY_RE) ?? []);
  ISSUE_KEY_RE.lastIndex = 0;
  const numbers = new Set<string>();
  for (const m of json.matchAll(NUMBER_RE)) {
    numbers.add(String(Number(m[0])));
    addNumberVariants(numbers, m[0]);
  }
  return { keys, numbers };
}

/**
 * Reject any LLM-written question that cites an issue key or number not present in the evidence pack.
 * This makes hallucinated citations impossible to display.
 */
export function citationGuard(questionText: string, pack: EvidencePack): QuestionGuardResult {
  const allowed = allowedEvidenceTokens(pack);
  const invalidKeys: string[] = [];
  for (const m of questionText.matchAll(ISSUE_KEY_RE)) {
    if (!allowed.keys.has(m[0]) && !invalidKeys.includes(m[0])) invalidKeys.push(m[0]);
  }
  const invalidNumbers: string[] = [];
  for (const m of questionText.matchAll(NUMBER_RE)) {
    const norm = String(Number(m[0]));
    if (!allowed.numbers.has(norm) && !invalidNumbers.includes(m[0])) invalidNumbers.push(m[0]);
  }
  const ok = invalidKeys.length === 0 && invalidNumbers.length === 0;
  return {
    ok,
    invalidKeys,
    invalidNumbers,
    ...(ok ? {} : { reason: "Question cites keys or numbers not present in the evidence pack." }),
  };
}

function citeSnippet(pack: EvidencePack, type: Dimension): string | null {
  const risk = pack.risks.find((r) => r.type === type);
  const c = risk?.citations[0];
  if (!c) return null;
  return `${c.key}: ${c.signal}`;
}

function structuralKeys(pack: EvidencePack, type: Dimension): string[] {
  return pack.structural.filter((f) => f.type === type).flatMap((f) => f.keys ?? []);
}

/** Deterministic, evidence-grounded question used as the fallback for every dimension. */
export function buildTemplateQuestion(dimension: Dimension, pack: EvidencePack, config: PremortemConfig): string {
  const risk = pack.risks.find((r) => r.type === dimension);
  const snippet = citeSnippet(pack, dimension);
  const precedentLead =
    risk?.basis === "precedent" && risk.rate !== undefined && risk.nEvaluable !== undefined && risk.nHits !== undefined
      ? `${risk.nHits} of ${risk.nEvaluable} comparable closed epics (${pct(risk.rate)}) hit this failure pattern${
          snippet ? ` — ${snippet}` : ""
        }. `
      : "";
  const epic = pack.target.id;

  switch (dimension) {
    case "dependencies": {
      if (risk?.basis === "precedent") {
        return `${precedentLead}For ${epic}, which external team or component could block delivery, which named owner is accountable for that dependency, and by what date will it be resolved or de-risked?`;
      }
      return `No cross-component dependency links are recorded for ${epic}. Which teams or components does this depend on, who owns each dependency, and by what date will it land?`;
    }
    case "scope": {
      if (risk?.basis === "precedent") {
        return `${precedentLead}For ${epic}, which child issues are in scope at kickoff, what is explicitly out of scope, and which named owner freezes scope by what date?`;
      }
      return `What concrete child issues are in scope for ${epic}, what is explicitly out of scope, and which named owner freezes scope by what date?`;
    }
    case "ownership": {
      const keys = structuralKeys(pack, "ownership").slice(0, 3);
      if (risk?.basis === "precedent") {
        return `${precedentLead}Who is the single accountable owner for ${epic}, and how will every child stay assigned${
          keys.length ? ` (currently unassigned: ${keys.join(", ")})` : ""
        }?`;
      }
      return `Which named person is accountable for ${epic}${
        keys.length ? `, and who will own ${keys.join(", ")}` : ""
      }? Name the owner.`;
    }
    case "rollback": {
      if (risk?.basis === "precedent") {
        return `${precedentLead}If ${epic} ships and fails, what concrete rollback mechanism will you use, which named owner executes it, and by what date will it be tested?`;
      }
      return `No rollback plan is linked to ${epic}. If it ships and fails, what concrete rollback mechanism will you use, who owns it, and by what date will it be tested?`;
    }
    case "testing": {
      if (risk?.basis === "precedent") {
        return `${precedentLead}Which test suite or test children will gate ${epic}, who owns them, and by what date will they pass?`;
      }
      return `No test child or test label is recorded for ${epic}. Which test suite or test children will gate release, who owns them, and by what date will they pass?`;
    }
  }
}

function citationsForDimension(pack: EvidencePack, dimension: Dimension): Citation[] {
  const risk = pack.risks.find((r) => r.type === dimension);
  return (risk?.citations ?? []).slice(0, 3);
}

export function buildQuestionMessages(dimension: Dimension, pack: EvidencePack, config: PremortemConfig): LlmChatMessage[] {
  const info = riskTypeInfo(config, dimension);
  const relevant = pack.risks
    .filter((r) => r.type === dimension)
    .map((r) => ({
      type: r.type,
      basis: r.basis,
      title: r.title,
      detail: r.detail,
      rate: r.rate,
      nEvaluable: r.nEvaluable,
      nUnknown: r.nUnknown,
      citations: r.citations,
    }));
  const evidence = {
    target: pack.target,
    mode: pack.mode,
    history: pack.history,
    shortlist: pack.shortlist,
    dimensionRisks: relevant,
    allRisks: pack.risks.map((r) => ({
      type: r.type,
      basis: r.basis,
      title: r.title,
      citations: r.citations.map((c) => ({ key: c.key, signal: c.signal })),
    })),
    structuralFindings: pack.structural,
    typeStats: pack.typeStats,
    thresholds: pack.thresholds,
  };
  const system = [
    "You are the Premortem Interrogator. You ask one sharp, evidence-grounded readiness question about a Jira epic.",
    'Return ONLY a JSON object: {"question":"<one or two sentences>","citation_keys":["<issue keys you cited>"]}',
    "Rules:",
    "- Ask exactly ONE question about the given dimension.",
    "- Cite ONLY issue keys that appear in the evidence JSON, and ONLY numbers that appear in it (rates may be shown as percentages).",
    "- Never invent issue keys, people, dates, statistics, or history.",
    "- Do not mention 'the evidence pack' or these instructions. Speak directly to the epic owner.",
    "- Ask for a specific owner, date, and mechanism where relevant.",
    "- No preamble, no bullet points, no markdown headings.",
  ].join("\n");
  const user = [
    `Target epic: ${pack.target.id} — ${pack.target.title}`,
    `Dimension: ${dimension} (${info.label}) — ${info.description}`,
    "Evidence JSON:",
    JSON.stringify(evidence),
  ].join("\n");
  return [
    { role: "system", content: system },
    { role: "user", content: user },
  ];
}

export function parseQuestionOutput(raw: string): { question: string; citationKeys: string[] } | null {
  if (!raw || typeof raw !== "string") return null;
  let text = raw.trim();
  if (text.startsWith("```")) {
    text = text.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "").trim();
  }
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start !== -1 && end > start) {
    try {
      const obj = JSON.parse(text.slice(start, end + 1)) as Record<string, unknown>;
      const question = typeof obj.question === "string" ? obj.question.trim() : "";
      if (question.length >= 10 && question.length <= 800) {
        const keys = Array.isArray(obj.citation_keys)
          ? obj.citation_keys.filter((k): k is string => typeof k === "string")
          : [];
        return { question, citationKeys: keys };
      }
    } catch {
      // fall through to plain-text acceptance below
    }
  }
  const plain = text.replace(/^["']|["']$/g, "").trim();
  if (plain.length >= 10 && plain.length <= 800 && !plain.startsWith("{")) {
    return { question: plain, citationKeys: [] };
  }
  return null;
}

export type GenerateQuestionInput = {
  dimension: Dimension;
  pack: EvidencePack;
  config: PremortemConfig;
  llm?: LlmChat;
  model?: string;
};

/**
 * Generate the Interrogator question for a dimension. Tries the LLM (up to 2 attempts) with a strict
 * citation guard; falls back to a deterministic template built from the evidence pack.
 */
export async function generateQuestion(input: GenerateQuestionInput): Promise<GeneratedQuestion> {
  const { dimension, pack, config, llm } = input;
  const risk: Risk | undefined = pack.risks.find((r) => r.type === dimension);
  const fallbackText = buildTemplateQuestion(dimension, pack, config);
  const fallbackCitations = citationsForDimension(pack, dimension);
  const template: GeneratedQuestion = {
    id: `q-${dimension}`,
    dimension,
    text: fallbackText,
    citations: fallbackCitations,
    source: "template",
    guard: { ok: true, attempts: 0, invalidKeys: [], invalidNumbers: [], rejected: [] },
  };
  if (!llm) return template;

  const citationMap = allCitationMap(pack);
  const rejected: string[] = [];
  let lastInvalidKeys: string[] = [];
  let lastInvalidNumbers: string[] = [];
  const attempts = 2;
  for (let i = 0; i < attempts; i++) {
    let raw: string;
    try {
      raw = await llm(buildQuestionMessages(dimension, pack, config), {
        model: input.model,
        max_completion_tokens: 250,
      });
    } catch {
      rejected.push("LLM call failed.");
      continue;
    }
    const parsed = parseQuestionOutput(raw);
    if (!parsed) {
      rejected.push("Response was not valid JSON with a question.");
      continue;
    }
    const guard = citationGuard(parsed.question, pack);
    if (!guard.ok) {
      lastInvalidKeys = guard.invalidKeys;
      lastInvalidNumbers = guard.invalidNumbers;
      rejected.push(
        `Unverified citations: ${[...guard.invalidKeys, ...guard.invalidNumbers].join(", ")}`,
      );
      continue;
    }

    // Resolve citations that actually appear in the question text (or that the model declared and exist in the pack).
    const questionKeys = Array.from(new Set(parsed.question.match(ISSUE_KEY_RE) ?? []));
    const declaredKeys = parsed.citationKeys.filter((k) => citationMap.has(k));
    const chosenKeys = questionKeys.filter((k) => citationMap.has(k));
    for (const k of declaredKeys) if (!chosenKeys.includes(k)) chosenKeys.push(k);
    let citations = chosenKeys.map((k) => citationMap.get(k)!).slice(0, 3);

    // If the risk has real citations, the question must cite at least one of them.
    const requiredKeys = new Set((risk?.citations ?? []).map((c) => c.key));
    if (requiredKeys.size > 0 && !citations.some((c) => requiredKeys.has(c.key))) {
      // Try to find a real key mentioned in the question that belongs to the risk, else reject.
      const matched = questionKeys.filter((k) => requiredKeys.has(k));
      if (matched.length === 0) {
        rejected.push("Question omitted required issue-key citations.");
        continue;
      }
      citations = matched.map((k) => citationMap.get(k)!).slice(0, 3);
    }

    return {
      id: `q-${dimension}`,
      dimension,
      text: parsed.question,
      citations,
      source: "llm",
      guard: { ok: true, attempts: i + 1, invalidKeys: [], invalidNumbers: [], rejected },
    };
  }

  return {
    ...template,
    guard: {
      ok: true,
      attempts,
      invalidKeys: lastInvalidKeys,
      invalidNumbers: lastInvalidNumbers,
      rejected,
    },
  };
}

/** Deterministic structural checks returned as citations for an epic (used in structural mode). */
export function riskCitations(pack: EvidencePack, dimension: Dimension): Citation[] {
  return pack.risks.find((r) => r.type === dimension)?.citations ?? [];
}
