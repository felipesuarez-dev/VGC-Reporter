export interface CoachUsagePeriod {
  key: "rolling" | "weekly" | "monthly";
  labelKey: string;
  percent: number | null;
  detail: string;
  resetAt?: string;
}

const PERIODS: { key: CoachUsagePeriod["key"]; labelKey: string }[] = [
  { key: "rolling", labelKey: "coach.usage_rolling" },
  { key: "weekly", labelKey: "coach.usage_weekly" },
  { key: "monthly", labelKey: "coach.usage_monthly" },
];

function clampPercent(value: number): number {
  return Math.min(100, Math.max(0, value));
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function parsePeriod(value: unknown): {
  percent: number | null;
  detail: string;
  resetAt?: string;
} | null {
  if (typeof value === "number") {
    return { percent: clampPercent(value), detail: `${value}%` };
  }
  if (typeof value === "string") {
    const percentMatch = value.match(/([\d.]+)\s*%/);
    if (percentMatch) {
      return { percent: clampPercent(Number(percentMatch[1])), detail: value };
    }
    if (/^\d+(\.\d+)?$/.test(value.trim())) {
      return { percent: clampPercent(Number(value)), detail: `${Number(value)}%` };
    }
    return { percent: null, detail: value };
  }

  const record = asRecord(value);
  if (!record) return null;

  const used = Number(record.used ?? record.current ?? record.usage);
  const limit = Number(record.limit ?? record.max ?? record.total);
  let percent: number | null = null;
  let usedLimit: string | null = null;
  if (Number.isFinite(used) && Number.isFinite(limit) && limit > 0) {
    percent = clampPercent((used / limit) * 100);
    usedLimit = `${used} / ${limit}`;
  } else if (typeof record.percent === "number") {
    percent = clampPercent(record.percent);
  } else if (typeof record.percentage === "number") {
    percent = clampPercent(record.percentage);
  }

  const reset =
    record.resetsAt ??
    record.resets_at ??
    record.resetAt ??
    record.reset_at ??
    record.reset ??
    record.ends_at;
  const resetAt = typeof reset === "string" && reset.trim() ? reset.trim() : undefined;
  const status = typeof record.status === "string" ? record.status : undefined;
  const detail =
    usedLimit ??
    (percent == null
      ? status ?? "—"
      : status && status !== "ok"
        ? `${percent.toFixed(0)}% · ${status}`
        : `${percent.toFixed(0)}%`);
  return { percent, detail, resetAt };
}

function extractJson(text: string): unknown | null {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }
}

/**
 * `/usage` used to be a flat string, but providers now return nested objects
 * such as `{ usage: { monthly: { percent, resetsAt } } }`. Parse both shapes
 * without ever dumping raw JSON in the UI.
 */
export function parseCoachUsage(raw: string | null | undefined): CoachUsagePeriod[] {
  const text = (raw ?? "").trim();
  if (!text) return [];

  const parsed = extractJson(text);
  const root = asRecord(parsed)?.usage ?? parsed;
  const periods: CoachUsagePeriod[] = [];
  const rootRecord = asRecord(root);

  if (rootRecord) {
    for (const period of PERIODS) {
      const value =
        rootRecord[period.key] ??
        rootRecord[`${period.key}_usage`] ??
        rootRecord[period.key === "rolling" ? "5h" : period.key === "weekly" ? "7d" : "30d"];
      const result = parsePeriod(value);
      if (!result) continue;
      periods.push({ ...period, ...result });
    }
  }

  if (periods.length === 0) {
    for (const period of PERIODS) {
      const match = text.match(
        new RegExp(`${period.key}(?:_usage)?\\s*[:=]\\s*([^·]+)`, "i"),
      );
      if (!match) continue;
      const rawValue = match[1].trim();
      let result = parsePeriod(rawValue);
      if (!result || result.percent == null) {
        try {
          const parsedValue = parsePeriod(JSON.parse(rawValue));
          if (parsedValue) result = parsedValue;
        } catch {
          // Not JSON: keep the textual fallback.
        }
      }
      if (result) periods.push({ ...period, ...result });
    }
  }

  if (periods.length === 0) {
    const result = parsePeriod(text);
    if (result) {
      periods.push({ ...PERIODS[0], ...result });
    }
  }

  return periods;
}
