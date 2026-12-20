import { collectPeople, normalizeKey } from "./schema.js";
function uniqueNormalized(values) {
    return Array.from(new Set(values.map(normalizeKey).filter((v) => v.length > 0)));
}
/** Jaccard similarity. Empty sets yield 0 so missing data never reads as similarity. */
export function jaccard(a, b) {
    const sa = new Set(uniqueNormalized(a));
    const sb = new Set(uniqueNormalized(b));
    if (sa.size === 0 || sb.size === 0)
        return 0;
    let inter = 0;
    for (const x of sa)
        if (sb.has(x))
            inter++;
    return inter / (sa.size + sb.size - inter);
}
export function sizeBand(childCount, bands) {
    if (childCount < bands[0])
        return 0;
    if (childCount < bands[1])
        return 1;
    return 2;
}
export function targetFeatures(snapshot, asOfIso) {
    return {
        projectKey: snapshot.projectKey,
        components: snapshot.components,
        labels: snapshot.labels,
        people: collectPeople(snapshot, asOfIso),
        linkedPages: snapshot.linkedPageIds,
        childCount: snapshot.children.length,
    };
}
export function closedFeatures(record) {
    return {
        projectKey: record.projectKey,
        components: record.components,
        labels: record.labels,
        people: collectPeople(record),
        linkedPages: record.linkedPageIds,
        childCount: record.children.length,
    };
}
export function scoreFeatures(target, candidate, config) {
    const w = config.weights;
    const sameProject = Boolean(target.projectKey &&
        candidate.projectKey &&
        normalizeKey(target.projectKey) === normalizeKey(candidate.projectKey));
    const parts = {
        components: jaccard(target.components, candidate.components),
        labels: jaccard(target.labels, candidate.labels),
        people: jaccard(target.people, candidate.people),
        linkedPages: jaccard(target.linkedPages, candidate.linkedPages),
        sizeBand: sizeBand(target.childCount, config.size_bands) === sizeBand(candidate.childCount, config.size_bands) ? 1 : 0,
        project: sameProject ? 1 : 0,
    };
    const score = w.components * parts.components +
        w.labels * parts.labels +
        w.people * parts.people +
        w.linkedPages * parts.linkedPages +
        w.sizeBand * parts.sizeBand +
        w.project * parts.project;
    const candComps = new Set(uniqueNormalized(candidate.components));
    const sharedComponents = Array.from(new Map(target.components
        .filter((c) => candComps.has(normalizeKey(c)))
        .map((c) => [normalizeKey(c), c.trim()])).values());
    const candLabels = new Set(uniqueNormalized(candidate.labels));
    const sharedLabels = Array.from(new Map(target.labels
        .filter((l) => candLabels.has(normalizeKey(l)))
        .map((l) => [normalizeKey(l), l.trim()])).values());
    const candPeople = new Set(uniqueNormalized(candidate.people));
    const sharedPeople = Array.from(new Map(target.people
        .filter((p) => candPeople.has(normalizeKey(p)))
        .map((p) => [normalizeKey(p), p.trim()])).values());
    return { score, parts, sharedComponents, sharedLabels, sharedPeople };
}
function roundScore(score) {
    return Math.round(score * 1000) / 1000;
}
export function rankCandidates(target, candidates, config) {
    return candidates
        .map((record) => ({ record, similarity: scoreFeatures(target, closedFeatures(record), config.similarity) }))
        .filter((r) => r.similarity.score >= config.thresholds.min_similarity)
        .sort((a, b) => {
        if (b.similarity.score !== a.similarity.score)
            return b.similarity.score - a.similarity.score;
        return a.record.id.localeCompare(b.record.id);
    });
}
export function buildShortlist(target, candidates, config) {
    return rankCandidates(target, candidates, config)
        .slice(0, config.thresholds.max_shortlist)
        .map(({ record, similarity }) => {
        const bits = [];
        if (similarity.parts.project)
            bits.push("same project");
        if (similarity.sharedComponents.length)
            bits.push(`components: ${similarity.sharedComponents.join(", ")}`);
        if (similarity.sharedLabels.length)
            bits.push(`labels: ${similarity.sharedLabels.join(", ")}`);
        if (similarity.sharedPeople.length)
            bits.push(`${similarity.sharedPeople.length} shared people`);
        bits.push(`similarity ${roundScore(similarity.score)}`);
        return {
            id: record.id,
            title: record.title,
            source: record.source,
            sourceUrl: record.sourceUrl,
            score: roundScore(similarity.score),
            sharedComponents: similarity.sharedComponents,
            sharedLabels: similarity.sharedLabels,
            reason: bits.join(" · "),
        };
    });
}
