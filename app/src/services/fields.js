export function iso(value) {
  if (!value) return undefined;
  const t = Date.parse(value);
  return Number.isFinite(t) ? new Date(t).toISOString() : undefined;
}

export function dateOnlyToEndOfDayUtc(value) {
  if (!value) return undefined;
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(value))) return `${value}T23:59:59.000Z`;
  return iso(value);
}

const FALLBACK_DONE = new Set(["resolved", "closed", "done", "complete", "completed", "fixed"]);
const FALLBACK_NEW = new Set(["open", "reopened", "to do", "new", "backlog", "unresolved"]);

export function fallbackStatusCategory(name) {
  const k = String(name ?? "").trim().toLowerCase();
  if (FALLBACK_DONE.has(k)) return "done";
  if (FALLBACK_NEW.has(k)) return "new";
  return "indeterminate";
}

export function statusCategory(map, name) {
  const k = String(name ?? "").trim().toLowerCase();
  if (map && map[k]) return map[k];
  return fallbackStatusCategory(name);
}

export function prettyName(user) {
  if (!user) return null;
  return user.displayName ?? user.name ?? user.emailAddress ?? user.accountId ?? null;
}

export function isAssigneeItem(item) {
  return String(item?.fieldId ?? "") === "assignee" || /assignee/i.test(String(item?.field ?? ""));
}

export function isStatusItem(item) {
  const fieldId = String(item?.fieldId ?? "");
  const field = String(item?.field ?? "").toLowerCase();
  return fieldId === "status" || field === "status";
}

export function isFixVersionItem(item) {
  const fieldId = String(item?.fieldId ?? "");
  return fieldId === "fixVersions" || /fix version/i.test(String(item?.field ?? ""));
}

export function assigneeChangeName(item, side) {
  const display = item?.[`${side}String`];
  if (display) return String(display);
  const raw = item?.[side];
  if (!raw) return null;
  return String(raw);
}

export function parseNames(value) {
  if (!value) return [];
  return String(value)
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean);
}

/** Flatten Jira Cloud ADF (or plain string) into text for keyword checks. */
export function adfToText(node) {
  if (node === null || node === undefined) return "";
  if (typeof node === "string") return node;
  if (Array.isArray(node)) return node.map(adfToText).join(" ");
  if (typeof node === "object") {
    const bits = [];
    if (typeof node.text === "string") bits.push(node.text);
    if (Array.isArray(node.content)) bits.push(adfToText(node.content));
    if (Array.isArray(node.attrs?.values)) bits.push(node.attrs.values.map((v) => v?.value ?? "").join(" "));
    return bits.join(" ");
  }
  return "";
}

export function sortHistories(histories) {
  if (!Array.isArray(histories)) return undefined;
  return histories
    .map((h) => ({ t: Date.parse(h.created), items: h.items ?? [] }))
    .filter((h) => Number.isFinite(h.t))
    .sort((a, b) => a.t - b.t);
}
