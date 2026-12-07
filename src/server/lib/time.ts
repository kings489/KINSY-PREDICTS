import { formatInTimeZone, fromZonedTime, toZonedTime } from "date-fns-tz";

/**
 * Every user-facing time in KINSY PREDICTOR is rendered in Ghana Time.
 * Ghana does not observe DST, so Africa/Accra is a fixed UTC+0 zone — but we
 * still resolve it through the IANA database instead of hardcoding an offset.
 */
export const GHANA_TZ = "Africa/Accra";

export type DayKey = string; // YYYY-MM-DD in Africa/Accra

export function formatGhana(date: Date, pattern = "EEE d MMM · HH:mm"): string {
  return formatInTimeZone(date, GHANA_TZ, pattern);
}

export function formatVenue(date: Date, timezone: string, pattern = "HH:mm"): string {
  if (!timezone) return formatInTimeZone(date, GHANA_TZ, pattern);
  try {
    return formatInTimeZone(date, timezone, pattern);
  } catch {
    return formatInTimeZone(date, GHANA_TZ, pattern);
  }
}

/** Calendar day key for a date, evaluated in Ghana Time. */
export function ghanaDayKey(date: Date): DayKey {
  return formatInTimeZone(date, GHANA_TZ, "yyyy-MM-dd");
}

export function ghanaDayKeyFromParts(date: Date): { year: number; month: number; day: number } {
  const zoned = toZonedTime(date, GHANA_TZ);
  return { year: zoned.getFullYear(), month: zoned.getMonth() + 1, day: zoned.getDate() };
}

/** UTC bounds covering a full Ghana-Time calendar day. */
export function ghanaDayBounds(dayKey: DayKey): { start: Date; end: Date } {
  const start = fromZonedTime(`${dayKey}T00:00:00`, GHANA_TZ);
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
  return { start, end };
}

export function addDaysToKey(dayKey: DayKey, days: number): DayKey {
  const { start } = ghanaDayBounds(dayKey);
  return ghanaDayKey(new Date(start.getTime() + days * 24 * 60 * 60 * 1000));
}

export function todayGhanaKey(now = new Date()): DayKey {
  return ghanaDayKey(now);
}

export function dayLabel(dayKey: DayKey, now = new Date()): string {
  const today = todayGhanaKey(now);
  if (dayKey === today) return "Today";
  if (dayKey === addDaysToKey(today, 1)) return "Tomorrow";
  if (dayKey === addDaysToKey(today, -1)) return "Yesterday";
  const { start } = ghanaDayBounds(dayKey);
  return formatGhana(start, "EEEE d MMMM");
}

/** Human friendly Ghana-time countdown, e.g. "in 3 h 20 m". */
export function kickoffCountdown(kickoff: Date, now = new Date()): string {
  const diff = kickoff.getTime() - now.getTime();
  const abs = Math.abs(diff);
  const days = Math.floor(abs / 86_400_000);
  const hours = Math.floor((abs % 86_400_000) / 3_600_000);
  const minutes = Math.floor((abs % 3_600_000) / 60_000);
  const parts = [days > 0 ? `${days}d` : null, `${hours}h`, `${minutes}m`].filter(Boolean).join(" ");
  return diff >= 0 ? `in ${parts}` : `${parts} ago`;
}

/** Whole days of rest between two kick-offs (fatigue input for the model). */
export function restDaysBetween(previous: Date | null | undefined, next: Date): number {
  if (!previous) return 7;
  const diff = next.getTime() - previous.getTime();
  if (diff <= 0) return 7;
  return Math.max(1, Math.round(diff / 86_400_000));
}

export function isValidDayKey(value: string | undefined | null): value is DayKey {
  return Boolean(value && /^\d{4}-\d{2}-\d{2}$/.test(value));
}

export function parseDayKey(value: string): Date {
  return fromZonedTime(`${value}T12:00:00`, GHANA_TZ);
}
