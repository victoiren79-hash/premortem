import crypto from "node:crypto";

export const KEYS = {
  meta: "premorten:meta:v1",
  historyManifest: "premorten:hist:manifest:v1",
  historyChunkPrefix: "premorten:hist:chunk:",
  sessionPrefix: "premorten:session:",
  predictionPrefix: "premorten:preds:",
  predictionIndex: "premorten:preds:index:v1",
  backtest: "premorten:backtest:v1",
};

const CHUNK_BYTES = 140_000;
const BATCH_SIZE = 25;

function chunkArray(items, size) {
  const out = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

function shortHash(text) {
  return crypto.createHash("sha1").update(text).digest("hex").slice(0, 12);
}

/** Safe key segment for epic keys / project keys. */
export function keySegment(value) {
  return String(value ?? "")
    .trim()
    .replace(/[^A-Za-z0-9._-]/g, "_")
    .slice(0, 80);
}

export function sessionKey(epicKey) {
  return `${KEYS.sessionPrefix}${keySegment(epicKey)}`;
}

export function predictionGroupKey(origin, epicKey) {
  return `${KEYS.predictionPrefix}${origin}:${keySegment(epicKey)}`;
}

/** Wraps the Forge KVS instance with batch helpers and fallbacks. */
export function createKvsStore(kvs) {
  return {
    async get(key) {
      const value = await kvs.get(key);
      return value === null ? undefined : value;
    },
    async set(key, value) {
      await kvs.set(key, value);
    },
    async delete(key) {
      try {
        await kvs.delete(key);
      } catch (err) {
        console.warn("[premortem] kvs.delete failed", key, err?.message);
      }
    },
    async batchGet(keys) {
      const unique = Array.from(new Set(keys));
      const out = [];
      for (const group of chunkArray(unique, BATCH_SIZE)) {
        try {
          const res = await kvs.batchGet(group.map((key) => ({ key })));
          for (const item of res?.successfulKeys ?? []) {
            if (item.value !== undefined) out.push({ key: item.key, value: item.value });
          }
        } catch (err) {
          console.warn("[premortem] kvs.batchGet fallback", err?.message);
          for (const key of group) {
            const value = await kvs.get(key);
            if (value !== undefined) out.push({ key, value });
          }
        }
      }
      return out;
    },
    async batchSet(items) {
      for (const group of chunkArray(items, BATCH_SIZE)) {
        try {
          const res = await kvs.batchSet(group.map(({ key, value }) => ({ key, value })));
          if (res?.failedKeys?.length) throw new Error(`batchSet failed for ${res.failedKeys.length} keys`);
        } catch (err) {
          console.warn("[premortem] kvs.batchSet fallback", err?.message);
          for (const item of group) await kvs.set(item.key, item.value);
        }
      }
    },
  };
}

// ---------------------------------------------------------------------------
// meta
// ---------------------------------------------------------------------------

export async function getMeta(store) {
  const meta = await store.get(KEYS.meta);
  return {
    schemaVersion: 1,
    createdAt: null,
    lastPublicImportAt: null,
    publicImportFingerprint: null,
    lastBackfillAt: null,
    backfillProjects: [],
    lastCalibrationAt: null,
    calibrationStatus: null,
    llmEnabled: false,
    ...(meta ?? {}),
  };
}

export async function saveMeta(store, meta) {
  await store.set(KEYS.meta, { ...meta, schemaVersion: 1, updatedAt: new Date().toISOString() });
}

// ---------------------------------------------------------------------------
// history
// ---------------------------------------------------------------------------

function emptyManifest() {
  return { chunks: [], total: 0, bySource: {}, updatedAt: null };
}

export async function getHistoryManifest(store) {
  const manifest = await store.get(KEYS.historyManifest);
  return manifest && Array.isArray(manifest.chunks) ? manifest : emptyManifest();
}

export function chunkRecords(records) {
  const chunks = [];
  let current = [];
  let currentBytes = 0;
  for (const record of records) {
    const size = JSON.stringify(record).length;
    if (current.length > 0 && currentBytes + size > CHUNK_BYTES) {
      chunks.push(current);
      current = [];
      currentBytes = 0;
    }
    current.push(record);
    currentBytes += size;
  }
  if (current.length) chunks.push(current);
  return chunks;
}

async function readSourceRecords(store, manifest, source) {
  const chunks = manifest.chunks.filter((c) => c.source === source);
  if (chunks.length === 0) return [];
  const results = await store.batchGet(chunks.map((c) => c.key));
  const byKey = new Map(results.map((r) => [r.key, r.value]));
  const records = [];
  for (const chunk of chunks) {
    const value = byKey.get(chunk.key);
    if (value && Array.isArray(value.records)) records.push(...value.records);
  }
  return records;
}

export async function loadHistorySource(store, source) {
  const manifest = await getHistoryManifest(store);
  return await readSourceRecords(store, manifest, source);
}

/** Replace all stored records for a source (used for the bundled public dataset). */
export async function replaceHistorySource(store, source, records) {
  const manifest = await getHistoryManifest(store);
  const oldChunks = manifest.chunks.filter((c) => c.source === source);
  const remaining = manifest.chunks.filter((c) => c.source !== source);
  for (const chunk of oldChunks) await store.delete(chunk.key);

  const chunks = chunkRecords(records);
  const items = [];
  const entries = [];
  chunks.forEach((recs, index) => {
    const json = JSON.stringify(recs);
    const key = `${KEYS.historyChunkPrefix}${source}:${index}:${shortHash(json)}`;
    items.push({ key, value: { source, records: recs } });
    entries.push({ key, source, count: recs.length, bytes: json.length });
  });
  await store.batchSet(items);

  const nextChunks = [...remaining, ...entries];
  const bySource = {};
  for (const chunk of nextChunks) bySource[chunk.source] = (bySource[chunk.source] ?? 0) + chunk.count;
  const nextManifest = {
    chunks: nextChunks,
    total: nextChunks.reduce((sum, c) => sum + c.count, 0),
    bySource,
    updatedAt: new Date().toISOString(),
  };
  await store.set(KEYS.historyManifest, nextManifest);
  return nextManifest;
}

/** Merge records into a source by epic id (used for backfilled site history). */
export async function mergeHistorySource(store, source, newRecords) {
  const manifest = await getHistoryManifest(store);
  const existing = await readSourceRecords(store, manifest, source);
  const map = new Map(existing.map((r) => [r.id, r]));
  for (const r of newRecords) map.set(r.id, r);
  const merged = Array.from(map.values()).sort((a, b) => {
    const d = Date.parse(a.kickoffAt) - Date.parse(b.kickoffAt);
    return d !== 0 ? d : String(a.id).localeCompare(String(b.id));
  });
  return replaceHistorySource(store, source, merged);
}

export async function loadHistory(store) {
  const manifest = await getHistoryManifest(store);
  if (manifest.chunks.length === 0) return [];
  const results = [];
  for (const group of chunkArray(manifest.chunks.map((c) => c.key), BATCH_SIZE)) {
    results.push(...(await store.batchGet(group)));
  }
  const byKey = new Map(results.map((r) => [r.key, r.value]));
  const records = [];
  for (const chunk of manifest.chunks) {
    const value = byKey.get(chunk.key);
    if (value && Array.isArray(value.records)) records.push(...value.records);
  }
  return records;
}

export function historySummary(manifest) {
  return {
    total: manifest.total,
    bySource: manifest.bySource ?? {},
    chunks: manifest.chunks.length,
    updatedAt: manifest.updatedAt,
  };
}

// ---------------------------------------------------------------------------
// sessions
// ---------------------------------------------------------------------------

export async function getSession(store, epicKey) {
  const session = await store.get(sessionKey(epicKey));
  return session ?? null;
}

export async function saveSession(store, session) {
  const next = { ...session, updatedAt: new Date().toISOString() };
  await store.set(sessionKey(session.epicKey), next);
  return next;
}

// ---------------------------------------------------------------------------
// predictions and backtest summary
// ---------------------------------------------------------------------------

export async function getBacktestSummary(store) {
  const summary = await store.get(KEYS.backtest);
  return summary ?? null;
}

export async function saveBacktestSummary(store, summary) {
  await store.set(KEYS.backtest, summary);
}

export async function getPredictionIndex(store) {
  const index = await store.get(KEYS.predictionIndex);
  return index && Array.isArray(index.entries) ? index : { entries: [], updatedAt: null };
}

export async function addPredictionIndexEntries(store, entries) {
  const index = await getPredictionIndex(store);
  const map = new Map(index.entries.map((e) => [e.key, e]));
  for (const entry of entries) map.set(entry.key, entry);
  const next = { entries: Array.from(map.values()), updatedAt: new Date().toISOString() };
  await store.set(KEYS.predictionIndex, next);
  return next;
}

export async function savePredictionGroup(store, group, options = {}) {
  const key = predictionGroupKey(group.origin, group.epicKey);
  await store.set(key, { ...group, key, updatedAt: new Date().toISOString() });
  if (options.updateIndex !== false) {
    await addPredictionIndexEntries(store, [
      {
        key,
        epicKey: group.epicKey,
        origin: group.origin,
        source: group.source,
        projectKey: group.projectKey,
      },
    ]);
  }
  return key;
}

export async function getPredictionGroup(store, origin, epicKey) {
  return (await store.get(predictionGroupKey(origin, epicKey))) ?? null;
}

export async function loadPredictionGroups(store) {
  const index = await getPredictionIndex(store);
  if (index.entries.length === 0) return [];
  const groups = [];
  const results = [];
  for (const group of chunkArray(index.entries.map((e) => e.key), BATCH_SIZE)) {
    results.push(...(await store.batchGet(group)));
  }
  for (const item of results) {
    if (item.value && Array.isArray(item.value.predictions)) groups.push(item.value);
  }
  return groups;
}

export async function replaceOriginPredictions(store, origin, groups) {
  const index = await getPredictionIndex(store);
  const kept = index.entries.filter((e) => e.origin !== origin);
  const newEntries = [];
  const items = [];
  for (const group of groups) {
    const key = predictionGroupKey(group.origin, group.epicKey);
    items.push({ key, value: { ...group, key, updatedAt: new Date().toISOString() } });
    newEntries.push({
      key,
      epicKey: group.epicKey,
      origin: group.origin,
      source: group.source,
      projectKey: group.projectKey,
    });
  }
  await store.batchSet(items);
  const next = {
    entries: [...kept, ...newEntries],
    updatedAt: new Date().toISOString(),
  };
  await store.set(KEYS.predictionIndex, next);
  return next;
}

export { chunkArray };
