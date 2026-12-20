import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Box,
  Button,
  DynamicTable,
  Heading,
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
  ErrorBanner,
  Muted,
  OutcomeBadge,
  TierBadge,
  Working,
  formatDate,
  formatLift,
  formatPct,
  invokeSafe,
  styles,
} from "./ui.jsx";

function MetricStat({ label, value, hint }) {
  return (
    <Stack space="space.025">
      <Muted>{label}</Muted>
      <Heading as="h3" size="medium">{value}</Heading>
      {hint ? <Muted>{hint}</Muted> : null}
    </Stack>
  );
}

function SummaryCard({ title, badge, children }) {
  return (
    <Box xcss={styles.card}>
      <Stack space="space.100">
        <Inline spread="space-between" alignBlock="center" shouldWrap>
          <Text weight="semibold">{title}</Text>
          {badge}
        </Inline>
        {children}
      </Stack>
    </Box>
  );
}

function PredictionsTable({ summary, title, emptyText }) {
  const rows = (summary?.perType ?? []).map((m) => ({
    key: m.type,
    cells: [
      { key: `${m.type}-type`, content: <Text weight="semibold">{m.type}</Text> },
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
      { key: "type", content: "Risk type" },
      { key: "predicted", content: "Flagged" },
      { key: "hits", content: "Hits" },
      { key: "misses", content: "Misses" },
      { key: "unknowns", content: "Unknown" },
      { key: "pending", content: "Pending" },
      { key: "precision", content: "Hit rate" },
      { key: "base", content: "Base rate" },
      { key: "lift", content: "Lift" },
      { key: "tier", content: "Tier" },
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
      <Muted>
        Hit rate is hits ÷ (hits + misses). Unknowns and pending predictions are excluded from the
        hit rate and are never counted as hits. Base rate is the unconditional rate across the
        public backtest population.
      </Muted>
    </Stack>
  );
}

function PredictionCard({ prediction, origin }) {
  const isBacktest = prediction.origin === "backtest";
  const keyUrl = prediction.epicKey
    ? isBacktest
      ? `https://issues.apache.org/jira/browse/${encodeURIComponent(prediction.epicKey)}`
      : origin
        ? `${origin}/browse/${encodeURIComponent(prediction.epicKey)}`
        : null
    : null;
  return (
    <Box xcss={styles.subtle}>
      <Stack space="space.075">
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
          <Text weight="semibold">{prediction.riskType}</Text>
          <Text size="small">
            {keyUrl && prediction.epicKey ? (
              <Link href={keyUrl} openNewTab>
                {prediction.epicKey}
              </Link>
            ) : (
              prediction.epicKey ?? "—"
            )}
          </Text>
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
          <Box xcss={styles.card}>
            <Stack space="space.050">
              <Text size="small" weight="semibold">Evidence</Text>
              <CitationList citations={prediction.citations} />
            </Stack>
          </Box>
        )}
        {prediction.outcome ? (
          <Text size="small">
            {prediction.outcome === "unknown"
              ? "Unknown — not counted as a hit. "
              : prediction.outcome === "hit"
                ? "Hit — prediction came true. "
                : "Miss — prediction did not come true. "}
            {prediction.outcomeReason ?? ""}
          </Text>
        ) : (
          <Muted>{prediction.pendingReason ?? "Pending: the epic has not closed yet."}</Muted>
        )}
      </Stack>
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
          (overall ? ` Backtest hit rate ${formatPct(overall.precision)} against a ${formatPct(overall.baseRate)} base rate (lift ${formatLift(overall.lift)}).` : ""),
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
          ? "Forge LLM enabled for this installation. New challenge questions and Judge passes will use it when available."
          : "Forge LLM disabled. Challenges will use deterministic template questions and the deterministic Judge gate, with no Forge LLM usage.",
      );
    }
  };

  const allPredictions = data?.predictions ?? [];
  const filtered = allPredictions.filter((p) => {
    if (originFilter === "public-data") {
      if (p.sourceKind !== "public-dataset" && p.dataSourceLabel !== "Backtest (public data)") return false;
    } else if (originFilter !== "all" && p.origin !== originFilter) {
      return false;
    }
    if (typeFilter !== "all" && p.riskType !== typeFilter) return false;
    return true;
  });
  const visible = filtered.slice(0, limit);
  const liveSummary = data?.live?.summary;
  const backtestSummary = data?.backtestPredictions?.summary;
  const backtest = data?.backtest ?? null;
  const history = data?.history ?? { total: 0, bySource: {} };
  const publicCount = history.bySource?.["public-dataset"] ?? 0;
  const liveHistoryCount = history.bySource?.["jira-live"] ?? 0;

  const originOptions = [
    { label: "All predictions", value: "all" },
    { label: "Live only", value: "live" },
    { label: "Backtest (replayed) only", value: "backtest" },
    { label: "Backtest (public data) only", value: "public-data" },
  ];
  const typeOptions = [
    { label: "All risk types", value: "all" },
    ...(data?.riskTypes ?? []).map((r) => ({ label: r.label ?? r.id, value: r.id })),
  ];

  if (loading && !data) {
    return (
      <Box xcss={styles.card}>
        <Inline space="space.100" alignBlock="center">
          <Spinner size="small" label="Loading track record" />
          <Text>Loading track record…</Text>
        </Inline>
      </Box>
    );
  }

  return (
    <Stack space="space.200">
      <Stack space="space.050">
        <Inline space="space.100" alignBlock="center" shouldWrap>
          <Heading as="h2" size="medium">Premortem track record</Heading>
          <Lozenge appearance="information">Evidence, not guesses</Lozenge>
        </Inline>
        <Text>
          Whether Premortem&apos;s predictions actually came true: live epics from this site and
          time-forward backtests replayed on closed public epics. Every figure below is computed
          from stored predictions; hit counts come from deterministic outcome signals.
        </Text>
      </Stack>

      <ErrorBanner message={error} />
      {notice && (
        <SectionMessage appearance="success" title="Track record updated">
          <Text>{notice}</Text>
        </SectionMessage>
      )}
      {busy && <Working label={busy} />}

      {data && (
        <Stack space="space.200">
          <Inline space="space.150" shouldWrap alignBlock="start">
            <SummaryCard
              title="Live predictions"
              badge={<Lozenge appearance="new">Live</Lozenge>}
            >
              <Stack space="space.150">
                <Inline space="space.300" shouldWrap>
                  <MetricStat label="Predictions" value={liveSummary?.total ?? 0} hint={`${liveSummary?.graded ?? 0} graded`} />
                  <MetricStat label="Hit rate" value={formatPct(liveSummary?.precision)} hint={`${liveSummary?.hits ?? 0} hits · ${liveSummary?.misses ?? 0} misses`} />
                  <MetricStat
                    label="Unknown share"
                    value={formatPct(liveSummary?.unknownShare)}
                    hint="excluded from hit rate"
                  />
                </Inline>
                <Muted>
                  {liveSummary?.pending > 0
                    ? `${liveSummary.pending} prediction${liveSummary.pending === 1 ? "" : "s"} pending (epic still open or post-release window not elapsed).`
                    : "No live predictions are pending."}
                </Muted>
              </Stack>
            </SummaryCard>

            <SummaryCard
              title="Backtest (replayed on public data)"
              badge={<Lozenge appearance="default">Backtest (public data)</Lozenge>}
            >
              {backtestSummary && (backtestSummary.total ?? 0) > 0 ? (
                <Stack space="space.150">
                  <Inline space="space.300" shouldWrap>
                    <MetricStat label="Predictions" value={backtestSummary.total} hint={`${backtestSummary.graded ?? 0} graded`} />
                    <MetricStat label="Hit rate" value={formatPct(backtestSummary.precision)} hint={`${backtestSummary.hits ?? 0} hits · ${backtestSummary.misses ?? 0} misses`} />
                    <MetricStat label="Unknown share" value={formatPct(backtestSummary.unknownShare)} hint="excluded from hit rate" />
                  </Inline>
                  {backtest?.overall && (
                    <Muted>
                      {backtest.meta?.testEpics ?? backtest.meta?.usableClosedEpics ?? backtest.meta?.closedEpics ?? "—"}{" "}
                      evaluated closed epics
                      {backtest.meta?.precedentEpics != null
                        ? ` · ${backtest.meta.precedentEpics} had comparable precedent (${formatPct(
                            backtest.overall.coverage,
                          )} coverage)`
                        : ""}{" "}
                      · base rate {formatPct(backtest.overall.baseRate)} · lift{" "}
                      {formatLift(backtest.overall.lift)}
                    </Muted>
                  )}
                  {data.docs?.backtestReportUrl && (
                    <Link href={data.docs.backtestReportUrl} openNewTab>
                      Read the backtest report
                    </Link>
                  )}
                </Stack>
              ) : (
                <Stack space="space.100">
                  <Text size="small">
                    No backtest has been imported yet. Import the bundled public Apache Jira dataset
                    to replay Premortem&apos;s evidence engine against real closed epics and store
                    its predictions here.
                  </Text>
                  <Muted>Nothing is simulated: predictions are computed time-forward from real changelogs.</Muted>
                </Stack>
              )}
            </SummaryCard>

            <SummaryCard
              title="History corpus"
              badge={<Lozenge appearance={history.total > 0 ? "success" : "warning"}>{history.total} closed epics</Lozenge>}
            >
              <Stack space="space.100">
                <Inline space="space.100" shouldWrap>
                  <Lozenge appearance="default">{publicCount} public dataset</Lozenge>
                  <Lozenge appearance="default">{liveHistoryCount} site history</Lozenge>
                </Inline>
                <Muted>
                  Public dataset imported: {formatDate(data.meta?.lastPublicImportAt)}
                </Muted>
                <Muted>Site history backfilled: {formatDate(data.meta?.lastBackfillAt)}</Muted>
                <Muted>
                  Last calibration: {formatDate(data.meta?.lastCalibrationAt)}
                  {data.meta?.calibrationStatus
                    ? ` (${data.meta.calibrationStatus.checked} checked, ${data.meta.calibrationStatus.graded} graded, ${data.meta.calibrationStatus.pending} pending)`
                    : ""}
                </Muted>
                {(data.meta?.backfillProjects ?? []).length > 0 && (
                  <Muted>Backfilled projects: {data.meta.backfillProjects.join(", ")}</Muted>
                )}
              </Stack>
            </SummaryCard>
          </Inline>

          <Box xcss={styles.card}>
            <Stack space="space.150">
              <Stack space="space.050">
                <Heading as="h3" size="small">Data &amp; calibration</Heading>
                <Muted>
                  All three actions are read-only toward Jira except for local app storage. Importing
                  and backfilling never modify Jira issues or Confluence pages.
                </Muted>
              </Stack>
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
                Import replays the bundled Apache Jira dataset (time-forward, no future data) inside
                this installation. Backfill fetches up to 5 recently resolved epics from
                {projectKey ? ` ${projectKey}` : " this project"} with their children and changelogs
                into the site history corpus. Calibration grades stored live predictions for epics
                that have closed; it also runs hourly and when epics update.
              </Muted>
              <Box xcss={styles.subtle}>
                <Stack space="space.050">
                  <Inline space="space.100" alignBlock="center" shouldWrap>
                    <Toggle
                      id="premortem-llm-toggle"
                      isChecked={Boolean(data.meta?.llmEnabled)}
                      onChange={(event) => toggleLlm(Boolean(event?.target?.checked))}
                      isDisabled={Boolean(busy)}
                      label="Use Forge LLM for question phrasing and Judge nuance"
                    />
                    <Text weight="semibold">
                      Use Forge LLM for question phrasing and Judge nuance (optional)
                    </Text>
                  </Inline>
                  <Muted>
                    Off by default: questions use deterministic templates built from the evidence
                    pack and the Judge uses its deterministic gate, so no Forge LLM calls are made
                    or charged. Turn on to let the app use Atlassian-hosted Claude for question
                    phrasing and a semantic Judge pass; the citation guard and deterministic checks
                    still apply, and LLM failures fall back automatically.
                  </Muted>
                </Stack>
              </Box>
            </Stack>
          </Box>

          {backtestSummary && (backtestSummary.total ?? 0) > 0 && (
            <Stack space="space.100">
              <Heading as="h3" size="small">Backtest (public data) by risk type</Heading>
              <PredictionsTable
                summary={backtestSummary}
                title="Replayed predictions on closed Apache Jira epics"
                emptyText="No backtested predictions yet."
              />
            </Stack>
          )}

          <Stack space="space.100">
            <Heading as="h3" size="small">
              Live predictions by risk type{projectKey ? ` · ${projectKey}` : ""}
            </Heading>
            <PredictionsTable
              summary={liveSummary}
              title="Stored from challenges run in this site"
              emptyText="No live predictions yet. Open an epic and run a Premortem challenge to create tracked predictions."
            />
          </Stack>

          <Stack space="space.150">
            <Inline spread="space-between" alignBlock="center" shouldWrap>
              <Heading as="h3" size="small">All predictions ({filtered.length})</Heading>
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
            </Inline>

            {allPredictions.length === 0 && (
              <SectionMessage appearance="information" title="No predictions recorded yet">
                <Text>
                  Import the public backtest data above to see replayed predictions, or open an epic
                  in Jira and run Premortem from its issue panel to create live tracked predictions.
                  Live predictions are graded automatically when the epic closes.
                </Text>
              </SectionMessage>
            )}
            {allPredictions.length > 0 && filtered.length === 0 && (
              <Box xcss={styles.subtle}>
                <Text>No predictions match these filters.</Text>
              </Box>
            )}
            {visible.map((p) => (
              <PredictionCard key={p.id} prediction={p} origin={origin} />
            ))}
            {filtered.length > visible.length && (
              <Inline space="space.100" alignBlock="center">
                <Button appearance="subtle" onClick={() => setLimit((n) => n + 30)}>
                  Show more ({filtered.length - visible.length} remaining)
                </Button>
              </Inline>
            )}
          </Stack>

          <Box xcss={styles.subtle}>
            <Stack space="space.050">
              <Text size="small" weight="semibold">Provenance and limits</Text>
              <Muted>
                Live predictions come from challenges run in this Jira site and are tracked as the
                epics close. Backtest (replayed) predictions are produced by replaying the same
                evidence engine and thresholds at each public epic&apos;s planning cutoff, using only
                history resolved before that cutoff; they come from Apache Software Foundation Jira
                data (public-dataset) and carry their own provenance label. Unknown outcomes are
                caused by missing changelog or baseline evidence and are never counted as hits. A
                hit rate on a small number of graded predictions is shown as an unproven tier.
              </Muted>
              {data.docs?.readmeUrl && (
                <Link href={data.docs.readmeUrl} openNewTab>
                  Read the methodology and README
                </Link>
              )}
            </Stack>
          </Box>
        </Stack>
      )}
    </Stack>
  );
}
