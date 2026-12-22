import {
  backtestPredictions,
  gradePredictionsForEpic,
  runBacktest,
  summarizePredictions,
} from "../vendor/core/index.js";
import publicEpics from "../vendor/data/public-epics.js";
import provenance from "../vendor/data/provenance.js";
import { assertIssueKey, assertProjectKey } from "./validation.js";
import { fetchLiveEpic } from "./liveEpic.js";
import {
  addPredictionIndexEntries,
  getBacktestSummary,
  getHistoryManifest,
  getMeta,
  getPredictionGroup,
  getPredictionIndex,
  getSession,
  historySummary,
  loadHistorySource,
  loadPredictionGroups,
  mergeHistorySource,
  replaceHistorySource,
  replaceOriginPredictions,
  saveBacktestSummary,
  saveMeta,
  savePredictionGroup,
  saveSession,
} from "./storage.js";

const DOCS_URL = "https://github.com/victoiren79-hash/premortem/blob/main/docs/backtest-report.md";
const README_URL = "https://github.com/victoiren79-hash/premortem";

export async function listSpaces(ctx) {
  const spaces = await ctx.confluence.listSpaces();
  return { spaces };
}

export async function searchUsers(ctx, payload = {}) {
  const query = String(payload.query ?? "").trim();
  if (query.length < 1) return { users: [] };
  const users = await ctx.jira.searchUsers(query);
  return {
    users: users
      .filter((u) => u.active !== false)
      .slice(0, 10)
      .map((u) => ({
        accountId: u.accountId,
        displayName: u.displayName,
        emailAddress: u.emailAddress ?? null,
      })),
  };
}

/**
 * Opt in or out of Atlassian-hosted Forge LLM calls (question phrasing and Judge nuance).
 * Off by default so installing and testing the app never incurs Forge LLM usage.
 */
export async function setLlmEnabled(ctx, payload = {}) {
  const meta = await getMeta(ctx.store);
  const enabled = payload.enabled === true || payload.enabled === "true";
  await saveMeta(ctx.store, { ...meta, llmEnabled: enabled });
  return { llmEnabled: enabled };
}

/** Replace the bundled public history, rerun the replay backtest in-app, and store its predictions. */
export async function importPublicHistory(ctx) {
  const now = ctx.nowIso();
  const records = publicEpics;
  const manifest = await replaceHistorySource(ctx.store, "public-dataset", records);

  const result = runBacktest(records, ctx.config, { now, protocol: "rolling" });
  await saveBacktestSummary(ctx.store, {
    meta: result.meta,
    overall: result.overall,
    perType: result.perType,
  });

  const preds = backtestPredictions(result, now);
  const byEpic = new Map();
  for (const pred of preds) {
    if (!byEpic.has(pred.epicId)) byEpic.set(pred.epicId, []);
    byEpic.get(pred.epicId).push(pred);
  }
  const recordById = new Map(records.map((r) => [r.id, r]));
  const groups = Array.from(byEpic.entries()).map(([epicId, predictions]) => ({
    epicKey: epicId,
    origin: "backtest",
    source: "public-dataset",
    projectKey: recordById.get(epicId)?.projectKey,
    predictions,
  }));
  await replaceOriginPredictions(ctx.store, "backtest", groups);

  const meta = await getMeta(ctx.store);
  await saveMeta(ctx.store, {
    ...meta,
    lastPublicImportAt: now,
    publicImportFingerprint: provenance?.fetchedAt ?? null,
  });

  return {
    imported: records.length,
    predictions: preds.length,
    history: historySummary(manifest),
    summary: {
      meta: result.meta,
      overall: result.overall,
      perType: result.perType,
    },
    provenance: {
      dataset: provenance?.dataset,
      sourceUrl: provenance?.sourceUrl,
      projects: Object.keys(provenance?.projects ?? {}).length,
    },
  };
}

/** Backfill closed epics from the user's Jira project into the live history corpus. */
export async function backfillProjectHistory(ctx, payload = {}) {
  const projectKey = assertProjectKey(payload.projectKey);
  const now = ctx.nowIso();
  const limit = 5;
  // Fetch a pool large enough to find the next batch of epics not already imported.
  const epics = await ctx.jira.searchClosedEpics(projectKey, 200);
  const existing = await loadHistorySource(ctx.store, "jira-live");
  const existingIds = new Set(existing.map((record) => String(record.id)));
  const unseen = epics.filter((issue) => issue?.key && !existingIds.has(String(issue.key)));
  const batch = unseen.slice(0, limit);
  const records = [];
  let errors = 0;
  let skippedOpen = 0;

  for (const issue of batch) {
    try {
      const record = await fetchLiveEpic(ctx.jira, issue.key, {
        maxChildChangelogs: 12,
        maxTargets: 10,
      });
      if (!record.resolvedAt) {
        skippedOpen++;
        continue;
      }
      records.push(record);
    } catch (err) {
      console.warn("[premortem] backfill failed for", issue.key, err?.message);
      errors++;
    }
  }

  const manifest =
    records.length > 0
      ? await mergeHistorySource(ctx.store, "jira-live", records)
      : await getHistoryManifest(ctx.store);

  const meta = await getMeta(ctx.store);
  await saveMeta(ctx.store, {
    ...meta,
    lastBackfillAt: now,
    backfillProjects: Array.from(new Set([...(meta.backfillProjects ?? []), projectKey])),
  });

  return {
    projectKey,
    scanned: epics.length,
    alreadyImported: epics.length - unseen.length,
    imported: records.length,
    errors,
    skippedOpen,
    hasMore: unseen.length > batch.length || errors > 0,
    history: historySummary(manifest),
  };
}

/**
 * Pick the live prediction groups to calibrate in this run. Never-checked and least-recently-checked
 * groups go first, so open epics cannot starve newer ones when there are more than `limit` groups.
 */
export function selectCalibrationEntries(entries, options = {}) {
  const limit = Math.max(1, Math.min(options.limit ?? 10, 25));
  let list = (entries ?? []).filter((e) => e.origin === "live");
  if (options.epicKey) list = list.filter((e) => e.epicKey === options.epicKey);
  return [...list]
    .sort((a, b) => {
      const ta = String(a.lastCheckedAt ?? "");
      const tb = String(b.lastCheckedAt ?? "");
      if (ta !== tb) return ta < tb ? -1 : 1;
      return String(a.epicKey).localeCompare(String(b.epicKey));
    })
    .slice(0, limit);
}

/**
 * Grade stored live predictions for epics that have closed. Idempotent and resumable.
 * Used by the scheduled trigger (as app), the issue-updated trigger, and manually from the UI (as user).
 */
export async function calibrateLivePredictions(ctx, options = {}) {
  const now = options.now ?? ctx.nowIso();
  const limit = Math.max(1, Math.min(options.limit ?? 10, 25));
  const index = await getPredictionIndex(ctx.store);
  const epicKeyFilter = options.epicKey ? assertIssueKey(options.epicKey) : null;
  const selected = selectCalibrationEntries(index.entries, { limit, epicKey: epicKeyFilter });

  const stats = {
    runAt: now,
    checked: 0,
    graded: 0,
    pending: 0,
    errors: 0,
    items: [],
  };

  for (const entry of selected) {
    const group = await getPredictionGroup(ctx.store, "live", entry.epicKey);
    if (group?.confirmed === false) continue;
    const session = await getSession(ctx.store, entry.epicKey);
    if (
      group &&
      group.confirmed !== true &&
      session &&
      !session.confirm?.completed
    ) {
      continue;
    }
    stats.checked++;
    if (!group || !Array.isArray(group.predictions) || group.predictions.length === 0) continue;
    const hasUngraded = group.predictions.some((p) => !p.outcome);
    if (!hasUngraded) {
      if (session && session.status === "tracking" && session.confirm?.completed) {
        await saveSession(ctx.store, { ...session, status: "graded", gradedAt: now });
      }
      continue;
    }

    let epic;
    try {
      epic = await fetchLiveEpic(ctx.jira, entry.epicKey, {
        maxChildChangelogs: 20,
        maxTargets: 20,
      });
    } catch (err) {
      stats.errors++;
      const updated = group.predictions.map((p) =>
        p.outcome
          ? p
          : {
              ...p,
              pendingReason: `Could not refresh epic from Jira: ${String(err?.message ?? err).slice(0, 160)}`,
            },
      );
      await savePredictionGroup(ctx.store, { ...group, predictions: updated });
      stats.items.push({ epicKey: entry.epicKey, graded: 0, pending: 0, error: true });
      continue;
    }

    const graded = gradePredictionsForEpic(epic, group.predictions, now, ctx.config);
    await savePredictionGroup(ctx.store, { ...group, predictions: graded.predictions });

    if (session) {
      const allGraded =
        graded.predictions.length > 0 && graded.predictions.every((p) => Boolean(p.outcome));
      if (allGraded && session.confirm?.completed && session.status !== "graded") {
        await saveSession(ctx.store, { ...session, status: "graded", gradedAt: now });
      }
    }

    stats.graded += graded.grades.length;
    stats.pending += graded.pending.length;
    stats.items.push({
      epicKey: entry.epicKey,
      graded: graded.grades.length,
      pending: graded.pending.length,
    });
  }

  const meta = await getMeta(ctx.store);
  await saveMeta(ctx.store, {
    ...meta,
    lastCalibrationAt: now,
    calibrationStatus: {
      runAt: now,
      checked: stats.checked,
      graded: stats.graded,
      pending: stats.pending,
      errors: stats.errors,
    },
  });

  if (selected.length > 0) {
    await addPredictionIndexEntries(
      ctx.store,
      selected.map((entry) => ({ ...entry, lastCheckedAt: now })),
    );
  }

  return {
    ...stats,
    results: undefined,
    calibration: {
      runAt: now,
      checked: stats.checked,
      graded: stats.graded,
      pending: stats.pending,
      errors: stats.errors,
    },
  };
}

function decoratePrediction(prediction, group) {
  const origin = group.origin ?? prediction.origin ?? "live";
  const source = group.source ?? prediction.source ?? "jira-live";
  return {
    ...prediction,
    origin,
    epicKey: prediction.epicKey ?? group.epicKey,
    projectKey: prediction.projectKey ?? group.projectKey ?? null,
    originLabel: origin === "live" ? "Live" : "Backtest (replayed)",
    dataSourceLabel:
      source === "public-dataset"
        ? "Backtest (public data)"
        : source === "jira-live"
          ? "Site Jira history"
          : source === "synthetic"
            ? "Synthetic"
            : source,
    sourceKind: source,
  };
}

export async function getTrackRecord(ctx, payload = {}) {
  const projectKey = payload.projectKey ? assertProjectKey(payload.projectKey) : null;
  const manifest = await getHistoryManifest(ctx.store);
  const meta = await getMeta(ctx.store);
  const backtest = await getBacktestSummary(ctx.store);
  const groups = await loadPredictionGroups(ctx.store);

  const all = [];
  for (const group of groups) {
    if (group.origin === "live") {
      if (group.confirmed === false) continue;
      if (group.confirmed !== true) {
        // Older installations indexed live predictions before confirmation; require a confirmed session.
        const session = await getSession(ctx.store, group.epicKey);
        if (!session?.confirm?.completed) continue;
      }
    }
    for (const prediction of group.predictions ?? []) {
      all.push(decoratePrediction(prediction, group));
    }
  }

  const liveAll = all.filter((p) => p.origin === "live");
  const liveScoped = projectKey
    ? liveAll.filter((p) => !p.projectKey || p.projectKey === projectKey)
    : liveAll;
  const backtestAll = all.filter((p) => p.origin === "backtest");

  const baseRates = backtest
    ? Object.fromEntries(Object.values(backtest.perType).map((m) => [m.type, m.baseRate]))
    : undefined;

  const liveSummary = summarizePredictions(liveScoped, ctx.config, baseRates);
  const backtestSummary = summarizePredictions(backtestAll, ctx.config, baseRates);

  const predictions = [...liveScoped, ...backtestAll].sort((a, b) => {
    const ta = Date.parse(a.createdAt ?? 0);
    const tb = Date.parse(b.createdAt ?? 0);
    if (tb !== ta) return tb - ta;
    const e = String(a.epicKey).localeCompare(String(b.epicKey));
    if (e !== 0) return e;
    return String(a.riskType).localeCompare(String(b.riskType));
  });

  return {
    projectKey,
    history: historySummary(manifest),
    meta: {
      lastPublicImportAt: meta.lastPublicImportAt,
      lastBackfillAt: meta.lastBackfillAt,
      lastCalibrationAt: meta.lastCalibrationAt,
      calibrationStatus: meta.calibrationStatus,
      backfillProjects: meta.backfillProjects ?? [],
      llmEnabled: meta.llmEnabled === true,
    },
    backtest: backtest
      ? { meta: backtest.meta, overall: backtest.overall, perType: backtest.perType }
      : null,
    live: {
      summary: liveSummary,
      projectPredictions: liveScoped.length,
      totalLivePredictions: liveAll.length,
    },
    backtestPredictions: { summary: backtestSummary },
    predictions,
    thresholds: ctx.config.thresholds,
    riskTypes: ctx.config.riskTypes.map((r) => ({ id: r.id, label: r.label })),
    docs: { backtestReportUrl: DOCS_URL, readmeUrl: README_URL },
  };
}
