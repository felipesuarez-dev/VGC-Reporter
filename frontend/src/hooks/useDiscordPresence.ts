import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ipc } from "../lib/ipc";
import { isAndroidApp } from "../lib/platform";
import { discordActivityKey } from "../lib/discordActivity";
import { useUiStore } from "../stores/uiStore";

/**
 * Keeps the Discord activity in step with the screen (desktop only). Texts
 * are generic per screen ("Armando un equipo"): no team names or notes.
 */
export function useDiscordPresence() {
  const { pathname } = useLocation();
  const { t, i18n } = useTranslation();
  const enabled = useUiStore((s) => s.discordPresence);
  useEffect(() => {
    if (isAndroidApp() || typeof window === "undefined" || !("__TAURI_INTERNALS__" in window)) return;
    const details = enabled ? t(discordActivityKey(pathname)) : null;
    void ipc.discordSetActivity(details).catch(() => undefined);
  }, [pathname, enabled, t, i18n.language]);
}
