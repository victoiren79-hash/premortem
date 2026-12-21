import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Box,
  Button,
  DynamicTable,
  Heading,
  Icon,
  Inline,
  Link,
  Lozenge,
  SectionMessage,
  Select,
  Spinner,
  Stack,
  Text,
  Toggle,
  useProductContext,
} from "@forge/react";
import {
  CitationList,
  ConfidenceBar,
  ErrorBanner,
  Muted,
  Notice,
  OutcomeBadge,
  SectionHeader,
  Stat,
  TierBadge,
  Working,
  formatDate,
  formatLift,
  formatPct,
  invokeSafe,
  styles,
} from "./ui.jsx";
import {
  deriveTrackRecordModel,
  emptySummary,
  filterPredictions,
  riskTypeLabel,
} from "./viewModels.js";

const TABS = [
  { id: "overview", label: "Overview" },
  { id: "predictions", label: "Predictions" },
  { id: "data", label: "Data & settings" },
];

function NavTabs({ active, onChange, predictionCount }) {
  return (
    <Box xcss={styles.subtle}>
      <Inline space="space.075" shouldWrap alignBlock="center">
        {TABS.map((tab) => (
          <Button
            key={tab.id}
            appearance={active === tab.id ? "primary" : "subtle"}
            onClick={() => onChange(tab.id)}
          >
            {tab.id === "predictions" ? `${tab.label} (${predictionCount})` : tab.label}
          </Button>
        ))}
      </Inline>
    </Box>
  );
}

function PerformanceCard({ title, badge, children }) {
  return (
    <Box xcss={styles.card}>
      <Stack space="space.150">
        <Inline spread="space-between" alignBlock="center" shouldWrap>
          <Heading as="h3" size="small">{title}</Heading>
          {badge}
        </Inline>
        {children}
      </Stack>
    </Box>
  );
}

function PredictionsTable({ summary, riskTypes, title, emptyText }) {
  const rows = (summary?.perType ?? []).map((m) => ({
    key: m.type,
    cells: [
      { key: `${m.type}-type`, content: <Text weight="semibold">{riskTypeLabel(riskTypes, m.type)}</Text> },
      { key: `${m.type}-predicted`, content: <Text>{m.predicted}</Text> },
      { key: `${m.type}-hits`, content: <Text>{m.hits}</Text> },
      { key: `${m.type}-misses`, content: <Text>{m.misses}</Text> },
      { key: `${m.type}-unknowns`, content: <Text>{m.unknowns}</Text> },
      { key: `${m.type}-pending`, content: <Text>{m.pending}</Text> },
      { key: `${m.type}-precision`, content: <Text>{formatPct(m.precision)}</Text> },
      { key: `${m.type}-base`, content: <Text>{formatPct(m.baseRate)}</Text> },
      { key: `${m.type}-lift`, content: <Text>{formatLift(m.lift)}</Text> },
      { key: `${m.type}-tier`, content: <TierBadge tier={m.tier} /> },
    ],
  }));
  const head = {
    cells: [
      { key: "type", content: "Risk area" },
      { key: "predicted", content: "Flagged" },
      { key: "hits", content: "Hits" },
      { key: "misses", content: "Misses" },
      { key: "unknowns", content: "Unknown" },
      { key: "pending", content: "Pending" },
      { key: "precision", content: "Hit rate" },
      { key: "base", content: "Base rate" },
      { key: "lift", content: "Lift" },
      { key: "tier", content: "Confidence" },
    ],
  };
  const emptyView = (
    <Box xcss={styles.subtle}>
      <Text size="small">{emptyText}</Text>
    </Box>
  );
  return (
    <Stack space="space.100">
      <Text weight="semibold">{title}</Text>
      <DynamicTable head={head} rows={rows} emptyView={emptyView} isFixedSize rowsPerPage={5} />
    </Stack>
  );
}

function PredictionCard({ prediction, origin, riskTypes }) {
  const isBacktest = prediction.origin === "backtest";
  const keyUrl = prediction.epicKey
    ? isBacktest
      ? `https://issues.apache.org/jira/browse/${encodeURIComponent(prediction.epicKey)}`
      : origin
        ? `${origin}/browse/${encodeURIComponent(prediction.epicKey)}`
        : null
    : null;
  const riskLabel = riskTypeLabel(riskTypes, prediction.riskType);
  return (
    <Box xcss={styles.card}>
      <Stack space="space.100">
        <Inline space="space.075" alignBlock="center" shouldWrap>
          <Lozenge appearance={isBacktest ? "default" : "new"}>{prediction.originLabel}</Lozenge>
          <Lozenge appearance="default">{prediction.dataSourceLabel}</Lozenge>
          <OutcomeBadge outcome={prediction.outcome} pendingReason={prediction.pendingReason} />
          {prediction.basis === "precedent" ? (
            <Lozenge appearance="information">
              Precedent · {formatPct(prediction.rate)} of {prediction.nEvaluable}
            </Lozenge>
          ) : (
            <Lozenge appearance="default">Structural</Lozenge>
          )}
        </Inline>
        <Inline space="space.075" alignBlock="center" shouldWrap>
          <Text weight="semibold">{riskLabel}</Text>
          {prediction.epicKey ? (
            keyUrl ? (
              <Link href={keyUrl} openNewTab>{prediction.epicKey}</Link>
            ) : (
              <Text size="small">{prediction.epicKey}</Text>
            )
          ) : null}
          {prediction.projectKey && <Muted>· {prediction.projectKey}</Muted>}
          {(prediction.asOf || prediction.createdAt) && (
            <Muted>· as of {formatDate(prediction.asOf ?? prediction.createdAt)}</Muted>
          )}
        </Inline>
        <Text>{prediction.title ?? prediction.detail ?? "Risk prediction"}</Text>
        {prediction.detail && prediction.title && prediction.detail !== prediction.title && (
          <Muted>{prediction.detail}</Muted>
        )}
        {prediction.citations?.length > 0 && (
          <Box xcss={styles.subtle}>
            <Stack space="space.050">
              <Text size="small" weight="semibold">Evidence</Text>
              <CitationList citations={prediction.citations} />
            </Stack>
          </Box>
        )}
        {prediction.outcome ? (
          <Muted>
            {prediction.outcome === "unknown"
              ? "Unknown — not counted as a hit. "
              : prediction.outcome === "hit"
                ? "Prediction came true. "
                : "Prediction did not come true. "}
            {prediction.outcomeReason ?? ""}
          </Muted>
        ) : (
          <Muted>{prediction.pendingReason ?? "Pending: the epic has not closed yet."}</Muted>
        )}
      </Stack>
    </Box>
  );
}

function LoadingCard() {
  return (
    <Box xcss={styles.card}>
      <Inline space="space.100" alignBlock="center">
        <Spinner size="small" label="Loading track record" />
        <Text>Loading track record…</Text>
      </Inline>
    </Box>
  );
}

export default function ProjectPageApp() {
  const productContext = useProductContext();
  const projectKey =
    productContext?.extension?.project?.key ??
    productContext?.extension?.projectKey ??
    null;
  const origin = useMemo(() => {
    try {
      return typeof window !== "undefined" && window.location?.origin ? window.location.origin : "";
    } catch {
      return "";
    }
  }, []);

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [data, setData] = useState(null);
  const [activeTab, setActiveTab] = useState("overview");
  const [originFilter, setOriginFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [limit, setLimit] = useState(30);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await invokeSafe("getTrackRecord", projectKey ? { projectKey } : {});
      setData(res);
    } catch (err) {
      setError(err?.message ?? String(err));
    } finally {
      setLoading(false);
    }
  }, [projectKey]);

  useEffect(() => {
    load();
  }, [load]);

  const run = useCallback(async (label, fn) => {
    setBusy(label);
    setError(null);
    setNotice(null);
    try {
      const result = await fn();
      await load();
      return result;
    } catch (err) {
      setError(err?.message ?? String(err));
      return null;
    } finally {
      setBusy(null);
    }
  }, [load]);

  const importPublic = async () => {
    const res = await run("Importing public backtest data and replaying the backtest…", () =>
      invokeSafe("importPublicHistory", {}),
    );
    if (res) {
      const overall = res.summary?.overall;
      setNotice(
        `Imported ${res.imported} closed public epics and stored ${res.predictions} backtested predictions.` +
          (overall
            ? ` Backtest hit rate ${formatPct(overall.precision)} against a ${formatPct(overall.baseRate)} base rate (lift ${formatLift(overall.lift)}).`
            : ""),
      );
    }
  };

  const backfill = async () => {
    if (!projectKey) {
      setError("No Jira project context is available for backfill.");
      return;
    }
    const res = await run(`Backfilling closed epics from ${projectKey}…`, () =>
      invokeSafe("backfillProjectHistory", { projectKey }),
    );
    if (res) {
      setNotice(
        `Scanned ${res.scanned} closed epic${res.scanned === 1 ? "" : "s"} in ${res.projectKey}: imported ${res.imported}` +
          (res.skippedOpen ? `, skipped ${res.skippedOpen} still open` : "") +
          (res.errors ? `, ${res.errors} failed` : "") +
          (res.hasMore ? ". Run again to fetch the next batch." : ". No more batches are expected."),
      );
    }
  };

  const calibrate = async () => {
    const res = await run("Checking live predictions against closed epics…", () =>
      invokeSafe("runCalibration", {}),
    );
    if (res) {
      setNotice(
        `Calibration checked ${res.checked} epic${res.checked === 1 ? "" : "s"}: ${res.graded} prediction${
          res.graded === 1 ? "" : "s"
        } graded, ${res.pending} still pending${res.errors ? `, ${res.errors} could not be refreshed` : ""}.`,
      );
    }
  };

  const toggleLlm = async (enabled) => {
    const res = await run(enabled ? "Enabling Forge LLM…" : "Disabling Forge LLM…", () =>
      invokeSafe("setLlmEnabled", { enabled }),
    );
    if (res) {
      setNotice(
        res.llmEnabled
          ? "Forge LLM enabled for this installation. New questions and Judge passes will use it when available."
          : "Forge LLM disabled. Challenges use deterministic templates and the deterministic Judge gate.",
      );
    }
  };

  const filtered = useMemo(
    () => filterPredictions(data?.predictions ?? [], { originFilter, typeFilter }),
    [data, originFilter, typeFilter],
  );
  const visible = filtered.slice(0, limit);

  const originOptions = [
    { label: "All predictions", value: "all" },
    { label: "Live only", value: "live" },
    { label: "Backtest (replayed) only", value: "backtest" },
    { label: "Backtest (public data) only", value: "public-data" },
  ];
  const typeOptions = [
    { label: "All risk areas", value: "all" },
    ...(data?.riskTypes ?? []).map((r) => ({ label: r.label ?? r.id, value: r.id })),
  ];

  if (loading && !data) {
    return <LoadingCard />;
  }

  const model = deriveTrackRecordModel(data);
  const liveSummary = model?.liveSummary ?? emptySummary();
  const backtestSummary = model?.backtestSummary ?? emptySummary();
  const riskTypes = model?.riskTypes ?? [];

  return (
    <Stack space="space.200">
      <Inline spread="space-between" alignBlock="center" shouldWrap>
        <Inline space="space.100" alignBlock="center">
          <Icon glyph="chart-trend" label="" size="medium" />
          <Stack space="space.025">
            <Heading as="h2" size="medium">Track record</Heading>
            <Muted>
              {projectKey ? `Project ${projectKey} · ` : ""}Live predictions and time-forward backtest
            </Muted>
          </Stack>
        </Inline>
        <Button appearance="subtle" onClick={load} isDisabled={Boolean(busy)}>
          Refresh
        </Button>
      </Inline>

      <ErrorBanner message={error} />
      <Notice message={notice} title="Track record updated" />
      {busy && <Working label={busy} />}

      {model && (
        <Stack space="space.200">
          <NavTabs active={activeTab} onChange={setActiveTab} predictionCount={model.predictions.length} />

          {activeTab === "overview" && (
            <Stack space="space.200">
              {!model.hasLive && !model.hasBacktest && (
                <Box xcss={styles.card}>
                  <Stack space="space.150">
                    <Stack space="space.050">
                      <Heading as="h3" size="small">No predictions recorded yet</Heading>
                      <Text>
                        Import the bundled public Apache Jira dataset to replay real closed epics, or
                        open an epic and run Premortem from its issue panel to create live predictions.
                      </Text>
                    </Stack>
                    <Inline space="space.100">
                      <Button appearance="primary" onClick={importPublic} isDisabled={Boolean(busy)}>
                        Import public backtest data
                      </Button>
                    </Inline>
                  </Stack>
                </Box>
              )}

              <Inline space="space.150" shouldWrap alignBlock="start">
                <PerformanceCard
                  title="Live performance"
                  badge={<Lozenge appearance="new">Live</Lozenge>}
                >
                  {model.hasLive ? (
                    <Stack space="space.150">
                      <Inline space="space.300" shouldWrap>
                        <Stat
                          label="Predictions"
                          value={liveSummary.total ?? 0}
                          hint={`${liveSummary.graded ?? 0} graded`}
                        />
                        <Stat
                          label="Hit rate"
                          value={formatPct(liveSummary.precision)}
                          hint={`${liveSummary.hits ?? 0} hits · ${liveSummary.misses ?? 0} misses`}
                        />
                        <Stat
                          label="Unknown share"
                          value={formatPct(liveSummary.unknownShare)}
                          hint="excluded from hit rate"
                        />
                      </Inline>
                      <ConfidenceBar
                        label="Live hit rate"
                        value={liveSummary.precision}
                        hint={liveSummary.pending > 0 ? `${liveSummary.pending} prediction${liveSummary.pending === 1 ? "" : "s"} pending — epic still open or post-release window not elapsed.` : "No pending predictions."}
                      />
                    </Stack>
                  ) : (
                    <Text size="small">
                      No live predictions for this project yet. Open an epic and use its Premortem
                      panel to start a challenge.
                    </Text>
                  )}
                </PerformanceCard>

                <PerformanceCard
                  title="Backtest (public data)"
                  badge={<Lozenge appearance="default">Replayed</Lozenge>}
                >
                  {model.hasBacktest ? (
                    <Stack space="space.150">
                      <Inline space="space.300" shouldWrap>
                        <Stat label="Predictions" value={backtestSummary.total ?? 0} hint={`${backtestSummary.graded ?? 0} graded`} />
                        <Stat label="Lift" value={formatLift(model.backtestLift)} hint={`vs ${formatPct(model.backtestBaseRate)} base rate`} />
                        <Stat label="Unknown share" value={formatPct(backtestSummary.unknownShare)} hint="never counted as hits" />
                      </Inline>
                      <ConfidenceBar
                        label="Backtest hit rate"
                        value={backtestSummary.precision}
                        hint={`${backtestSummary.hits ?? 0} hits · ${backtestSummary.misses ?? 0} misses`}
                      />
                      <ConfidenceBar
                        label="Base rate"
                        value={model.backtestBaseRate}
                        hint="Unconditional rate across evaluable public epics"
                      />
                      <Muted>
                        {model.evaluatedEpics ?? "—"} evaluated closed epics
                        {model.precedentEpics != null
                          ? ` · ${model.precedentEpics} had comparable precedent (${formatPct(model.backtestCoverage)} coverage)`
                          : ""}
                        {model.backtestMeta?.holdoutEpics != null
                          ? ` · ${model.backtestMeta.holdoutEpics}-epic recency holdout`
                          : ""}
                      </Muted>
                    </Stack>
                  ) : (
                    <Stack space="space.100">
                      <Text size="small">
                        No backtest imported yet. Import the bundled public Apache Jira dataset to
                        replay the evidence engine against real closed epics.
                      </Text>
                      <Inline>
                        <Button appearance="subtle" onClick={importPublic} isDisabled={Boolean(busy)}>
                          Import public backtest data
                        </Button>
                      </Inline>
                    </Stack>
                  )}
                </PerformanceCard>

                <PerformanceCard
                  title="History corpus"
                  badge={
                    <Lozenge appearance={model.historyTotal > 0 ? "success" : "warning"}>
                      {model.historyTotal} closed epics
                    </Lozenge>
                  }
                >
                  <Stack space="space.100">
                    <Inline space="space.075" shouldWrap>
                      <Lozenge appearance="default">{model.publicCount} public dataset</Lozenge>
                      <Lozenge appearance="default">{model.siteCount} site history</Lozenge>
                    </Inline>
                    <Muted>Public dataset imported: {formatDate(model.meta.lastPublicImportAt)}</Muted>
                    <Muted>Site history backfilled: {formatDate(model.meta.lastBackfillAt)}</Muted>
                    <Muted>
                      Last calibration: {formatDate(model.meta.lastCalibrationAt)}
                      {model.meta.calibrationStatus
                        ? ` (${model.meta.calibrationStatus.checked} checked, ${model.meta.calibrationStatus.graded} graded, ${model.meta.calibrationStatus.pending} pending)`
                        : ""}
                    </Muted>
                    {(model.meta.backfillProjects ?? []).length > 0 && (
                      <Muted>Backfilled projects: {model.meta.backfillProjects.join(", ")}</Muted>
                    )}
                  </Stack>
                </PerformanceCard>
              </Inline>

              <Box xcss={styles.card}>
                <Stack space="space.150">
                  <SectionHeader
                    title="Backtest by risk area"
                    subtitle="Replayed predictions on closed Apache Jira epics"
                  />
                  {model.hasBacktest ? (
                    <PredictionsTable
                      summary={backtestSummary}
                      riskTypes={riskTypes}
                      title="Hit rate against the base rate, with confidence tiers"
                      emptyText="No backtested predictions yet."
                    />
                  ) : (
                    <Muted>Import public backtest data to see per-risk results.</Muted>
                  )}
                  <Muted>
                    Hit rate is hits ÷ (hits + misses). Unknown and pending outcomes are excluded from
                    the hit rate and are never counted as hits. Confidence tiers stay Unproven or Weak
                    when the sample is too small to support a claim.
                  </Muted>
                </Stack>
              </Box>

              <Box xcss={styles.card}>
                <Stack space="space.150">
                  <SectionHeader
                    title="Live by risk area"
                    subtitle={projectKey ? `Project ${projectKey}` : "All live predictions on this site"}
                  />
                  {model.hasLive ? (
                    <PredictionsTable
                      summary={liveSummary}
                      riskTypes={riskTypes}
                      title="Stored from challenges run in this site"
                      emptyText="No live predictions for these filters yet."
                    />
                  ) : (
                    <Text size="small">
                      No live predictions yet. Open an epic in Jira and run a Premortem challenge to
                      create tracked predictions.
                    </Text>
                  )}
                </Stack>
              </Box>

              <Muted>
                Every figure is computed from stored predictions. Unknown is shown separately and
                never counted as a hit.{" "}
                {model.docs?.backtestReportUrl && (
                  <Link href={model.docs.backtestReportUrl} openNewTab>Read the backtest report</Link>
                )}
                {model.docs?.readmeUrl && (
                  <>
                    {" · "}
                    <Link href={model.docs.readmeUrl} openNewTab>Read the methodology</Link>
                  </>
                )}
              </Muted>
            </Stack>
          )}

          {activeTab === "predictions" && (
            <Stack space="space.150">
              <Box xcss={styles.card}>
                <Stack space="space.100">
                  <SectionHeader
                    title={`All predictions (${filtered.length})`}
                    subtitle="Every prediction carries its source label and real citations."
                  />
                  <Inline space="space.100" alignBlock="end" shouldWrap>
                    <Box>
                      <Select
                        options={originOptions}
                        value={originOptions.find((o) => o.value === originFilter) ?? originOptions[0]}
                        onChange={(option) => {
                          setOriginFilter(option?.value ?? "all");
                          setLimit(30);
                        }}
                        spacing="compact"
                      />
                    </Box>
                    <Box>
                      <Select
                        options={typeOptions}
                        value={typeOptions.find((o) => o.value === typeFilter) ?? typeOptions[0]}
                        onChange={(option) => {
                          setTypeFilter(option?.value ?? "all");
                          setLimit(30);
                        }}
                        spacing="compact"
                      />
                    </Box>
                  </Inline>
                </Stack>
              </Box>

              {model.predictions.length === 0 && (
                <Box xcss={styles.card}>
                  <Stack space="space.100">
                    <Heading as="h3" size="small">No predictions recorded yet</Heading>
                    <Text>
                      Import public backtest data or challenge an epic from its Premortem issue
                      panel to start building the track record.
                    </Text>
                  </Stack>
                </Box>
              )}
              {model.predictions.length > 0 && filtered.length === 0 && (
                <Box xcss={styles.subtle}>
                  <Text>No predictions match these filters.</Text>
                </Box>
              )}
              {visible.map((p) => (
                <PredictionCard key={p.id} prediction={p} origin={origin} riskTypes={riskTypes} />
              ))}
              {filtered.length > visible.length && (
                <Inline space="space.100" alignBlock="center">
                  <Button appearance="subtle" onClick={() => setLimit((n) => n + 30)}>
                    Show more ({filtered.length - visible.length} remaining)
                  </Button>
                </Inline>
              )}
            </Stack>
          )}

          {activeTab === "data" && (
            <Stack space="space.200">
              <Box xcss={styles.card}>
                <Stack space="space.150">
                  <SectionHeader
                    title="Data &amp; calibration"
                    subtitle="Both import and backfill are read-only toward Jira; only local app storage changes."
                  />
                  <Inline space="space.100" shouldWrap alignBlock="center">
                    <Button appearance="primary" onClick={importPublic} isDisabled={Boolean(busy)}>
                      {busy === "Importing public backtest data and replaying the backtest…"
                        ? "Importing…"
                        : "Import public backtest data"}
                    </Button>
                    {projectKey && (
                      <Button appearance="subtle" onClick={backfill} isDisabled={Boolean(busy)}>
                        {busy === `Backfilling closed epics from ${projectKey}…`
                          ? "Backfilling…"
                          : `Backfill closed epics from ${projectKey}`}
                      </Button>
                    )}
                    <Button appearance="subtle" onClick={calibrate} isDisabled={Boolean(busy)}>
                      {busy === "Checking live predictions against closed epics…"
                        ? "Checking…"
                        : "Run calibration"}
                    </Button>
                  </Inline>
                  <Muted>
                    Import replays the bundled Apache Jira dataset inside this installation. Backfill
                    fetches up to 5 recently resolved epics from{" "}
                    {projectKey ? projectKey : "the project"} with their children and changelogs.
                    Calibration grades stored live predictions for epics that have closed.
                  </Muted>
                </Stack>
              </Box>

              <Box xcss={styles.card}>
                <Stack space="space.150">
                  <SectionHeader
                    title="Forge LLM"
                    subtitle="Optional AI question phrasing and semantic Judge pass; off by default."
                  />
                  <Inline space="space.100" alignBlock="center" shouldWrap>
                    <Toggle
                      id="premortem-llm-toggle"
                      isChecked={Boolean(model.llmEnabled)}
                      onChange={(event) => toggleLlm(Boolean(event?.target?.checked))}
                      isDisabled={Boolean(busy)}
                      label="Use Forge LLM for question phrasing and Judge nuance"
                    />
                    <Text weight="semibold">Use Forge LLM</Text>
                  </Inline>
                  <Muted>
                    Off by default: deterministic templates and the deterministic Judge make no Forge
                    LLM calls. When on, the citation guard and deterministic checks still apply and
                    any LLM failure falls back automatically.
                  </Muted>
                </Stack>
              </Box>

              <Box xcss={styles.card}>
                <Stack space="space.150">
                  <SectionHeader title="Provenance &amp; limits" />
                  <Muted>
                    Live predictions come from challenges run in this Jira site. Backtest (replayed)
                    predictions are produced by replaying the same evidence engine and thresholds at
                    each public epic&apos;s planning cutoff, using only history resolved before that
                    cutoff; they come from Apache Software Foundation Jira data and carry their own
                    provenance label. Unknown outcomes are caused by missing changelog or baseline
                    evidence and are never counted as hits. A hit rate on a small number of graded
                    predictions is shown as an unproven tier.
                  </Muted>
                  <Inline space="space.100" shouldWrap>
                    {model.docs?.backtestReportUrl && (
                      <Link href={model.docs.backtestReportUrl} openNewTab>Backtest report</Link>
                    )}
                    {model.docs?.readmeUrl && (
                      <Link href={model.docs.readmeUrl} openNewTab>Methodology &amp; README</Link>
                    )}
                  </Inline>
                </Stack>
              </Box>
            </Stack>
          )}
        </Stack>
      )}
    </Stack>
  );
}
