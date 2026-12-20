import { describe, it, expect } from "vitest";
import { createResolverDispatch } from "../src/services/resolverDispatch.js";

describe("createResolverDispatch", () => {
  it("dispatches by functionKey and merges backend runtime identity into context", async () => {
    let received;
    const handler = createResolverDispatch({
      getEpicState: async (req) => {
        received = req;
        return { epicKey: req.payload.epicKey, accountId: req.context.accountId };
      },
    });
    const result = await handler(
      {
        call: { functionKey: "getEpicState", payload: { epicKey: "PROJ-1" }, jobId: "job-1" },
        context: { cloudId: "cloud-1", installContext: "base-install" },
      },
      {
        principal: { accountId: "acct-1" },
        installContext: "runtime-install",
        installation: { contexts: [{ cloudId: "cloud-1" }] },
      },
    );
    expect(result).toEqual({ epicKey: "PROJ-1", accountId: "acct-1" });
    expect(received.payload).toEqual({ epicKey: "PROJ-1" });
    expect(received.context).toMatchObject({
      cloudId: "cloud-1",
      accountId: "acct-1",
      installContext: "runtime-install",
      jobId: "job-1",
      installation: { contexts: [{ cloudId: "cloud-1" }] },
    });
  });

  it("defaults missing payload/context safely and preserves base context identity without runtime payload", async () => {
    let received;
    const handler = createResolverDispatch({
      listSpaces: async (req) => {
        received = req;
        return "ok";
      },
    });
    expect(await handler({ call: { functionKey: "listSpaces" }, context: { accountId: "acct-base" } })).toBe("ok");
    expect(received.payload).toEqual({});
    expect(received.context.accountId).toBe("acct-base");
  });

  it("sanitizes object results and rejects unknown function keys", async () => {
    const handler = createResolverDispatch({
      echo: async () => ({ when: new Date("2026-01-01T00:00:00.000Z"), extra: undefined }),
    });
    expect(await handler({ call: { functionKey: "echo" } })).toEqual({
      when: "2026-01-01T00:00:00.000Z",
    });
    await expect(handler({ call: { functionKey: "missing" } })).rejects.toThrow(
      /Resolver has no definition for 'missing'/,
    );
    await expect(handler({})).rejects.toThrow(/Resolver has no definition/);
  });
});
