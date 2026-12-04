import { Outlet, useRoutes, type RouteObject } from "react-router-dom";
import { appRoutes } from "../../routes";
import { useViewTabsStore, type ViewTab } from "../../stores/viewTabsStore";
import { ErrorBoundary } from "../ui/ErrorBoundary";
import { PlaybackTabScope } from "../playback/PlaybackProvider";

interface TabPanelsProps {
  /** Overridable for tests; the app always uses the real route table. */
  routes?: RouteObject[];
}

function TabPanel({ tab, routes }: { tab: ViewTab; routes: RouteObject[] }) {
  return useRoutes(routes, { pathname: tab.path });
}

/**
 * Keeps one mounted route tree per view tab.
 *
 * Tabs are independent workspaces: switching only hides the previous panel, so
 * local state (sub-tabs, filters, pagination, opened modals) and scroll survive
 * the switch instead of reloading. Closing a tab unmounts just its panel.
 */
export function TabPanels({ routes = appRoutes }: TabPanelsProps) {
  const views = useViewTabsStore((s) => s.views);
  const activeId = useViewTabsStore((s) => s.activeId);

  // Before the first sync creates a tab, render the router's own outlet so the
  // current route is not blank for a frame.
  if (views.length === 0) return <Outlet />;

  return (
    <>
      {views.map((tab) => (
        <div
          key={tab.id}
          data-tab-id={tab.id}
          hidden={tab.id !== activeId}
          className={tab.path.startsWith("/docs") ? "h-full min-h-0" : undefined}
        >
          <PlaybackTabScope tabId={tab.id} active={tab.id === activeId}>
            <ErrorBoundary>
              <TabPanel tab={tab} routes={routes} />
            </ErrorBoundary>
          </PlaybackTabScope>
        </div>
      ))}
    </>
  );
}
