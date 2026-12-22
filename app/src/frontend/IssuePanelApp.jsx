import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Box,
  Button,
  Heading,
  Icon,
  Inline,
  Link,
  Lozenge,
  Modal,
  ModalTransition,
  ProgressBar,
  SectionMessage,
  Select,
  Spinner,
  Stack,
  Text,
  TextArea,
  Textfield,
  Toggle,
  useProductContext,
} from "@forge/react";
import {
  CitationList,
  DimensionStateLozenge,
  ErrorBanner,
  Muted,
  Notice,
  OutcomeBadge,
  PanelHeader,
  SectionHeader,
  TierBadge,
  VerdictBadge,
  Working,
  briefPageUrl,
  formatPct,
  invokeSafe,
  issueBrowseUrl,
  styles,
} from "./ui.jsx";
import {
  countPredictionOutcomes,
  derivePanelSummary,
  deriveRiskReview,
  labelForDimension,
} from "./viewModels.js";

const STAGES = ["Evidence", "Interview", "Review", "Track record"];

function StageRail({ active = 0 }) {
  return (
    <Inline space="space.050" shouldWrap alignBlock="center">
      {STAGES.map((label, index) => (
        <Lozenge
          key={label}
          appearance={index === active ? "information" : index < active ? "success" : "default"}
        >
          {index < active ? "✓ " : index === active ? "● " : "○ "}
          {label}
        </Lozenge>
      ))}
    </Inline>
  );
}

function LoadingCard({ label = "Loading Premortem…" }) {
  return (
    <Box xcss={styles.card}>
      <Inline space="space.100" alignBlock="center">
        <Spinner size="small" label={label} />
        <Text>{label}</Text>
      </Inline>
    </Box>
  );
}

function OnboardingPanel({ state, summary, issueType, onChallenge, busy, onToggleLlm }) {
  const isEpic = !issueType || /epic/i.test(String(issueType));
  return (
    <Box xcss={styles.card}>
      <Stack space="space.200">
        <Stack space="space.050">
          <Heading as="h3" size="small">Review this epic before work starts</Heading>
          <Text>
            Compare it with closed epics from your Jira history, answer five strict questions, and
            turn the risks into a confirmed brief and Jira issues.
          </Text>
        </Stack>

        <Inline space="space.075" shouldWrap alignBlock="center">
          <Lozenge appearance={summary.historyCount > 0 ? "success" : "warning"}>
            {summary.historyCount} closed epic{summary.historyCount === 1 ? "" : "s"} in history
          </Lozenge>
          {summary.publicCount > 0 && <Lozenge appearance="default">{summary.publicCount} public dataset</Lozenge>}
          {summary.siteCount > 0 && <Lozenge appearance="default">{summary.siteCount} site history</Lozenge>}
        </Inline>

        {summary.historyCount === 0 && (
          <Box xcss={styles.subtle}>
            <Text size="small">
              No history yet — Premortem will run structural checks only. Import public backtest data
              on the project track-record page to add precedent evidence.
            </Text>
          </Box>
        )}

        {!isEpic && (
          <SectionMessage appearance="information" title="Not an epic">
            <Text>
              This issue is a {String(issueType)}. Premortem works best on epics; you can still run a
              review using its children.
            </Text>
          </SectionMessage>
        )}

        <Inline space="space.100" alignBlock="center" shouldWrap>
          <Button appearance="primary" onClick={onChallenge} isDisabled={Boolean(busy)}>
            Challenge this epic
          </Button>
          <Muted>Read-only until you confirm.</Muted>
        </Inline>

        <Inline spread="space-between" alignBlock="center" shouldWrap>
          <Inline space="space.075" alignBlock="center">
            <Toggle
              id="premortem-llm-toggle"
              isChecked={Boolean(summary.llmEnabled)}
              onChange={(event) => onToggleLlm(Boolean(event?.target?.checked))}
              isDisabled={Boolean(busy)}
              label="Use Forge LLM for question phrasing and Judge nuance"
            />
            <Text size="small" weight="semibold">Use Forge LLM</Text>
          </Inline>
          <Muted>Optional · off by default</Muted>
        </Inline>
      </Stack>
    </Box>
  );
}

function InterviewPanel({ session, summary, onOpen, busy }) {
  const progress = summary.progress;
  const progressValue = progress.total > 0 ? progress.answered / progress.total : 0;
  return (
    <Stack space="space.150">
      <Box xcss={styles.card}>
        <Stack space="space.150">
          <SectionHeader
            title="Interview in progress"
            subtitle={`${progress.accepted} accepted · next: ${progress.dimensionLabel}`}
            action={<Text size="small" weight="semibold">{progress.answered} of {progress.total} answered</Text>}
          />
          <ProgressBar value={progressValue} ariaLabel="Interview progress" />
          <Inline space="space.050" shouldWrap>
            {session.dimensions.map((d) => (
              <DimensionStateLozenge key={d.dimension} dimension={d.dimension} label={d.label} state={d.state} />
            ))}
          </Inline>
          <Inline space="space.100" alignBlock="center" shouldWrap>
            <Button appearance="primary" onClick={onOpen} isDisabled={Boolean(busy)}>
              {progress.answered > 0 ? "Continue interview" : "Start interview"}
            </Button>
            <Muted>One question at a time</Muted>
          </Inline>
        </Stack>
      </Box>
    </Stack>
  );
}

function ReviewPanel({ summary, onOpen, busy }) {
  const topRisks = summary.risks.slice(0, 3);
  return (
    <Box xcss={styles.card}>
      <Stack space="space.150">
        <SectionHeader
          title="Risks ready for review"
          subtitle={`${summary.acceptedDimensions} of ${summary.dimensionCount} dimensions accepted · ${summary.openItems.length} unresolved concern${summary.openItems.length === 1 ? "" : "s"}`}
          action={<Lozenge appearance="warning">Awaiting review</Lozenge>}
        />
        <Inline space="space.075" shouldWrap>
          <Lozenge appearance="information">{summary.riskCount} proposed risk{summary.riskCount === 1 ? "" : "s"}</Lozenge>
          <Lozenge appearance="success">{summary.approvedCount} approved</Lozenge>
          {summary.dismissedCount > 0 && <Lozenge appearance="removed">{summary.dismissedCount} dismissed</Lozenge>}
        </Inline>
        {topRisks.length > 0 && (
          <Stack space="space.050">
            {topRisks.map((risk) => (
              <Inline key={risk.type} space="space.075" alignBlock="center" shouldWrap>
                <Text size="small" weight="semibold">{labelForDimension(risk.type)}</Text>
                <Muted>{risk.title}</Muted>
              </Inline>
            ))}
            {summary.riskCount > topRisks.length && (
              <Muted>+ {summary.riskCount - topRisks.length} more in review</Muted>
            )}
          </Stack>
        )}
        <Inline space="space.100" alignBlock="center" shouldWrap>
          <Button appearance="primary" onClick={onOpen} isDisabled={Boolean(busy)}>
            Review risks &amp; confirm
          </Button>
          <Muted>Brief and Jira issues are created only after confirmation.</Muted>
        </Inline>
      </Stack>
    </Box>
  );
}

function TrackingPanel({ session, summary, origin, onCheckCalibration, busy }) {
  const confirm = session.confirm;
  const pageUrl = briefPageUrl(confirm, origin);
  const predictions = session.predictions ?? [];
  const createdIssues = confirm?.createdIssues ?? [];
  const counts = summary.counts ?? countPredictionOutcomes(predictions);
  const busyChecking = busy === "Checking whether this epic has closed…";

  return (
    <Stack space="space.150">
      <Box xcss={styles.card}>
        <Stack space="space.150">
          <SectionHeader
            title="Readiness brief"
            subtitle={predictions.length > 0 ? "Predictions are tracked until graded." : "No predictions are stored for this epic."}
            action={
              <Lozenge appearance={counts.pending === 0 && counts.total > 0 ? "success" : "inprogress"}>
                {counts.graded} of {counts.total} graded
              </Lozenge>
            }
          />
          <Inline space="space.075" shouldWrap>
            {counts.hits > 0 && <Lozenge appearance="success">{counts.hits} hit{counts.hits === 1 ? "" : "s"}</Lozenge>}
            {counts.misses > 0 && <Lozenge appearance="removed">{counts.misses} miss{counts.misses === 1 ? "es" : ""}</Lozenge>}
            {counts.unknowns > 0 && <Lozenge appearance="warning">{counts.unknowns} unknown</Lozenge>}
            {counts.pending > 0 && <Lozenge appearance="default">{counts.pending} pending</Lozenge>}
          </Inline>
          {(pageUrl || createdIssues.length > 0) && (
            <Stack space="space.075">
              {pageUrl && (
                <Inline space="space.075" alignBlock="center">
                  <Icon glyph="page" label="" size="small" />
                  <Link href={pageUrl} openNewTab>Open readiness brief</Link>
                </Inline>
              )}
              {createdIssues.length > 0 && (
                <Stack space="space.050">
                  <Muted>Risk issues</Muted>
                  <Inline space="space.075" shouldWrap>
                    {createdIssues.map((issue) =>
                      issue.url ? (
                        <Link key={issue.key} href={issue.url} openNewTab>{issue.key}</Link>
                      ) : (
                        <Text key={issue.key} size="small">{issue.key}</Text>
                      ),
                    )}
                  </Inline>
                </Stack>
              )}
              {createdIssues.length === 0 && (
                <Muted>No Jira risk issues were approved; the brief records the review.</Muted>
              )}
            </Stack>
          )}
        </Stack>
      </Box>

      <Box xcss={styles.card}>
        <Stack space="space.150">
          <SectionHeader
            title="Predictions"
            subtitle="Unknown is never counted as a hit; pending rows are graded when the epic closes or the post-release window elapses."
          />
          {predictions.map((p) => (
            <Box key={p.riskType} xcss={styles.subtle}>
              <Stack space="space.050">
                <Inline space="space.075" alignBlock="center" shouldWrap>
                  <OutcomeBadge outcome={p.outcome} pendingReason={p.pendingReason} />
                  <Text weight="semibold">{p.title ?? labelForDimension(p.riskType)}</Text>
                  <Lozenge appearance={p.basis === "precedent" ? "information" : "default"}>
                    {p.basis === "precedent"
                      ? `Precedent · ${formatPct(p.rate)} of ${p.nEvaluable}`
                      : "Structural"}
                  </Lozenge>
                </Inline>
                {p.outcome ? (
                  <Muted>
                    {p.outcome === "unknown"
                      ? "Not counted as a hit. "
                      : p.outcome === "hit"
                        ? "Prediction came true. "
                        : "Prediction did not come true. "}
                    {p.outcomeReason ?? ""}
                  </Muted>
                ) : (
                  <Muted>{p.pendingReason ?? "Waiting for the epic to close."}</Muted>
                )}
              </Stack>
            </Box>
          ))}
          {predictions.length === 0 && (
            <Text size="small">No predictions were stored for this epic, so there is nothing to calibrate yet.</Text>
          )}
          {predictions.length > 0 && counts.pending > 0 && (
            <Inline space="space.100" alignBlock="center" shouldWrap>
              <Button appearance="subtle" onClick={onCheckCalibration} isDisabled={Boolean(busy)}>
                {busyChecking ? "Checking…" : "Check calibration now"}
              </Button>
              <Muted>Also runs hourly and when the epic is updated.</Muted>
            </Inline>
          )}
          {predictions.length > 0 && counts.pending === 0 && (
            <Muted>All predictions are graded. The project track-record page aggregates outcomes across epics.</Muted>
          )}
        </Stack>
      </Box>
    </Stack>
  );
}

function WorkspaceTop({ session, activeStep }) {
  return (
    <Stack space="space.100">
      <StageRail active={activeStep} />
      <Inline spread="space-between" alignBlock="center" shouldWrap>
        <Inline space="space.075" alignBlock="center">
          <Icon glyph="shield" label="" size="small" />
          <Text weight="semibold">{session.epic?.title ?? session.epicKey}</Text>
          <Muted>· {session.epicKey}</Muted>
        </Inline>
        <Inline space="space.050" shouldWrap>
          <Lozenge appearance={session.mode === "precedent" ? "information" : "warning"}>
            {session.mode === "precedent" ? "Precedent-based" : "Structural only"}
          </Lozenge>
          <Muted>
            {session.evidence?.history?.shortlistCount ?? 0} comparable ·{" "}
            {session.evidence?.history?.totalClosed ?? 0} closed epics
          </Muted>
        </Inline>
      </Inline>
    </Stack>
  );
}

function InterviewWorkspace({ session, answer, setAnswer, onSubmit, onSkip, onNext, busy }) {
  const question = session.question;
  const verdict = question ? session.verdicts?.[question.dimension] ?? null : null;
  const notAccepted = verdict && verdict.verdict !== "accepted";
  const progress = session.progress;
  const progressValue = progress.total > 0 ? progress.answered / progress.total : 0;
  const dimensionLabel =
    session.dimensions.find((d) => d.dimension === question?.dimension)?.label ??
    (question ? labelForDimension(question.dimension) : "Question");

  return (
    <Stack space="space.200">
      <WorkspaceTop session={session} activeStep={1} />
      <Stack space="space.075">
        <Inline spread="space-between" alignBlock="center" shouldWrap>
          <Text size="small" weight="semibold">
            {progress.accepted} of {progress.total} dimensions accepted
          </Text>
          <Muted>{progress.answered} of {progress.total} answered</Muted>
        </Inline>
        <ProgressBar value={progressValue} ariaLabel="Interview progress" />
        <Inline space="space.050" shouldWrap>
          {session.dimensions.map((d) => (
            <DimensionStateLozenge key={d.dimension} dimension={d.dimension} label={d.label} state={d.state} />
          ))}
        </Inline>
      </Stack>

      {question ? (
        <Box xcss={styles.card}>
          <Stack space="space.200">
            <Stack space="space.100">
              <Inline space="space.075" alignBlock="center" shouldWrap>
                <Lozenge appearance="information">
                  Question {progress.currentIndex + 1} of {progress.total}
                </Lozenge>
                <Lozenge appearance="default">{dimensionLabel}</Lozenge>
                {session.mode === "structural" && <Lozenge appearance="warning">Structural check</Lozenge>}
              </Inline>
              <Heading as="h3" size="medium">{question.text}</Heading>
            </Stack>

            {question.citations?.length > 0 && (
              <Box xcss={styles.subtle}>
                <Stack space="space.075">
                  <Text size="small" weight="semibold">Evidence from your history</Text>
                  <CitationList citations={question.citations} />
                </Stack>
              </Box>
            )}

            {session.mode === "structural" && question.citations?.length === 0 && (
              <Muted>
                Structural check — not enough comparable history for a historical failure rate.
              </Muted>
            )}

            {verdict && verdict.verdict === "accepted" && (
              <SectionMessage appearance="success" title="Accepted">
                <Text>{verdict.reason}</Text>
              </SectionMessage>
            )}
            {notAccepted && (
              <SectionMessage
                appearance="warning"
                title={verdict.verdict === "unanswered" ? "Unanswered — stays flagged" : "Vague — not accepted"}
              >
                <Text>{verdict.reason}</Text>
              </SectionMessage>
            )}

            <Stack space="space.075">
              <Text weight="semibold">Your answer</Text>
              <TextArea
                value={answer}
                onChange={(event) => setAnswer(event?.target?.value ?? "")}
                placeholder="Name a verified owner, a concrete future date, or a named mechanism (ticket key, page, runbook, feature flag, test suite)."
                minimumRows={5}
                maxLength={6000}
                isDisabled={Boolean(busy)}
              />
              <Muted>
                Accepted only with a verified person, a concrete date not in the past, or a named
                mechanism. Longer answers never score higher.
              </Muted>
            </Stack>

            <Inline space="space.100" alignBlock="center" shouldWrap>
              <Button appearance="primary" onClick={onSubmit} isDisabled={Boolean(busy)}>
                {notAccepted ? "Re-judge answer" : "Submit answer"}
              </Button>
              {notAccepted && (
                <Button appearance="subtle" onClick={onNext} isDisabled={Boolean(busy)}>
                  Continue with this flagged
                </Button>
              )}
              <Button appearance="subtle" onClick={onSkip} isDisabled={Boolean(busy)}>
                Skip question
              </Button>
            </Inline>
          </Stack>
        </Box>
      ) : (
        <Box xcss={styles.card}>
          <Inline space="space.100" alignBlock="center">
            <Spinner size="small" />
            <Text>Preparing the next question…</Text>
          </Inline>
        </Box>
      )}
    </Stack>
  );
}

function RiskReviewCard({ card, onEdit, onDismiss, onRestore, busy }) {
  const { risk, dismissed, summary, description, assignee, dismissalReason, label, tier } = card;
  return (
    <Box xcss={styles.subtle}>
      <Stack space="space.100">
        <Inline spread="space-between" alignBlock="center" shouldWrap>
          <Inline space="space.075" alignBlock="center" shouldWrap>
            <Text weight="semibold">{label}</Text>
            <Lozenge appearance={risk.basis === "precedent" ? "information" : "default"}>
              {risk.basis === "precedent"
                ? `Precedent · ${formatPct(risk.rate)} of ${risk.nEvaluable}`
                : "Structural"}
            </Lozenge>
            <TierBadge tier={tier} />
          </Inline>
          <Lozenge appearance={dismissed ? "removed" : "success"}>
            {dismissed ? "Dismissed" : "Approved"}
          </Lozenge>
        </Inline>
        <Text weight="semibold">{summary}</Text>
        <Text size="small">{description}</Text>
        {risk.basis === "precedent" && (
          <Muted>
            {risk.nHits ?? 0} hit{(risk.nHits ?? 0) === 1 ? "" : "s"}, {risk.nMisses ?? 0} miss
            {(risk.nMisses ?? 0) === 1 ? "es" : ""}, {risk.nUnknown ?? 0} unknown. Unknown is never
            counted as a hit.
          </Muted>
        )}
        {risk.citations?.length > 0 && (
          <Box xcss={styles.inset}>
            <Stack space="space.050">
              <Text size="small" weight="semibold">Historical evidence</Text>
              <CitationList citations={risk.citations} />
            </Stack>
          </Box>
        )}
        {risk.structuralFindings?.length > 0 && (
          <Stack space="space.050">
            <Text size="small" weight="semibold">Structural checks</Text>
            {risk.structuralFindings.map((finding) => (
              <Muted key={finding.code}>
                {finding.label}: {finding.detail}
              </Muted>
            ))}
          </Stack>
        )}
        {assignee?.displayName && <Muted>Proposed owner: {assignee.displayName}</Muted>}
        {dismissed && <Muted>Reason: {dismissalReason}</Muted>}
        <Inline space="space.075">
          <Button appearance="subtle" onClick={onEdit} isDisabled={Boolean(busy)}>
            Edit
          </Button>
          {dismissed ? (
            <Button appearance="subtle" onClick={onRestore} isDisabled={Boolean(busy)}>
              Restore
            </Button>
          ) : (
            <Button appearance="subtle" onClick={onDismiss} isDisabled={Boolean(busy)}>
              Dismiss
            </Button>
          )}
        </Inline>
      </Stack>
    </Box>
  );
}

function ReviewWorkspace({
  session,
  spaces,
  spacesError,
  spacesLoading,
  spaceId,
  setSpaceId,
  onSaveReview,
  onConfirm,
  onEditRisk,
  onDismissRisk,
  busy,
}) {
  const model = deriveRiskReview(session);
  const options = (spaces ?? []).map((s) => ({
    label: s.key ? `${s.name} (${s.key})` : s.name,
    value: s.id,
  }));
  const selected = options.find((o) => o.value === spaceId) ?? null;

  return (
    <Stack space="space.200">
      <WorkspaceTop session={session} activeStep={2} />

      <Box xcss={styles.card}>
        <Stack space="space.150">
          <SectionHeader
            title="Readiness"
            subtitle={`${model.acceptedDimensions} of ${model.dimensionCount} dimensions accepted`}
            action={
              <Lozenge appearance={model.mode === "precedent" ? "information" : "warning"}>
                {model.modeLabel}
              </Lozenge>
            }
          />
          <Inline space="space.050" shouldWrap>
            {session.dimensions.map((d) => (
              <DimensionStateLozenge key={d.dimension} dimension={d.dimension} label={d.label} state={d.state} />
            ))}
          </Inline>
          <Stack space="space.075">
            <Text size="small" weight="semibold">
              Unresolved concerns ({model.openItems.length})
            </Text>
            {model.openItems.length === 0 ? (
              <Muted>All five dimensions accepted.</Muted>
            ) : (
              model.openItems.map((item) => (
                <Inline key={item.dimension} space="space.075" alignBlock="center" shouldWrap>
                  <VerdictBadge verdict={item.verdict} />
                  <Text size="small" weight="semibold">{item.label}</Text>
                  <Muted>{item.reason ?? "Not answered."}</Muted>
                </Inline>
              ))
            )}
          </Stack>
        </Stack>
      </Box>

      <Box xcss={styles.card}>
        <Stack space="space.150">
          <SectionHeader
            title={`Proposed risks (${model.riskCount})`}
            subtitle="Approve, edit, or dismiss each risk. Only approved risks become Jira issues."
          />
          {model.risks.length === 0 ? (
            <SectionMessage appearance="information" title="No risks were flagged">
              <Text>
                None of the five dimensions crossed the flag threshold. You can still create the
                brief; it will record the review and any open items.
              </Text>
            </SectionMessage>
          ) : (
            model.risks.map((card) => (
              <RiskReviewCard
                key={card.risk.type}
                card={card}
                onEdit={() => onEditRisk(card.risk)}
                onDismiss={() => onDismissRisk(card.risk)}
                onRestore={() => onSaveReview(card.risk.type, { decision: "approved" })}
                busy={busy}
              />
            ))
          )}
        </Stack>
      </Box>

      <Box xcss={styles.card}>
        <Stack space="space.150">
          <SectionHeader
            title="Confirm and create"
            subtitle={`Creates 1 Confluence readiness brief and ${model.approvedCount} Jira risk issue${model.approvedCount === 1 ? "" : "s"} in ${session.projectKey}.`}
          />
          {spacesLoading && (
            <Inline space="space.100" alignBlock="center">
              <Spinner size="small" />
              <Text>Loading Confluence spaces…</Text>
            </Inline>
          )}
          {spacesError && (
            <SectionMessage appearance="warning" title="Confluence spaces unavailable">
              <Text>{spacesError}</Text>
            </SectionMessage>
          )}
          {!spacesLoading && !spacesError && options.length > 0 && (
            <Stack space="space.050">
              <Text size="small" weight="semibold">Confluence space for the readiness brief</Text>
              <Select
                options={options}
                value={selected}
                onChange={(option) => setSpaceId(option?.value ?? "")}
                placeholder="Choose a Confluence space"
                isDisabled={Boolean(busy)}
              />
            </Stack>
          )}
          {!spacesLoading && !spacesError && options.length === 0 && (
            <SectionMessage appearance="warning" title="No Confluence spaces found">
              <Text>
                Check that Confluence is installed on this site and that you have access to at least
                one space, then reopen this panel.
              </Text>
            </SectionMessage>
          )}
          <Inline space="space.100" alignBlock="center" shouldWrap>
            <Button
              appearance="primary"
              onClick={onConfirm}
              isDisabled={Boolean(busy) || !spaceId}
            >
              {busy ? "Creating…" : "Confirm & create"}
            </Button>
            <Muted>
              {model.approvedCount} approved · {model.dismissedCount} dismissed · nothing is written before you confirm.
            </Muted>
          </Inline>
        </Stack>
      </Box>
    </Stack>
  );
}

function EditRiskPanel({ risk, review, onBack, onSave }) {
  const [summary, setSummary] = useState(review?.summary || risk.title);
  const [description, setDescription] = useState(review?.description || risk.detail);
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [users, setUsers] = useState([]);
  const [assignee, setAssignee] = useState(review?.assignee ?? null);
  const [searchError, setSearchError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);

  const search = async () => {
    const term = query.trim();
    if (!term) return;
    setSearching(true);
    setSearchError(null);
    try {
      const res = await invokeSafe("searchUsers", { query: term });
      const found = res.users ?? [];
      setUsers(found);
      if (found.length === 0) setSearchError("No Jira users matched that search.");
    } catch (err) {
      setSearchError(err?.message ?? String(err));
    } finally {
      setSearching(false);
    }
  };

  const save = async () => {
    setSaving(true);
    setSaveError(null);
    try {
      const ok = await onSave({ summary, description, assignee });
      if (ok === false) setSaveError("Could not save these changes. Try again.");
    } catch (err) {
      setSaveError(err?.message ?? String(err));
    } finally {
      setSaving(false);
    }
  };

  const userOptions = users.map((u) => ({
    label: u.emailAddress ? `${u.displayName} (${u.emailAddress})` : u.displayName,
    value: u.accountId,
  }));
  const selectedUser = userOptions.find((o) => o.value === assignee?.accountId) ?? null;

  return (
    <Stack space="space.200">
      <Inline space="space.075" alignBlock="center">
        <Button appearance="subtle" onClick={onBack} isDisabled={saving}>
          ← Back to review
        </Button>
      </Inline>
      <Stack space="space.050">
        <Heading as="h3" size="medium">Edit risk · {labelForDimension(risk.type)}</Heading>
        <Muted>Changes appear in the Confluence brief and the Jira risk issue created on confirmation.</Muted>
      </Stack>
      {saveError && <ErrorBanner message={saveError} />}
      <Box xcss={styles.card}>
        <Stack space="space.150">
          <Stack space="space.050">
            <Text weight="semibold">Risk summary</Text>
            <Textfield
              value={summary}
              onChange={(event) => setSummary(event?.target?.value ?? "")}
              maxLength={200}
              width="100%"
            />
          </Stack>
          <Stack space="space.050">
            <Text weight="semibold">Risk description</Text>
            <TextArea
              value={description}
              onChange={(event) => setDescription(event?.target?.value ?? "")}
              minimumRows={5}
              maxLength={2000}
            />
          </Stack>
          <Stack space="space.050">
            <Text weight="semibold">Owner (optional)</Text>
            {assignee ? (
              <Inline space="space.100" alignBlock="center">
                <Lozenge appearance="information">Owner: {assignee.displayName}</Lozenge>
                <Button appearance="subtle" onClick={() => setAssignee(null)} isDisabled={saving}>
                  Clear owner
                </Button>
              </Inline>
            ) : (
              <Muted>No owner assigned to the risk issue.</Muted>
            )}
            <Inline space="space.100" alignBlock="center">
              <Textfield
                placeholder="Search Jira users by name or email"
                value={query}
                onChange={(event) => setQuery(event?.target?.value ?? "")}
                isDisabled={searching || saving}
                width="100%"
              />
              <Button appearance="subtle" onClick={search} isDisabled={searching || !query.trim() || saving}>
                {searching ? "Searching…" : "Search"}
              </Button>
            </Inline>
            {searchError && <Muted>{searchError}</Muted>}
            {userOptions.length > 0 && (
              <Select
                options={userOptions}
                value={selectedUser}
                onChange={(option) => {
                  const user = users.find((u) => u.accountId === option?.value);
                  if (user) setAssignee({ accountId: user.accountId, displayName: user.displayName });
                }}
                placeholder="Choose an owner"
              />
            )}
          </Stack>
          <Inline space="space.100">
            <Button
              appearance="primary"
              onClick={save}
              isDisabled={saving || !summary.trim() || !description.trim()}
            >
              {saving ? "Saving…" : "Save changes"}
            </Button>
            <Button appearance="subtle" onClick={onBack} isDisabled={saving}>
              Cancel
            </Button>
          </Inline>
        </Stack>
      </Box>
    </Stack>
  );
}

function DismissRiskPanel({ risk, onBack, onDismiss }) {
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);

  const submit = async () => {
    setSaving(true);
    setSaveError(null);
    try {
      const ok = await onDismiss(reason);
      if (ok === false) setSaveError("Could not dismiss this risk. Try again.");
    } catch (err) {
      setSaveError(err?.message ?? String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Stack space="space.200">
      <Inline space="space.075" alignBlock="center">
        <Button appearance="subtle" onClick={onBack} isDisabled={saving}>
          ← Back to review
        </Button>
      </Inline>
      <Stack space="space.050">
        <Heading as="h3" size="medium">Dismiss risk · {labelForDimension(risk.type)}</Heading>
        <Text>
          Dismissed risks stay in the brief with your reason and do not create a Jira issue. They are
          still tracked for calibration.
        </Text>
      </Stack>
      {saveError && <ErrorBanner message={saveError} />}
      <Box xcss={styles.card}>
        <Stack space="space.150">
          <Stack space="space.050">
            <Text weight="semibold">Reason for dismissing</Text>
            <TextArea
              value={reason}
              onChange={(event) => setReason(event?.target?.value ?? "")}
              placeholder="Why is this risk not relevant or already handled?"
              minimumRows={4}
              maxLength={500}
              isDisabled={saving}
            />
          </Stack>
          <Inline space="space.100">
            <Button appearance="primary" onClick={submit} isDisabled={saving || !reason.trim()}>
              {saving ? "Dismissing…" : "Dismiss risk"}
            </Button>
            <Button appearance="subtle" onClick={onBack} isDisabled={saving}>
              Cancel
            </Button>
          </Inline>
        </Stack>
      </Box>
    </Stack>
  );
}

export default function IssuePanelApp() {
  const productContext = useProductContext();
  const issueKey =
    productContext?.extension?.issue?.key ??
    productContext?.extension?.issueKey ??
    null;
  const issueType =
    productContext?.extension?.issue?.type ??
    productContext?.extension?.issue?.typeName ??
    "";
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
  const [state, setState] = useState(null);
  const [answer, setAnswer] = useState("");
  const [spaces, setSpaces] = useState(null);
  const [spacesError, setSpacesError] = useState(null);
  const [spacesLoading, setSpacesLoading] = useState(false);
  const [spaceId, setSpaceId] = useState("");
  const [editRisk, setEditRisk] = useState(null);
  const [dismissRisk, setDismissRisk] = useState(null);
  const [workspaceOpen, setWorkspaceOpen] = useState(false);

  const session = state?.session ?? null;
  const summary = derivePanelSummary(state);

  const load = useCallback(async () => {
    if (!issueKey) {
      setLoading(false);
      setError("Premortem could not find the Jira issue key. Open this panel from an issue.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await invokeSafe("getEpicState", { epicKey: issueKey });
      setState(res);
    } catch (err) {
      setError(err?.message ?? String(err));
    } finally {
      setLoading(false);
    }
  }, [issueKey]);

  useEffect(() => {
    load();
  }, [load]);

  const questionId = session?.question?.id ?? null;
  useEffect(() => {
    setAnswer("");
    setError(null);
  }, [questionId]);

  const closeWorkspace = useCallback(() => {
    setWorkspaceOpen(false);
    setEditRisk(null);
    setDismissRisk(null);
  }, []);

  const run = useCallback(async (label, fn) => {
    setBusy(label);
    setError(null);
    setNotice(null);
    try {
      return await fn();
    } catch (err) {
      setError(err?.message ?? String(err));
      return null;
    } finally {
      setBusy(null);
    }
  }, []);

  const challenge = async () => {
    const res = await run("Reading the epic and its evidence…", () =>
      invokeSafe("challengeEpic", { epicKey: issueKey }),
    );
    if (res) {
      setState(res);
      if (res.session?.status === "in_challenge") setWorkspaceOpen(true);
    }
  };

  const toggleLlm = async (enabled) => {
    const res = await run(enabled ? "Enabling Forge LLM…" : "Disabling Forge LLM…", () =>
      invokeSafe("setLlmEnabled", { enabled }),
    );
    if (res) {
      setState((prev) =>
        prev ? { ...prev, settings: { ...(prev.settings ?? {}), llmEnabled: res.llmEnabled === true } } : prev,
      );
      setNotice(
        res.llmEnabled
          ? "Forge LLM enabled. New questions and Judge passes will use it when available."
          : "Forge LLM disabled. Deterministic templates and the deterministic Judge are used.",
      );
    }
  };

  const submit = async () => {
    if (!answer.trim()) {
      setError("Write an answer, or skip this question. Blank answers are recorded as unanswered.");
      return;
    }
    const dimension = session?.question?.dimension;
    if (!dimension) return;
    const res = await run("Judging your answer…", () =>
      invokeSafe("submitAnswer", { epicKey: issueKey, dimension, answer }),
    );
    if (res) setState(res);
  };

  const skip = async () => {
    const res = await run("Recording this as unanswered…", () =>
      invokeSafe("skipQuestion", { epicKey: issueKey }),
    );
    if (res) setState(res);
  };

  const next = async () => {
    const res = await run("Moving to the next question…", () =>
      invokeSafe("nextQuestion", { epicKey: issueKey }),
    );
    if (res) setState(res);
  };

  const saveReview = async (type, patch) => {
    const res = await run("Saving risk review…", () =>
      invokeSafe("saveRiskReview", { epicKey: issueKey, type, ...patch }),
    );
    if (res) {
      setState(res);
      return true;
    }
    return false;
  };

  const confirm = async () => {
    if (!spaceId) {
      setError("Choose a Confluence space for the readiness brief first.");
      return;
    }
    const res = await run("Creating the Confluence brief and Jira risk issues…", () =>
      invokeSafe("confirmReview", { epicKey: issueKey, spaceId }),
    );
    if (res) {
      setState(res);
      setWorkspaceOpen(false);
      setEditRisk(null);
      setDismissRisk(null);
      setNotice("Readiness brief and risk issues created.");
    }
  };

  const checkCalibration = async () => {
    const res = await run("Checking whether this epic has closed…", () =>
      invokeSafe("runCalibration", { epicKey: issueKey }),
    );
    if (res) {
      const graded = res.graded ?? 0;
      const pending = res.pending ?? 0;
      setNotice(
        graded > 0
          ? `Graded ${graded} prediction${graded === 1 ? "" : "s"}.`
          : pending > 0
            ? "Still pending: the epic is open or its post-release window has not elapsed."
            : "Nothing new to grade yet.",
      );
      await load();
    }
  };

  const needsSpaces = Boolean(
    session && session.status === "briefed" && !session.confirm?.completed,
  );

  useEffect(() => {
    if (!needsSpaces) return;
    let cancelled = false;
    setSpacesLoading(true);
    setSpacesError(null);
    (async () => {
      try {
        const res = await invokeSafe("listSpaces", {});
        if (cancelled) return;
        const found = res.spaces ?? [];
        setSpaces(found);
        if (found.length === 1) setSpaceId(found[0].id);
      } catch (err) {
        if (cancelled) return;
        setSpacesError(err?.message ?? String(err));
        setSpaces([]);
      } finally {
        if (!cancelled) setSpacesLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [needsSpaces]);

  const showWorkspace =
    workspaceOpen &&
    session &&
    (session.status === "in_challenge" || (session.status === "briefed" && !session.confirm?.completed));

  const workspaceTitle = editRisk
    ? `Edit risk · ${labelForDimension(editRisk.type)}`
    : dismissRisk
      ? `Dismiss risk · ${labelForDimension(dismissRisk.type)}`
      : session?.status === "in_challenge"
        ? `Premortem challenge · ${issueKey}`
        : `Review risks · ${issueKey}`;

  return (
    <Stack space="space.150">
      <PanelHeader
        title="Premortem"
        subtitle="Epic risk review"
        statusLabel={summary?.statusLabel}
        statusAppearance={summary?.statusAppearance ?? "default"}
        modeLabel={summary?.modeLabel}
      />

      <ErrorBanner message={error} />
      <Notice message={notice} />
      {busy && <Working label={busy} />}

      {loading && !state && <LoadingCard />}

      {state && summary?.phase === "not_challenged" && (
        <OnboardingPanel
          state={state}
          summary={summary}
          issueType={issueType}
          onChallenge={challenge}
          busy={busy}
          onToggleLlm={toggleLlm}
        />
      )}

      {state && summary?.phase === "interview" && session && (
        <InterviewPanel session={session} summary={summary} onOpen={() => setWorkspaceOpen(true)} busy={busy} />
      )}

      {state && summary?.phase === "review" && session && (
        <ReviewPanel summary={summary} onOpen={() => setWorkspaceOpen(true)} busy={busy} />
      )}

      {state && (summary?.phase === "tracking" || summary?.phase === "graded") && session && (
        <TrackingPanel
          session={session}
          summary={summary}
          origin={origin}
          onCheckCalibration={checkCalibration}
          busy={busy}
        />
      )}

      <ModalTransition>
        {showWorkspace && (
          <Modal title={workspaceTitle} width="fullscreen" onClose={closeWorkspace}>
            <Box xcss={styles.modalBody}>
              <Stack space="space.200">
                {editRisk ? (
                  <EditRiskPanel
                    risk={editRisk}
                    review={session.review?.[editRisk.type]}
                    onBack={() => setEditRisk(null)}
                    onSave={async (patch) => {
                      const ok = await saveReview(editRisk.type, patch);
                      if (ok) setEditRisk(null);
                      return ok;
                    }}
                  />
                ) : dismissRisk ? (
                  <DismissRiskPanel
                    risk={dismissRisk}
                    onBack={() => setDismissRisk(null)}
                    onDismiss={async (reason) => {
                      const ok = await saveReview(dismissRisk.type, {
                        decision: "dismissed",
                        dismissalReason: reason,
                      });
                      if (ok) setDismissRisk(null);
                      return ok;
                    }}
                  />
                ) : session.status === "in_challenge" ? (
                  <InterviewWorkspace
                    session={session}
                    answer={answer}
                    setAnswer={setAnswer}
                    onSubmit={submit}
                    onSkip={skip}
                    onNext={next}
                    busy={busy}
                  />
                ) : (
                  <ReviewWorkspace
                    session={session}
                    spaces={spaces}
                    spacesError={spacesError}
                    spacesLoading={spacesLoading}
                    spaceId={spaceId}
                    setSpaceId={setSpaceId}
                    onSaveReview={saveReview}
                    onConfirm={confirm}
                    onEditRisk={setEditRisk}
                    onDismissRisk={setDismissRisk}
                    busy={busy}
                  />
                )}
              </Stack>
            </Box>
          </Modal>
        )}
      </ModalTransition>
    </Stack>
  );
}
