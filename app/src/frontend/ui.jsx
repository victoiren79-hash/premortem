import React from "react";
import {
  Box,
  Heading,
  Icon,
  Inline,
  Link,
  Lozenge,
  ProgressBar,
  SectionMessage,
  Spinner,
  Stack,
  Text,
  xcss,
} from "@forge/react";
import { invoke } from "@forge/bridge";

export const styles = {
  surface: xcss({
    backgroundColor: "color.background.neutral",
    borderRadius: "radius.medium",
    padding: "space.200",
    borderColor: "color.border",
    borderStyle: "solid",
    borderWidth: "border.width",
  }),
  card: xcss({
    backgroundColor: "color.background.neutral",
    borderRadius: "radius.medium",
    padding: "space.200",
    borderColor: "color.border",
    borderStyle: "solid",
    borderWidth: "border.width",
  }),
  subtle: xcss({
    backgroundColor: "color.background.neutral.subtle",
    borderRadius: "radius.small",
    padding: "space.150",
  }),
  inset: xcss({
    backgroundColor: "color.background.neutral.subtle",
    borderRadius: "radius.small",
    padding: "space.100",
  }),
  selected: xcss({
    backgroundColor: "color.background.selected",
    borderRadius: "radius.small",
    padding: "space.150",
  }),
  modalBody: xcss({
    padding: "space.300",
  }),
};

export function Card({ children, subtle = false, inset = false }) {
  return (
    <Box xcss={inset ? styles.inset : subtle ? styles.subtle : styles.card}>
      <Stack space="space.100">{children}</Stack>
    </Box>
  );
}

export function Muted({ children, ...rest }) {
  return (
    <Text size="small" color="color.text.subtle" {...rest}>
      {children}
    </Text>
  );
}

export function AppMark({ label = "Premortem" }) {
  return (
    <Inline space="space.075" alignBlock="center">
      <Icon glyph="shield" label="" size="small" />
      <Text weight="semibold">{label}</Text>
    </Inline>
  );
}

export function PanelHeader({ title, subtitle, statusLabel, statusAppearance = "default", modeLabel, right }) {
  return (
    <Inline spread="space-between" alignBlock="center" shouldWrap>
      <Inline space="space.100" alignBlock="center">
        <Icon glyph="shield" label="" size="medium" />
        <Stack space="space.025">
          <Heading as="h2" size="small">{title}</Heading>
          {subtitle ? <Muted>{subtitle}</Muted> : null}
        </Stack>
      </Inline>
      <Inline space="space.050" shouldWrap alignBlock="center">
        {modeLabel ? <Lozenge appearance="default">{modeLabel}</Lozenge> : null}
        {statusLabel ? <Lozenge appearance={statusAppearance}>{statusLabel}</Lozenge> : null}
        {right}
      </Inline>
    </Inline>
  );
}

export function SectionHeader({ title, subtitle, action }) {
  return (
    <Inline spread="space-between" alignBlock="center" shouldWrap>
      <Stack space="space.025">
        <Heading as="h3" size="small">{title}</Heading>
        {subtitle ? <Muted>{subtitle}</Muted> : null}
      </Stack>
      {action}
    </Inline>
  );
}

export function Working({ label }) {
  return (
    <SectionMessage appearance="information" title="Working">
      <Inline space="space.100" alignBlock="center">
        <Spinner size="small" label={label} />
        <Text>{label}</Text>
      </Inline>
    </SectionMessage>
  );
}

export function ErrorBanner({ message, title = "Premortem could not complete that action" }) {
  if (!message) return null;
  return (
    <SectionMessage appearance="error" title={title}>
      <Text>{message}</Text>
    </SectionMessage>
  );
}

export function Notice({ message, title = "Done" }) {
  if (!message) return null;
  return (
    <SectionMessage appearance="success" title={title}>
      <Text>{message}</Text>
    </SectionMessage>
  );
}

export function formatPct(value, digits = 0) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return "—";
  return `${(Number(value) * 100).toFixed(digits)}%`;
}

export function formatLift(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return "—";
  return `${Number(value).toFixed(2)}×`;
}

export function formatDate(value) {
  if (!value) return "—";
  const t = Date.parse(value);
  if (!Number.isFinite(t)) return String(value);
  return new Date(t).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });
}

export function tierMeta(tier) {
  switch (tier) {
    case "reliable":
      return { label: "Reliable", appearance: "success" };
    case "weak":
      return { label: "Weak", appearance: "warning" };
    default:
      return { label: "Unproven", appearance: "default" };
  }
}

export function TierBadge({ tier }) {
  if (!tier) return null;
  const meta = tierMeta(tier);
  return <Lozenge appearance={meta.appearance}>{meta.label}</Lozenge>;
}

export function OutcomeBadge({ outcome, pendingReason }) {
  if (outcome === "hit") return <Lozenge appearance="success">Hit</Lozenge>;
  if (outcome === "miss") return <Lozenge appearance="removed">Miss</Lozenge>;
  if (outcome === "unknown") return <Lozenge appearance="warning">Unknown</Lozenge>;
  return <Lozenge appearance="default">{pendingReason ? "Pending" : "Not graded"}</Lozenge>;
}

export function VerdictBadge({ verdict }) {
  if (verdict === "accepted") return <Lozenge appearance="success">Accepted</Lozenge>;
  if (verdict === "vague") return <Lozenge appearance="warning">Vague</Lozenge>;
  if (verdict === "unanswered") return <Lozenge appearance="danger">Unanswered</Lozenge>;
  return <Lozenge appearance="default">Pending</Lozenge>;
}

export function DimensionStateLozenge({ dimension, label, state }) {
  const appearance =
    state === "accepted"
      ? "success"
      : state === "flagged" || state === "vague"
        ? "warning"
        : state === "unanswered"
          ? "danger"
          : state === "current"
            ? "information"
            : "default";
  const text =
    state === "accepted"
      ? "Accepted"
      : state === "flagged" || state === "vague"
        ? "Needs work"
        : state === "unanswered"
          ? "Unanswered"
          : state === "current"
            ? "Current"
            : "Pending";
  return (
    <Lozenge appearance={appearance}>
      {label ?? dimension}: {text}
    </Lozenge>
  );
}

export function CitationList({ citations }) {
  if (!citations || citations.length === 0) return null;
  return (
    <Stack space="space.050">
      {citations.map((c, index) => (
        <Inline key={`${c.key}-${index}`} space="space.075" alignBlock="center" shouldWrap>
          {c.url ? (
            <Link href={c.url} openNewTab>
              {c.key}
            </Link>
          ) : (
            <Text weight="semibold">{c.key}</Text>
          )}
          {c.signal ? <Muted>{c.signal}</Muted> : null}
        </Inline>
      ))}
    </Stack>
  );
}

export function ConfidenceBar({ label, value, hint }) {
  const numeric =
    value === null || value === undefined || Number.isNaN(Number(value))
      ? null
      : Math.max(0, Math.min(1, Number(value)));
  return (
    <Stack space="space.025">
      <Inline spread="space-between" alignBlock="center">
        <Text size="small" weight="semibold">{label}</Text>
        <Text size="small">{formatPct(numeric)}</Text>
      </Inline>
      {numeric !== null ? (
        <ProgressBar value={numeric} ariaLabel={label} />
      ) : (
        <Muted>No evaluable predictions yet</Muted>
      )}
      {hint ? <Muted>{hint}</Muted> : null}
    </Stack>
  );
}

export function Stat({ label, value, hint }) {
  return (
    <Stack space="space.025">
      <Muted>{label}</Muted>
      <Heading as="h3" size="medium">{value}</Heading>
      {hint ? <Muted>{hint}</Muted> : null}
    </Stack>
  );
}

export async function invokeSafe(functionKey, payload) {
  const result = await invoke(functionKey, payload);
  if (result && typeof result === "object" && typeof result.error === "string" && result.error) {
    throw new Error(result.error);
  }
  return result;
}

export function issueBrowseUrl(origin, key) {
  if (!origin || !key) return null;
  return `${origin}/browse/${encodeURIComponent(key)}`;
}

export function briefPageUrl(confirm, origin) {
  if (!confirm) return null;
  if (confirm.pageUrl) return confirm.pageUrl;
  if (confirm.pageId && origin) return `${origin}/wiki/pages/${confirm.pageId}`;
  return null;
}
