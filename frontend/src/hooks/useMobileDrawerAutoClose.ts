import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { useUiStore } from "../stores/uiStore";

/**
 * On mobile the sidebar is an overlay drawer. Any navigation (a link, the
 * Docs button, Android back, a search hit) must close it; otherwise its scrim
 * stays over the next page. Desktop keeps the user's collapse choice.
 */
export function useMobileDrawerAutoClose(isMobile: boolean) {
  const { pathname } = useLocation();
  useEffect(() => {
    if (isMobile) useUiStore.getState().setSidebarCollapsed(true);
  }, [isMobile, pathname]);
}
