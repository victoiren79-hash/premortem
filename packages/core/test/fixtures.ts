import type {
  AssigneeChange,
  Child,
  Dimension,
  EpicRecord,
  Link,
} from "../src/index.js";
import { makeConfig } from "../src/index.js";

export const CONFIG = makeConfig();

export const T = {
  jan1: "2024-01-01T00:00:00.000Z",
  jan2: "2024-01-02T00:00:00.000Z",
  jan3: "2024-01-03T00:00:00.000Z",
  jan4: "2024-01-04T00:00:00.000Z",
  jan5: "2024-01-05T00:00:00.000Z",
  jan6: "2024-01-06T00:00:00.000Z",
  jan8: "2024-01-08T00:00:00.000Z",
  jan10: "2024-01-10T00:00:00.000Z",
  jan12: "2024-01-12T00:00:00.000Z",
  jan15: "2024-01-15T00:00:00.000Z",
  jan20: "2024-01-20T00:00:00.000Z",
  feb1: "2024-02-01T00:00:00.000Z",
  feb15: "2024-02-15T00:00:00.000Z",
  mar1: "2024-03-01T00:00:00.000Z",
  mar5: "2024-03-05T00:00:00.000Z",
  mar10: "2024-03-10T00:00:00.000Z",
  mar15: "2024-03-15T00:00:00.000Z",
  mar20: "2024-03-20T00:00:00.000Z",
  apr1: "2024-04-01T00:00:00.000Z",
  apr20: "2024-04-20T00:00:00.000Z",
  apr21: "2024-04-21T00:00:00.000Z",
  may10: "2024-05-10T00:00:00.000Z",
  may1: "2024-05-01T00:00:00.000Z",
  jun1: "2024-06-01T00:00:00.000Z",
};

export function history(entries: Array<[string, string | null | undefined]>): AssigneeChange[] {
  return entries.map(([at, to]) => ({ at, to }));
}

export function makeChild(key: string, o: Partial<Child> = {}): Child {
  const createdAt = o.createdAt ?? T.jan3;
  const assignee = "assignee" in o ? o.assignee : "alice";
  const child: Child = {
    key,
    title: o.title ?? `Child ${key}`,
    type: o.type ?? "Task",
    createdAt,
    resolvedAt: o.resolvedAt,
    assignee,
    assigneeHistory: o.assigneeHistory ?? [{ at: createdAt, to: assignee }],
    reopenedCount: "reopenedCount" in o ? o.reopenedCount : 0,
  };
  if (o.labels) child.labels = o.labels;
  if (o.components) child.components = o.components;
  return child;
}

export function makeEpic(id: string, o: Partial<EpicRecord> = {}): EpicRecord {
  const kickoffAt = o.kickoffAt ?? T.jan1;
  const resolvedAt = "resolvedAt" in o ? o.resolvedAt : T.mar15;
  const children =
    o.children ??
    [makeChild(`${id}-1`, { createdAt: T.jan3, resolvedAt: T.mar10, assignee: "alice" })];
  const owner = "owner" in o ? o.owner : "alice";
  const reporter = "reporter" in o ? o.reporter : "bob";
  const people = o.people ?? [owner, reporter].filter((p): p is string => Boolean(p));
  return {
    id,
    source: o.source ?? "public-dataset",
    sourceUrl: o.sourceUrl ?? `https://issues.example.test/browse/${id}`,
    projectKey: o.projectKey ?? "DEMO",
    title: o.title ?? `Epic ${id}`,
    description: o.description,
    components: o.components ?? ["comp-a"],
    labels: o.labels ?? ["release"],
    linkedPageIds: o.linkedPageIds ?? [],
    owner,
    reporter,
    people,
    kickoffAt,
    baselineDue: "baselineDue" in o ? o.baselineDue : T.mar1,
    baselineSource: o.baselineSource ?? "due-date",
    baselineAt: o.baselineAt,
    resolvedAt,
    status: o.status ?? (resolvedAt ? "closed" : "open"),
    children,
    events: o.events ?? [],
    links: o.links ?? [],
  };
}

export function makeLink(key: string, o: Partial<Link> = {}): Link {
  return {
    key,
    type: o.type ?? "is blocked by",
    targetType: o.targetType ?? "Task",
    targetComponent: o.targetComponent,
    targetSummary: o.targetSummary,
    createdAt: o.createdAt ?? T.jan10,
    resolvedAt: "resolvedAt" in o ? o.resolvedAt : null,
    url: o.url ?? `https://issues.example.test/browse/${key}`,
  };
}

/**
 * A populated, comparable closed history: 6 epics in the "search" component with a
 * 100% dependency-failure rate (each slipped 30 days with a late cross-component blocker).
 */
export function precedentHistory(): EpicRecord[] {
  const out: EpicRecord[] = [];
  for (let i = 1; i <= 6; i++) {
    out.push(
      makeEpic(`HIST-${i}`, {
        title: `Search migration ${i}`,
        kickoffAt: "2023-10-01T00:00:00.000Z",
        baselineDue: "2023-11-15T00:00:00.000Z",
        resolvedAt: "2023-12-15T00:00:00.000Z",
        components: ["search"],
        labels: ["rollback"],
        owner: "alice",
        reporter: "bob",
        children: [
          makeChild(`HIST-${i}-1`, {
            createdAt: "2023-10-02T00:00:00.000Z",
            resolvedAt: "2023-12-10T00:00:00.000Z",
            assignee: "alice",
          }),
        ],
        links: [
          makeLink(`EXT-${i}`, {
            type: "is blocked by",
            targetComponent: "platform",
            createdAt: "2023-10-10T00:00:00.000Z",
            resolvedAt: "2023-12-01T00:00:00.000Z",
          }),
        ],
      }),
    );
  }
  return out;
}

export function targetEpic(overrides: Partial<EpicRecord> = {}): EpicRecord {
  const kickoffAt = "2024-05-01T00:00:00.000Z";
  return makeEpic("EP-1", {
    title: "Search ranking rewrite",
    source: "jira-live",
    sourceUrl: "https://site.example.test/browse/EP-1",
    projectKey: "EP",
    components: ["search"],
    labels: ["rollback"],
    owner: "alice",
    reporter: "bob",
    kickoffAt,
    baselineDue: "2024-06-15T00:00:00.000Z",
    resolvedAt: undefined,
    status: "open",
    children: [
      makeChild("EP-1", { createdAt: "2024-04-20T00:00:00.000Z", assignee: "alice" }),
      makeChild("EP-2", { createdAt: "2024-04-21T00:00:00.000Z", assignee: "alice" }),
    ],
    links: [],
    ...overrides,
  });
}

export function emptyStats(): Record<Dimension, { hits: number; misses: number; unknowns: number; rate: number | null; nEvaluable: number }> {
  return {
    dependencies: { hits: 0, misses: 0, unknowns: 0, rate: null, nEvaluable: 0 },
    scope: { hits: 0, misses: 0, unknowns: 0, rate: null, nEvaluable: 0 },
    ownership: { hits: 0, misses: 0, unknowns: 0, rate: null, nEvaluable: 0 },
    rollback: { hits: 0, misses: 0, unknowns: 0, rate: null, nEvaluable: 0 },
    testing: { hits: 0, misses: 0, unknowns: 0, rate: null, nEvaluable: 0 },
  };
}
