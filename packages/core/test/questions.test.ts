import { describe, expect, it } from "vitest";
import {
  allowedEvidenceTokens,
  buildTemplateQuestion,
  challengeAt,
  citationGuard,
  generateQuestion,
  parseQuestionOutput,
} from "../src/index.js";
import type { Dimension, LlmChat } from "../src/index.js";
import { CONFIG, precedentHistory, targetEpic } from "./fixtures.js";

const target = targetEpic();
const history = precedentHistory();
const pack = challengeAt(target, target.kickoffAt, history, CONFIG);
const json = (obj: unknown) => JSON.stringify(obj);

describe("citation guard", () => {
  it("allows keys and numbers that exist in the evidence pack", () => {
    const q = "Dependencies blocked 6 of 6 comparable epics (100%, e.g. HIST-1). For EP-1, which owner will de-risk the platform dependency and by what date?";
    const res = citationGuard(q, pack);
    expect(res.ok).toBe(true);
    expect(res.invalidKeys).toEqual([]);
    expect(res.invalidNumbers).toEqual([]);
  });

  it("rejects invented issue keys", () => {
    const res = citationGuard("Like FAKE-999 showed, who owns the platform dependency?", pack);
    expect(res.ok).toBe(false);
    expect(res.invalidKeys).toContain("FAKE-999");
  });

  it("rejects invented statistics", () => {
    const res = citationGuard("87% of similar epics failed on dependencies. Who owns the blocker?", pack);
    expect(res.ok).toBe(false);
    expect(res.invalidNumbers).toContain("87");
  });

  it("accepts percentages derived from stored rates", () => {
    const res = citationGuard("The failure rate was 100% across 6 epics (HIST-1).", pack);
    expect(res.ok).toBe(true);
  });

  it("allows a question with no citations or numbers", () => {
    expect(citationGuard("What is out of scope for this epic?", pack).ok).toBe(true);
  });

  it("extracts allowed tokens from the pack", () => {
    const tokens = allowedEvidenceTokens(pack);
    expect(tokens.keys.has("HIST-1")).toBe(true);
    expect(tokens.keys.has("EXT-1")).toBe(true);
    expect(tokens.keys.has("EP-1")).toBe(true);
    expect(tokens.numbers.has("100")).toBe(true);
  });
});

describe("template questions", () => {
  const dims: Dimension[] = ["dependencies", "scope", "ownership", "rollback", "testing"];
  for (const dim of dims) {
    it(`builds a grounded ${dim} question that passes the guard`, () => {
      const text = buildTemplateQuestion(dim, pack, CONFIG);
      expect(text.length).toBeGreaterThan(40);
      expect(text).toContain("EP-1");
      const guard = citationGuard(text, pack);
      expect(guard.ok).toBe(true);
      if (dim === "dependencies") {
        // The precedent risk has real citations and the template must cite one.
        expect(text).toMatch(/HIST-|EXT-/);
      }
    });
  }
});

describe("generateQuestion", () => {
  it("falls back to the deterministic template without an LLM", async () => {
    const q = await generateQuestion({ dimension: "dependencies", pack, config: CONFIG });
    expect(q.source).toBe("template");
    expect(q.dimension).toBe("dependencies");
    expect(q.id).toBe("q-dependencies");
    expect(q.citations.length).toBeGreaterThan(0);
    expect(q.guard.ok).toBe(true);
  });

  it("accepts a valid LLM question and resolves its real citations", async () => {
    const llm: LlmChat = async () =>
      json({
        question:
          "Dependencies blocked 6 of 6 comparable epics (100%, e.g. HIST-1). For EP-1, which named owner is accountable for the platform dependency and by what date will it be resolved?",
        citation_keys: ["HIST-1", "EXT-1"],
      });
    const q = await generateQuestion({ dimension: "dependencies", pack, config: CONFIG, llm });
    expect(q.source).toBe("llm");
    expect(q.text).toContain("HIST-1");
    expect(q.citations[0].key).toBe("HIST-1");
    expect(q.citations.length).toBeGreaterThan(0);
  });

  it("rejects hallucinated keys and regenerates before falling back", async () => {
    let calls = 0;
    const llm: LlmChat = async () => {
      calls++;
      return json({
        question: calls === 1 ? "As FAKE-999 showed, who owns the dependency?" : "Who owns the dependency in HIST-1?",
        citation_keys: ["HIST-1"],
      });
    };
    const q = await generateQuestion({ dimension: "dependencies", pack, config: CONFIG, llm });
    expect(q.source).toBe("llm");
    expect(calls).toBe(2);
    expect(q.guard.attempts).toBe(2);
    expect(q.guard.rejected.length).toBe(1);
    expect(q.text).not.toContain("FAKE-999");
  });

  it("falls back to the template if both attempts cite invented data", async () => {
    // Second attempt would be "valid" only if the prefix/suffix logic is wrong; make both invalid.
    const llm: LlmChat = async () => json({ question: "FAKE-999 shows 87% failure for EP-1. Who owns it?", citation_keys: [] });
    const q = await generateQuestion({ dimension: "dependencies", pack, config: CONFIG, llm });
    expect(q.source).toBe("template");
    expect(q.guard.attempts).toBe(2);
    expect(q.guard.rejected.length).toBe(2);
    expect(q.guard.invalidKeys).toContain("FAKE-999");
    expect(q.guard.invalidNumbers).toContain("87");
    expect(citationGuard(q.text, pack).ok).toBe(true);
  });

  it("rejects an LLM question that omits required real citations for a precedent risk", async () => {
    const llm: LlmChat = async () =>
      json({ question: "For EP-1, who owns the platform dependency and by what date?", citation_keys: [] });
    const q = await generateQuestion({ dimension: "dependencies", pack, config: CONFIG, llm });
    expect(q.source).toBe("template");
    expect(q.guard.rejected.join(" ")).toContain("omitted required");
  });

  it("falls back when the LLM call throws", async () => {
    const llm: LlmChat = async () => {
      throw new Error("rate limited");
    };
    const q = await generateQuestion({ dimension: "scope", pack, config: CONFIG, llm });
    expect(q.source).toBe("template");
    expect(q.guard.rejected.length).toBe(2);
  });

  it("accepts plain-text LLM replies when they pass the guard", async () => {
    const llm: LlmChat = async () => "Who owns the platform dependency for EP-1 and by what date?";
    const q = await generateQuestion({ dimension: "dependencies", pack, config: CONFIG, llm });
    // Missing required citation key → rejected and falls back.
    expect(q.source).toBe("template");

    const llm2: LlmChat = async () => "Which named owner and date de-risk the platform dependency (like HIST-1) for EP-1?";
    const q2 = await generateQuestion({ dimension: "dependencies", pack, config: CONFIG, llm: llm2 });
    expect(q2.source).toBe("llm");
  });
});

describe("parseQuestionOutput", () => {
  it("parses JSON inside code fences", () => {
    const parsed = parseQuestionOutput('```json\n{"question":"Who owns EP-1?","citation_keys":["EP-1"]}\n```');
    expect(parsed).toEqual({ question: "Who owns EP-1?", citationKeys: ["EP-1"] });
  });

  it("parses plain text questions", () => {
    const parsed = parseQuestionOutput("Who owns the dependency?");
    expect(parsed).toEqual({ question: "Who owns the dependency?", citationKeys: [] });
  });

  it("rejects junk", () => {
    expect(parseQuestionOutput("")).toBeNull();
    expect(parseQuestionOutput("{}")).toBeNull();
    expect(parseQuestionOutput("{} extra")).toBeNull();
  });
});
