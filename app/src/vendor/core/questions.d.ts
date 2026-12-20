import type { Citation, Dimension, EvidencePack } from "./schema.js";
import type { PremortemConfig } from "./config.js";
import type { LlmChat, LlmChatMessage } from "./judge.js";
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
export declare function allowedEvidenceTokens(pack: EvidencePack): {
    keys: Set<string>;
    numbers: Set<string>;
};
/**
 * Reject any LLM-written question that cites an issue key or number not present in the evidence pack.
 * This makes hallucinated citations impossible to display.
 */
export declare function citationGuard(questionText: string, pack: EvidencePack): QuestionGuardResult;
/** Deterministic, evidence-grounded question used as the fallback for every dimension. */
export declare function buildTemplateQuestion(dimension: Dimension, pack: EvidencePack, config: PremortemConfig): string;
export declare function buildQuestionMessages(dimension: Dimension, pack: EvidencePack, config: PremortemConfig): LlmChatMessage[];
export declare function parseQuestionOutput(raw: string): {
    question: string;
    citationKeys: string[];
} | null;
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
export declare function generateQuestion(input: GenerateQuestionInput): Promise<GeneratedQuestion>;
/** Deterministic structural checks returned as citations for an epic (used in structural mode). */
export declare function riskCitations(pack: EvidencePack, dimension: Dimension): Citation[];
