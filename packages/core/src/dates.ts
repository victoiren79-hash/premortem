export const DAY_MS = 86_400_000;

export function parseTime(iso: string | undefined | null): number | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : null;
}

export function toIso(ms: number): string {
  return new Date(ms).toISOString();
}

export function addDaysIso(iso: string, days: number): string {
  const t = parseTime(iso);
  if (t === null) throw new Error(`Invalid ISO date: ${iso}`);
  return toIso(t + days * DAY_MS);
}

/** Whole days from `from` to `to`, rounded up, never negative. */
export function slipDays(fromIso: string, toIsoValue: string): number {
  const from = parseTime(fromIso);
  const to = parseTime(toIsoValue);
  if (from === null || to === null) return 0;
  return Math.max(0, Math.ceil((to - from) / DAY_MS));
}

/** UTC midnight of the calendar date containing `t`. */
export function utcDayStart(t: number): number {
  return Math.floor(t / DAY_MS) * DAY_MS;
}

/** ISO date (YYYY-MM-DD) in UTC. */
export function dateOnly(iso: string): string {
  const t = parseTime(iso);
  if (t === null) return iso;
  return new Date(t).toISOString().slice(0, 10);
}

export function formatDate(iso: string | undefined | null): string {
  if (!iso) return "—";
  const t = parseTime(iso);
  if (t === null) return iso;
  return new Date(t).toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

export function formatDateTime(iso: string | undefined | null): string {
  if (!iso) return "—";
  const t = parseTime(iso);
  if (t === null) return iso;
  return `${new Date(t).toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  })} ${new Date(t).toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "UTC",
  })} UTC`;
}
