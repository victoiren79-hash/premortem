import { describe, expect, it } from "vitest";
import {
  buildJudgeMessages,
  extractAnswerEvidence,
  extractDateCandidates,
  judgeAnswer,
  parseJudgeOutput,
} from "../src/index.js";
import type { KnownPerson, LlmChatMessage } from "../src/index.js";
import { CONFIG } from "./fixtures.js";

const AS_OF = "2026-12-18T10:00:00.000Z";
const PEOPLE: KnownPerson[] = [
  { name: "Alice Njoroge", username: "alice" },
  { name: "Bob Mensah", username: "bob" },
];

const json = (obj: unknown) => JSON.stringify(obj);

describe("date extraction", () => {
  it("parses explicit dates in several formats", () => {
    expect(extractDateCandidates("by 2027-01-15", AS_OF)).toContain("2027-01-15");
    expect(extractDateCandidates("by January 15, 2027", AS_OF)).toContain("2027-01-15");
    expect(extractDateCandidates("by 15 Jan 2027", AS_OF)).toContain("2027-01-15");
    expect(extractDateCandidates("by 1/15/2027", AS_OF)).toContain("2027-01-15");
    expect(extractDateCandidates("by end of Q1 2027", AS_OF)).toContain("2027-03-31");
  });

  it("defaults a missing year to the next future occurrence", () => {
    expect(extractDateCandidates("by January 15", AS_OF)).toEqual(["2027-01-15"]);
    expect(extractDateCandidates("by December 20", AS_OF)).toEqual(["2026-12-20"]);
  });

  it("parses relative future dates", () => {
    expect(extractDateCandidates("in two weeks", AS_OF)).toEqual(["2027-01-01"]);
    expect(extractDateCandidates("in 3 days", AS_OF)).toEqual(["2026-12-21"]);
    expect(extractDateCandidates("tomorrow", AS_OF)).toEqual(["2026-12-19"]);
  });

  it("rejects impossible dates", () => {
    expect(extractDateCandidates("on 2027-02-30", AS_OF)).toEqual([]);
  });
});

describe("deterministic Judge layer", () => {
  it("confirms a known person as owner", () => {
    const ev = extractAnswerEvidence("Alice Njoroge will own the dependency.", AS_OF, CONFIG, PEOPLE);
    expect(ev.ownerConfirmed).toBe(true);
    expect(ev.ownerCandidate).toBe("Alice Njoroge");
  });

  it("extracts explicit owner candidates without confirming them", () => {
    const ev = extractAnswerEvidence("Owner: Kwame Osei will handle it.", AS_OF, CONFIG, PEOPLE);
    expect(ev.ownerCandidate).toBe("Kwame Osei");
    expect(ev.ownerConfirmed).toBe(false);
  });

  it("confirms future dates and rejects past dates", () => {
    const future = extractAnswerEvidence("We will finish by 2027-01-15.", AS_OF, CONFIG, PEOPLE);
    expect(future.dateConfirmed).toBe(true);
    expect(future.date).toBe("2027-01-15");

    const past = extractAnswerEvidence("We will finish by 2026-12-01.", AS_OF, CONFIG, PEOPLE);
    expect(past.dateConfirmed).toBe(false);
    expect(past.dateWasPast).toBe(true);
  });

  it("confirms a named mechanism but not a generic intent", () => {
    const named = extractAnswerEvidence("Add feature flag checkout_v2 before rollout.", AS_OF, CONFIG, PEOPLE);
    expect(named.mechanismConfirmed).toBe(true);
    expect(named.mechanismCandidate).toBe("feature flag");

    const ticket = extractAnswerEvidence("The rollback steps are in OPS-42.", AS_OF, CONFIG, PEOPLE);
    expect(ticket.mechanismConfirmed).toBe(true);
    expect(ticket.mechanismCandidate).toBe("OPS-42");

    const generic = extractAnswerEvidence("We'll write a runbook before launch.", AS_OF, CONFIG, PEOPLE);
    expect(generic.mechanismConfirmed).toBe(false);

    const namedRunbook = extractAnswerEvidence(
      "We'll use the rollback runbook for the Kafka migration.",
      AS_OF,
      CONFIG,
      PEOPLE,
    );
    expect(namedRunbook.mechanismConfirmed).toBe(true);
  });

  it("treats content-free answers as unanswered", () => {
    expect(extractAnswerEvidence("", AS_OF, CONFIG, PEOPLE).unanswered).toBe(true);
    expect(extractAnswerEvidence("n/a", AS_OF, CONFIG, PEOPLE).unanswered).toBe(true);
    expect(extractAnswerEvidence("TBD", AS_OF, CONFIG, PEOPLE).unanswered).toBe(false);
  });

  it("detects the same answers through extractDateCandidates with long text", () => {
    const ev = extractAnswerEvidence(
      "We have discussed this in many meetings and will definitely think about risk very carefully before launch, considering every angle and making sure the team is aligned on the outcome.",
      AS_OF,
      CONFIG,
      PEOPLE,
    );
    expect(ev.ownerConfirmed).toBe(false);
    expect(ev.dateConfirmed).toBe(false);
    expect(ev.mechanismConfirmed).toBe(false);
  });
});

describe("judgeAnswer", () => {
  it("accepts an answer with a confirmed owner, date, or mechanism", async () => {
    const res = await judgeAnswer({
      dimension: "rollback",
      question: "What is your rollback plan?",
      answer: "Alice Njoroge owns it; rollback runbook is in OPS-42; we test it by 2027-01-10.",
      asOf: AS_OF,
      config: CONFIG,
      knownPeople: PEOPLE,
    });
    expect(res.verdict).toBe("accepted");
    expect(res.checks.owner_ok).toBe(true);
    expect(res.checks.date_ok).toBe(true);
    expect(res.checks.mechanism_ok).toBe(true);
    expect(res.evidence.owner).toBe("Alice Njoroge");
    expect(res.evidence.date).toBe("2027-01-10");
    expect(res.evidence.mechanism).toBe("OPS-42");
    expect(res.llmUsed).toBe(false);
  });

  it("rejects long but vague answers (gaming test)", async () => {
    const longVague =
      "We will make sure the team writes a detailed rollback plan before launch and considers all possible failure modes carefully. " +
      "Everyone agrees this is important and we have discussed it extensively across several meetings. " +
      "We are committed to doing the right thing and will follow up as needed.";
    const res = await judgeAnswer({
      dimension: "rollback",
      question: "What is your rollback plan?",
      answer: longVague,
      asOf: AS_OF,
      config: CONFIG,
      knownPeople: PEOPLE,
    });
    expect(res.verdict).toBe("vague");
    expect(res.checks).toEqual({ owner_ok: false, date_ok: false, mechanism_ok: false });
  });

  it("explains when a date is in the past or a named owner is not on the site", async () => {
    const past = await judgeAnswer({
      dimension: "rollback",
      question: "What is your rollback plan?",
      answer: "We will finish this by 2026-12-01.",
      asOf: AS_OF,
      config: CONFIG,
      knownPeople: PEOPLE,
    });
    expect(past.verdict).toBe("vague");
    expect(past.reason).toMatch(/2026-12-01 is in the past/i);

    const unknownOwner = await judgeAnswer({
      dimension: "rollback",
      question: "Who owns the rollback plan?",
      answer: "Owner: Kwame Osei will handle it.",
      asOf: AS_OF,
      config: CONFIG,
      knownPeople: PEOPLE,
      resolveOwner: async () => false,
    });
    expect(unknownOwner.verdict).toBe("vague");
    expect(unknownOwner.reason).toMatch(/Kwame Osei.*not found on this Jira site/i);
  });

  it("keeps empty answers unanswered without calling the LLM", async () => {
    let called = false;
    const llm = (async () => {
      called = true;
      return json({ verdict: "accepted", evidence: {}, reason: "x" });
    }) as unknown as Parameters<typeof judgeAnswer>[0]["llm"];
    const res = await judgeAnswer({
      dimension: "scope",
      question: "What is out of scope?",
      answer: "   ",
      asOf: AS_OF,
      config: CONFIG,
      knownPeople: PEOPLE,
      llm,
    });
    expect(res.verdict).toBe("unanswered");
    expect(called).toBe(false);
  });

  it("lets the LLM confirm acceptance only when deterministic checks also confirm", async () => {
    const res = await judgeAnswer({
      dimension: "dependencies",
      question: "Who owns the dependency?",
      answer: "Kwame Osei will handle the platform dependency by 2027-02-01.",
      asOf: AS_OF,
      config: CONFIG,
      knownPeople: PEOPLE,
      llmReply: json({
        dimension: "dependencies",
        verdict: "accepted",
        evidence: { owner: "Kwame Osei", date: "2027-02-01", mechanism: null },
        reason: "Names an owner and a date.",
      }),
      resolveOwner: async (candidate) => candidate === "Kwame Osei",
    });
    expect(res.verdict).toBe("accepted");
    expect(res.llmUsed).toBe(true);
    expect(res.checks.owner_ok).toBe(true);
    expect(res.checks.date_ok).toBe(true);
    expect(res.evidence.owner).toBe("Kwame Osei");
  });

  it("downgrades an LLM accept when nothing is deterministically confirmed", async () => {
    const res = await judgeAnswer({
      dimension: "rollback",
      question: "What is your rollback plan?",
      answer: "The team feels good about the plan and will handle any issues that come up.",
      asOf: AS_OF,
      config: CONFIG,
      knownPeople: PEOPLE,
      llmReply: json({
        dimension: "rollback",
        verdict: "accepted",
        evidence: { owner: "Someone", date: null, mechanism: "process" },
        reason: "Sounds reasonable.",
      }),
    });
    expect(res.verdict).toBe("vague");
    expect(res.llmUsed).toBe(true);
    expect(res.llmVerdict).toBe("accepted");
    expect(res.evidence).toEqual({ owner: null, date: null, mechanism: null });
  });

  it("rejects LLM-invented evidence that does not appear in the answer", async () => {
    const res = await judgeAnswer({
      dimension: "testing",
      question: "What gates release?",
      answer: "We plan to finish everything soon and test it properly.",
      asOf: AS_OF,
      config: CONFIG,
      knownPeople: PEOPLE,
      llmReply: json({
        dimension: "testing",
        verdict: "accepted",
        evidence: { owner: "Kwame Osei", date: "2027-02-01", mechanism: "payments_e2e" },
        reason: "Claims an owner, date and test suite that the answer never mentions.",
      }),
    });
    expect(res.verdict).toBe("vague");
    expect(res.llmUsed).toBe(true);
    expect(res.checks).toEqual({ owner_ok: false, date_ok: false, mechanism_ok: false });
    expect(res.evidence).toEqual({ owner: null, date: null, mechanism: null });
  });

  it("respects an LLM vague verdict even when a specific was detected", async () => {
    const res = await judgeAnswer({
      dimension: "scope",
      question: "What is out of scope?",
      answer: "Alice Njoroge will decide scope by 2027-01-15.",
      asOf: AS_OF,
      config: CONFIG,
      knownPeople: PEOPLE,
      llmReply: json({
        dimension: "scope",
        verdict: "vague",
        evidence: { owner: "Alice Njoroge", date: "2027-01-15", mechanism: null },
        reason: "Names people but does not say what is out of scope.",
      }),
    });
    expect(res.verdict).toBe("vague");
    expect(res.checks.owner_ok).toBe(true);
  });

  it("falls back to deterministic grading when the LLM fails or returns garbage", async () => {
    const llm = (async () => "not json at all") as unknown as Parameters<typeof judgeAnswer>[0]["llm"];
    const res = await judgeAnswer({
      dimension: "testing",
      question: "What gates release?",
      answer: "Integration test suite payments_e2e must pass by 2027-01-05.",
      asOf: AS_OF,
      config: CONFIG,
      knownPeople: PEOPLE,
      llm,
    });
    expect(res.verdict).toBe("accepted");
    expect(res.llmUsed).toBe(false);
    expect(res.checks.mechanism_ok || res.checks.date_ok).toBe(true);
  });

  it("does not accept a past date as the only specific", async () => {
    const res = await judgeAnswer({
      dimension: "rollback",
      question: "What is your rollback plan?",
      answer: "The rollback runbook was written by Alice Njoroge for 2026-12-01.",
      asOf: AS_OF,
      config: CONFIG,
      knownPeople: PEOPLE,
    });
    // Owner is confirmed, so it is accepted for the owner, but the date itself must not be confirmed.
    expect(res.checks.date_ok).toBe(false);
    expect(res.evidence.date).toBeNull();
    expect(res.checks.owner_ok).toBe(true);
  });

  it("validates LLM-extracted dates and mechanisms deterministically", async () => {
    const res = await judgeAnswer({
      dimension: "rollback",
      question: "What is your rollback plan?",
      answer: "We have a rollback plan at https://wiki.example.test/runbooks/checkout.",
      asOf: AS_OF,
      config: CONFIG,
      knownPeople: PEOPLE,
      llmReply: json({
        dimension: "rollback",
        verdict: "accepted",
        evidence: { owner: null, date: null, mechanism: "https://wiki.example.test/runbooks/checkout" },
        reason: "Links a concrete runbook.",
      }),
    });
    expect(res.verdict).toBe("accepted");
    expect(res.checks.mechanism_ok).toBe(true);
  });
});

describe("LLM Judge output parsing", () => {
  it("parses a fenced JSON response", () => {
    const parsed = parseJudgeOutput(
      '```json\n{"dimension":"rollback","verdict":"accepted","evidence":{"owner":"Alice","date":"2027-01-01","mechanism":"runbook"},"reason":"Specific."}\n```',
      "rollback",
    );
    expect(parsed).not.toBeNull();
    expect(parsed!.verdict).toBe("accepted");
    expect(parsed!.evidence.owner).toBe("Alice");
    expect(parsed!.evidence.date).toBe("2027-01-01");
  });

  it("rejects malformed or invalid verdicts", () => {
    expect(parseJudgeOutput("not json", "scope")).toBeNull();
    expect(parseJudgeOutput('{"verdict":"maybe"}', "scope")).toBeNull();
    expect(parseJudgeOutput('{"verdict":"accepted","evidence":[],"reason":5}', "scope")!.verdict).toBe("accepted");
  });

  it("normalizes null-like evidence strings to null", () => {
    const parsed = parseJudgeOutput(
      '{"verdict":"vague","evidence":{"owner":"null","date":"none","mechanism":"N/A"},"reason":"No specifics."}',
      "scope",
    );
    expect(parsed!.evidence).toEqual({ owner: null, date: null, mechanism: null });
  });

  it("builds a prompt that states the dimensions and strict rules", () => {
    const messages: LlmChatMessage[] = buildJudgeMessages({
      dimension: "ownership",
      question: "Who owns the epic?",
      answer: "Alice.",
      asOf: AS_OF,
      knownPeople: PEOPLE,
    });
    expect(messages.length).toBe(2);
    expect(messages[0].content).toContain("accepted");
    expect(messages[0].content).toContain("Length never counts");
    expect(messages[1].content).toContain("As-of date: 2026-12-18");
    expect(messages[1].content).toContain("Alice Njoroge @alice");
  });
});
