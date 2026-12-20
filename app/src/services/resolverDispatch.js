/**
 * Implements the documented Forge UI Kit resolver request contract
 * (`{ call: { functionKey, payload, jobId }, context }` plus the backend runtime payload).
 * Kept pure so it can be unit-tested without the Forge runtime.
 */
export function createResolverDispatch(handlerMap) {
  const map = handlerMap && typeof handlerMap === "object" ? handlerMap : {};
  return async (request = {}, backendRuntimePayload = {}) => {
    const call = request?.call ?? {};
    const functionKey = call.functionKey;
    const fn = map[functionKey];
    if (typeof fn !== "function") {
      throw new Error(`Resolver has no definition for '${functionKey}'.`);
    }
    const baseContext =
      request?.context && typeof request.context === "object" ? request.context : {};
    const context = {
      ...baseContext,
      installContext: backendRuntimePayload?.installContext ?? baseContext.installContext,
      accountId: backendRuntimePayload?.principal?.accountId ?? baseContext.accountId,
      license: backendRuntimePayload?.license ?? baseContext.license,
      jobId: call.jobId ?? baseContext.jobId,
      installation: backendRuntimePayload?.installation ?? baseContext.installation,
    };
    const result = await fn({ payload: call.payload ?? {}, context });
    if (result && typeof result === "object") {
      return JSON.parse(JSON.stringify(result));
    }
    return result;
  };
}
