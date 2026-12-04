import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { AlertTriangle } from "lucide-react";
import { queryKeys } from "../lib/queryKeys";
import { FormatSelector } from "../components/ui/FormatSelector";
import { useDashboardStore, type DashboardView } from "../stores/dashboardStore";
import { useRegulationCatalog, useRegulationStatus } from "../hooks/useRegulationCatalog";
import { useIsMobile } from "../hooks/useIsMobile";
import { usePullToRefresh } from "../hooks/usePullToRefresh";
import { PullToRefreshIndicator } from "../components/layout/PullToRefreshIndicator";
import { DashboardViewTabs } from "../components/dashboard/DashboardViewTabs";
import { RegulationFeed } from "../components/dashboard/RegulationFeed";
import { RegulationInfoView } from "../components/dashboard/RegulationInfoView";
import { TournamentsView } from "../components/dashboard/TournamentsView";

export function Dashboard() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const format = useDashboardStore((s) => s.format);
  const favoriteFormat = useDashboardStore((s) => s.favoriteFormat);
  const setFormat = useDashboardStore((s) => s.setFormat);
  const setFavoriteFormat = useDashboardStore((s) => s.setFavoriteFormat);
  const dashboardView = useDashboardStore((s) => s.dashboardView);
  const setDashboardView = useDashboardStore((s) => s.setDashboardView);
  const [view, setView] = useState<DashboardView>(() => dashboardView);
  const { options: formatOptions, regulations } = useRegulationCatalog();
  const selectedRegulation =
    regulations.find((regulation) => regulation.id === format) ?? null;
  const isMobile = useIsMobile();
  const { data: syncStatus } = useRegulationStatus();
  const sourceValidated = syncStatus?.warnings.find(
    (w): w is Extract<typeof w, { kind: "source_validated" }> =>
      w.kind === "source_validated",
  );

  const refreshAll = () => {
    qc.invalidateQueries({ queryKey: queryKeys.liveStreams });
    qc.invalidateQueries({ queryKey: queryKeys.regulationNews });
    qc.invalidateQueries({ queryKey: ["champions-report"] });
  };
  const ptrState = usePullToRefresh(refreshAll, isMobile);

  return (
    <div>
      {isMobile && <PullToRefreshIndicator state={ptrState} />}
      <div className="space-y-6">
        <header className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <h1 className="text-2xl font-bold">{t("nav.dashboard")}</h1>
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <FormatSelector
              value={format}
              favorite={favoriteFormat}
              options={formatOptions}
              onChange={setFormat}
              onFavoriteChange={setFavoriteFormat}
              className="w-full sm:w-72"
            />
          </div>
        </header>

        <DashboardViewTabs
          view={view}
          pinned={dashboardView === view}
          onChange={setView}
          onPin={() => setDashboardView(view)}
        />

        {(sourceValidated || syncStatus?.calendar_pending) && (
          <div
            className="flex items-start gap-2 rounded-lg border px-3 py-2 text-xs"
            style={{ borderColor: "var(--warning)", color: "var(--warning)" }}
          >
            <AlertTriangle size={14} className="mt-0.5 shrink-0" />
            <span>
              {sourceValidated
                ? t("regulations.source_validated_banner", {
                    teams: sourceValidated.teams,
                    count: sourceValidated.source_count,
                  })
                : t("regulations.calendar_pending")}
            </span>
          </div>
        )}

        {view === "tournaments" ? (
          <TournamentsView format={format} info={selectedRegulation} />
        ) : view === "regulation" ? (
          <RegulationInfoView format={format} info={selectedRegulation} />
        ) : (
          <RegulationFeed info={selectedRegulation} />
        )}
      </div>
    </div>
  );
}
