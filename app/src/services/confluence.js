import { asApp as forgeAsApp, asUser as forgeAsUser, route } from "@forge/api";

async function errorFromResponse(res, label) {
  let detail = "";
  try {
    const text = await res.text();
    try {
      const json = JSON.parse(text);
      detail = json.message ?? json.errorMessages?.join("; ") ?? text;
    } catch {
      detail = text;
    }
  } catch {
    detail = "";
  }
  return new Error(`${label} failed (HTTP ${res.status})${detail ? `: ${String(detail).slice(0, 300)}` : ""}`);
}

export function createConfluenceClient({ asApp = false } = {}) {
  const client = () => (asApp ? forgeAsApp() : forgeAsUser());

  return {
    asApp,

    async listSpaces() {
      const res = await client().requestConfluence(route`/wiki/api/v2/spaces?limit=50&sort=name`);
      if (!res.ok) throw await errorFromResponse(res, "Loading Confluence spaces");
      const json = await res.json();
      return (json?.results ?? [])
        .filter((s) => s && s.id && s.name)
        .map((s) => ({ id: String(s.id), key: s.key ?? "", name: s.name, type: s.type ?? "" }));
    },

    async createPage({ spaceId, title, html }) {
      const payload = {
        spaceId: String(spaceId),
        status: "current",
        title: String(title).slice(0, 250),
        body: { representation: "storage", value: html },
      };
      const res = await client().requestConfluence(route`/wiki/api/v2/pages`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw await errorFromResponse(res, "Creating Confluence page");
      const json = await res.json();
      const webui = json?._links?.webui ?? "";
      const base = json?._links?.base ?? "";
      return {
        id: String(json?.id ?? ""),
        title: json?.title ?? title,
        url: webui ? `${base}${webui}` : null,
      };
    },
  };
}
