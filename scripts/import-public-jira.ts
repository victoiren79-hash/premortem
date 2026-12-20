/**
 * Imports real historical epics from the public Apache Software Foundation Jira
 * (https://issues.apache.org/jira) into Premortem's canonical EpicRecord schema.
 *
 * - Only resolved epics are imported.
 * - baselineDue is reconstructed from the epic's changelog as of the moment the delivery
 *   target (due date or first fixVersion with a release date) first became known, and only
 *   if that moment is before the epic resolved. Otherwise the baseline is left unknown.
 * - Children come from JQL `"Epic Link" IN (...)` with changelogs for reopened/assignee history.
 * - Links are de-duplicated across the epic and its children; linked issue dates/components are
 *   fetched so dependency and post-release bug signals are real.
 *
 * Raw API responses are cached under .cache/apache/ so re-runs are fast and polite.
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import {
  collectPeople,
  type AssigneeChange,
  type Child,
  type EpicEvent,
  type EpicRecord,
  type Link,
  type LinkType,
} from "../packages/core/src/index.js";

const BASE = "https://issues.apache.org/jira/rest/api/2";
const BROWSE = "https://issues.apache.org/jira/browse";
const CACHE_DIR = path.resolve(".cache/apache");
const DATA_DIR = path.resolve("data");

const PROJECTS_12 = [
  "MESOS",
  "IGNITE",
  "AMBARI",
  "SYSTEMDS",
  "IMPALA",
  "NIFI",
  "HDDS",
  "AIRAVATA",
  "AURORA",
  "HUDI",
  "OAK",
  "SPARK",
];

const LIMIT = Number(process.env.PREMORTEM_IMPORT_LIMIT || 0);
const RATE_MS = 1200;

// ---------------------------------------------------------------------------
// utilities
// ---------------------------------------------------------------------------

function ensureDir(dir: string) {
  fs.mkdirSync(dir, { recursive: true });
}

function readJson<T>(file: string): T {
  return JSON.parse(fs.readFileSync(file, "utf8")) as T;
}

function writeJson(file: string, data: unknown) {
  ensureDir(path.dirname(file));
  fs.writeFileSync(file, JSON.stringify(data));
}

function iso(value: string | undefined | null): string | undefined {
  if (!value) return undefined;
  const t = Date.parse(value);
  return Number.isFinite(t) ? new Date(t).toISOString() : undefined;
}

function parseNames(value: unknown): string[] {
  if (!value) return [];
  return String(value)
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean);
}

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

function hash(text: string): string {
  return crypto.createHash("sha1").update(text).digest("hex").slice(0, 10);
}

let lastRequestAt = 0;

async function jiraGet(url: URL): Promise<any> {
  const wait = Math.max(0, RATE_MS - (Date.now() - lastRequestAt));
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  let lastError: unknown;
  for (let attempt = 0; attempt < 8; attempt++) {
    lastRequestAt = Date.now();
    try {
      const res = await fetch(url, {
        headers: { Accept: "application/json", "User-Agent": "PremortemResearch/1.0 (hackathon import)" },
      });
      const text = await res.text();
      if (res.status !== 200 || text.trimStart().startsWith("<")) {
        lastError = new Error(`HTTP ${res.status} ${text.slice(0, 120)}`);
        await new Promise((r) => setTimeout(r, 3500 * (attempt + 1)));
        continue;
      }
      return JSON.parse(text);
    } catch (err) {
      lastError = err;
      await new Promise((r) => setTimeout(r, 3500 * (attempt + 1)));
    }
  }
  throw new Error(`Apache Jira request failed: ${url.toString()} (${String(lastError)})`);
}

function searchUrl(jql: string, startAt: number, maxResults: number, fields: string, expand?: string): URL {
  const u = new URL(`${BASE}/search`);
  u.searchParams.set("jql", jql);
  u.searchParams.set("startAt", String(startAt));
  u.searchParams.set("maxResults", String(maxResults));
  u.searchParams.set("fields", fields);
  if (expand) u.searchParams.set("expand", expand);
  return u;
}

// ---------------------------------------------------------------------------
// status categories
// ---------------------------------------------------------------------------

type StatusMap = Record<string, string>;

const FALLBACK_DONE = new Set(["resolved", "closed", "done", "complete", "completed", "fixed"]);
const FALLBACK_NEW = new Set(["open", "reopened", "to do", "new", "backlog", "unresolved"]);

function statusCategory(map: StatusMap, name: string): string {
  const k = String(name || "").trim().toLowerCase();
  if (map[k]) return map[k];
  if (FALLBACK_DONE.has(k)) return "done";
  if (FALLBACK_NEW.has(k)) return "new";
  return "indeterminate";
}

async function loadStatusMap(project: string): Promise<StatusMap> {
  const file = path.join(CACHE_DIR, `statuses-${project}.json`);
  if (!fs.existsSync(file)) {
    const data = await jiraGet(new URL(`${BASE}/project/${project}/statuses`));
    writeJson(file, data);
  }
  const raw = readJson<any[]>(file);
  const map: StatusMap = {};
  for (const issueType of raw) {
    for (const status of issueType.statuses ?? []) {
      const key = String(status.name || "").trim().toLowerCase();
      const cat = status.statusCategory?.key || status.statusCategory?.name || "";
      if (key && cat) map[key] = cat.toLowerCase();
    }
  }
  return map;
}

// ---------------------------------------------------------------------------
// versions and baselines
// ---------------------------------------------------------------------------

type VersionInfo = { name: string; releaseDate?: string };

function versionMap(versions: VersionInfo[]): Record<string, string> {
  const map: Record<string, string> = {};
  for (const v of versions) {
    if (v.name && v.releaseDate) map[v.name] = v.releaseDate;
  }
  return map;
}

function dateEndOfDayUtc(value: string): string | undefined {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return `${value}T23:59:59.000Z`;
  return iso(value);
}

function isFixVersionItem(item: any): boolean {
  const fieldId = String(item.fieldId || "");
  const field = String(item.field || "");
  return fieldId === "fixVersions" || /fix version/i.test(field);
}

function isAssigneeItem(item: any): boolean {
  const fieldId = String(item.fieldId || "");
  const field = String(item.field || "");
  return fieldId === "assignee" || field.toLowerCase() === "assignee";
}

function isDueItem(item: any): boolean {
  const fieldId = String(item.fieldId || "");
  const field = String(item.field || "");
  return fieldId === "duedate" || /due date/i.test(field);
}

type BaselineInfo = {
  baselineDue?: string;
  baselineSource: "due-date" | "fix-version" | "none";
  baselineAt?: string;
};

function computeBaseline(issue: any, versions: Record<string, string>): BaselineInfo {
  const created = iso(issue.fields?.created);
  const resolved = iso(issue.fields?.resolutiondate);
  if (!created || !resolved) return { baselineSource: "none" };
  const createdT = Date.parse(created);
  const resolvedT = Date.parse(resolved);
  const histories: Array<{ t: number; items: any[] }> = [...(issue.changelog?.histories ?? [])]
    .map((h: any) => ({ t: Date.parse(h.created), items: h.items ?? [] }))
    .filter((h) => Number.isFinite(h.t))
    .sort((a, b) => a.t - b.t);

  // ---- due date candidate (priority 1)
  let dueCandidate: { due: string; at: number } | null = null;
  {
    let state: string | null = issue.fields?.duedate ?? null;
    for (let i = histories.length - 1; i >= 0; i--) {
      for (const it of histories[i].items) if (isDueItem(it)) state = it.from || null;
    }
    let current = state;
    if (current) {
      dueCandidate = { due: current, at: createdT };
    } else {
      for (const h of histories) {
        for (const it of h.items) {
          if (isDueItem(it)) {
            current = it.to || null;
            if (current && !dueCandidate) dueCandidate = { due: current, at: h.t };
          }
        }
      }
    }
  }
  if (dueCandidate && dueCandidate.at < resolvedT) {
    const due = dateEndOfDayUtc(dueCandidate.due);
    if (due) {
      return {
        baselineDue: due,
        baselineSource: "due-date",
        baselineAt: new Date(dueCandidate.at).toISOString(),
      };
    }
  }

  // ---- fix-version candidate (priority 2)
  const currentNames: string[] = (issue.fields?.fixVersions ?? []).map((v: any) => v.name).filter(Boolean);
  let state: string[] = [...currentNames];
  for (let i = histories.length - 1; i >= 0; i--) {
    for (const it of histories[i].items) {
      if (isFixVersionItem(it)) state = parseNames(it.fromString ?? it.from);
    }
  }
  const releaseOf = (names: string[]): string | null => {
    const dates = names
      .map((n) => versions[n])
      .filter((d): d is string => Boolean(d))
      .map((d) => dateEndOfDayUtc(d))
      .filter((d): d is string => Boolean(d))
      .sort();
    return dates[0] ?? null;
  };

  let fixCandidate: { due: string; at: number } | null = null;
  const initialRelease = releaseOf(state);
  if (initialRelease) fixCandidate = { due: initialRelease, at: createdT };
  let cur = [...state];
  for (const h of histories) {
    for (const it of h.items) {
      if (isFixVersionItem(it)) cur = parseNames(it.toString ?? it.to);
    }
    if (!fixCandidate) {
      const rel = releaseOf(cur);
      if (rel) fixCandidate = { due: rel, at: h.t };
    }
  }
  if (fixCandidate && fixCandidate.at < resolvedT) {
    return {
      baselineDue: fixCandidate.due,
      baselineSource: "fix-version",
      baselineAt: new Date(fixCandidate.at).toISOString(),
    };
  }

  return { baselineSource: "none" };
}

function ownerAtKickoff(issue: any): string | null {
  const histories: Array<{ t: number; items: any[] }> = [...(issue.changelog?.histories ?? [])]
    .map((h: any) => ({ t: Date.parse(h.created), items: h.items ?? [] }))
    .filter((h) => Number.isFinite(h.t))
    .sort((a, b) => a.t - b.t);
  let state: string | null = issue.fields?.assignee?.name ?? null;
  for (let i = histories.length - 1; i >= 0; i--) {
    for (const it of histories[i].items) if (isAssigneeItem(it)) state = it.from || null;
  }
  return state;
}

// ---------------------------------------------------------------------------
// children
// ---------------------------------------------------------------------------

function convertChild(issue: any, statusMap: StatusMap): Child {
  const created = iso(issue.fields?.created) ?? new Date(0).toISOString();
  const resolved = iso(issue.fields?.resolutiondate);
  const histories: Array<{ t: number; items: any[] }> = Array.isArray(issue.changelog?.histories)
    ? issue.changelog.histories
        .map((h: any) => ({ t: Date.parse(h.created), items: h.items ?? [] }))
        .filter((h: { t: number }) => Number.isFinite(h.t))
        .sort((a: { t: number }, b: { t: number }) => a.t - b.t)
    : [];
  const hasChangelog = Array.isArray(issue.changelog?.histories);

  let reopenedCount: number | undefined;
  const assigneeHistory: AssigneeChange[] = [];

  if (hasChangelog) {
    reopenedCount = 0;
    let initial: string | null = issue.fields?.assignee?.name ?? null;
    for (let i = histories.length - 1; i >= 0; i--) {
      for (const it of histories[i].items) if (isAssigneeItem(it)) initial = it.from || null;
    }
    assigneeHistory.push({ at: created, to: initial });
    for (const h of histories) {
      for (const it of h.items) {
        if (isAssigneeItem(it)) {
          const next = it.to || null;
          const last = assigneeHistory[assigneeHistory.length - 1].to ?? null;
          if (next !== last) assigneeHistory.push({ at: new Date(h.t).toISOString(), to: next });
        }
        if (String(it.fieldId || "") === "status" || String(it.field || "").toLowerCase() === "status") {
          const fromCat = statusCategory(statusMap, it.fromString ?? "");
          const toCat = statusCategory(statusMap, it.toString ?? "");
          if (fromCat === "done" && toCat !== "done") reopenedCount = (reopenedCount ?? 0) + 1;
        }
      }
    }
  }

  return {
    key: issue.key,
    title: issue.fields?.summary,
    type: issue.fields?.issuetype?.name ?? "Task",
    createdAt: created,
    resolvedAt: resolved,
    assignee: issue.fields?.assignee?.name ?? null,
    assigneeHistory,
    reopenedCount,
    labels: issue.fields?.labels ?? [],
    components: (issue.fields?.components ?? []).map((c: any) => c.name).filter(Boolean),
  };
}

function normalizeLinkType(relation: string): LinkType {
  const r = String(relation || "").toLowerCase().trim();
  if (r.includes("blocked by") || r === "is blocked") return "is blocked by";
  if (r === "blocks" || r.endsWith(" blocks")) return "blocks";
  if (r.includes("caused by")) return "caused by";
  if (r.includes("relat")) return "relates";
  return "other";
}

function extractRawLinks(issues: any[], ownKeys: Set<string>): Array<{ key: string; type: LinkType; targetType?: string; summary?: string }> {
  const out: Array<{ key: string; type: LinkType; targetType?: string; summary?: string }> = [];
  const seen = new Set<string>();
  for (const issue of issues) {
    for (const link of issue.fields?.issuelinks ?? []) {
      let target: any;
      let relation = "";
      if (link.outwardIssue) {
        target = link.outwardIssue;
        relation = link.type?.outward ?? "";
      } else if (link.inwardIssue) {
        target = link.inwardIssue;
        relation = link.type?.inward ?? "";
      } else {
        continue;
      }
      const key = target?.key;
      if (!key || ownKeys.has(key)) continue;
      const type = normalizeLinkType(relation);
      const sig = `${key}|${type}`;
      if (seen.has(sig)) continue;
      seen.add(sig);
      out.push({
        key,
        type,
        targetType: target.fields?.issuetype?.name,
        summary: target.fields?.summary,
      });
    }
  }
  return out;
}

async function resolveTargets(keys: string[]): Promise<void> {
  const cacheFile = path.join(CACHE_DIR, "targets.json");
  const cache: Record<string, any> = fs.existsSync(cacheFile) ? readJson(cacheFile) : {};
  const missing = keys.filter((k) => !cache[k]);
  if (missing.length === 0) return;
  const batches = chunk(missing, 40);
  console.log(`Resolving ${missing.length} linked target issues in ${batches.length} batches...`);
  for (let bi = 0; bi < batches.length; bi++) {
    const batch = batches[bi];
    const jql = `key IN (${batch.join(",")})`;
    let startAt = 0;
    while (true) {
      const j = await jiraGet(
        searchUrl(jql, startAt, 100, "key,summary,issuetype,created,resolutiondate,components,status"),
      );
      for (const issue of j.issues ?? []) {
        cache[issue.key] = {
          key: issue.key,
          summary: issue.fields?.summary,
          type: issue.fields?.issuetype?.name,
          components: (issue.fields?.components ?? []).map((c: any) => c.name).filter(Boolean),
          created: iso(issue.fields?.created),
          resolvedAt: iso(issue.fields?.resolutiondate) ?? null,
          status: issue.fields?.status?.name,
        };
      }
      const fetched = j.issues?.length ?? 0;
      if (fetched < 100 || startAt + fetched >= (j.total ?? 0)) break;
      startAt += fetched;
    }
    for (const k of batch) if (!cache[k]) cache[k] = null;
    writeJson(cacheFile, cache);
    console.log(`  targets batch ${bi + 1}/${batches.length} done`);
  }
}

async function fetchChildrenForEpics(project: string, epicKeys: string[]): Promise<Record<string, any[]>> {
  const out: Record<string, any[]> = {};
  const chunks = chunk(epicKeys, 10);
  for (let ci = 0; ci < chunks.length; ci++) {
    const keys = chunks[ci];
    const cacheFile = path.join(CACHE_DIR, `children-${project}-${hash(keys.join(","))}.json`);
    let issues: any[];
    if (fs.existsSync(cacheFile)) {
      issues = readJson<any[]>(cacheFile);
    } else {
      issues = [];
      let startAt = 0;
      const jql = `"Epic Link" IN (${keys.join(",")}) ORDER BY created ASC`;
      while (true) {
        const j = await jiraGet(
          searchUrl(
            jql,
            startAt,
            100,
            "key,summary,issuetype,created,resolutiondate,status,assignee,reporter,components,labels,customfield_12311120,issuelinks",
            "changelog",
          ),
        );
        const page = j.issues ?? [];
        issues.push(...page);
        if (page.length < 100 || startAt + page.length >= (j.total ?? 0)) break;
        startAt += page.length;
      }
      writeJson(cacheFile, issues);
    }
    for (const issue of issues) {
      const parent = issue.fields?.customfield_12311120;
      if (!parent) continue;
      (out[parent] ||= []).push(issue);
    }
    console.log(`  ${project} children chunk ${ci + 1}/${chunks.length}: ${issues.length} children`);
  }
  return out;
}

// ---------------------------------------------------------------------------
// main
// ---------------------------------------------------------------------------

type RawEpic = { issue: any; project: string; versions: Record<string, string> };

async function loadAllEpicCache(): Promise<{ epics: RawEpic[]; versionsByProject: Record<string, VersionInfo[]> }> {
  const versionsByProject: Record<string, VersionInfo[]> = {};
  const versionsRestFile = path.join(CACHE_DIR, "versions-rest.json");
  if (fs.existsSync(versionsRestFile)) {
    const rest = readJson<Record<string, VersionInfo[]>>(versionsRestFile);
    Object.assign(versionsByProject, rest);
  }
  const files = fs.readdirSync(CACHE_DIR).filter((f) => /^epics-.*\.json$/.test(f));
  const seen = new Set<string>();
  const epics: RawEpic[] = [];
  for (const f of files) {
    const data = readJson<any>(path.join(CACHE_DIR, f));
    if (Array.isArray(data.versions) && data.project && data.project !== "REST") {
      versionsByProject[data.project] = data.versions.map((v: any) => ({ name: v.name, releaseDate: v.releaseDate }));
    }
    for (const issue of data.epics ?? []) {
      if (seen.has(issue.key)) continue;
      seen.add(issue.key);
      const project = data.project === "REST" ? issue.fields?.project?.key : data.project;
      if (!project) continue;
      epics.push({ issue, project, versions: {} });
    }
  }
  // Ensure versions exist for every project (fetch missing).
  const missingProjects = Array.from(new Set(epics.map((e) => e.project))).filter((p) => !versionsByProject[p]);
  for (const p of missingProjects) {
    console.log(`Fetching versions for ${p}...`);
    const v = await jiraGet(new URL(`${BASE}/project/${p}/versions`));
    versionsByProject[p] = (v as any[]).map((x) => ({ name: x.name, releaseDate: x.releaseDate || undefined }));
    writeJson(path.join(CACHE_DIR, `versions-${p}.json`), versionsByProject[p]);
  }
  return { epics, versionsByProject };
}

async function main() {
  ensureDir(CACHE_DIR);
  ensureDir(DATA_DIR);
  console.log("Loading cached Apache Jira epics...");
  const { epics: rawEpics, versionsByProject } = await loadAllEpicCache();
  console.log(`Loaded ${rawEpics.length} resolved epics across ${new Set(rawEpics.map((e) => e.project)).size} projects`);

  type Selected = RawEpic & { baseline: BaselineInfo; owner: string | null };
  const selected: Selected[] = [];
  const feasibilityByProject: Record<string, any> = {};
  for (const raw of rawEpics) {
    const project = raw.project;
    const versions = versionMap(versionsByProject[project] ?? []);
    const baseline = computeBaseline(raw.issue, versions);
    const hasBaseline = baseline.baselineSource !== "none" && Boolean(baseline.baselineDue && baseline.baselineAt);
    const p = (feasibilityByProject[project] ||= {
      resolvedEpics: 0,
      withBaselineWhileOpen: 0,
      withDueDate: 0,
      withFixVersionBaseline: 0,
    });
    p.resolvedEpics++;
    if (hasBaseline) {
      p.withBaselineWhileOpen++;
      if (baseline.baselineSource === "due-date") p.withDueDate++;
      else p.withFixVersionBaseline++;
      selected.push({ ...raw, baseline, owner: ownerAtKickoff(raw.issue) });
    }
  }
  selected.sort((a, b) => {
    const d = Date.parse(a.issue.fields.created) - Date.parse(b.issue.fields.created);
    return d !== 0 ? d : a.issue.key.localeCompare(b.issue.key);
  });
  console.log(
    `Selected ${selected.length} epics with a baseline known while open across ${new Set(selected.map((e) => e.project)).size} projects`,
  );

  // Group selected epics by project and fetch children.
  const byProject = new Map<string, Selected[]>();
  for (const s of selected) {
    if (!byProject.has(s.project)) byProject.set(s.project, []);
    byProject.get(s.project)!.push(s);
  }

  type Built = { record: EpicRecord; rawLinks: ReturnType<typeof extractRawLinks>; linkedProject: string };
  const built: Built[] = [];
  let skippedNoChildren = 0;
  let fetched = 0;
  for (const [project, list] of byProject) {
    const statusMap = await loadStatusMap(project);
    const keys = list.map((e) => e.issue.key);
    const childrenByEpic = await fetchChildrenForEpics(project, keys);
    for (const s of list) {
      if (LIMIT > 0 && fetched >= LIMIT) break;
      const issue = s.issue;
      const resolvedAt = iso(issue.fields.resolutiondate);
      const kickoffAt = iso(issue.fields.created);
      if (!resolvedAt || !kickoffAt) continue;
      const childIssues = childrenByEpic[issue.key] ?? [];
      if (childIssues.length === 0) {
        skippedNoChildren++;
        continue;
      }
      const children = childIssues.map((ci) => convertChild(ci, statusMap));
      const ownKeys = new Set<string>([issue.key, ...children.map((c) => c.key)]);
      const rawLinks = extractRawLinks([issue, ...childIssues], ownKeys);

      // Events: fixVersion changes
      const events: EpicEvent[] = [];
      const histories = [...(issue.changelog?.histories ?? [])]
        .map((h: any) => ({ t: Date.parse(h.created), items: h.items ?? [] }))
        .filter((h: any) => Number.isFinite(h.t))
        .sort((a: any, b: any) => a.t - b.t);
      for (const h of histories) {
        for (const it of h.items) {
          if (isFixVersionItem(it)) {
            events.push({
              at: new Date(h.t).toISOString(),
              kind: "fixVersion",
              from: it.fromString ?? "",
              to: it.toString ?? "",
            });
          }
        }
      }

      const owner = s.owner;
      const reporter = issue.fields.reporter?.name ?? null;
      const record: EpicRecord = {
        id: issue.key,
        source: "public-dataset",
        sourceUrl: `${BROWSE}/${issue.key}`,
        externalId: issue.id ? String(issue.id) : undefined,
        projectKey: project,
        title: issue.fields.summary ?? issue.key,
        description: (issue.fields.description ?? "").slice(0, 1500) || undefined,
        components: (issue.fields.components ?? []).map((c: any) => c.name).filter(Boolean),
        labels: issue.fields.labels ?? [],
        linkedPageIds: [],
        owner,
        reporter,
        people: [],
        kickoffAt,
        baselineDue: s.baseline.baselineDue,
        baselineSource: s.baseline.baselineSource,
        baselineAt: s.baseline.baselineAt,
        resolvedAt,
        status: "closed",
        children,
        events: events.slice(0, 40),
        links: [],
      };
      record.people = collectPeople(record);
      built.push({ record, rawLinks, linkedProject: project });
      fetched++;
    }
    if (LIMIT > 0 && fetched >= LIMIT) break;
  }
  console.log(`Built ${built.length} records with children; skipped ${skippedNoChildren} epics with no children`);

  // Resolve all linked target issue details.
  const allTargetKeys = Array.from(new Set(built.flatMap((b) => b.rawLinks.map((l) => l.key))));
  await resolveTargets(allTargetKeys);
  const targetsFile = path.join(CACHE_DIR, "targets.json");
  const targets: Record<string, any> = fs.existsSync(targetsFile) ? readJson(targetsFile) : {};

  for (const b of built) {
    const links: Link[] = [];
    for (const raw of b.rawLinks) {
      const t = targets[raw.key];
      if (!t || !t.created) continue;
      links.push({
        key: raw.key,
        type: raw.type,
        targetType: raw.targetType ?? t.type ?? "Issue",
        targetComponent: t.components?.[0],
        targetSummary: raw.summary ?? t.summary,
        createdAt: t.created,
        resolvedAt: t.resolvedAt ?? null,
        url: `${BROWSE}/${raw.key}`,
      });
    }
    links.sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
    b.record.links = links.slice(0, 120);
  }

  const records = built.map((b) => b.record).sort((a, b) => {
    const d = Date.parse(a.kickoffAt) - Date.parse(b.kickoffAt);
    return d !== 0 ? d : a.id.localeCompare(b.id);
  });

  // ---- stats
  const projects = Array.from(new Set(records.map((r) => r.projectKey ?? "")));
  const componentCount = new Set(records.flatMap((r) => r.components.map((c) => `${r.projectKey}:${c}`))).size;
  const childrenTotal = records.reduce((s, r) => s + r.children.length, 0);
  const linksTotal = records.reduce((s, r) => s + r.links.length, 0);
  const dependencyLinks = records.reduce(
    (s, r) => s + r.links.filter((l) => l.type === "blocks" || l.type === "is blocked by").length,
    0,
  );
  const bugLinks = records.reduce(
    (s, r) => s + r.links.filter((l) => /bug|incident|defect|regression/i.test(l.targetType)).length,
    0,
  );
  const reopenedChildren = records.reduce(
    (s, r) => s + r.children.filter((c) => (c.reopenedCount ?? 0) > 0).length,
    0,
  );
  const dueBaselines = records.filter((r) => r.baselineSource === "due-date").length;
  const fixBaselines = records.filter((r) => r.baselineSource === "fix-version").length;

  const feasibility = {
    generatedAt: new Date().toISOString(),
    source: "Apache Software Foundation public Jira REST API v2 (issues.apache.org/jira)",
    resolvedEpicsExamined: rawEpics.length,
    projectsWithResolvedEpics: new Set(rawEpics.map((e) => e.project)).size,
    resolvedEpicsWithBaselineKnownWhileOpen: selected.length,
    epicsImportedWithChildren: records.length,
    epicsSkippedWithoutChildren: skippedNoChildren,
    projectsInCorpus: projects.length,
    components: componentCount,
    children: childrenTotal,
    links: linksTotal,
    dependencyLinks,
    bugLinks,
    childrenEverReopened: reopenedChildren,
    baselineSources: { dueDate: dueBaselines, fixVersion: fixBaselines },
    baselineMethod:
      "baselineDue is the due date or first fixVersion release date that was known while the epic was open (reconstructed from changelogs). Epics without such a baseline are excluded from the corpus so that slip is never guessed.",
    byProject: feasibilityByProject,
  };
  writeJson(path.join(DATA_DIR, "feasibility.json"), feasibility);

  const provenance = {
    dataset: "Apache Software Foundation public Jira",
    sourceKind: "public-dataset",
    sourceUrl: "https://issues.apache.org/jira",
    api: `${BASE} (Jira Server REST API v2, anonymous public access)`,
    fetchedAt: new Date().toISOString(),
    citation:
      "Collected directly from the public Apache Jira instance. This is an alternative to The Public Jira Dataset dump (Montgomery, Lüders, Maalej, MSR 2022) permitted by the build plan (§3.1).",
    licenseNote:
      "Issue data is publicly accessible from Apache Jira. Apache, Apache project names and the Apache feather logo are trademarks of The Apache Software Foundation. Every imported record links to its public issue key.",
    projects: Object.fromEntries(
      projects.map((p) => [p, records.filter((r) => r.projectKey === p).length]),
    ),
    counts: {
      records: records.length,
      children: childrenTotal,
      links: linksTotal,
      baselineDueDate: dueBaselines,
      baselineFixVersion: fixBaselines,
    },
    method: {
      selection:
        "All resolved Apache epics examined; included those whose delivery baseline (due date or first fixVersion release date) first became known before resolution and that have at least one child issue.",
      baseline: feasibility.baselineMethod,
      children:
        'Children queried with JQL "Epic Link" IN (...) with expand=changelog. Reopened counts come from status transitions out of a Done status category. Assignee history comes from changelog transitions plus the initial state reconstructed backwards from the current assignee.',
      links:
        "Links are collected from the epic and its children, de-duplicated, and resolved to the target issue's created date, resolution date and first component. Link created time uses the target issue's created date because Jira Server does not timestamp issue links.",
      limitations: [
        "components and labels are taken from the current issue, not reconstructed at kickoff.",
        "engage remote links (Confluence pages) were not fetched; linkedPageIds is empty for public records.",
        "targetComponent uses the first component of the linked issue when it has several.",
      ],
    },
  };
  writeJson(path.join(DATA_DIR, "provenance.json"), provenance);
  writeJson(path.join(DATA_DIR, "public-jira-epics.json"), records);

  console.log("Wrote data/public-jira-epics.json", (fs.statSync(path.join(DATA_DIR, "public-jira-epics.json")).size / 1024).toFixed(1), "KB");
  console.log(JSON.stringify({ ...feasibility, byProject: undefined }, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
