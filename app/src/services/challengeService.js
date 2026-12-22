import {
  DIMENSIONS,
  buildBriefModel,
  challengeAt,
  collectPeople,
  computeTier,
  dimensionPriority,
  generateQuestion,
  judgeAnswer,
  predictionsFromEvidence,
  renderBriefHtml,
  riskTypeInfo,
} from "../vendor/core/index.js";
import { assertIssueKey } from "./validation.js";
import { fetchLiveEpic } from "./liveEpic.js";
import { graphContextFromItem } from "./teamworkGraph.js";
import {
  getBacktestSummary,
  getHistoryManifest,
  getMeta,
  getPredictionGroup,
  getSession,
  historySummary,
  loadHistory,
  savePredictionGroup,
  saveSession,
} from "./storage.js";

const MAX_ANSWER_LENGTH = 6000;

function sanitizeText(value, max) {
  return String(value ?? "")
    .replace(/\r\n/g, "\n")
    .trim()
    .slice(0, max);
}

export function historySourceLabel(sourceSummary, totalClosed) {
  if (!totalClosed) return "No closed epics in history yet";
  const hasPublic = (sourceSummary?.["public-dataset"] ?? 0) > 0;
  const hasLive = (sourceSummary?.["jira-live"] ?? 0) > 0;
  if (hasPublic && hasLive) return "Public Apache Jira backtest data + backfilled site history";
  if (hasPublic) return "Public Apache Jira backtest data";
  if (hasLive) return "Backfilled Jira site history";
  return "Closed Jira history";
}

export function attachTiersToPack(pack, backtestSummary, config) {
  const tierByType = {};
  for (const info of config.riskTypes) {
    const risk = pack.risks.find((r) => r.type === info.id);
    const baseRate = backtestSummary?.perType?.[info.id]?.baseRate ?? null;
    let tier;
    if (
      risk &&
      risk.basis === "precedent" &&
      typeof risk.nHits === "number" &&
      typeof risk.nEvaluable === "number"
    ) {
      tier = computeTier(
        { hits: risk.nHits, misses: Math.max(0, risk.nEvaluable - risk.nHits) },
        baseRate,
        config,
      );
    } else {
      tier = backtestSummary?.perType?.[info.id]?.tier ?? "unproven";
    }
    tierByType[info.id] = tier;
    if (risk) risk.tier = tier;
  }
  return tierByType;
}

function buildKnownPeople(epicRecord, graphContext = null) {
  const names = collectPeople(epicRecord).filter(Boolean);
  if (graphContext?.assignee) names.push(String(graphContext.assignee));
  return Array.from(new Set(names))
    .filter((name) => name.trim().length >= 2)
    .slice(0, 80)
    .map((name) => ({ name }));
}

/**
 * Forge LLM calls are opt-in per installation. When the toggle is off (the default), question
 * generation uses deterministic templates and the Judge uses its deterministic gate only, so no
 * Forge LLM usage is incurred. Any LLM failure is handled by the same fallbacks.
 */
async function resolveLlm(ctx) {
  if (typeof ctx.llm !== "function") return null;
  try {
    const meta = await getMeta(ctx.store);
    return meta.llmEnabled === true ? ctx.llm : null;
  } catch {
    return null;
  }
}

async function buildSettings(store) {
  const meta = await getMeta(store);
  return { llmEnabled: meta.llmEnabled === true };
}

function buildVerdictsArray(session) {
  return session.questionOrder
    .filter((dim) => session.verdicts?.[dim])
    .map((dim) => ({
      dimension: dim,
      verdict: session.verdicts[dim].verdict,
      reason: session.verdicts[dim].reason,
      questionText: session.verdicts[dim].questionText,
      answer: session.verdicts[dim].answer,
    }));
}

function buildDecisions(session) {
  return Object.entries(session.review ?? {}).map(([type, d]) => ({ type, ...d }));
}

export function sessionView(session, predictions, ctx) {
  const config = ctx.config;
  const order = session.questionOrder;
  const currentDim = session.currentIndex < order.length ? order[session.currentIndex] : null;
  const currentQuestion = currentDim ? session.questions?.[currentDim] ?? null : null;
  const dimensions = order.map((dim, idx) => {
    const info = riskTypeInfo(config, dim);
    const verdict = session.verdicts?.[dim] ?? null;
    let state;
    if (idx < session.currentIndex) {
      state = verdict?.verdict === "accepted" ? "accepted" : verdict?.verdict === "unanswered" ? "unanswered" : "flagged";
    } else if (idx === session.currentIndex && session.status === "in_challenge") {
      state = "current";
    } else if (verdict) {
      state = verdict.verdict === "accepted" ? "accepted" : verdict.verdict === "unanswered" ? "unanswered" : "flagged";
    } else {
      state = "pending";
    }
    return {
      dimension: dim,
      label: info.label,
      state,
      verdict: verdict ? { verdict: verdict.verdict, reason: verdict.reason } : null,
    };
  });

  const verdicts = {};
  for (const dim of order) {
    const v = session.verdicts?.[dim];
    if (!v) continue;
    verdicts[dim] = {
      dimension: dim,
      verdict: v.verdict,
      reason: v.reason,
      evidence: v.evidence,
      checks: v.checks,
      questionText: v.questionText,
      answer: v.answer,
      answeredAt: v.answeredAt,
      llmUsed: v.llmUsed,
      skipped: Boolean(v.skipped),
    };
  }

  const brief =
    session.status !== "in_challenge"
      ? buildBriefModel({
          pack: session.pack,
          config,
          verdicts: buildVerdictsArray(session),
          decisions: buildDecisions(session),
          tierByType: session.tierByType,
          provenanceLabel: "Live",
          dataSourceLabel: historySourceLabel(
            session.pack.history.sourceSummary,
            session.pack.history.totalClosed,
          ),
          generatedAt: session.pack.generatedAt,
        })
      : null;

  const predictionRows = (predictions ?? []).map((p) => ({
    riskType: p.riskType,
    basis: p.basis,
    title: p.title,
    detail: p.detail,
    rate: p.rate ?? null,
    nEvaluable: p.nEvaluable ?? null,
    nUnknown: p.nUnknown ?? null,
    outcome: p.outcome ?? null,
    outcomeReason: p.outcomeReason ?? null,
    gradedAt: p.gradedAt ?? null,
    pendingReason: p.pendingReason ?? null,
    signalValues: p.signalValues ?? null,
    citations: p.citations ?? [],
  }));

  return {
    epicKey: session.epicKey,
    projectKey: session.projectKey,
    status: session.status,
    asOf: session.asOf,
    createdAt: session.createdAt,
    updatedAt: session.updatedAt,
    mode: session.pack.mode,
    epic: {
      id: session.epicRecord.id,
      title: session.epicRecord.title,
      projectKey: session.epicRecord.projectKey,
      owner: session.epicRecord.owner ?? null,
      components: session.epicRecord.components,
      labels: session.epicRecord.labels,
      baselineDue: session.epicRecord.baselineDue ?? null,
      baselineSource: session.epicRecord.baselineSource ?? "none",
      childCount: session.epicRecord.children.length,
      sourceUrl: session.epicRecord.sourceUrl ?? null,
    },
    progress: {
      currentIndex: session.currentIndex,
      total: order.length,
      currentDimension: currentDim,
      answered: order.filter((d) => session.verdicts?.[d]).length,
      accepted: order.filter((d) => session.verdicts?.[d]?.verdict === "accepted").length,
    },
    question: currentQuestion
      ? {
          id: currentQuestion.id,
          dimension: currentQuestion.dimension,
          text: currentQuestion.text,
          citations: currentQuestion.citations ?? [],
          source: currentQuestion.source,
        }
      : null,
    dimensions,
    verdicts,
    risks: session.pack.risks,
    tierByType: session.tierByType,
    review: session.review ?? {},
    brief,
    confirm: session.confirm ?? null,
    predictions: predictionRows,
    evidence: {
      mode: session.pack.mode,
      history: session.pack.history,
      shortlist: session.pack.shortlist,
      typeStats: session.pack.typeStats,
      structural: session.pack.structural,
      thresholds: session.pack.thresholds,
      sourceLabel: historySourceLabel(
        session.pack.history.sourceSummary,
        session.pack.history.totalClosed,
      ),
    },
    graphContext: session.graphContext ?? null,
  };
}

async function loadViewFor(ctx, epicKey, session) {
  const group = await getPredictionGroup(ctx.store, "live", epicKey);
  return sessionView(session, group?.predictions ?? [], ctx);
}

export async function getEpicState(ctx, payload = {}) {
  const key = assertIssueKey(payload.epicKey ?? payload.epic);
  let session = await getSession(ctx.store, key);
  const manifest = await getHistoryManifest(ctx.store);
  const backtest = await getBacktestSummary(ctx.store);

  let predictions = [];
  if (session) {
    const group = await getPredictionGroup(ctx.store, "live", key);
    predictions = group?.predictions ?? [];
    if (
      session.status === "tracking" &&
      session.confirm?.completed &&
      predictions.length > 0 &&
      predictions.every((p) => Boolean(p.outcome))
    ) {
      session = await saveSession(ctx.store, { ...session, status: "graded" });
    }
  }

  return {
    epicKey: key,
    session: session ? sessionView(session, predictions, ctx) : null,
    history: historySummary(manifest),
    backtest: backtest
      ? { meta: backtest.meta, overall: backtest.overall, perType: backtest.perType }
      : null,
    settings: await buildSettings(ctx.store),
  };
}

async function ensureQuestion(ctx, session, dimension, llm) {
  if (session.questions?.[dimension]) return session.questions[dimension];
  const activeLlm = llm !== undefined ? llm : await resolveLlm(ctx);
  const question = await generateQuestion({
    dimension,
    pack: session.pack,
    config: ctx.config,
    llm: activeLlm,
    model: ctx.llmModels?.question,
  });
  session.questions = { ...(session.questions ?? {}), [dimension]: question };
  return question;
}

export async function startChallenge(ctx, payload = {}) {
  const key = assertIssueKey(payload.epicKey ?? payload.epic);
  const existing = await getSession(ctx.store, key);
  if (existing && !payload.restart) {
    return await getEpicState(ctx, { epicKey: key });
  }
  if (existing?.confirm?.completed) {
    throw new Error("This epic's brief is already confirmed. Premortem keeps the original predictions for calibration.");
  }

  const now = ctx.nowIso();
  const history = await loadHistory(ctx.store);
  const epic = await fetchLiveEpic(ctx.jira, key, { maxChildChangelogs: 30, maxTargets: 25 });
  const projectKey = epic.projectKey;
  const pack = challengeAt(epic, now, history, ctx.config, { now });
  const backtest = await getBacktestSummary(ctx.store);
  const tierByType = attachTiersToPack(pack, backtest, ctx.config);
  const questionOrder = dimensionPriority(pack, ctx.config);
  for (const dim of DIMENSIONS) {
    if (!questionOrder.includes(dim)) questionOrder.push(dim);
  }

  const session = {
    id: `live:${key}:${now}`,
    epicKey: key,
    projectKey,
    asOf: now,
    createdAt: now,
    updatedAt: now,
    status: "in_challenge",
    epicRecord: epic,
    pack,
    questionOrder,
    questions: {},
    currentIndex: 0,
    verdicts: {},
    review: {},
    confirm: null,
    tierByType,
    provenance: { origin: "live", source: "jira-live", label: "Live" },
    graphContext: null,
  };

  if (ctx.graph?.getIssue && epic.externalId) {
    const graphItem = await ctx.graph.getIssue(epic.externalId);
    session.graphContext = graphContextFromItem(graphItem, key, ctx.nowIso());
  }

  const llm = await resolveLlm(ctx);
  await ensureQuestion(ctx, session, questionOrder[0], llm);

  const predictions = predictionsFromEvidence(pack, {
    origin: "live",
    epicKey: key,
    projectKey,
    source: epic.source,
    createdAt: now,
  });
  await savePredictionGroup(
    ctx.store,
    {
      epicKey: key,
      origin: "live",
      source: epic.source,
      projectKey,
      confirmed: false,
      predictions,
    },
    { updateIndex: false },
  );
  await saveSession(ctx.store, session);
  return await getEpicState(ctx, { epicKey: key });
}

async function markPredictionsConfirmed(ctx, epicKey) {
  const group = await getPredictionGroup(ctx.store, "live", epicKey);
  if (!group) return;
  if (group.confirmed === true) return;
  await savePredictionGroup(ctx.store, { ...group, confirmed: true });
}

async function advanceAfterVerdict(ctx, session) {
  if (session.currentIndex < session.questionOrder.length - 1) {
    session.currentIndex += 1;
    const nextDim = session.questionOrder[session.currentIndex];
    if (!session.questions?.[nextDim]) {
      const llm = await resolveLlm(ctx);
      const question = await generateQuestion({
        dimension: nextDim,
        pack: session.pack,
        config: ctx.config,
        llm,
        model: ctx.llmModels?.question,
      });
      session.questions = { ...(session.questions ?? {}), [nextDim]: question };
    }
  } else {
    session.currentIndex = session.questionOrder.length;
    session.status = "briefed";
  }
}

export async function submitAnswer(ctx, payload = {}) {
  const key = assertIssueKey(payload.epicKey ?? payload.epic);
  const session = await getSession(ctx.store, key);
  if (!session) throw new Error("No challenge is in progress for this epic. Start a challenge first.");
  if (session.status !== "in_challenge") throw new Error("This challenge is no longer accepting answers.");
  const dim = session.questionOrder[session.currentIndex];
  if (!dim) throw new Error("There is no current question.");
  if (payload.dimension && payload.dimension !== dim) {
    throw new Error("Answers must be submitted for the current question.");
  }
  const answer = String(payload.answer ?? "");
  if (answer.length > MAX_ANSWER_LENGTH) {
    throw new Error(`Answer is too long (${MAX_ANSWER_LENGTH} characters maximum).`);
  }

  const question = await ensureQuestion(ctx, session, dim);
  const knownPeople = buildKnownPeople(session.epicRecord, session.graphContext);
  const now = ctx.nowIso();
  const llm = await resolveLlm(ctx);

  const resolveOwner = async (candidate) => {
    if (!candidate || candidate.trim().length < 2) return false;
    try {
      const users = await ctx.jira.searchUsers(candidate.trim());
      const needle = candidate.trim().toLowerCase();
      return users.some((u) =>
        [u.displayName, u.emailAddress, u.accountId]
          .filter(Boolean)
          .some((v) => {
            const s = String(v).toLowerCase();
            return s === needle || s.includes(needle);
          }),
      );
    } catch {
      return false;
    }
  };

  const result = await judgeAnswer({
    dimension: dim,
    question: question.text,
    answer,
    asOf: now,
    config: ctx.config,
    knownPeople,
    resolveOwner,
    llm,
    llmModel: ctx.llmModels?.judge,
  });

  session.verdicts = {
    ...(session.verdicts ?? {}),
    [dim]: {
      ...result,
      questionText: question.text,
      answer: answer.trim(),
      answeredAt: now,
    },
  };

  if (result.verdict === "accepted") {
    await advanceAfterVerdict(ctx, session);
  }
  await saveSession(ctx.store, session);
  return await getEpicState(ctx, { epicKey: key });
}

export async function skipQuestion(ctx, payload = {}) {
  const key = assertIssueKey(payload.epicKey ?? payload.epic);
  const session = await getSession(ctx.store, key);
  if (!session) throw new Error("No challenge is in progress for this epic.");
  if (session.status !== "in_challenge") throw new Error("This challenge is no longer accepting answers.");
  const dim = session.questionOrder[session.currentIndex];
  if (!dim) throw new Error("There is no current question.");
  const question = await ensureQuestion(ctx, session, dim);
  const now = ctx.nowIso();
  session.verdicts = {
    ...(session.verdicts ?? {}),
    [dim]: {
      dimension: dim,
      verdict: "unanswered",
      evidence: { owner: null, date: null, mechanism: null },
      checks: { owner_ok: false, date_ok: false, mechanism_ok: false },
      reason: "Skipped. This dimension stays flagged as an open item.",
      deterministicVerdict: "unanswered",
      llmUsed: false,
      questionText: question.text,
      answer: "",
      answeredAt: now,
      skipped: true,
    },
  };
  await advanceAfterVerdict(ctx, session);
  await saveSession(ctx.store, session);
  return await getEpicState(ctx, { epicKey: key });
}

export async function nextQuestion(ctx, payload = {}) {
  const key = assertIssueKey(payload.epicKey ?? payload.epic);
  const session = await getSession(ctx.store, key);
  if (!session) throw new Error("No challenge is in progress for this epic.");
  if (session.status !== "in_challenge") throw new Error("This challenge is no longer accepting answers.");
  const dim = session.questionOrder[session.currentIndex];
  if (!dim) throw new Error("There is no current question.");
  if (!session.verdicts?.[dim]) {
    throw new Error("Answer or skip the current question before continuing.");
  }
  await advanceAfterVerdict(ctx, session);
  await saveSession(ctx.store, session);
  return await getEpicState(ctx, { epicKey: key });
}

export async function saveRiskReview(ctx, payload = {}) {
  const key = assertIssueKey(payload.epicKey ?? payload.epic);
  const session = await getSession(ctx.store, key);
  if (!session) throw new Error("No challenge session found for this epic.");
  if (session.confirm?.completed) {
    throw new Error("The brief is already confirmed; risks can no longer be changed.");
  }
  if (session.status === "in_challenge") {
    throw new Error("Finish the challenge before reviewing risks.");
  }
  const type = String(payload.type ?? "");
  const risk = session.pack.risks.find((r) => r.type === type);
  if (!risk) throw new Error(`No risk of type "${type}" exists for this epic.`);

  const existing = session.review?.[type] ?? {
    decision: "approved",
    summary: risk.title,
    description: risk.detail,
    assignee: null,
  };
  const next = { ...existing, updatedAt: ctx.nowIso() };

  if (payload.decision !== undefined) {
    if (payload.decision !== "approved" && payload.decision !== "dismissed") {
      throw new Error("Decision must be approved or dismissed.");
    }
    next.decision = payload.decision;
  }
  if (payload.summary !== undefined) {
    const summary = sanitizeText(payload.summary, 200);
    if (summary) next.summary = summary;
  }
  if (payload.description !== undefined) {
    const description = sanitizeText(payload.description, 2000);
    if (description) next.description = description;
  }
  if (payload.assignee !== undefined) {
    if (payload.assignee === null) {
      next.assignee = null;
    } else if (typeof payload.assignee === "object" && payload.assignee.accountId) {
      next.assignee = {
        accountId: String(payload.assignee.accountId),
        displayName: sanitizeText(payload.assignee.displayName ?? "Assignee", 120) || "Assignee",
      };
    } else {
      throw new Error("Invalid assignee.");
    }
  }
  if (payload.dismissalReason !== undefined) {
    next.dismissalReason = sanitizeText(payload.dismissalReason, 500);
  }
  if (next.decision === "dismissed" && !next.dismissalReason) {
    throw new Error("A reason is required to dismiss a risk.");
  }

  session.review = { ...(session.review ?? {}), [type]: next };
  await saveSession(ctx.store, session);
  return await getEpicState(ctx, { epicKey: key });
}

function adfText(text) {
  return { type: "text", text: String(text ?? "").slice(0, 3000) };
}

function adfParagraph(text) {
  return { type: "paragraph", content: [adfText(text)] };
}

function buildRiskAdf({ risk, description, epicKey, tier, thresholds }) {
  const content = [];
  for (const line of String(description).split(/\n+/).map((l) => l.trim()).filter(Boolean)) {
    content.push(adfParagraph(line));
  }
  let basis = "Structural, no precedent";
  if (risk.basis === "precedent" && typeof risk.rate === "number" && typeof risk.nEvaluable === "number") {
    basis = `Precedent — ${Math.round(risk.rate * 100)}% of ${risk.nEvaluable} comparable closed epics (${
      risk.nHits ?? 0
    } hits; ${risk.nUnknown ?? 0} unknown). Flag threshold: ${Math.round(
      (thresholds.flag_threshold ?? 0.4) * 100,
    )}% across at least ${thresholds.min_evaluable ?? 4} evaluable epics.`;
  }
  content.push(adfParagraph(`Basis: ${basis}`));
  if (tier) content.push(adfParagraph(`Confidence tier: ${tier}`));
  if (risk.structuralFindings?.length) {
    content.push(
      adfParagraph(
        `Structural checks: ${risk.structuralFindings.map((f) => `${f.label} (${f.detail})`).join("; ")}`,
      ),
    );
  }
  if (risk.citations?.length) {
    content.push(adfParagraph("Evidence:"));
    content.push({
      type: "bulletList",
      content: risk.citations.map((c) => ({
        type: "listItem",
        content: [adfParagraph(`${c.key} — ${c.signal}`)],
      })),
    });
  }
  content.push(
    adfParagraph(
      `Raised by Premortem for ${epicKey}. Premortem will grade this prediction hit, miss, or unknown when the epic closes. Unknown is never counted as a hit.`,
    ),
  );
  return { type: "doc", version: 1, content };
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Optional read-only Teamwork Graph context included in the Confluence brief when available. */
function renderGraphContextHtml(graphContext) {
  if (!graphContext) return "";
  const bits = [];
  if (graphContext.issueType) bits.push(`Issue type: ${escapeHtml(graphContext.issueType)}`);
  if (graphContext.status) bits.push(`Status: ${escapeHtml(graphContext.status)}`);
  if (graphContext.assignee) bits.push(`Assignee: ${escapeHtml(graphContext.assignee)}`);
  if (graphContext.checkedAt) bits.push(`Checked at: ${escapeHtml(graphContext.checkedAt)}`);
  if (bits.length === 0) return "";
  return `\n<h2>Connected context (Teamwork Graph)</h2>\n<p>Read-only context verified via Teamwork Graph for ${escapeHtml(
    graphContext.key ?? "this epic",
  )}. ${bits.join(" · ")}</p>`;
}

function siteBaseFromSourceUrl(url) {
  if (!url || !url.includes("/browse/")) return "";
  const base = url.split("/browse/")[0].replace(/\/+$/, "");
  if (/^https?:\/\/api\.atlassian\.com\/ex\/jira\//i.test(base)) return "";
  return base;
}

async function createRiskIssue(ctx, projectKey, fields, epicKey) {
  const tried = [];
  const triedTypes = new Set();
  let parentRejected = false;

  const attempt = async (issueTypeName) => {
    triedTypes.add(String(issueTypeName).toLowerCase());
    if (!parentRejected && epicKey) {
      try {
        return await ctx.jira.createIssue({
          ...fields,
          parent: { key: epicKey },
          issuetype: { name: issueTypeName },
        });
      } catch (err) {
        if (err?.status !== 400) throw err;
        const detail = `${err.message ?? ""} ${err.detail ?? ""}`.toLowerCase();
        if (/parent|epic\s*link/.test(detail)) {
          parentRejected = true;
        } else {
          tried.push(err.message);
          return null;
        }
      }
    }
    try {
      return await ctx.jira.createIssue({ ...fields, issuetype: { name: issueTypeName } });
    } catch (err) {
      if (err?.status !== 400) throw err;
      tried.push(err.message);
      return null;
    }
  };

  const first = await attempt("Task");
  if (first) return first;

  let issueTypes = [];
  try {
    issueTypes = await ctx.jira.getIssueTypes(projectKey);
  } catch {
    issueTypes = [];
  }
  const usable = issueTypes.filter(
    (t) => !t.subtask && !triedTypes.has(String(t.name).toLowerCase()),
  );
  const preferred = ["Task", "Story", "Risk", "Action", "Improvement", "Bug"]
    .map((name) => usable.find((t) => String(t.name).toLowerCase() === name.toLowerCase()))
    .filter(Boolean);
  const rest = usable.filter((t) => !preferred.includes(t));
  for (const type of [...preferred, ...rest]) {
    const created = await attempt(type.name);
    if (created) return created;
  }
  throw new Error(
    `Could not create a Jira risk issue in ${projectKey}. ${tried[tried.length - 1] ?? "No valid issue type found."}`,
  );
}

export async function confirmReview(ctx, payload = {}) {
  const key = assertIssueKey(payload.epicKey ?? payload.epic);
  const session = await getSession(ctx.store, key);
  if (!session) throw new Error("No challenge session found for this epic.");
  if (session.status === "in_challenge") {
    throw new Error("Answer or skip all five questions before confirming the brief.");
  }
  if (session.confirm?.completed) {
    await markPredictionsConfirmed(ctx, key);
    return await getEpicState(ctx, { epicKey: key });
  }
  const spaceId = String(payload.spaceId ?? "").trim();
  if (!spaceId) throw new Error("Choose a Confluence space for the readiness brief.");

  const now = ctx.nowIso();
  const config = ctx.config;
  const briefModel = buildBriefModel({
    pack: session.pack,
    config,
    verdicts: buildVerdictsArray(session),
    decisions: buildDecisions(session),
    tierByType: session.tierByType,
    provenanceLabel: "Live",
    dataSourceLabel: historySourceLabel(
      session.pack.history.sourceSummary,
      session.pack.history.totalClosed,
    ),
    generatedAt: now,
  });
  const html = `${renderBriefHtml(briefModel)}${renderGraphContextHtml(session.graphContext)}`;

  const confirm = session.confirm
    ? { ...session.confirm, createdIssues: [...(session.confirm.createdIssues ?? [])] }
    : {
        completed: false,
        createdIssues: [],
        pageId: null,
        pageUrl: null,
        title: null,
        spaceId,
        confirmedAt: now,
        confirmedBy: ctx.accountId ?? null,
      };

  // 1) Confluence brief (created once; idempotent across retries)
  if (!confirm.pageId) {
    const pageTitle = `Premortem readiness brief: ${key} — ${session.epicRecord.title}`.slice(0, 240);
    const page = await ctx.confluence.createPage({ spaceId, title: pageTitle, html });
    confirm.pageId = page.id;
    confirm.pageUrl = page.url;
    confirm.title = page.title ?? pageTitle;
    confirm.pageCreatedAt = now;
    session.confirm = confirm;
    await saveSession(ctx.store, session);
  }

  // 2) Jira risk issues for approved risks (skipped if already created)
  let siteBase = siteBaseFromSourceUrl(session.epicRecord.sourceUrl);
  if (!siteBase && typeof ctx.jira.getSiteBase === "function") {
    try {
      siteBase = await ctx.jira.getSiteBase();
    } catch {
      siteBase = "";
    }
  }
  const approved = session.pack.risks.filter(
    (r) => (session.review?.[r.type]?.decision ?? "approved") === "approved",
  );
  for (const risk of approved) {
    if (confirm.createdIssues.some((issue) => issue.type === risk.type)) continue;
    const review = session.review?.[risk.type] ?? {};
    const summary = sanitizeText(review.summary || risk.title, 250) || risk.title;
    const description = sanitizeText(review.description || risk.detail, 2000) || risk.detail;
    const fields = {
      project: { key: session.projectKey },
      summary,
      description: buildRiskAdf({
        risk,
        description,
        epicKey: key,
        tier: session.tierByType?.[risk.type],
        thresholds: session.pack.thresholds,
      }),
      labels: ["premortem", "premortem-risk", `premortem-${risk.type}`],
    };
    if (review.assignee?.accountId) fields.assignee = { accountId: review.assignee.accountId };

    const created = await createRiskIssue(ctx, session.projectKey, fields, key);
    if (typeof ctx.jira.linkIssues === "function") {
      try {
        await ctx.jira.linkIssues(created.key, key);
      } catch (err) {
        console.warn("[premortem] risk issue link failed", created.key, key, err?.message);
      }
    }
    confirm.createdIssues.push({
      type: risk.type,
      key: created.key,
      id: created.id,
      url: siteBase ? `${siteBase}/browse/${created.key}` : null,
      summary,
      assignee: review.assignee ?? null,
    });
    session.confirm = confirm;
    await saveSession(ctx.store, session);
  }

  confirm.completed = true;
  confirm.completedAt = now;
  session.confirm = confirm;
  session.status = "tracking";
  await saveSession(ctx.store, session);
  await markPredictionsConfirmed(ctx, key);
  return await getEpicState(ctx, { epicKey: key });
}

export async function getSessionForTests(ctx, epicKey) {
  const session = await getSession(ctx.store, epicKey);
  return session ? loadViewFor(ctx, epicKey, session) : null;
}
