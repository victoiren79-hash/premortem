import type { Dimension, Verdict } from "./schema.js";
import type { PremortemConfig } from "./config.js";
export type KnownPerson = {
    id?: string;
    name: string;
    username?: string;
    email?: string;
};
export type LlmChatMessage = {
    role: "system" | "user" | "assistant";
    content: string;
};
export type LlmChat = (messages: LlmChatMessage[], options?: {
    model?: string;
    max_completion_tokens?: number;
}) => Promise<string>;
export type JudgeEvidence = {
    owner: string | null;
    date: string | null;
    mechanism: string | null;
};
export type JudgeChecks = {
    owner_ok: boolean;
    date_ok: boolean;
    mechanism_ok: boolean;
};
export type RuleEvidence = {
    ownerCandidate: string | null;
    ownerConfirmed: boolean;
    date: string | null;
    dateConfirmed: boolean;
    dateWasPast: boolean;
    mechanismCandidate: string | null;
    mechanismConfirmed: boolean;
    unanswered: boolean;
};
export type JudgeResult = {
    dimension: Dimension;
    verdict: Verdict;
    evidence: JudgeEvidence;
    checks: JudgeChecks;
    reason: string;
    deterministicVerdict: Verdict;
    llmUsed: boolean;
    llmVerdict?: Verdict;
};
export type ParsedJudgeOutput = {
    dimension?: string;
    verdict: Verdict;
    evidence: JudgeEvidence;
    reason: string;
};
declare function isoToUtc(iso: string): number | null;
/** Extract every concrete calendar date mentioned in the answer. */
export declare function extractDateCandidates(text: string, asOfIso: string): string[];
declare function isUnanswered(answer: string): boolean;
/** Deterministic extraction and verification layer of the Judge. */
export declare function extractAnswerEvidence(answer: string, asOfIso: string, config: PremortemConfig, knownPeople?: KnownPerson[]): RuleEvidence;
export declare function buildJudgeMessages(input: {
    dimension: Dimension;
    question: string;
    answer: string;
    asOf: string;
    knownPeople: KnownPerson[];
}): LlmChatMessage[];
/** Parse and validate the LLM Judge response. Returns null when the response is malformed. */
export declare function parseJudgeOutput(raw: string, expectedDimension: Dimension): ParsedJudgeOutput | null;
export type JudgeInput = {
    dimension: Dimension;
    question: string;
    answer: string;
    asOf: string;
    config: PremortemConfig;
    knownPeople: KnownPerson[];
    /** Optional directory check for owner candidates not in knownPeople (e.g., Jira user search). */
    resolveOwner?: (candidate: string) => Promise<boolean> | boolean;
    llm?: LlmChat;
    llmModel?: string;
    /** Test hook: pass a raw LLM reply without calling a model. */
    llmReply?: string;
};
/**
 * Hybrid Judge. Deterministic extraction runs first and is authoritative for what counts.
 * The LLM pass can only downgrade or confirm acceptance when the deterministic layer also
 * confirms at least one specific. Length never raises the score.
 */
export declare function judgeAnswer(input: JudgeInput): Promise<JudgeResult>;
export { isUnanswered, isoToUtc };
