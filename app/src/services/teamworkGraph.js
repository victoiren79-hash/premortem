/**
 * Optional, read-only Teamwork Graph enrichment.
 *
 * Uses a direct object query (jiraWorkItem by ARI), which does not require a persisted Cypher
 * query. Requires the `read:graph:issue:jira` scope and a granted Teamwork Graph permission;
 * failures are swallowed because the app works without it.
 */
/**
 * Convert a Teamwork Graph jiraWorkItem result into the small context object stored on a session.
 * Returns null when nothing useful came back, so the app never displays an empty "verified" claim.
 */
export function graphContextFromItem(item, fallbackKey, checkedAt) {
  if (!item || typeof item !== "object") return null;
  const context = {
    key: item.key ?? fallbackKey ?? null,
    summary: item.summary ?? null,
    status: item.status?.name ?? null,
    issueType: item.issueType?.name ?? null,
    assignee: item.assignee?.name ?? null,
    webUrl: item.webUrl ?? null,
    checkedAt: checkedAt ?? null,
  };
  if (!context.key && !context.summary && !context.status && !context.issueType) return null;
  return context;
}

export function createTeamworkGraph(api, cloudId) {
  return {
    async getIssue(externalId) {
      const cloud = String(cloudId ?? "");
      const id = String(externalId ?? "");
      if (!/^[a-f0-9-]{8,}$/i.test(cloud) || !/^\d+$/.test(id)) return null;
      const query = `query premorten_issue_context {
        jiraWorkItem(id: "ari:cloud:jira:${cloud}:issue/${id}") {
          id
          key
          summary
          webUrl
          createdAt
          status { name }
          issueType { name }
          assignee { name }
          reporter { name }
        }
      }`;
      try {
        const res = await api.asUser().requestTeamworkGraph(query);
        if (!res?.ok) return null;
        const json = await res.json();
        if (Array.isArray(json?.errors) && json.errors.length > 0) return null;
        const item = json?.data?.jiraWorkItem;
        return item ?? null;
      } catch (err) {
        console.warn("[premortem] Teamwork Graph enrichment unavailable:", err?.message);
        return null;
      }
    },
  };
}
