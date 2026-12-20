export const DIMENSIONS = ["dependencies", "scope", "ownership", "rollback", "testing"] as const;
export type Dimension = (typeof DIMENSIONS)[number];

export type SourceKind = "jira-live" | "public-dataset" | "synthetic";
export type ConfidenceTier = "reliable" | "weak" | "unproven";
export type Outcome = "hit" | "miss" | "unknown";
export type Verdict = "accepted" | "vague" | "unanswered";
export type RiskBasis = "precedent" | "structural";
export type EvidenceMode = "precedent" | "structural";
export type LinkType = "blocks" | "is blocked by" | "caused by" | "relates" | "other";
export type BaselineSource = "due-date" | "fix-version" | "none";

export type AssigneeChange = {
  /** ISO timestamp of the change. The first entry represents the initial state at child creation. */
  at: string;
  /** Assignee identifier (display name / username / account id). Undefined or null means unassigned. */
  to?: string | null;
};

export type Child = {
  key: string;
  title?: string;
  type: string;
  createdAt: string;
  resolvedAt?: string;
  /** Final known assignee; null means known unassigned; undefined means unknown. */
  assignee?: string | null;
  assigneeHistory: AssigneeChange[];
  /** undefined = no changelog data available (signal unknown). */
  reopenedCount?: number;
  labels?: string[];
  components?: string[];
};

export type EpicEvent = {
  at: string;
  kind: "status" | "fixVersion" | "assignee" | "created";
  from?: string;
  to?: string;
};

export type Link = {
  key: string;
  type: LinkType;
  targetType: string;
  targetComponent?: string;
  targetSummary?: string;
  /** When the linked issue (or link) was created. Used as the post-release window boundary. */
  createdAt: string;
  /** Resolution date of the linked issue, when known. */
  resolvedAt?: string | null;
  url?: string;
};

export type EpicRecord = {
  id: string;
  source: SourceKind;
  sourceUrl?: string;
  /** Numeric Jira issue id, used for Teamwork Graph ARIs when available. */
  externalId?: string;
  projectKey?: string;
  title: string;
  description?: string;
  components: string[];
  labels: string[];
  linkedPageIds: string[];
  /** Epic-level assignee. null/undefined = unassigned. */
  owner?: string | null;
  reporter?: string | null;
  /** Convenience list (owner, reporter, child assignees). Engines also derive people as of a date. */
  people: string[];
  kickoffAt: string;
  baselineDue?: string;
  baselineSource?: BaselineSource;
  /** When the baseline first became known (e.g., first fixVersion assignment). Used as replay cutoff. */
  baselineAt?: string;
  resolvedAt?: string;
  status?: "open" | "closed";
  children: Child[];
  events: EpicEvent[];
  links: Link[];
};

/** An as-of projection of an epic: only children and links that existed by `asOf`. */
export type EpicSnapshot = {
  id: string;
  source: SourceKind;
  sourceUrl?: string;
  externalId?: string;
  projectKey?: string;
  title: string;
  description?: string;
  components: string[];
  labels: string[];
  linkedPageIds: string[];
  owner?: string | null;
  reporter?: string | null;
  people: string[];
  kickoffAt: string;
  baselineDue?: string;
  baselineSource?: BaselineSource;
  baselineAt?: string;
  resolvedAt?: string;
  status?: "open" | "closed";
  children: Child[];
  events: EpicEvent[];
  links: Link[];
};

export type CitationKind = "epic" | "linked" | "child" | "target";

export type Citation = {
  key: string;
  kind: CitationKind;
  /** Shortlist epic id this citation belongs to, when it came from precedent. */
  epicId?: string;
  url?: string;
  signal: string;
};

export type StructuralFinding = {
  code: string;
  type: Dimension;
  label: string;
  detail: string;
  keys?: string[];
};

export type Risk = {
  type: Dimension;
  basis: RiskBasis;
  title: string;
  detail: string;
  rate?: number;
  nEvaluable?: number;
  nUnknown?: number;
  nHits?: number;
  citations: Citation[];
  structuralFindings: StructuralFinding[];
  tier?: ConfidenceTier;
};

export type ShortlistEntry = {
  id: string;
  title: string;
  source: SourceKind;
  sourceUrl?: string;
  score: number;
  sharedComponents: string[];
  sharedLabels: string[];
  reason: string;
};

export type TypeStats = {
  hits: number;
  misses: number;
  unknowns: number;
  rate: number | null;
  nEvaluable: number;
};

export type EvidencePack = {
  target: {
    id: string;
    title: string;
    source: SourceKind;
    sourceUrl?: string;
    components: string[];
    labels: string[];
    kickoffAt: string;
    asOf: string;
    childCount: number;
    owner?: string | null;
    baselineDue?: string;
    baselineSource?: BaselineSource;
  };
  mode: EvidenceMode;
  history: {
    totalClosed: number;
    candidateCount: number;
    shortlistCount: number;
    minPrecedent: number;
    sourceSummary: Record<string, number>;
  };
  shortlist: ShortlistEntry[];
  risks: Risk[];
  structural: StructuralFinding[];
  typeStats: Record<Dimension, TypeStats>;
  thresholds: Record<string, number>;
  generatedAt: string;
};

export type ProvenanceOrigin = "live" | "backtest";

export type Prediction = {
  id: string;
  epicId: string;
  epicKey: string;
  projectKey?: string;
  source: SourceKind;
  origin: ProvenanceOrigin;
  asOf: string;
  riskType: Dimension;
  basis: RiskBasis;
  title: string;
  detail: string;
  rate?: number;
  nEvaluable?: number;
  nUnknown?: number;
  citations: Citation[];
  createdAt: string;
  outcome?: Outcome;
  gradedAt?: string;
  signalValues?: Record<string, number | boolean | null>;
  outcomeReason?: string;
  /** Set when calibration ran but the epic was still open or the window had not elapsed. */
  pendingReason?: string;
};

export type Grade = {
  predictionId: string;
  outcome: Outcome;
  signalValues: Record<string, number | boolean | null>;
  reason: string;
  gradedAt: string;
};

export function isClosed(epic: Pick<EpicRecord, "resolvedAt" | "status">): boolean {
  return Boolean(epic.resolvedAt) || epic.status === "closed";
}

function pushUnique(list: string[], value: string | null | undefined) {
  if (value && value.trim()) list.push(value.trim());
}

/**
 * People associated with an epic, optionally as of a timestamp.
 * Includes epic owner/reporter and child assignees known by `asOf`.
 */
export function collectPeople(
  epic: Pick<EpicRecord, "owner" | "reporter" | "children">,
  asOfIso?: string,
): string[] {
  const out: string[] = [];
  pushUnique(out, epic.owner);
  pushUnique(out, epic.reporter);
  const asOfT = asOfIso ? Date.parse(asOfIso) : Number.POSITIVE_INFINITY;
  for (const child of epic.children) {
    const createdT = Date.parse(child.createdAt);
    if (Number.isFinite(asOfT) && createdT > asOfT) continue;
    pushUnique(out, child.assignee);
    for (const entry of child.assigneeHistory ?? []) {
      if (!Number.isFinite(asOfT) || Date.parse(entry.at) <= asOfT) pushUnique(out, entry.to);
    }
  }
  return Array.from(new Set(out));
}

/** Project an epic to what was known at `asOf` (no future children or links). */
export function snapshotEpic(epic: EpicRecord, asOfIso: string): EpicSnapshot {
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
export function planningCutoffIso(epic: Pick<EpicRecord, "kickoffAt" | "baselineAt" | "resolvedAt">): string {
  const kickoff = parseTimeLoose(epic.kickoffAt);
  const base = parseTimeLoose(epic.baselineAt);
  const resolved = parseTimeLoose(epic.resolvedAt);
  if (kickoff === null && base === null) return epic.kickoffAt;
  if (kickoff === null) return new Date(base!).toISOString();
  if (base !== null && (resolved === null || base < resolved)) {
    return new Date(Math.max(kickoff, base)).toISOString();
  }
  return new Date(kickoff).toISOString();
}

function parseTimeLoose(iso: string | undefined | null): number | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : null;
}

export function normalizeKey(value: string): string {
  return value.trim().toLowerCase();
}
