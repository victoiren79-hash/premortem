import { asUser } from "@forge/api";
import { kvs } from "@forge/kvs";
import { chat } from "@forge/llm";
import { DEFAULT_CONFIG } from "./vendor/core/index.js";
import llmConfig from "./vendor/data/llm-config.js";
import { createKvsStore } from "./services/storage.js";
import { createJiraClient } from "./services/jira.js";
import { createConfluenceClient } from "./services/confluence.js";
import { createTeamworkGraph } from "./services/teamworkGraph.js";

/**
 * Builds the per-invocation context consumed by services. Services never import Forge packages
 * directly, which keeps them unit-testable with fakes.
 */
export function createForgeContext({ asApp = false, cloudId, accountId, now } = {}) {
  const store = createKvsStore(kvs);
  const jira = createJiraClient({ asApp });
  const confluence = createConfluenceClient({ asApp });
  const graph = createTeamworkGraph({ asUser }, cloudId);

  const llm = async (messages, options = {}) => {
    const model = options.model ?? llmConfig.question_model;
    const response = await chat({
      model,
      messages: messages.map((m) => ({ role: m.role, content: m.content })),
      max_completion_tokens: options.max_completion_tokens ?? 400,
    });
    const content = response?.choices?.[0]?.message?.content;
    if (typeof content === "string") return content;
    if (Array.isArray(content)) return content.map((p) => (typeof p === "string" ? p : p?.text ?? "")).join("");
    return "";
  };

  return {
    store,
    jira,
    confluence,
    graph,
    llm,
    llmModels: {
      question: llmConfig.question_model,
      judge: llmConfig.judge_model,
    },
    config: DEFAULT_CONFIG,
    nowIso: () => (now ? now : new Date().toISOString()),
    cloudId: cloudId ?? null,
    accountId: accountId ?? null,
    asApp,
  };
}
