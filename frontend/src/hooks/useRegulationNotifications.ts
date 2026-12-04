import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { notify, unseenRegulations } from "../lib/notifications";
import { regulationStatusAt } from "../lib/regulations";
import { useUiStore } from "../stores/uiStore";
import { useRegulationCatalog } from "./useRegulationCatalog";

/**
 * Announces a regulation the app has never seen (a new set in the official
 * calendar or one detected from live tournaments). It runs while the app is
 * open; the catalog is polled hourly and refetched at each transition.
 */
export function useRegulationNotifications(): void {
  const { t } = useTranslation();
  const { regulations } = useRegulationCatalog();
  const enabled = useUiStore((s) => s.regulationNotifications);
  const knownIds = useUiStore((s) => s.knownRegulationIds);
  const setKnownIds = useUiStore((s) => s.setKnownRegulationIds);

  useEffect(() => {
    if (regulations.length === 0) return;
    const { unseen, known } = unseenRegulations(regulations, knownIds);
    if (known === knownIds) return;
    setKnownIds(known);
    if (!enabled) return;
    // An archived set is not news, e.g. one first seen after being offline.
    for (const info of unseen.filter((r) => regulationStatusAt(r) !== "archived")) {
      void notify(
        t("notifications.new_regulation_title", { code: info.code }),
        t("notifications.new_regulation_body", {
          code: info.code,
          date: new Date(info.start_at).toLocaleDateString(),
        }),
      );
    }
  }, [regulations, knownIds, enabled, setKnownIds, t]);
}
