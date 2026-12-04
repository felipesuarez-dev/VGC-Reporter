import { formatDate, formatDateTime } from "./formatDate";
import type { RegulationInfo } from "./types";

/** Real analyzed-data range: inclusive UTC calendar days, never future. */
export interface DataDateRange {
  from: string;
  to: string;
}

/** One labeled range: raw instants/days plus localized display labels. */
export interface DateModelRow {
  from: string | null;
  to: string | null;
  fromLabel: string;
  toLabel: string;
}

export interface DateModel {
  regulation: DateModelRow;
  season: DateModelRow | null;
  data: DateModelRow | null;
}

export interface BuildDateModelOptions {
  info: RegulationInfo;
  dataRange?: { from?: string | null; to?: string | null } | null;
  now?: Date;
  timeZone?: string | null;
  locale?: string;
}

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

function asDay(value?: string | null): string | null {
  const day = value?.trim().slice(0, 10);
  return day && DAY_RE.test(day) ? day : null;
}

/**
 * Clamp a real-data range to `[.., today UTC]`. Returns `null` when there is
 * no data at all (or every day is still in the future). Malformed days are
 * dropped rather than guessed; a one-sided range collapses to that day.
 */
export function clampDataRange(
  from?: string | null,
  to?: string | null,
  now: Date = new Date(),
): DataDateRange | null {
  const fromDay = asDay(from);
  const toDay = asDay(to);
  if (!fromDay && !toDay) return null;
  const today = now.toISOString().slice(0, 10);
  let f = fromDay ?? toDay!;
  let t = toDay ?? fromDay!;
  if (f > today) return null;
  if (t > today) t = today;
  if (f > t) f = t;
  return { from: f, to: t };
}

/**
 * The three-range date model: regulation and season are official instants
 * rendered in the user's timezone; data are real UTC calendar days clamped
 * to today. The query window is deliberately absent: it is not a data date.
 */
export function buildDateModel({
  info,
  dataRange,
  now = new Date(),
  timeZone,
  locale,
}: BuildDateModelOptions): DateModel {
  const instantRow = (
    from: string | null,
    to: string | null,
  ): DateModelRow => ({
    from,
    to,
    fromLabel: from ? formatDateTime(from, locale, timeZone) : "",
    toLabel: to ? formatDateTime(to, locale, timeZone) : "",
  });
  const season =
    info.active_season ?? info.seasons[info.seasons.length - 1] ?? null;
  const clamped = clampDataRange(dataRange?.from, dataRange?.to, now);
  return {
    regulation: instantRow(info.start_at, info.end_at),
    season: season ? instantRow(season.start_at, season.end_at) : null,
    data: clamped
      ? {
          from: clamped.from,
          to: clamped.to,
          fromLabel: formatDate(clamped.from, locale),
          toLabel: formatDate(clamped.to, locale),
        }
      : null,
  };
}
