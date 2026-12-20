export const DIMENSIONS = ["dependencies", "scope", "ownership", "rollback", "testing"];
export function isClosed(epic) {
    return Boolean(epic.resolvedAt) || epic.status === "closed";
}
function pushUnique(list, value) {
    if (value && value.trim())
        list.push(value.trim());
}
/**
 * People associated with an epic, optionally as of a timestamp.
 * Includes epic owner/reporter and child assignees known by `asOf`.
 */
export function collectPeople(epic, asOfIso) {
    const out = [];
    pushUnique(out, epic.owner);
    pushUnique(out, epic.reporter);
    const asOfT = asOfIso ? Date.parse(asOfIso) : Number.POSITIVE_INFINITY;
    for (const child of epic.children) {
        const createdT = Date.parse(child.createdAt);
        if (Number.isFinite(asOfT) && createdT > asOfT)
            continue;
        pushUnique(out, child.assignee);
        for (const entry of child.assigneeHistory ?? []) {
            if (!Number.isFinite(asOfT) || Date.parse(entry.at) <= asOfT)
                pushUnique(out, entry.to);
        }
    }
    return Array.from(new Set(out));
}
/** Project an epic to what was known at `asOf` (no future children or links). */
export function snapshotEpic(epic, asOfIso) {
    const asOfT = Date.parse(asOfIso);
    const children = epic.children.filter((c) => {
        const t = Date.parse(c.createdAt);
        return !Number.isFinite(asOfT) || t <= asOfT;
    });
    const links = epic.links.filter((l) => {
        const t = Date.parse(l.createdAt);
        return !Number.isFinite(asOfT) || t <= asOfT;
    });
    const resolvedAt = epic.resolvedAt && Date.parse(epic.resolvedAt) <= asOfT ? epic.resolvedAt : undefined;
    // A baseline that was not known yet at asOf must not be visible to the challenge.
    const baselineKnown = !epic.baselineAt || Date.parse(epic.baselineAt) <= asOfT;
    const baselineDue = baselineKnown ? epic.baselineDue : undefined;
    const baselineSource = baselineKnown ? epic.baselineSource : "none";
    return {
        ...epic,
        children,
        links,
        resolvedAt,
        baselineDue,
        baselineSource,
        baselineAt: baselineKnown ? epic.baselineAt : undefined,
        people: collectPeople({ ...epic, children }, asOfIso),
    };
}
/**
 * The moment at which a historical epic can be challenged without leakage: its kickoff, or the
 * moment its delivery baseline first became known (whichever is later), provided that moment is
 * before the epic resolved. Live epics are challenged as of now by the caller.
 */
export function planningCutoffIso(epic) {
    const kickoff = parseTimeLoose(epic.kickoffAt);
    const base = parseTimeLoose(epic.baselineAt);
    const resolved = parseTimeLoose(epic.resolvedAt);
    if (kickoff === null && base === null)
        return epic.kickoffAt;
    if (kickoff === null)
        return new Date(base).toISOString();
    if (base !== null && (resolved === null || base < resolved)) {
        return new Date(Math.max(kickoff, base)).toISOString();
    }
    return new Date(kickoff).toISOString();
}
function parseTimeLoose(iso) {
    if (!iso)
        return null;
    const t = Date.parse(iso);
    return Number.isFinite(t) ? t : null;
}
export function normalizeKey(value) {
    return value.trim().toLowerCase();
}
