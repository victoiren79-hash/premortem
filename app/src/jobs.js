import { createForgeContext } from "./context.js";
import { calibrateLivePredictions } from "./services/dataService.js";
import { resolveInvocationIdentifiers } from "./services/validation.js";
import { getPredictionGroup, getSession } from "./services/storage.js";

/** Hourly scheduled trigger: grade live predictions for closed epics (runs without a user context). */
export async function scheduledCalibration(request = {}, context = {}) {
  const { cloudId } = resolveInvocationIdentifiers(request, context);
  const ctx = createForgeContext({ asApp: true, cloudId });
  try {
    const result = await calibrateLivePredictions(ctx, { limit: 25 });
    console.log("[premortem] scheduled calibration", JSON.stringify(result.calibration));
  } catch (err) {
    console.error("[premortem] scheduled calibration failed:", err?.message ?? err);
  }
}

/** Jira issue-updated trigger: grade immediately when a tracked epic changes (e.g. closes). */
export async function epicUpdated(event, context = {}) {
  try {
    const key =
      event?.issue?.key ?? event?.event?.issue?.key ?? event?.issueKey ?? event?.key;
    if (typeof key !== "string" || !/^[A-Za-z][A-Za-z0-9_]*-\d+$/.test(key)) return;
    const { cloudId } = resolveInvocationIdentifiers(event, context);
    const ctx = createForgeContext({ asApp: true, cloudId });
    const group = await getPredictionGroup(ctx.store, "live", key);
    if (!group || !Array.isArray(group.predictions) || !group.predictions.some((p) => !p.outcome)) {
      return;
    }
    if (group.confirmed === false) return;
    if (group.confirmed !== true) {
      const session = await getSession(ctx.store, key);
      if (session && !session.confirm?.completed) return;
    }
    const result = await calibrateLivePredictions(ctx, { epicKey: key, limit: 1 });
    console.log("[premortem] epic updated calibration", key, JSON.stringify(result.calibration));
  } catch (err) {
    console.error("[premortem] epicUpdated failed:", err?.message ?? err);
  }
}
