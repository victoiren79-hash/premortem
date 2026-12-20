export function assertIssueKey(key) {
  const value = String(key ?? "").trim();
  if (!/^[A-Za-z][A-Za-z0-9_]*-\d+$/.test(value)) throw new Error(`Invalid issue key: ${key}`);
  return value;
}

export function assertProjectKey(key) {
  const value = String(key ?? "").trim();
  if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(value)) throw new Error(`Invalid project key: ${key}`);
  return value;
}

/**
 * Reads the platform-provided invocation identifiers from either the nested Rovo/action payload
 * context or the second function argument (context with principal/installation). Never uses
 * user-supplied action inputs for identity.
 */
export function resolveInvocationIdentifiers(payload, context) {
  const p = payload && typeof payload === "object" ? payload : {};
  const c = context && typeof context === "object" ? context : {};
  const nested = p.context && typeof p.context === "object" ? p.context : {};
  const installationContexts = Array.isArray(c.installation?.contexts) ? c.installation.contexts : [];
  const cloudId =
    nested.cloudId ??
    c.cloudId ??
    installationContexts.map((item) => item?.cloudId).find(Boolean) ??
    null;
  const accountId =
    c.principal?.accountId ??
    c.accountId ??
    nested.accountId ??
    nested.user?.accountId ??
    null;
  return {
    cloudId: cloudId ? String(cloudId) : null,
    accountId: accountId ? String(accountId) : null,
  };
}
