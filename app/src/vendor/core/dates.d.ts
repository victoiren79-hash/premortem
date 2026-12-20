export declare const DAY_MS = 86400000;
export declare function parseTime(iso: string | undefined | null): number | null;
export declare function toIso(ms: number): string;
export declare function addDaysIso(iso: string, days: number): string;
/** Whole days from `from` to `to`, rounded up, never negative. */
export declare function slipDays(fromIso: string, toIsoValue: string): number;
/** UTC midnight of the calendar date containing `t`. */
export declare function utcDayStart(t: number): number;
/** ISO date (YYYY-MM-DD) in UTC. */
export declare function dateOnly(iso: string): string;
export declare function formatDate(iso: string | undefined | null): string;
export declare function formatDateTime(iso: string | undefined | null): string;
