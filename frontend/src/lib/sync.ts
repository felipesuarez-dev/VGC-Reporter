import type { SyncBundle, SyncState, SyncTicket, Team } from "./types";

export type ConflictMode = "rename" | "replace" | "skip";

export interface PreparedImport {
  bundle: SyncBundle;
  deleteIds: number[];
  conflicts: number;
}

export function normalizeTeamName(name: string): string {
  return name.trim().toLocaleLowerCase();
}

/** Stable key for a team inside a received bundle (ids may collide locally). */
export function syncTeamKey(team: Team, index: number): string {
  return `${team.id ?? "new"}-${team.name}-${index}`;
}

/**
 * Apply the receiver-side selection to a bundle. Empty lists mean "import
 * none"; the confirmation UI must opt in explicitly.
 */
export function filterSyncBundle(
  bundle: SyncBundle,
  teamKeys: string[],
  settingKeys: string[],
  includeUi: boolean,
): SyncBundle {
  const teams = bundle.teams.filter((team, index) =>
    teamKeys.includes(syncTeamKey(team, index)),
  );
  const settings = Object.fromEntries(
    Object.entries(bundle.settings).filter(([key]) =>
      settingKeys.includes(key),
    ),
  );
  return {
    ...bundle,
    teams,
    settings,
    ui_json: includeUi ? bundle.ui_json : "{}",
  };
}

/**
 * Resolve what to do with incoming teams whose name already exists locally.
 * Pure so the three choices are impossible to apply by accident: the caller
 * deletes rows only after the user confirms.
 */
export function prepareImport(
  bundle: SyncBundle,
  existing: Team[],
  mode: ConflictMode,
): PreparedImport {
  const byName = new Map<string, Team>();
  for (const team of existing) {
    const key = normalizeTeamName(team.name);
    if (!byName.has(key)) byName.set(key, team);
  }
  const conflicts = bundle.teams.filter((team) =>
    byName.has(normalizeTeamName(team.name)),
  );
  if (mode === "skip") {
    return {
      bundle: {
        ...bundle,
        teams: bundle.teams.filter(
          (team) => !byName.has(normalizeTeamName(team.name)),
        ),
      },
      deleteIds: [],
      conflicts: conflicts.length,
    };
  }
  if (mode === "replace") {
    const deleteIds = [
      ...new Set(
        conflicts
          .map((team) => byName.get(normalizeTeamName(team.name))?.id)
          .filter((id): id is number => typeof id === "number"),
      ),
    ];
    return { bundle, deleteIds, conflicts: conflicts.length };
  }
  const suffix = new Date().toLocaleDateString();
  return {
    bundle: {
      ...bundle,
      teams: bundle.teams.map((team) =>
        byName.has(normalizeTeamName(team.name))
          ? { ...team, name: `${team.name} · sync ${suffix}` }
          : team,
      ),
    },
    deleteIds: [],
    conflicts: conflicts.length,
  };
}

export const SYNC_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const SYNC_CODE_LENGTH = 8;

export interface ParsedSyncTicket {
  kind: "ticket";
  ticket: SyncTicket;
  httpUrl: string;
}

export interface ParsedLegacySyncUrl {
  kind: "legacy";
  url: string;
}

export type ParsedSyncInput = ParsedSyncTicket | ParsedLegacySyncUrl;

/** Uppercase, trim, and reject ambiguous characters. */
export function normalizeSyncCode(raw: string): string | null {
  const code = raw.trim().toUpperCase();
  if (code.length !== SYNC_CODE_LENGTH) return null;
  return [...code].every((char) => SYNC_ALPHABET.includes(char)) ? code : null;
}

export function formatSyncCode(code: string): string {
  const normalized = normalizeSyncCode(code) ?? code;
  return normalized.length === SYNC_CODE_LENGTH
    ? `${normalized.slice(0, 4)} ${normalized.slice(4)}`
    : normalized;
}

function isHttpUrl(value: string): boolean {
  return value.startsWith("http://") || value.startsWith("https://");
}

function validToken(token: string): boolean {
  return /^[0-9a-f]{32}$/i.test(token);
}

function validHost(host: string): boolean {
  return (
    host.length > 0 &&
    !/[/?#\s]/.test(host) &&
    /^[A-Za-z0-9.:-]+$/.test(host)
  );
}

export function syncTicketHttpUrl(ticket: SyncTicket): string {
  // The token travels in the Authorization header (sync v3), never in the URL.
  return `http://${ticket.host}:${ticket.port}/sync/v1/bundle`;
}

function queryParams(query: string): Map<string, string> {
  const params = new Map<string, string>();
  for (const part of query.split("#")[0].split("&")) {
    const [key, ...rest] = part.split("=");
    if (!key) continue;
    try {
      params.set(key, decodeURIComponent(rest.join("=")));
    } catch {
      params.set(key, rest.join("="));
    }
  }
  return params;
}

/**
 * Reads a QR ticket for display (code, hosts). The Rust side is the only one
 * that accepts or rejects it: 0.8.0 moved tickets to v3 while this parser
 * still demanded v1, so every scanned QR failed here before the network.
 * Parsed by hand because older Android WebViews leave `URL.hostname` empty
 * for custom schemes.
 */
export function parseSyncTicket(raw: string): SyncTicket {
  const value = raw.trim();
  const query = /^vgcreporter:\/\/sync\/?\?(.*)$/i.exec(value)?.[1];
  if (query === undefined) throw new Error("ticket_invalid");
  const params = queryParams(query);
  const version = Number(params.get("v"));
  if (!Number.isInteger(version) || version < 1) throw new Error("ticket_invalid");
  const code = normalizeSyncCode(params.get("code") ?? "");
  const token = params.get("token")?.trim().toLowerCase() ?? "";
  const host = params.get("host")?.trim() ?? "";
  const port = Number(params.get("port"));
  if (!code || !validToken(token) || !validHost(host)) throw new Error("ticket_invalid");
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("ticket_invalid");
  const alt_hosts = (params.get("alt") ?? "")
    .split(",")
    .map((alt) => alt.trim())
    .filter((alt) => validHost(alt) && alt !== host);
  return { version, code, token, host, port, alt_hosts };
}

export function parseSyncInput(raw: string): ParsedSyncInput {
  const value = raw.trim();
  if (isHttpUrl(value)) {
    return { kind: "legacy", url: value };
  }
  const ticket = parseSyncTicket(value);
  return { kind: "ticket", ticket, httpUrl: syncTicketHttpUrl(ticket) };
}

export function syncTicketToHttpUrl(raw: string): string {
  const parsed = parseSyncInput(raw);
  return parsed.kind === "legacy" ? parsed.url : parsed.httpUrl;
}

export function secondsRemaining(expiresAt: string, now = Date.now()): number {
  const deadline = Date.parse(expiresAt);
  if (!Number.isFinite(deadline)) return 0;
  return Math.max(0, Math.ceil((deadline - now) / 1000));
}

export function formatSyncCountdown(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, "0")}`;
}

export function isSyncTerminal(state: SyncState): boolean {
  return (
    state === "imported" ||
    state === "expired" ||
    state === "cancelled" ||
    state === "error"
  );
}

export function canImportState(state: SyncState): boolean {
  return state === "received";
}

export const SYNC_STATE_ORDER: SyncState[] = [
  "waiting",
  "connected",
  "transferring",
  "received",
  "imported",
];

/** Codes `AppError::Sync` carries; each has `settings.sync_errors.<code>`. */
export const SYNC_ERROR_CODES = [
  "code_invalid",
  "ticket_invalid",
  "version_mismatch",
  "no_answer",
  "discovery_failed",
  "unreachable",
  "token_rejected",
  "not_available",
  "already_used",
  "expired",
  "peer_error",
  "too_large",
  "corrupt",
  "crypto",
  "interrupted",
  "no_lan",
  "server_failed",
  "session_not_found",
  "nothing_selected",
  "team_invalid",
] as const;

export type SyncErrorKey = (typeof SYNC_ERROR_CODES)[number] | "generic";

/**
 * The translation key for a sync failure. Before 0.9.7 the UI printed the
 * backend's English message whatever the app language was.
 */
export function syncErrorKey(error: unknown): SyncErrorKey {
  const shape = (error ?? {}) as { kind?: unknown; message?: unknown };
  const message = typeof shape.message === "string" ? shape.message : "";
  if (shape.kind === "sync" && (SYNC_ERROR_CODES as readonly string[]).includes(message)) {
    return message as SyncErrorKey;
  }
  if (shape.kind === "http") return "unreachable";
  if (message === "ticket_invalid") return "ticket_invalid";
  return "generic";
}
