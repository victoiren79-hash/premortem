import { DAY_MS, addDaysIso, parseTime, slipDays } from "./dates.js";
function cleanName(value) {
    if (value === null || value === undefined)
        return null;
    const trimmed = value.trim();
    return trimmed.length ? trimmed : null;
}
/**
 * Evaluate a child's ownership at `asOf`.
 *
 * Contract for `assigneeHistory`: when non-empty, the first entry is the initial state at (or before)
 * child creation, and later entries are state changes.
 */
export function evaluateChildAssignment(child, asOfT, thresholds) {
    const createdT = parseTime(child.createdAt) ?? asOfT;
    const resolvedT = parseTime(child.resolvedAt);
    const endT = resolvedT !== null ? Math.min(asOfT, resolvedT) : asOfT;
    const allEntries = child.assigneeHistory ?? [];
    const entries = allEntries
        .map((e) => ({ t: parseTime(e.at), to: cleanName(e.to) }))
        .filter((e) => e.t !== null && e.t <= endT)
        .sort((a, b) => a.t - b.t);
    if (entries.length === 0) {
        const known = child.assignee !== undefined;
        const finalAssignee = known ? cleanName(child.assignee) : null;
        return {
            unassigned: known && finalAssignee === null,
            churn: false,
            reassignments: 0,
            finalAssignee,
            hasHistory: false,
        };
    }
    const states = [{ t: createdT, to: entries[0].to }];
    for (let i = 1; i < entries.length; i++) {
        const prev = states[states.length - 1];
        if (entries[i].to !== prev.to)
            states.push({ t: entries[i].t, to: entries[i].to });
    }
    const thresholdMs = thresholds.unassigned_days_threshold * DAY_MS;
    let unassignedLong = false;
    for (let i = 0; i < states.length; i++) {
        const state = states[i];
        const segStart = state.t;
        const segEnd = i + 1 < states.length ? states[i + 1].t : endT;
        if (state.to === null && segEnd - segStart > thresholdMs)
            unassignedLong = true;
    }
    const finalAssignee = states[states.length - 1].to;
    const reassignments = Math.max(0, states.length - 1);
    return {
        unassigned: finalAssignee === null || unassignedLong,
        churn: reassignments >= thresholds.reassignment_count_threshold,
        reassignments,
        finalAssignee,
        hasHistory: true,
    };
}
function isBugType(type, keywords) {
    const t = type.trim().toLowerCase();
    return keywords.bug_issue_types.some((b) => b.toLowerCase() === t);
}
function dependencyLinks(links) {
    return links.filter((l) => l.type === "blocks" || l.type === "is blocked by");
}
export function computeSignals(epic, asOfIso, config) {
    const th = config.thresholds;
    const asOfT = parseTime(asOfIso) ?? Date.now();
    const kickoffT = parseTime(epic.kickoffAt);
    const resolvedT = parseTime(epic.resolvedAt);
    const resolvedValid = resolvedT !== null && resolvedT <= asOfT;
    const children = epic.children.filter((c) => {
        const t = parseTime(c.createdAt);
        return t !== null && t <= asOfT;
    });
    // slip_days
    let slip = null;
    if (resolvedValid && epic.baselineDue && parseTime(epic.baselineDue) !== null) {
        slip = slipDays(epic.baselineDue, epic.resolvedAt);
    }
    // reopened_count
    let reopened = null;
    if (children.length > 0 && children.every((c) => typeof c.reopenedCount === "number")) {
        reopened = children.reduce((sum, c) => sum + (c.reopenedCount ?? 0), 0);
    }
    // post_kickoff_children_pct
    let latePct = null;
    let lateCount = 0;
    if (children.length > 0 && kickoffT !== null) {
        const graceEnd = kickoffT + th.kickoff_grace_days * DAY_MS;
        lateCount = children.filter((c) => (parseTime(c.createdAt) ?? 0) > graceEnd).length;
        latePct = lateCount / children.length;
    }
    // post_release_bugs
    let postReleaseBugs = null;
    if (resolvedValid) {
        const windowEnd = resolvedT + th.post_release_bug_window_days * DAY_MS;
        if (asOfT >= windowEnd) {
            postReleaseBugs = epic.links.filter((l) => {
                const created = parseTime(l.createdAt);
                if (created === null)
                    return false;
                return created > resolvedT && created <= windowEnd && isBugType(l.targetType, config.keywords);
            }).length;
        }
    }
    // unassigned_or_churn
    let churnShare = null;
    let unassignedCount = null;
    let churnCount = null;
    const anyHistory = children.some((c) => (c.assigneeHistory ?? []).length > 0);
    if (children.length > 0 && anyHistory) {
        let unassigned = 0;
        let churn = 0;
        let union = 0;
        for (const child of children) {
            const ev = evaluateChildAssignment(child, asOfT, th);
            if (ev.unassigned)
                unassigned++;
            if (ev.churn)
                churn++;
            if (ev.unassigned || ev.churn)
                union++;
        }
        unassignedCount = unassigned;
        churnCount = churn;
        churnShare = union / children.length;
    }
    // cross_component_block
    let crossComponentBlock = null;
    const linksUpToAsOf = epic.links.filter((l) => {
        const t = parseTime(l.createdAt);
        return t === null || t <= asOfT;
    });
    if (slip === null) {
        crossComponentBlock = null;
    }
    else if (slip < th.slip_days_min) {
        crossComponentBlock = false;
    }
    else if (linksUpToAsOf.length === 0) {
        crossComponentBlock = null;
    }
    else {
        const dep = dependencyLinks(linksUpToAsOf);
        if (dep.length === 0) {
            crossComponentBlock = false;
        }
        else {
            const classifiable = dep.filter((l) => cleanName(l.targetComponent) !== null);
            if (classifiable.length === 0) {
                crossComponentBlock = null;
            }
            else {
                const epicComps = new Set(epic.components.map((c) => c.trim().toLowerCase()));
                const baselineT = parseTime(epic.baselineDue ?? "");
                let fired = false;
                for (const link of classifiable) {
                    const targetComp = link.targetComponent.trim().toLowerCase();
                    const isCross = epicComps.size === 0 || !epicComps.has(targetComp);
                    if (!isCross)
                        continue;
                    const targetResolvedT = parseTime(link.resolvedAt);
                    const late = baselineT === null || targetResolvedT === null || targetResolvedT > baselineT;
                    if (late) {
                        fired = true;
                        break;
                    }
                }
                crossComponentBlock = fired;
            }
        }
    }
    return {
        slip_days: slip,
        reopened_count: reopened,
        post_kickoff_children_pct: latePct,
        post_release_bugs: postReleaseBugs,
        unassigned_or_churn_share: churnShare,
        unassigned_children: unassignedCount,
        churn_children: churnCount,
        cross_component_block: crossComponentBlock,
        children_total: children.length,
        children_late: lateCount,
    };
}
export function pct(value, digits = 0) {
    if (value === null || value === undefined)
        return "—";
    return `${(value * 100).toFixed(digits)}%`;
}
export function signalSummary(type, s, config) {
    const th = config.thresholds;
    switch (type) {
        case "dependencies": {
            if (s.cross_component_block === null) {
                if (s.slip_days === null)
                    return "No baseline, slip not measurable";
                return "No classifiable cross-component links";
            }
            if (s.slip_days !== null && s.slip_days < th.slip_days_min) {
                return `Resolved on baseline (0d slip)`;
            }
            return s.cross_component_block
                ? `Slipped ${s.slip_days}d with a late cross-component blocker`
                : `Slipped ${s.slip_days}d, no cross-component blocker`;
        }
        case "scope": {
            if (s.post_kickoff_children_pct === null)
                return "No child issues";
            return `${s.children_late} of ${s.children_total} children added after kickoff (${pct(s.post_kickoff_children_pct)})`;
        }
        case "ownership": {
            if (s.unassigned_or_churn_share === null)
                return "No assignee history";
            return `${pct(s.unassigned_or_churn_share)} of children unassigned or churned (${s.unassigned_children} unassigned, ${s.churn_children} churned)`;
        }
        case "rollback": {
            if (s.post_release_bugs === null)
                return "Post-release window not measured";
            return `${s.post_release_bugs} post-release bug(s) within ${th.post_release_bug_window_days}d`;
        }
        case "testing": {
            const parts = [];
            parts.push(s.reopened_count === null ? "reopen data unknown" : `${s.reopened_count} reopened child(ren)`);
            parts.push(s.post_release_bugs === null
                ? "post-release bugs unknown"
                : `${s.post_release_bugs} post-release bug(s)`);
            return parts.join("; ");
        }
    }
}
function windowNotElapsed(epic, asOfIso, config) {
    const resolvedT = parseTime(epic.resolvedAt);
    const asOfT = parseTime(asOfIso);
    if (resolvedT === null || asOfT === null)
        return true;
    return asOfT < resolvedT + config.thresholds.post_release_bug_window_days * DAY_MS;
}
export function evaluateOutcome(epic, type, asOfIso, config) {
    const th = config.thresholds;
    const s = computeSignals(epic, asOfIso, config);
    switch (type) {
        case "dependencies": {
            if (s.cross_component_block === null) {
                let reason = "Insufficient data to tell.";
                if (s.slip_days === null)
                    reason = "No baseline due date or release date; slip cannot be measured.";
                else if (epic.links.length === 0)
                    reason = "No linked issues recorded.";
                else
                    reason = "Linked issues lack target component data.";
                return { type, outcome: "unknown", reason, signals: s };
            }
            if (s.cross_component_block) {
                return {
                    type,
                    outcome: "hit",
                    reason: `Epic slipped ${s.slip_days} day(s) and a cross-component link was blocked or late.`,
                    signals: s,
                };
            }
            return {
                type,
                outcome: "miss",
                reason: s.slip_days !== null && s.slip_days < th.slip_days_min
                    ? "Epic resolved on or before its baseline."
                    : "Epic slipped, but no cross-component link was blocked or late.",
                signals: s,
            };
        }
        case "scope": {
            if (s.post_kickoff_children_pct === null) {
                return { type, outcome: "unknown", reason: "No child issues to measure scope change.", signals: s };
            }
            if (s.post_kickoff_children_pct >= th.post_kickoff_children_pct_threshold) {
                return {
                    type,
                    outcome: "hit",
                    reason: `${s.children_late} of ${s.children_total} children (${pct(s.post_kickoff_children_pct)}) were added after kickoff, above the ${pct(th.post_kickoff_children_pct_threshold)} threshold.`,
                    signals: s,
                };
            }
            return {
                type,
                outcome: "miss",
                reason: `Only ${s.children_late} of ${s.children_total} children (${pct(s.post_kickoff_children_pct)}) were added after kickoff.`,
                signals: s,
            };
        }
        case "ownership": {
            if (s.unassigned_or_churn_share === null) {
                return { type, outcome: "unknown", reason: "No assignee history available.", signals: s };
            }
            if (s.unassigned_or_churn_share >= th.churn_share_threshold) {
                return {
                    type,
                    outcome: "hit",
                    reason: `${pct(s.unassigned_or_churn_share)} of children were unassigned too long or reassigned too often (${s.unassigned_children} unassigned, ${s.churn_children} churned).`,
                    signals: s,
                };
            }
            return {
                type,
                outcome: "miss",
                reason: `Only ${pct(s.unassigned_or_churn_share)} of children were unassigned too long or churned.`,
                signals: s,
            };
        }
        case "rollback": {
            if (s.post_release_bugs === null) {
                const reason = epic.resolvedAt
                    ? epic.resolvedAt && windowNotElapsed(epic, asOfIso, config)
                        ? "The post-release window has not elapsed."
                        : "Post-release bugs could not be measured."
                    : "Epic is not resolved.";
                return { type, outcome: "unknown", reason, signals: s };
            }
            if (s.post_release_bugs >= th.post_release_bug_threshold) {
                return {
                    type,
                    outcome: "hit",
                    reason: `${s.post_release_bugs} bug or incident issue(s) were linked within ${th.post_release_bug_window_days} days after release.`,
                    signals: s,
                };
            }
            return {
                type,
                outcome: "miss",
                reason: `No bug or incident was linked within ${th.post_release_bug_window_days} days after release.`,
                signals: s,
            };
        }
        case "testing": {
            const reopenHit = s.reopened_count !== null && s.reopened_count >= th.reopened_count_threshold;
            const bugHit = s.post_release_bugs !== null && s.post_release_bugs >= th.post_release_bug_threshold;
            if (reopenHit || bugHit) {
                return {
                    type,
                    outcome: "hit",
                    reason: `${s.reopened_count ?? 0} reopened child(ren); ${s.post_release_bugs ?? 0} post-release bug(s).`,
                    signals: s,
                };
            }
            if (s.reopened_count === null || s.post_release_bugs === null) {
                let reason = "Reopen data is unavailable.";
                if (s.reopened_count !== null && s.post_release_bugs === null)
                    reason = "Post-release window has not elapsed.";
                return { type, outcome: "unknown", reason, signals: s };
            }
            return {
                type,
                outcome: "miss",
                reason: `0 reopened children and ${s.post_release_bugs} post-release bug(s).`,
                signals: s,
            };
        }
    }
}
export function signalValuesForStorage(s) {
    return {
        slip_days: s.slip_days,
        reopened_count: s.reopened_count,
        post_kickoff_children_pct: s.post_kickoff_children_pct,
        post_release_bugs: s.post_release_bugs,
        unassigned_or_churn_share: s.unassigned_or_churn_share,
        unassigned_children: s.unassigned_children,
        churn_children: s.churn_children,
        cross_component_block: s.cross_component_block,
        children_total: s.children_total,
        children_late: s.children_late,
    };
}
export { addDaysIso };
