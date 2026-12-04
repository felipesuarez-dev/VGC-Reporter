import {
  isPermissionGranted,
  requestPermission,
  sendNotification,
} from "@tauri-apps/plugin-notification";
import type { RegulationInfo } from "./types";

/**
 * Asks for the notification permission only when it is missing. Android 13+
 * shows the system prompt here; desktop normally answers "granted" at once.
 */
export async function ensureNotificationPermission(): Promise<boolean> {
  try {
    if (await isPermissionGranted()) return true;
    return (await requestPermission()) === "granted";
  } catch (error) {
    console.warn("[notifications] permission check failed", error);
    return false;
  }
}

/** Sends a system notification. Returns false when it could not be shown. */
export async function notify(title: string, body: string): Promise<boolean> {
  if (!(await ensureNotificationPermission())) return false;
  try {
    sendNotification({ title, body });
    return true;
  } catch (error) {
    console.warn("[notifications] send failed", error);
    return false;
  }
}

/**
 * Regulations the app has not seen before. The first run returns nothing: it
 * only records the catalog, otherwise every install would announce M-A..M-D.
 */
export function unseenRegulations(
  regulations: RegulationInfo[],
  knownIds: string[],
): { unseen: RegulationInfo[]; known: string[] } {
  const known = new Set(knownIds);
  const unseen = regulations.filter((info) => !known.has(info.id));
  if (unseen.length === 0) return { unseen: [], known: knownIds };
  const next = [...knownIds, ...unseen.map((info) => info.id)];
  return { unseen: knownIds.length === 0 ? [] : unseen, known: next };
}
