import { DIMENSIONS, normalizeKey, snapshotEpic, } from "./schema.js";
import { pct, signalSummary } from "./signals.js";
import { evaluateOutcome } from "./signals.js";
import { DAY_MS, parseTime } from "./dates.js";
import { buildShortlist, targetFeatures } from "./similarity.js";
import { structuralChecks, structuralCitations } from "./structural.js";
import { evaluateChildAssignment } from "./signals.js";
function deriveIssueUrl(record, key) {
    const url = record.sourceUrl;
    if (!url)
        return undefined;
    const idx = url.lastIndexOf("/browse/");
    if (idx === -1)
        return undefined;
    return `${url.slice(0, idx)}/browse/${key}`;
}
function clean(value) {
    if (value === null || value === undefined)
        return null;
    const t = value.trim();
    return t.length ? t : null;
}
function isBugLink(record, linkType, config) {
    return config.keywords.bug_issue_types.some((b) => b.toLowerCase() === linkType.trim().toLowerCase());
}
export function buildHitCitations(candidate, type, res, asOfIso, config) {
    const out = [];
    const asOfT = parseTime(asOfIso) ?? Date.now();
    const th = config.thresholds;
    const epicCitation = (signal) => ({
        key: candidate.id,
        kind: "epic",
        epicId: candidate.id,
        url: candidate.sourceUrl,
        signal,
    });
    out.push(epicCitation(signalSummary(type, res.signals, config)));
    const epicComps = new Set(candidate.components.map(normalizeKey));
    const resolvedT = parseTime(candidate.resolvedAt);
    const baselineT = parseTime(candidate.baselineDue);
    const kickoffT = parseTime(candidate.kickoffAt);
    if (type === "dependencies") {
        for (const link of candidate.links) {
            if (link.type !== "blocks" && link.type !== "is blocked by")
                continue;
            const created = parseTime(link.createdAt);
            if (created !== null && created > asOfT)
                continue;
            const tc = clean(link.targetComponent);
            if (!tc)
                continue;
            const isCross = epicComps.size === 0 || !epicComps.has(normalizeKey(tc));
            if (!isCross)
                continue;
            const targetResolved = parseTime(link.resolvedAt);
            const late = baselineT === null || targetResolved === null || targetResolved > baselineT;
            if (!late)
                continue;
            out.push({
                key: link.key,
                kind: "linked",
                epicId: candidate.id,
                url: link.url ?? deriveIssueUrl(candidate, link.key),
                signal: `linked from ${candidate.id}: ${link.type} ${link.key} (${tc})${link.resolvedAt ? ", resolved after baseline" : ", unresolved at baseline"}`,
            });
        }
    }
    else if (type === "scope") {
        if (kickoffT !== null) {
            const graceEnd = kickoffT + th.kickoff_grace_days * DAY_MS;
            for (const child of candidate.children) {
                const created = parseTime(child.createdAt);
                if (created !== null && created > graceEnd) {
                    out.push({
                        key: child.key,
                        kind: "child",
                        epicId: candidate.id,
                        url: deriveIssueUrl(candidate, child.key),
                        signal: `child added after kickoff of ${candidate.id}${created <= asOfT ? "" : " (after as-of)"}`,
                    });
                    if (out.length >= 4)
                        break;
                }
            }
        }
    }
    else if (type === "ownership") {
        for (const child of candidate.children) {
            const ev = evaluateChildAssignment(child, asOfT, th);
            if (ev.unassigned || ev.churn) {
                const bits = [];
                if (ev.unassigned)
                    bits.push("unassigned");
                if (ev.churn)
                    bits.push(`reassigned ${ev.reassignments}x`);
                out.push({
                    key: child.key,
                    kind: "child",
                    epicId: candidate.id,
                    url: deriveIssueUrl(candidate, child.key),
                    signal: `${bits.join(", ")} on ${candidate.id}`,
                });
                if (out.length >= 4)
                    break;
            }
        }
    }
    else if (type === "rollback") {
        if (resolvedT !== null) {
            const windowEnd = resolvedT + th.post_release_bug_window_days * DAY_MS;
            for (const link of candidate.links) {
                const created = parseTime(link.createdAt);
                if (created === null || created <= resolvedT || created > windowEnd)
                    continue;
                if (!isBugLink(candidate, link.targetType, config))
                    continue;
                const days = Math.max(1, Math.round((created - resolvedT) / DAY_MS));
                out.push({
                    key: link.key,
                    kind: "linked",
                    epicId: candidate.id,
                    url: link.url ?? deriveIssueUrl(candidate, link.key),
                    signal: `${link.targetType} ${link.key} linked ${days}d after ${candidate.id} resolved`,
                });
                if (out.length >= 4)
                    break;
            }
        }
    }
    else if (type === "testing") {
        for (const child of candidate.children) {
            if ((child.reopenedCount ?? 0) >= th.reopened_count_threshold) {
                out.push({
                    key: child.key,
                    kind: "child",
                    epicId: candidate.id,
                    url: deriveIssueUrl(candidate, child.key),
                    signal: `reopened ${child.reopenedCount}x on ${candidate.id}`,
                });
                if (out.length >= 4)
                    break;
            }
        }
        if (resolvedT !== null && out.length < 4) {
            const windowEnd = resolvedT + th.post_release_bug_window_days * DAY_MS;
            for (const link of candidate.links) {
                const created = parseTime(link.createdAt);
                if (created === null || created <= resolvedT || created > windowEnd)
                    continue;
                if (!isBugLink(candidate, link.targetType, config))
                    continue;
                out.push({
                    key: link.key,
                    kind: "linked",
                    epicId: candidate.id,
                    url: link.url ?? deriveIssueUrl(candidate, link.key),
                    signal: `${link.targetType} ${link.key} linked after ${candidate.id} resolved`,
                });
                if (out.length >= 4)
                    break;
            }
        }
    }
    return out.slice(0, config.thresholds.citations_limit);
}
/**
 * Run the evidence engine for `epic` as of `asOfIso`, using only history that was closed
 * strictly before `asOfIso` as precedent. This is the single code path used by live
 * challenges, replay backtests and MCP review.
 */
export function challengeAt(epic, asOfIso, history, config, options = {}) {
    const asOfT = parseTime(asOfIso);
    if (asOfT === null)
        throw new Error(`Invalid asOf timestamp: ${asOfIso}`);
    const snapshot = snapshotEpic(epic, asOfIso);
    // Only epics closed strictly before `asOf` exist for this challenge (leak guard).
    const closedHistory = history.filter((r) => {
        const resolved = parseTime(r.resolvedAt);
        return resolved !== null && resolved < asOfT;
    });
    const candidates = closedHistory.filter((r) => r.id !== epic.id);
    const shortlistEntries = buildShortlist(targetFeatures(snapshot, asOfIso), candidates, config);
    const minPrecedent = config.thresholds.min_precedent;
    const mode = shortlistEntries.length >= minPrecedent && candidates.length >= minPrecedent ? "precedent" : "structural";
    const shortlistRecords = shortlistEntries
        .map((e) => candidates.find((r) => r.id === e.id))
        .filter((r) => Boolean(r));
    const typeStats = {};
    for (const d of DIMENSIONS)
        typeStats[d] = { hits: 0, misses: 0, unknowns: 0, rate: null, nEvaluable: 0 };
    const hitsByType = {};
    for (const d of DIMENSIONS)
        hitsByType[d] = [];
    if (mode === "precedent") {
        for (const d of DIMENSIONS) {
            const stats = { hits: 0, misses: 0, unknowns: 0, rate: null, nEvaluable: 0 };
            for (const record of shortlistRecords) {
                const result = evaluateOutcome(record, d, asOfIso, config);
                if (result.outcome === "hit") {
                    stats.hits++;
                    hitsByType[d].push({ record, result });
                }
                else if (result.outcome === "miss") {
                    stats.misses++;
                }
                else {
                    stats.unknowns++;
                }
            }
            stats.nEvaluable = stats.hits + stats.misses;
            stats.rate = stats.nEvaluable > 0 ? stats.hits / stats.nEvaluable : null;
            typeStats[d] = stats;
        }
    }
    const structural = structuralChecks(snapshot, asOfIso, config);
    const risks = [];
    for (const info of config.riskTypes) {
        const type = info.id;
        const stats = typeStats[type];
        const findings = structural.filter((f) => f.type === type);
        const emitPrecedent = mode === "precedent" &&
            stats.rate !== null &&
            stats.rate >= config.thresholds.flag_threshold &&
            stats.nEvaluable >= config.thresholds.min_evaluable;
        if (emitPrecedent) {
            const citations = [];
            const seen = new Set();
            for (const hit of hitsByType[type]) {
                for (const c of buildHitCitations(hit.record, type, hit.result, asOfIso, config)) {
                    if (seen.has(c.key))
                        continue;
                    seen.add(c.key);
                    citations.push(c);
                    if (citations.length >= config.thresholds.citations_limit)
                        break;
                }
                if (citations.length >= config.thresholds.citations_limit)
                    break;
            }
            risks.push({
                type,
                basis: "precedent",
                title: `${info.label} failed in ${stats.hits} of ${stats.nEvaluable} similar epics`,
                detail: `${pct(stats.rate)} of comparable closed epics (${stats.hits} of ${stats.nEvaluable}) met this failure signal; ${stats.unknowns} had insufficient data. Definition: ${info.outcomeRule}`,
                rate: stats.rate ?? undefined,
                nEvaluable: stats.nEvaluable,
                nUnknown: stats.unknowns,
                nHits: stats.hits,
                citations,
                structuralFindings: findings,
            });
        }
        else if (findings.length > 0) {
            risks.push({
                type,
                basis: "structural",
                title: findings[0].label,
                detail: findings.map((f) => `${f.label}: ${f.detail}`).join(" "),
                citations: structuralCitations(findings, type, snapshot),
                structuralFindings: findings,
            });
        }
    }
    const sourceSummary = {};
    for (const r of closedHistory)
        sourceSummary[r.source] = (sourceSummary[r.source] ?? 0) + 1;
    return {
        target: {
            id: snapshot.id,
            title: snapshot.title,
            source: snapshot.source,
            sourceUrl: snapshot.sourceUrl,
            components: snapshot.components,
            labels: snapshot.labels,
            kickoffAt: snapshot.kickoffAt,
            asOf: asOfIso,
            childCount: snapshot.children.length,
            owner: snapshot.owner ?? null,
            baselineDue: snapshot.baselineDue,
            baselineSource: snapshot.baselineSource,
        },
        mode,
        history: {
            totalClosed: closedHistory.length,
            candidateCount: candidates.length,
            shortlistCount: shortlistEntries.length,
            minPrecedent,
            sourceSummary,
        },
        shortlist: shortlistEntries,
        risks,
        structural,
        typeStats,
        thresholds: { ...config.thresholds },
        generatedAt: options.now ?? asOfIso,
    };
}
/** Priority order of dimensions for interrogation: strongest evidence first. */
export function dimensionPriority(pack, config) {
    const score = new Map();
    for (const info of config.riskTypes) {
        const type = info.id;
        const risk = pack.risks.find((r) => r.type === type);
        let s = 0;
        if (risk?.basis === "precedent") {
            s = 1000 + (risk.rate ?? 0) * 100 + (risk.nEvaluable ?? 0);
        }
        else if (risk) {
            s = 500 + risk.structuralFindings.length * 10;
        }
        score.set(type, s);
    }
    const order = config.riskTypes.map((r) => r.id);
    return [...order].sort((a, b) => {
        const diff = (score.get(b) ?? 0) - (score.get(a) ?? 0);
        if (diff !== 0)
            return diff;
        return order.indexOf(a) - order.indexOf(b);
    });
}
export function riskFor(pack, type) {
    return pack.risks.find((r) => r.type === type);
}
export function allCitationMap(pack) {
    const map = new Map();
    for (const risk of pack.risks) {
        for (const c of risk.citations) {
            if (!map.has(c.key))
                map.set(c.key, c);
        }
    }
    return map;
}
export function structuralFindingsFor(pack, type) {
    return pack.structural.filter((f) => f.type === type);
}
