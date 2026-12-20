import { evaluateChildAssignment } from "./signals.js";
import { normalizeKey } from "./schema.js";
function clean(value) {
    if (value === null || value === undefined)
        return null;
    const t = value.trim();
    return t.length ? t : null;
}
function containsAny(haystack, terms) {
    const h = haystack.toLowerCase();
    return terms.some((t) => h.includes(t.toLowerCase()));
}
export function structuralChecks(snapshot, asOfIso, config) {
    const findings = [];
    const th = config.thresholds;
    const asOfT = Date.parse(asOfIso) || Date.now();
    const children = snapshot.children;
    // ownership: no epic owner
    if (!clean(snapshot.owner)) {
        findings.push({
            code: "no_owner",
            type: "ownership",
            label: "No epic owner",
            detail: `${snapshot.id} has no assignee.`,
        });
    }
    // ownership: unassigned children
    if (children.length > 0) {
        const unassignedKeys = [];
        for (const child of children) {
            const ev = evaluateChildAssignment(child, asOfT, th);
            if (ev.unassigned)
                unassignedKeys.push(child.key);
        }
        if (unassignedKeys.length > 0) {
            findings.push({
                code: "unassigned_children",
                type: "ownership",
                label: "Children unassigned",
                detail: `${unassignedKeys.length} of ${children.length} child issues have no assignee.`,
                keys: unassignedKeys.slice(0, 8),
            });
        }
    }
    // dependencies: no baseline
    if (!snapshot.baselineDue) {
        findings.push({
            code: "no_baseline",
            type: "dependencies",
            label: "No delivery baseline",
            detail: "No due date or release date is set, so slip cannot be measured.",
        });
    }
    // dependencies: no cross-component links
    const epicComps = new Set(snapshot.components.map(normalizeKey));
    const crossLinks = snapshot.links.filter((l) => {
        const tc = clean(l.targetComponent);
        if (!tc)
            return false;
        return epicComps.size === 0 || !epicComps.has(normalizeKey(tc));
    });
    if (crossLinks.length === 0) {
        findings.push({
            code: "no_cross_component_links",
            type: "dependencies",
            label: "No cross-component links recorded",
            detail: "No linked issue in another component records a dependency.",
        });
    }
    // scope: no children
    if (children.length === 0) {
        findings.push({
            code: "no_children",
            type: "scope",
            label: "No child issues defined",
            detail: "No child issues exist yet, so scope is undefined.",
        });
    }
    // rollback: no linked page or rollback keyword
    const haystack = [snapshot.title, snapshot.description ?? "", ...snapshot.labels].join(" ");
    const hasRollbackKeyword = containsAny(haystack, config.keywords.rollback_terms);
    if (snapshot.linkedPageIds.length === 0 && !hasRollbackKeyword) {
        findings.push({
            code: "no_rollback_plan",
            type: "rollback",
            label: "No rollback plan",
            detail: "No linked page or rollback-related keyword (rollback, revert, fallback, feature flag, runbook).",
        });
    }
    // testing: no test child or test label
    const testTerms = config.keywords.test_terms;
    const hasTestChild = children.some((c) => /test|qa/i.test(c.type) ||
        (c.labels ?? []).some((l) => containsAny(l, testTerms)));
    const hasTestLabel = snapshot.labels.some((l) => containsAny(l, testTerms));
    if (!hasTestChild && !hasTestLabel) {
        findings.push({
            code: "no_test_signal",
            type: "testing",
            label: "No test child or test label",
            detail: "No child issue is typed or labelled as a test, and the epic has no test label.",
        });
    }
    return findings;
}
export function structuralCitations(findings, type, snapshot) {
    const out = [];
    const seen = new Set();
    for (const finding of findings.filter((f) => f.type === type)) {
        for (const key of finding.keys ?? []) {
            if (seen.has(key))
                continue;
            seen.add(key);
            out.push({
                key,
                kind: "child",
                url: snapshot.sourceUrl ? undefined : undefined,
                signal: finding.label,
            });
        }
    }
    return out.slice(0, 5);
}
