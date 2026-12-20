import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Box,
  Button,
  Heading,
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
  OutcomeBadge,
  TierBadge,
  VerdictBadge,
  Working,
  briefPageUrl,
  formatLift,
  formatPct,
  invokeSafe,
  styles,
} from "./ui.jsx";

const CHALLENGE_STAGES = ["1. Evidence", "2. Interview", "3. Review", "4. Track record"];

function stageIndexFor(session) {
  if (!session) return 0;
  if (session.status === "in_challenge") return 1;
  if (session.status === "briefed") return 2;
  return 3;
}

function StageFlow({ session }) {
  const current = stageIndexFor(session);
  return (
    <Box xcss={styles.subtle}>
      <Stack space="space.050">
        <Muted>Challenge stages</Muted>
        <Inline space="space.050" shouldWrap>
          {CHALLENGE_STAGES.map((label, index) => (
            <Lozenge
              key={label}
              appearance={index === current ? "information" : index < current ? "success" : "default"}
            >
              {index < current ? "✓ " : index === current ? "● " : "○ "}
              {label}
            </Lozenge>
          ))}
        </Inline>
      </Stack>
    </Box>
  );
}

function Onboarding({ issueType, state, onChallenge, busy, llmEnabled = false, onToggleLlm }) {
  const history = state?.history ?? { total: 0, bySource: {} };
  const backtest = state?.backtest ?? null;
  const isEpic = !issueType || /epic/i.test(String(issueType));
  const total = history.total ?? 0;
  const publicCount = history.bySource?.["public-dataset"] ?? 0;
  const liveCount = history.bySource?.["jira-live"] ?? 0;
  return (
    <Stack space="space.150">
      <Box xcss={styles.card}>
        <Stack space="space.150">
          <Stack space="space.050">
            <Heading as="h3" size="small">Cross-examine this epic before work starts</Heading>
            <Text>
              Premortem compares this epic with your organization&apos;s own closed epics, asks one
              evidence-backed question for each risk dimension, and grades every answer strictly.
              It then tracks whether its predictions came true.
            </Text>
          </Stack>
          <Box xcss={styles.subtle}>
            <Stack space="space.050">
              <Text size="small" weight="semibold">What happens when you challenge</Text>
              <Muted>1. Premortem reads this epic and finds comparable closed epics — or runs structural checks if there are not enough.</Muted>
              <Muted>2. It asks five strict questions (dependencies, scope, ownership, rollback, testing) and rejects vague answers.</Muted>
              <Muted>3. You review proposed risks; Confirm &amp; create writes the Confluence brief and Jira risk issues, then tracks predictions until grading.</Muted>
            </Stack>
          </Box>
          {!isEpic && (
            <SectionMessage appearance="information" title="Not an epic">
              <Text>
                This issue is a {String(issueType)}. Premortem is designed for epics; you can still
                run a challenge on it using its children.
              </Text>
            </SectionMessage>
          )}
          <Inline space="space.100" shouldWrap>
            <Lozenge appearance={total > 0 ? "success" : "warning"}>
              {total} closed epic{total === 1 ? "" : "s"} in history
            </Lozenge>
            <Lozenge appearance="default">{publicCount} public backtest</Lozenge>
            <Lozenge appearance="default">{liveCount} site history</Lozenge>
            {backtest?.overall?.precision != null && (
              <Lozenge appearance="information">
                Backtest precision {formatPct(backtest.overall.precision)} · lift{" "}
                {formatLift(backtest.overall.lift)}
              </Lozenge>
            )}
          </Inline>
          {total === 0 && (
            <SectionMessage appearance="information" title="No closed-epic history yet">
              <Text>
                Premortem will run structural checks only until history exists. Open the
                project&apos;s Premortem track record page to import the public backtest data or
                backfill closed epics from this Jira project.
              </Text>
            </SectionMessage>
          )}
          <Stack space="space.050">
            <Inline space="space.100" alignBlock="center" shouldWrap>
              <Toggle
                id="premortem-llm-toggle"
                isChecked={Boolean(llmEnabled)}
                onChange={(event) => onToggleLlm(Boolean(event?.target?.checked))}
                isDisabled={Boolean(busy)}
                label="Use Forge LLM for question phrasing and Judge nuance"
              />
              <Text weight="semibold">Use Forge LLM (optional, off by default)</Text>
            </Inline>
            <Muted>
              When off, questions use deterministic templates and the Judge uses its deterministic
              gate, so no Forge LLM usage is incurred. When on, the app phrases questions and
              reviews answers with Atlassian-hosted Claude under the same citation guard and
              deterministic checks.
            </Muted>
          </Stack>
          <Inline space="space.100" alignBlock="center" shouldWrap>
            <Button appearance="primary" onClick={onChallenge} isDisabled={Boolean(busy)}>
              Challenge this epic
            </Button>
            <Muted>
              Read-only until you confirm. Nothing is created in Jira or Confluence before then.
            </Muted>
          </Inline>
        </Stack>
      </Box>
    </Stack>
  );
}

function ChallengeView({ session, answer, setAnswer, onSubmit, onSkip, onNext, busy, origin, llmEnabled = false }) {
  const question = session.question;
  const verdict = question ? session.verdicts?.[question.dimension] ?? null : null;
  const notAccepted = verdict && verdict.verdict !== "accepted";
  const progressValue = session.progress.total > 0 ? session.progress.answered / session.progress.total : 0;
  const epicUrl = session.epic?.sourceUrl || (origin && session.epicKey ? `${origin}/browse/${session.epicKey}` : null);
  return (
    <Stack space="space.150">
      <Box xcss={styles.subtle}>
        <Stack space="space.100">
          <Inline spread="space-between" alignBlock="center" shouldWrap>
            <Text weight="semibold">
              Readiness interview · {session.progress.accepted} of {session.progress.total} accepted
            </Text>
            <Muted>
              {session.progress.answered} of {session.progress.total} answered
            </Muted>
          </Inline>
          <ProgressBar value={progressValue} ariaLabel="Questions answered" />
          <Inline space="space.050" shouldWrap>
            {session.dimensions.map((d) => (
              <DimensionStateLozenge key={d.dimension} dimension={d.dimension} label={d.label} state={d.state} />
            ))}
          </Inline>
          <Muted>
            Evidence: {session.evidence.sourceLabel} · {session.evidence.history.shortlistCount ?? 0}{" "}
            comparable closed epic{session.evidence.history.shortlistCount === 1 ? "" : "s"} ·{" "}
            {session.evidence.history.totalClosed ?? 0} closed epics in history
          </Muted>
          {session.graphContext && (
            <Muted>
              Connected context verified via Teamwork Graph: {session.graphContext.issueType ?? "issue"}
              {session.graphContext.status ? ` · ${session.graphContext.status}` : ""}
              {session.graphContext.assignee ? ` · assignee ${session.graphContext.assignee}` : ""}
            </Muted>
          )}
        </Stack>
      </Box>

      {question ? (
        <Box xcss={styles.card}>
          <Stack space="space.150">
            <Inline space="space.075" alignBlock="center" shouldWrap>
              <Lozenge appearance="information">
                Question {session.progress.currentIndex + 1} of {session.progress.total}
              </Lozenge>
              <Lozenge appearance="default">
                {session.dimensions.find((d) => d.dimension === question.dimension)?.label ?? question.dimension}
              </Lozenge>
              {session.mode === "structural" && <Lozenge appearance="warning">Structural check</Lozenge>}
              {question.source === "template" && (
                <Muted>
                  {llmEnabled
                    ? "Template question (LLM fallback)"
                    : "Deterministic template question (Forge LLM off)"}
                </Muted>
              )}
            </Inline>

            <Heading as="h3" size="medium">{question.text}</Heading>

            {question.citations?.length > 0 && (
              <Box xcss={styles.subtle}>
                <Stack space="space.075">
                  <Text size="small" weight="semibold">Evidence behind this question</Text>
                  <CitationList citations={question.citations} />
                </Stack>
              </Box>
            )}

            {session.mode === "structural" && question.citations?.length === 0 && (
              <Muted>
                Insufficient comparable history: this is a structural check, not a historical failure
                rate.
              </Muted>
            )}

            {notAccepted && (
              <SectionMessage
                appearance="warning"
                title={verdict.verdict === "unanswered" ? "Unanswered — stays flagged" : "Vague — not accepted"}
              >
                <Text>{verdict.reason}</Text>
              </SectionMessage>
            )}
            {verdict && verdict.verdict === "accepted" && (
              <SectionMessage appearance="success" title="Accepted">
                <Text>{verdict.reason}</Text>
              </SectionMessage>
            )}

            <Stack space="space.075">
              <Text weight="semibold">Your answer</Text>
              <TextArea
                value={answer}
                onChange={(event) => setAnswer(event?.target?.value ?? "")}
                placeholder="Name a specific owner, a concrete future date, or a named mechanism (ticket key, page, feature flag, runbook, test suite). Vague intent is not accepted."
                minimumRows={4}
                maxLength={6000}
                isDisabled={Boolean(busy)}
              />
              <Muted>
                Accepted only with a verified person, a concrete date that is not in the past, or a
                named mechanism. A longer answer never scores higher.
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

      <Inline space="space.075" alignBlock="center" shouldWrap>
        <Muted>Epic: {session.epic?.title ?? session.epicKey}</Muted>
        {epicUrl && (
          <Link href={epicUrl} openNewTab>
            Open {session.epicKey} in Jira
          </Link>
        )}
      </Inline>
    </Stack>
  );
}

function RiskReviewCard({ risk, review, tier, onEdit, onDismiss, onRestore, busy }) {
  const decision = review?.decision ?? "approved";
  const dismissed = decision === "dismissed";
  const summary = review?.summary || risk.title;
  const description = review?.description || risk.detail;
  return (
    <Box xcss={styles.subtle}>
      <Stack space="space.100">
        <Inline space="space.075" alignBlock="center" shouldWrap>
          <Lozenge appearance={risk.basis === "precedent" ? "information" : "default"}>
            {risk.basis === "precedent"
              ? `Precedent · ${formatPct(risk.rate)} of ${risk.nEvaluable} comparable epics`
              : "Structural · no precedent"}
          </Lozenge>
          <TierBadge tier={tier ?? risk.tier} />
          <Lozenge appearance={dismissed ? "removed" : "success"}>
            {dismissed ? "Dismissed" : "Approved"}
          </Lozenge>
        </Inline>
        <Text weight="semibold">{summary}</Text>
        <Text size="small">{description}</Text>
        {risk.basis === "precedent" && (
          <Muted>
            {risk.nHits ?? 0} hit{(risk.nHits ?? 0) === 1 ? "" : "s"}, {risk.nMisses ?? 0} miss
            {(risk.nMisses ?? 0) === 1 ? "" : "es"}, {risk.nUnknown ?? 0} unknown. Unknown is never
            counted as a hit.
          </Muted>
        )}
        {risk.citations?.length > 0 && (
          <Box xcss={styles.card}>
            <Stack space="space.050">
              <Text size="small" weight="semibold">Evidence</Text>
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
        {review?.assignee?.displayName && (
          <Muted>Proposed owner: {review.assignee.displayName}</Muted>
        )}
        {dismissed && <Muted>Dismissal reason: {review.dismissalReason}</Muted>}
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

function ReviewView({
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
  const risks = session.risks ?? [];
  const approvedCount = risks.filter(
    (r) => (session.review?.[r.type]?.decision ?? "approved") === "approved",
  ).length;
  const dismissedCount = risks.filter((r) => session.review?.[r.type]?.decision === "dismissed").length;
  const options = (spaces ?? []).map((s) => ({
    label: s.key ? `${s.name} (${s.key})` : s.name,
    value: s.id,
  }));
  const selected = options.find((o) => o.value === spaceId) ?? null;
  return (
    <Stack space="space.150">
      <Box xcss={styles.card}>
        <Stack space="space.100">
          <Inline spread="space-between" alignBlock="center" shouldWrap>
            <Heading as="h3" size="small">Readiness summary</Heading>
            <Lozenge appearance={session.evidence.mode === "precedent" ? "information" : "warning"}>
              {session.evidence.mode === "precedent"
                ? "Precedent-based"
                : "Structural only: insufficient precedent"}
            </Lozenge>
          </Inline>
          <Muted>
            {session.evidence.sourceLabel} · {session.evidence.history.shortlistCount ?? 0} comparable
            closed epic{session.evidence.history.shortlistCount === 1 ? "" : "s"} ·{" "}
            {session.evidence.history.totalClosed ?? 0} closed epics in history
          </Muted>
          {session.graphContext && (
            <Muted>
              Connected context verified via Teamwork Graph: {session.graphContext.issueType ?? "issue"}
              {session.graphContext.status ? ` · ${session.graphContext.status}` : ""}
              {session.graphContext.assignee ? ` · assignee ${session.graphContext.assignee}` : ""}
            </Muted>
          )}
          {session.dimensions.map((d) => {
            const v = session.verdicts?.[d.dimension] ?? null;
            return (
              <Inline key={d.dimension} space="space.100" alignBlock="center" shouldWrap>
                <Lozenge appearance={d.state === "accepted" ? "success" : d.state === "unanswered" ? "danger" : "warning"}>
                  {d.state === "accepted" ? "1/1" : "0/1"}
                </Lozenge>
                <Text weight="semibold">{d.label}</Text>
                <VerdictBadge verdict={v?.verdict} />
                <Muted>{v?.reason ?? "Not answered."}</Muted>
              </Inline>
            );
          })}
        </Stack>
      </Box>

      <Box xcss={styles.card}>
        <Stack space="space.150">
          <Stack space="space.050">
            <Heading as="h3" size="small">Review proposed risks ({risks.length})</Heading>
            <Muted>
              Approve, edit, or dismiss each risk. Dismissing requires a reason. Only approved risks
              become Jira issues; everything is recorded in the Confluence brief.
            </Muted>
          </Stack>
          {risks.map((risk) => (
            <RiskReviewCard
              key={risk.type}
              risk={risk}
              review={session.review?.[risk.type]}
              tier={session.tierByType?.[risk.type]}
              onEdit={() => onEditRisk(risk)}
              onDismiss={() => onDismissRisk(risk)}
              onRestore={() => onSaveReview(risk.type, { decision: "approved" })}
              busy={busy}
            />
          ))}
          {risks.length === 0 && (
            <SectionMessage appearance="information" title="No risks were flagged">
              <Text>
                None of the five dimensions crossed the flag threshold for this epic. You can still
                write the brief; it will record the review and any open items.
              </Text>
            </SectionMessage>
          )}
        </Stack>
      </Box>

      <Box xcss={styles.card}>
        <Stack space="space.150">
          <Stack space="space.050">
            <Heading as="h3" size="small">Confirm and create</Heading>
            <Text>
              Confirming writes the readiness brief to Confluence and creates{" "}
              {approvedCount} risk issue{approvedCount === 1 ? "" : "s"} in {session.projectKey}.
              Nothing is created until you click confirm.
            </Text>
          </Stack>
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
              <Text weight="semibold">Confluence space for the readiness brief</Text>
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
                Premortem could not see any Confluence spaces. Check that the app has permission to
                read Confluence spaces, then reopen this panel.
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
              {approvedCount} approved · {dismissedCount} dismissed
            </Muted>
          </Inline>
        </Stack>
      </Box>
    </Stack>
  );
}

function TrackingView({ session, origin, onCheckCalibration, busy, issueKey }) {
  const confirm = session.confirm;
  const pageUrl = briefPageUrl(confirm, origin);
  const predictions = session.predictions ?? [];
  const gradedCount = predictions.filter((p) => p.outcome).length;
  const createdIssues = confirm?.createdIssues ?? [];
  return (
    <Stack space="space.150">
      <SectionMessage appearance="success" title="Readiness brief created">
        <Stack space="space.075">
          {pageUrl && (
            <Text>
              Confluence brief:{" "}
              <Link href={pageUrl} openNewTab>
                Open readiness brief
              </Link>
            </Text>
          )}
          {createdIssues.length > 0 && <Text>Created risk issues:</Text>}
          {createdIssues.length > 0 && (
            <Inline space="space.100" shouldWrap>
              {createdIssues.map((issue) =>
                issue.url ? (
                  <Link key={issue.key} href={issue.url} openNewTab>
                    {issue.key}
                  </Link>
                ) : (
                  <Text key={issue.key}>{issue.key}</Text>
                ),
              )}
            </Inline>
          )}
          {createdIssues.length === 0 && (
            <Text>No Jira risk issues were approved; the brief records the review.</Text>
          )}
        </Stack>
      </SectionMessage>

      <Box xcss={styles.card}>
        <Stack space="space.100">
          <Inline spread="space-between" alignBlock="center" shouldWrap>
            <Heading as="h3" size="small">Tracked predictions</Heading>
            <Lozenge appearance={gradedCount === predictions.length && predictions.length > 0 ? "success" : "inprogress"}>
              {gradedCount} of {predictions.length} graded
            </Lozenge>
          </Inline>
          <Muted>
            Premortem grades each prediction hit, miss, or unknown using the same deterministic
            outcome signals as the backtest. Unknown is never counted as a hit. Pending rows are
            graded when the epic closes or the post-release window elapses.
          </Muted>
          {predictions.map((p) => (
            <Box key={p.riskType} xcss={styles.subtle}>
              <Stack space="space.050">
                <Inline space="space.075" alignBlock="center" shouldWrap>
                  <OutcomeBadge outcome={p.outcome} pendingReason={p.pendingReason} />
                  <Text weight="semibold">{p.title ?? p.riskType}</Text>
                  <Lozenge appearance={p.basis === "precedent" ? "information" : "default"}>
                    {p.basis === "precedent"
                      ? `Precedent · ${formatPct(p.rate)} of ${p.nEvaluable}`
                      : "Structural"}
                  </Lozenge>
                </Inline>
                <Text size="small">{p.detail}</Text>
                {p.outcome ? (
                  <Text size="small">
                    {p.outcome === "unknown"
                      ? "Unknown — not counted as a hit. "
                      : p.outcome === "hit"
                        ? "Prediction came true. "
                        : "Prediction did not come true. "}
                    {p.outcomeReason ?? ""}
                  </Text>
                ) : (
                  <Muted>{p.pendingReason ?? "Waiting for the epic to close."}</Muted>
                )}
              </Stack>
            </Box>
          ))}
          {predictions.length === 0 && (
            <Text>No predictions were stored for this epic, so there is nothing to calibrate yet.</Text>
          )}
          {predictions.length > 0 && gradedCount < predictions.length && (
            <Inline space="space.100" alignBlock="center" shouldWrap>
              <Button appearance="subtle" onClick={onCheckCalibration} isDisabled={Boolean(busy)}>
                {busy ? "Checking…" : "Check calibration now"}
              </Button>
              <Muted>
                Calibration also runs hourly and whenever the epic is updated. Unknown counts stay
                visible and are excluded from the hit rate.
              </Muted>
            </Inline>
          )}
          {predictions.length > 0 && gradedCount === predictions.length && (
            <Text size="small">
              All predictions are graded. The project&apos;s Premortem track record page accumulates
              outcomes across epics and compares hit rates with base rates.
            </Text>
          )}
        </Stack>
      </Box>
    </Stack>
  );
}

function EditRiskModal({ risk, review, onClose, onSave }) {
  const [summary, setSummary] = useState(review?.summary || risk.title);
  const [description, setDescription] = useState(review?.description || risk.detail);
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [users, setUsers] = useState([]);
  const [assignee, setAssignee] = useState(review?.assignee ?? null);
  const [searchError, setSearchError] = useState(null);
  const [saving, setSaving] = useState(false);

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
    try {
      await onSave({ summary, description, assignee });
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
    <Modal title={`Edit risk: ${risk.type}`} onClose={onClose} width="medium">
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
              <Button appearance="subtle" onClick={() => setAssignee(null)}>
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
              isDisabled={searching}
              width="100%"
            />
            <Button appearance="subtle" onClick={search} isDisabled={searching || !query.trim()}>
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
          <Button appearance="subtle" onClick={onClose} isDisabled={saving}>
            Cancel
          </Button>
        </Inline>
      </Stack>
    </Modal>
  );
}

function DismissRiskModal({ risk, onClose, onDismiss }) {
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const submit = async () => {
    setSaving(true);
    try {
      await onDismiss(reason);
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal title={`Dismiss risk: ${risk.type}`} onClose={onClose} width="small">
      <Stack space="space.150">
        <Text>
          Dismissing keeps this risk in the brief as a dismissed item with your reason. It will not
          create a Jira issue. It is still tracked for calibration.
        </Text>
        <Stack space="space.050">
          <Text weight="semibold">Reason for dismissing</Text>
          <TextArea
            value={reason}
            onChange={(event) => setReason(event?.target?.value ?? "")}
            placeholder="Why is this risk not relevant or already handled?"
            minimumRows={3}
            maxLength={500}
          />
        </Stack>
        <Inline space="space.100">
          <Button appearance="primary" onClick={submit} isDisabled={saving || !reason.trim()}>
            {saving ? "Dismissing…" : "Dismiss risk"}
          </Button>
          <Button appearance="subtle" onClick={onClose} isDisabled={saving}>
            Cancel
          </Button>
        </Inline>
      </Stack>
    </Modal>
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

  const session = state?.session ?? null;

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
    const res = await run("Reading the epic, its children and linked evidence…", () =>
      invokeSafe("challengeEpic", { epicKey: issueKey }),
    );
    if (res) setState(res);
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
          ? "Forge LLM enabled for this installation. New questions and Judge passes will use it; existing questions are unchanged."
          : "Forge LLM disabled. Question generation and the Judge now use deterministic rules only.",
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
    const res = await run("Writing the Confluence brief and creating Jira risk issues…", () =>
      invokeSafe("confirmReview", { epicKey: issueKey, spaceId }),
    );
    if (res) {
      setState(res);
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

  if (loading) {
    return (
      <Box xcss={styles.card}>
        <Inline space="space.100" alignBlock="center">
          <Spinner size="small" label="Loading Premortem" />
          <Text>Loading Premortem…</Text>
        </Inline>
      </Box>
    );
  }

  return (
    <Stack space="space.150">
      <Inline spread="space-between" alignBlock="center" shouldWrap>
        <Stack space="space.025">
          <Heading as="h2" size="small">Premortem</Heading>
          <Muted>Catch repeat failures before they ship</Muted>
        </Stack>
        {session && (
          <Inline space="space.050" shouldWrap>
            <Lozenge appearance={session.mode === "precedent" ? "information" : "warning"}>
              {session.mode === "precedent" ? "Precedent-based" : "Structural only"}
            </Lozenge>
            <Lozenge appearance="default">Live</Lozenge>
            <Lozenge appearance="new">
              {session.status === "in_challenge"
                ? "Interview"
                : session.status === "briefed"
                  ? "Review"
                  : session.status === "tracking"
                    ? "Tracking"
                    : "Graded"}
            </Lozenge>
          </Inline>
        )}
      </Inline>

      <StageFlow session={session} />

      <ErrorBanner message={error} />
      {notice && (
        <SectionMessage appearance="success" title="Done">
          <Text>{notice}</Text>
        </SectionMessage>
      )}
      {busy && <Working label={busy} />}

      {!state && !error && (
        <Box xcss={styles.card}>
          <Inline space="space.100" alignBlock="center">
            <Spinner size="small" />
            <Text>Loading Premortem…</Text>
          </Inline>
        </Box>
      )}

      {state && !session && (
        <Onboarding
          issueType={issueType}
          state={state}
          onChallenge={challenge}
          busy={busy}
          llmEnabled={state.settings?.llmEnabled === true}
          onToggleLlm={toggleLlm}
        />
      )}

      {session && session.status === "in_challenge" && (
        <ChallengeView
          session={session}
          answer={answer}
          setAnswer={setAnswer}
          onSubmit={submit}
          onSkip={skip}
          onNext={next}
          busy={busy}
          origin={origin}
          llmEnabled={state.settings?.llmEnabled === true}
        />
      )}

      {session && session.status === "briefed" && !session.confirm?.completed && (
        <ReviewView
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

      {session && (session.status === "tracking" || session.status === "graded") && (
        <TrackingView
          session={session}
          origin={origin}
          onCheckCalibration={checkCalibration}
          busy={busy}
          issueKey={issueKey}
        />
      )}

      <ModalTransition>
        {editRisk && session && (
          <EditRiskModal
            risk={editRisk}
            review={session.review?.[editRisk.type]}
            onClose={() => setEditRisk(null)}
            onSave={async (patch) => {
              const ok = await saveReview(editRisk.type, patch);
              if (ok) setEditRisk(null);
            }}
          />
        )}
        {dismissRisk && (
          <DismissRiskModal
            risk={dismissRisk}
            onClose={() => setDismissRisk(null)}
            onDismiss={async (reason) => {
              const ok = await saveReview(dismissRisk.type, {
                decision: "dismissed",
                dismissalReason: reason,
              });
              if (ok) setDismissRisk(null);
            }}
          />
        )}
      </ModalTransition>
    </Stack>
  );
}
