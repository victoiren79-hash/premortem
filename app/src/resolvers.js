import { createForgeContext } from "./context.js";
import * as challenge from "./services/challengeService.js";
import * as data from "./services/dataService.js";
import { createResolverDispatch } from "./services/resolverDispatch.js";

function wrap(handler) {
  return async (req) => {
    const context = req?.context ?? {};
    const ctx = createForgeContext({
      asApp: false,
      cloudId: context.cloudId,
      accountId: context.accountId,
    });
    try {
      return await handler(ctx, req?.payload ?? {}, req);
    } catch (err) {
      console.error("[premortem] resolver error:", err?.message ?? err);
      return { error: err?.message ?? String(err) };
    }
  };
}

const handlers = {
  getEpicState: wrap((ctx, payload) => challenge.getEpicState(ctx, payload)),
  challengeEpic: wrap((ctx, payload) => challenge.startChallenge(ctx, payload)),
  submitAnswer: wrap((ctx, payload) => challenge.submitAnswer(ctx, payload)),
  skipQuestion: wrap((ctx, payload) => challenge.skipQuestion(ctx, payload)),
  nextQuestion: wrap((ctx, payload) => challenge.nextQuestion(ctx, payload)),
  saveRiskReview: wrap((ctx, payload) => challenge.saveRiskReview(ctx, payload)),
  confirmReview: wrap((ctx, payload) => challenge.confirmReview(ctx, payload)),
  listSpaces: wrap((ctx) => data.listSpaces(ctx)),
  searchUsers: wrap((ctx, payload) => data.searchUsers(ctx, payload)),
  setLlmEnabled: wrap((ctx, payload) => data.setLlmEnabled(ctx, payload)),
  runCalibration: wrap((ctx, payload) =>
    data.calibrateLivePredictions(ctx, {
      epicKey: payload?.epicKey,
      limit: payload?.epicKey ? 1 : 10,
    }),
  ),
  getTrackRecord: wrap((ctx, payload) => data.getTrackRecord(ctx, payload)),
  importPublicHistory: wrap((ctx) => data.importPublicHistory(ctx)),
  backfillProjectHistory: wrap((ctx, payload) => data.backfillProjectHistory(ctx, payload)),
};

/**
 * Forge UI Kit resolver entry point. Uses the documented resolver request contract directly
 * rather than `@forge/resolver`'s default export, which the Forge bundler compiled as a
 * namespace object at runtime (`new Resolver()` threw at module load).
 */
export const handler = createResolverDispatch(handlers);
