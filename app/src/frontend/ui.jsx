import React from "react";
import {
  Box,
  Inline,
  Link,
  Lozenge,
  SectionMessage,
  Spinner,
  Stack,
  Text,
  xcss,
} from "@forge/react";
import { invoke } from "@forge/bridge";

export const styles = {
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
  highlighted: xcss({
    backgroundColor: "color.background.selected",
    borderRadius: "radius.small",
    padding: "space.150",
  }),
};

export function Card({ children, subtle = false }) {
  return (
    <Box xcss={subtle ? styles.subtle : styles.card}>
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
  const symbol =
    state === "accepted"
      ? "✓ "
      : state === "flagged" || state === "vague"
        ? "! "
        : state === "unanswered"
          ? "— "
          : state === "current"
            ? "● "
            : "○ ";
  return (
    <Lozenge appearance={appearance}>
      {symbol}
      {label}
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
          <Muted>{c.signal}</Muted>
        </Inline>
      ))}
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
