import { DAY_MS, parseTime, utcDayStart } from "./dates.js";
const MONTHS = {
    jan: 0,
    feb: 1,
    mar: 2,
    apr: 3,
    may: 4,
    jun: 5,
    jul: 6,
    aug: 7,
    sep: 8,
    oct: 9,
    nov: 10,
    dec: 11,
};
const MONTH_PATTERN = "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?";
const ISSUE_KEY_RE = /\b[A-Z][A-Z0-9]{1,9}-\d+\b/g;
const URL_RE = /https?:\/\/[^\s<>"')]+/i;
const NUMBER_WORDS = {
    one: 1,
    two: 2,
    three: 3,
    four: 4,
    five: 5,
    six: 6,
    seven: 7,
    eight: 8,
    nine: 9,
    ten: 10,
    a: 1,
    an: 1,
    couple: 2,
};
const ANSWER_STOPWORDS = new Set([
    "a",
    "an",
    "the",
    "this",
    "that",
    "these",
    "those",
    "our",
    "my",
    "your",
    "their",
    "its",
    "new",
    "full",
    "proper",
    "automated",
    "clear",
    "concrete",
    "documented",
    "shared",
    "regular",
    "existing",
    "same",
    "basic",
    "simple",
    "single",
    "dedicated",
    "comprehensive",
    "real",
    "small",
    "quick",
    "brief",
    "final",
    "initial",
    "test",
    "rollback",
    "roll",
    "back",
    "feature",
    "canary",
    "kill",
    "switch",
    "plan",
    "script",
    "suite",
    "flag",
    "runbook",
    "playbook",
    "checklist",
    "dashboard",
    "pipeline",
    "doc",
    "page",
    "report",
    "step",
    "process",
    "and",
    "or",
    "with",
    "no",
    "zero",
    "some",
    "any",
    "every",
    "each",
    "write",
    "create",
    "add",
    "use",
    "have",
    "run",
    "deploy",
    "update",
    "build",
    "prepare",
    "make",
    "put",
    "set",
    "up",
    "for",
    "of",
    "to",
    "in",
    "on",
    "by",
    "at",
    "will",
    "we",
    "i",
    "be",
    "is",
    "are",
    "it",
    "as",
    "from",
    "before",
    "after",
    "during",
    "release",
    "launch",
    "epic",
    "team",
    "teams",
    "one",
    "all",
    "also",
    "then",
    "when",
    "if",
    "so",
    "that",
    "which",
    "into",
    "via",
    "using",
]);
function escapeRegExp(s) {
    return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function isValidYmd(y, m, d) {
    const t = Date.UTC(y, m, d);
    const dt = new Date(t);
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m && dt.getUTCDate() === d;
}
function ymdToIso(y, m, d) {
    if (!isValidYmd(y, m, d))
        return null;
    return new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10);
}
function isoToUtc(iso) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(iso))
        return null;
    const [y, m, d] = iso.split("-").map(Number);
    if (!isValidYmd(y, m - 1, d))
        return null;
    return Date.UTC(y, m - 1, d);
}
/** Extract every concrete calendar date mentioned in the answer. */
export function extractDateCandidates(text, asOfIso) {
    const asOfT = parseTime(asOfIso) ?? Date.now();
    const asOfDate = new Date(asOfT);
    const asOfYear = asOfDate.getUTCFullYear();
    const out = [];
    const add = (y, m, d) => {
        const iso = ymdToIso(y, m, d);
        if (iso)
            out.push(iso);
    };
    const addWithDefaultYear = (m, d, yearStr) => {
        if (yearStr) {
            add(Number(yearStr), m, d);
            return;
        }
        // No year: choose this year if it is not in the past, otherwise next year.
        const thisYear = ymdToIso(asOfYear, m, d);
        if (thisYear && isoToUtc(thisYear) >= utcDayStart(asOfT)) {
            out.push(thisYear);
        }
        else {
            const next = ymdToIso(asOfYear + 1, m, d);
            if (next)
                out.push(next);
        }
    };
    // ISO YYYY-MM-DD
    for (const m of text.matchAll(/\b(20\d{2})-(\d{2})-(\d{2})\b/g)) {
        add(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    }
    // M/D/YYYY or M-D-YYYY
    for (const m of text.matchAll(/\b(\d{1,2})[\/\-](\d{1,2})[\/\-](20\d{2})\b/g)) {
        add(Number(m[3]), Number(m[1]) - 1, Number(m[2]));
    }
    // Month D[, YYYY]
    const monthDay = new RegExp(`\\b(${MONTH_PATTERN})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(20\\d{2}))?\\b`, "gi");
    for (const m of text.matchAll(monthDay)) {
        const mon = MONTHS[m[1].slice(0, 3).toLowerCase()];
        if (mon === undefined)
            continue;
        addWithDefaultYear(mon, Number(m[2]), m[3]);
    }
    // D Month [YYYY]
    const dayMonth = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(${MONTH_PATTERN})\\.?(?:,?\\s+(20\\d{2}))?\\b`, "gi");
    for (const m of text.matchAll(dayMonth)) {
        const mon = MONTHS[m[2].slice(0, 3).toLowerCase()];
        if (mon === undefined)
            continue;
        addWithDefaultYear(mon, Number(m[1]), m[3]);
    }
    // End of quarter / quarter with year
    for (const m of text.matchAll(/\b(?:end\s+of\s+)?Q([1-4])\s*(20\d{2})?\b/gi)) {
        const q = Number(m[1]);
        const year = m[2] ? Number(m[2]) : asOfYear;
        const endMonth = q * 3 - 1;
        const endDay = new Date(Date.UTC(year, q * 3, 0)).getUTCDate();
        add(year, endMonth, endDay);
    }
    // Relative: in N days/weeks/months
    for (const m of text.matchAll(/\bin\s+(\d{1,3}|one|two|three|four|five|six|seven|eight|nine|ten|a|an|couple)\s+(day|week|month)s?\b/gi)) {
        const raw = m[1].toLowerCase();
        const n = /^\d+$/.test(raw) ? Number(raw) : NUMBER_WORDS[raw] ?? 0;
        if (!n)
            continue;
        const unit = m[2].toLowerCase();
        const d = new Date(asOfT);
        if (unit === "day")
            d.setUTCDate(d.getUTCDate() + n);
        else if (unit === "week")
            d.setUTCDate(d.getUTCDate() + n * 7);
        else
            d.setUTCMonth(d.getUTCMonth() + n);
        out.push(d.toISOString().slice(0, 10));
    }
    // tomorrow / next week / end of month
    if (/\btomorrow\b/i.test(text)) {
        out.push(new Date(asOfT + DAY_MS).toISOString().slice(0, 10));
    }
    if (/\bnext\s+week\b/i.test(text)) {
        out.push(new Date(asOfT + 7 * DAY_MS).toISOString().slice(0, 10));
    }
    if (/\b(?:end\s+of\s+(?:this\s+)?month|EOM)\b/i.test(text)) {
        const last = new Date(Date.UTC(asOfYear, asOfDate.getUTCMonth() + 1, 0));
        out.push(last.toISOString().slice(0, 10));
    }
    return out;
}
function isUnanswered(answer) {
    const trimmed = answer.trim();
    if (trimmed.length < 2)
        return true;
    const norm = trimmed
        .toLowerCase()
        .replace(/[.!?,;:]+/g, " ")
        .replace(/\s+/g, " ")
        .trim();
    const nonAnswers = new Set([
        "n a",
        "n/a",
        "na",
        "none",
        "skip",
        "skipped",
        "pass",
        "idk",
        "i dont know",
        "i don t know",
        "no idea",
        "no answer",
        "-",
    ]);
    return nonAnswers.has(norm);
}
function findKnownPerson(text, knownPeople) {
    let best = null;
    for (const p of knownPeople) {
        const variants = [p.name, p.username, p.email].filter((v) => Boolean(v && v.trim().length >= 2));
        for (const v of variants) {
            const re = new RegExp(`(^|[^A-Za-z0-9])${escapeRegExp(v)}($|[^A-Za-z0-9])`, "i");
            if (re.test(text)) {
                if (!best || v.length > best.matched.length)
                    best = { person: p, matched: v };
            }
        }
    }
    return best;
}
const OWNER_PATTERNS = [
    /\bowner\s*[:\-]\s*([A-Z][\w.'-]+(?:\s+[A-Z][\w.'-]+){0,2})/,
    /\bowned\s+by\s+([A-Z][\w.'-]+(?:\s+[A-Z][\w.'-]+){0,2})/,
    /\bassigned\s+to\s+([A-Z][\w.'-]+(?:\s+[A-Z][\w.'-]+){0,2})/i,
    /\b([A-Z][\w.'-]+(?:\s+[A-Z][\w.'-]+){0,2})\s+(?:will\s+own|owns|is\s+(?:the\s+)?owner|is\s+accountable|will\s+handle|will\s+lead|will\s+run|will\s+drive)\b/,
    /(?:^|\s)@([A-Za-z][\w.-]{1,30})\b/,
];
function extractOwnerCandidate(text, knownPeople) {
    const known = findKnownPerson(text, knownPeople);
    if (known)
        return { candidate: known.person.name, confirmed: true };
    for (const re of OWNER_PATTERNS) {
        const m = text.match(re);
        if (m && m[1]) {
            const name = m[1].trim().replace(/[.,;:]+$/, "");
            if (name.length >= 2) {
                // @username or explicit candidate: needs directory confirmation.
                return { candidate: name, confirmed: false };
            }
        }
    }
    return { candidate: null, confirmed: false };
}
function hasSpecificIdentifier(sentence, term) {
    if (ISSUE_KEY_RE.test(sentence)) {
        ISSUE_KEY_RE.lastIndex = 0;
        return true;
    }
    ISSUE_KEY_RE.lastIndex = 0;
    if (URL_RE.test(sentence))
        return true;
    const lowerTerm = term.toLowerCase();
    const withoutTerm = sentence.replace(new RegExp(escapeRegExp(term), "gi"), " ");
    // Backticked or quoted names, provided they are not just the generic term itself.
    for (const m of withoutTerm.matchAll(/`([^`]+)`|"([^"]{2,})"/g)) {
        const token = (m[1] ?? m[2] ?? "").trim();
        if (token.length >= 2 && token.toLowerCase() !== lowerTerm && !ANSWER_STOPWORDS.has(token.toLowerCase())) {
            return true;
        }
    }
    // snake_case, hyphenated, path-like, camelCase, or alphanumeric identifiers
    for (const m of withoutTerm.matchAll(/\b[A-Za-z][A-Za-z0-9]*(?:[_-][A-Za-z0-9]+)+\b|\b[a-z]+(?:[A-Z][a-z0-9]+)+\b/g)) {
        const token = m[0];
        if (token.length >= 4 && !ANSWER_STOPWORDS.has(token.toLowerCase()))
            return true;
    }
    // A name-like noun directly before the term: "payments test suite", "Kafka rollback runbook".
    const idx = sentence.toLowerCase().indexOf(lowerTerm);
    if (idx > 0) {
        const before = sentence.slice(0, idx).trim().split(/\s+/);
        const lastTwo = before.slice(-2);
        for (const w of lastTwo) {
            const clean = w.replace(/[^A-Za-z0-9_-]/g, "");
            if (clean.length < 3)
                continue;
            const lw = clean.toLowerCase();
            if (ANSWER_STOPWORDS.has(lw))
                continue;
            if (/[A-Z]/.test(clean.slice(1)))
                return true; // proper noun / camelCase
            if (clean.includes("_") || clean.includes("-"))
                return true;
        }
    }
    // "runbook for <name>" or "flag: <name>"
    const afterRe = new RegExp(`${escapeRegExp(term)}\\s*(?:for|of|:|named|called)\\s+(?:(?:the|a|an|our|this|that)\\s+)?([A-Za-z][\\w_-]{2,})`, "i");
    const after = sentence.match(afterRe);
    if (after && after[1] && !ANSWER_STOPWORDS.has(after[1].toLowerCase())) {
        const token = after[1];
        if (/^[A-Z][a-z]+$/.test(token) ||
            /[A-Z]/.test(token.slice(1)) ||
            token.includes("_") ||
            token.includes("-") ||
            /\d/.test(token)) {
            return true;
        }
    }
    return false;
}
function extractMechanism(text, config) {
    const keyMatch = text.match(ISSUE_KEY_RE);
    ISSUE_KEY_RE.lastIndex = 0;
    if (keyMatch)
        return { candidate: keyMatch[0], confirmed: true };
    const urlMatch = text.match(URL_RE);
    if (urlMatch)
        return { candidate: urlMatch[0], confirmed: true };
    const terms = [...config.keywords.mechanism_terms].sort((a, b) => b.length - a.length);
    const sentences = text.split(/(?<=[.!?])\s+|\n+/);
    let firstUnconfirmed = null;
    for (const term of terms) {
        const re = new RegExp(`\\b${escapeRegExp(term)}\\b`, "i");
        for (const sentence of sentences) {
            if (!re.test(sentence))
                continue;
            if (hasSpecificIdentifier(sentence, term)) {
                return { candidate: term, confirmed: true };
            }
            if (!firstUnconfirmed)
                firstUnconfirmed = term;
        }
    }
    return { candidate: firstUnconfirmed, confirmed: false };
}
/** Deterministic extraction and verification layer of the Judge. */
export function extractAnswerEvidence(answer, asOfIso, config, knownPeople = []) {
    const text = answer ?? "";
    const unanswered = isUnanswered(text);
    if (unanswered) {
        return {
            ownerCandidate: null,
            ownerConfirmed: false,
            date: null,
            dateConfirmed: false,
            dateWasPast: false,
            mechanismCandidate: null,
            mechanismConfirmed: false,
            unanswered: true,
        };
    }
    const owner = extractOwnerCandidate(text, knownPeople);
    const dates = extractDateCandidates(text, asOfIso);
    const asOfT = parseTime(asOfIso) ?? Date.now();
    const asOfDay = utcDayStart(asOfT);
    let confirmedDate = null;
    let anyDate = null;
    for (const d of dates) {
        const t = isoToUtc(d);
        if (t === null)
            continue;
        if (!anyDate)
            anyDate = d;
        if (t >= asOfDay) {
            confirmedDate = d;
            break;
        }
    }
    const mechanism = extractMechanism(text, config);
    return {
        ownerCandidate: owner.candidate,
        ownerConfirmed: owner.confirmed,
        date: confirmedDate ?? anyDate,
        dateConfirmed: confirmedDate !== null,
        dateWasPast: Boolean(anyDate) && confirmedDate === null,
        mechanismCandidate: mechanism.candidate,
        mechanismConfirmed: mechanism.confirmed,
        unanswered: false,
    };
}
export function buildJudgeMessages(input) {
    const people = input.knownPeople
        .slice(0, 80)
        .map((p) => [p.name, p.username ? `@${p.username}` : null].filter(Boolean).join(" "))
        .join(", ");
    const system = [
        "You are the Premortem Judge. You grade one answer to one epic-readiness question.",
        'Return ONLY a JSON object with this exact shape: {"dimension":"<dimension>","verdict":"accepted"|"vague"|"unanswered","evidence":{"owner":"<name or null>","date":"<YYYY-MM-DD or null>","mechanism":"<named artifact or null>"},"reason":"<one sentence>"}',
        "Rules:",
        "- accepted: the answer names at least one verifiable specific: a real person (owner), a concrete calendar date, or a concrete named mechanism/artifact (ticket key, page, feature flag, runbook, test suite).",
        "- vague: it states intent without a specific owner, date, or mechanism. Long answers are still vague without specifics. Length never counts.",
        "- unanswered: the answer is empty or does not address the question.",
        "- Dates must not be in the past relative to the as-of date.",
        "- Do not invent or assume specifics. Only report evidence that literally appears in the answer.",
    ].join("\n");
    const user = [
        `Dimension: ${input.dimension}`,
        `As-of date: ${input.asOf.slice(0, 10)}`,
        `Question: ${input.question}`,
        people ? `Known people (for owner verification): ${people}` : "Known people: (none provided)",
        "Answer:",
        '"""',
        input.answer.slice(0, 6000),
        '"""',
    ].join("\n");
    return [
        { role: "system", content: system },
        { role: "user", content: user },
    ];
}
/** Parse and validate the LLM Judge response. Returns null when the response is malformed. */
export function parseJudgeOutput(raw, expectedDimension) {
    if (!raw || typeof raw !== "string")
        return null;
    let text = raw.trim();
    if (text.startsWith("```")) {
        text = text.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "").trim();
    }
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    if (start === -1 || end === -1 || end <= start)
        return null;
    let obj;
    try {
        obj = JSON.parse(text.slice(start, end + 1));
    }
    catch {
        return null;
    }
    if (!obj || typeof obj !== "object")
        return null;
    const o = obj;
    const verdict = o.verdict;
    if (verdict !== "accepted" && verdict !== "vague" && verdict !== "unanswered")
        return null;
    const ev = (o.evidence && typeof o.evidence === "object" ? o.evidence : {});
    const toStr = (v) => {
        if (typeof v !== "string")
            return null;
        const t = v.trim();
        if (!t || t.toLowerCase() === "null" || t.toLowerCase() === "none" || t.toLowerCase() === "n/a")
            return null;
        return t.slice(0, 200);
    };
    let reason = typeof o.reason === "string" ? o.reason.trim().replace(/\s+/g, " ") : "";
    if (reason.length > 400)
        reason = `${reason.slice(0, 397)}...`;
    const dimension = typeof o.dimension === "string" ? o.dimension : expectedDimension;
    return {
        dimension,
        verdict,
        evidence: {
            owner: toStr(ev.owner),
            date: toStr(ev.date),
            mechanism: toStr(ev.mechanism),
        },
        reason: reason || "No reason provided.",
    };
}
function looksLikeConcreteMechanism(value, config) {
    if (/\b[A-Z][A-Z0-9]{1,9}-\d+\b/.test(value) || /^https?:\/\//i.test(value))
        return true;
    const lower = value.toLowerCase();
    return config.keywords.mechanism_terms.some((t) => lower.includes(t.toLowerCase()));
}
function describeDeterministic(checks, evidence, det, ownerStatus = null) {
    const confirmed = [];
    if (checks.owner_ok && evidence.owner)
        confirmed.push(`owner ${evidence.owner}`);
    if (checks.date_ok && evidence.date)
        confirmed.push(`date ${evidence.date}`);
    if (checks.mechanism_ok && evidence.mechanism)
        confirmed.push(`mechanism ${evidence.mechanism}`);
    if (confirmed.length)
        return `Confirmed ${confirmed.join(", ")}.`;
    const rejected = [];
    if (det?.dateWasPast && det.date) {
        rejected.push(`The date ${det.date} is in the past; use a future date.`);
    }
    if (det?.ownerCandidate && !checks.owner_ok) {
        if (ownerStatus === "not_found") {
            rejected.push(`The owner "${det.ownerCandidate}" was not found on this Jira site.`);
        }
        else if (ownerStatus === "unverified") {
            rejected.push(`The owner "${det.ownerCandidate}" could not be verified in the Jira user directory.`);
        }
    }
    if (det?.mechanismCandidate && !checks.mechanism_ok) {
        rejected.push(`The named mechanism "${det.mechanismCandidate}" is too generic; cite a ticket key, URL, runbook, feature flag, or test suite.`);
    }
    if (rejected.length)
        return rejected.join(" ");
    return "No specific owner, concrete date, or named mechanism found in the answer.";
}
/**
 * Hybrid Judge. Deterministic extraction runs first and is authoritative for what counts.
 * The LLM pass can only downgrade or confirm acceptance when the deterministic layer also
 * confirms at least one specific. Length never raises the score.
 */
export async function judgeAnswer(input) {
    const det = extractAnswerEvidence(input.answer, input.asOf, input.config, input.knownPeople);
    const checks = {
        owner_ok: det.ownerConfirmed,
        date_ok: det.dateConfirmed,
        mechanism_ok: det.mechanismConfirmed,
    };
    const evidence = {
        owner: det.ownerConfirmed ? det.ownerCandidate : null,
        date: det.dateConfirmed ? det.date : null,
        mechanism: det.mechanismConfirmed ? det.mechanismCandidate : null,
    };
    let ownerStatus = null;
    if (!det.ownerConfirmed && det.ownerCandidate && input.resolveOwner) {
        try {
            const resolved = await input.resolveOwner(det.ownerCandidate);
            if (resolved) {
                checks.owner_ok = true;
                evidence.owner = det.ownerCandidate;
            }
            else {
                ownerStatus = "not_found";
            }
        }
        catch {
            ownerStatus = "unverified";
        }
    }
    if (det.unanswered) {
        return {
            dimension: input.dimension,
            verdict: "unanswered",
            evidence: { owner: null, date: null, mechanism: null },
            checks: { owner_ok: false, date_ok: false, mechanism_ok: false },
            reason: "No answer was provided.",
            deterministicVerdict: "unanswered",
            llmUsed: false,
        };
    }
    const deterministicVerdict = checks.owner_ok || checks.date_ok || checks.mechanism_ok ? "accepted" : "vague";
    let llmUsed = false;
    let llmVerdict;
    let llmReason = null;
    const useLlm = Boolean(input.llm || input.llmReply !== undefined);
    if (useLlm) {
        let raw = input.llmReply ?? null;
        if (raw === null && input.llm) {
            try {
                raw = await input.llm(buildJudgeMessages({
                    dimension: input.dimension,
                    question: input.question,
                    answer: input.answer,
                    asOf: input.asOf,
                    knownPeople: input.knownPeople,
                }), { model: input.llmModel, max_completion_tokens: 400 });
            }
            catch {
                raw = null;
            }
        }
        if (raw !== null) {
            const parsed = parseJudgeOutput(raw, input.dimension);
            if (parsed) {
                llmUsed = true;
                llmVerdict = parsed.verdict;
                llmReason = parsed.reason;
                // Validate LLM-extracted evidence deterministically before it can count.
                if (!checks.owner_ok && parsed.evidence.owner) {
                    const known = findKnownPerson(input.answer, input.knownPeople);
                    if (known && known.person.name.toLowerCase() === parsed.evidence.owner.toLowerCase()) {
                        checks.owner_ok = true;
                        evidence.owner = known.person.name;
                    }
                    else if (input.resolveOwner) {
                        try {
                            if (await input.resolveOwner(parsed.evidence.owner)) {
                                checks.owner_ok = true;
                                evidence.owner = parsed.evidence.owner;
                            }
                        }
                        catch {
                            // ignore verification failures
                        }
                    }
                }
                if (!checks.date_ok && parsed.evidence.date) {
                    // The LLM may only confirm a date that is actually present in the answer and is not in the past.
                    const t = isoToUtc(parsed.evidence.date);
                    const asOfT = parseTime(input.asOf) ?? Date.now();
                    if (t !== null) {
                        const day = utcDayStart(t);
                        const answerDays = extractDateCandidates(input.answer, input.asOf)
                            .map((d) => isoToUtc(d))
                            .filter((v) => v !== null)
                            .map((v) => utcDayStart(v));
                        if (answerDays.includes(day) && day >= utcDayStart(asOfT)) {
                            checks.date_ok = true;
                            evidence.date = parsed.evidence.date;
                        }
                    }
                }
                if (!checks.mechanism_ok && parsed.evidence.mechanism) {
                    const mech = parsed.evidence.mechanism;
                    if (input.answer.toLowerCase().includes(mech.toLowerCase()) &&
                        looksLikeConcreteMechanism(mech, input.config)) {
                        checks.mechanism_ok = true;
                        evidence.mechanism = mech;
                    }
                }
            }
        }
    }
    let verdict;
    let reason;
    const anyConfirmed = checks.owner_ok || checks.date_ok || checks.mechanism_ok;
    if (!llmUsed || llmVerdict === undefined) {
        verdict = anyConfirmed ? "accepted" : "vague";
        reason = describeDeterministic(checks, evidence, det, ownerStatus);
    }
    else if (llmVerdict === "unanswered") {
        verdict = "unanswered";
        reason = llmReason ?? "The answer does not address the question.";
    }
    else if (llmVerdict === "accepted") {
        if (anyConfirmed) {
            verdict = "accepted";
            reason = llmReason ?? describeDeterministic(checks, evidence, det, ownerStatus);
        }
        else {
            verdict = "vague";
            reason = describeDeterministic(checks, evidence, det, ownerStatus);
        }
    }
    else {
        verdict = "vague";
        reason = llmReason ?? "The answer does not name a specific owner, date, or mechanism.";
    }
    return {
        dimension: input.dimension,
        verdict,
        evidence,
        checks,
        reason,
        deterministicVerdict,
        llmUsed,
        llmVerdict,
    };
}
export { isUnanswered, isoToUtc };
