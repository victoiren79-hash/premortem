import { createForgeContext } from "./context.js";
import { getRiskPatterns, premortemReview } from "./services/mcpService.js";
import { resolveInvocationIdentifiers } from "./services/validation.js";

function ctxFromPayload(payload, context) {
  const { cloudId, accountId } = resolveInvocationIdentifiers(payload, context);
  return createForgeContext({
    asApp: false,
    cloudId,
    accountId,
  });
}

/** Rovo action + MCP tool: get_risk_patterns(component, limit?) */
export async function getRiskPatternsAction(payload = {}, context = {}) {
  const ctx = ctxFromPayload(payload, context);
  try {
    return await getRiskPatterns(ctx, { component: payload?.component, limit: payload?.limit });
  } catch (err) {
    console.error("[premortem] get_risk_patterns failed:", err?.message ?? err);
    return {
      error: err?.message ?? String(err),
      component: payload?.component ?? null,
      summary: `Could not compute risk patterns: ${err?.message ?? String(err)}`,
    };
  }
}

/** Rovo action + MCP tool: premortem_review(epic) */
export async function premortemReviewAction(payload = {}, context = {}) {
  const ctx = ctxFromPayload(payload, context);
  const epic =
    payload?.epic ??
    payload?.epicKey ??
    payload?.issueKey ??
    payload?.context?.jira?.issueKey ??
    null;
  try {
    return await premortemReview(ctx, { epic });
  } catch (err) {
    console.error("[premortem] premortem_review failed:", err?.message ?? err);
    return {
      error: err?.message ?? String(err),
      epic,
      summary: `Could not review epic: ${err?.message ?? String(err)}`,
    };
  }
}
