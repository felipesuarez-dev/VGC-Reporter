import { useEffect, useRef, useState } from "react";
import { useDiscordPresence } from "../../hooks/useDiscordPresence";
import { useIsMobile } from "../../hooks/useIsMobile";
import { isAndroidApp } from "../../lib/platform";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { BookOpen } from "lucide-react";
import { TabPanels } from "./TabPanels";
import { useTranslation } from "react-i18next";
import { cn } from "../../lib/cn";
import { Titlebar } from "./Titlebar";
import { MobileTopbar } from "./MobileTopbar";
import { MobileNavDock } from "./MobileNavDock";
import { useUiStore, SIDEBAR_WIDTH_DEFAULT } from "../../stores/uiStore";
import { APP_VERSION, shortVersion } from "../../lib/version";
import { useNavHistorySync } from "../../hooks/useNavHistorySync";
import { useViewTabsSync } from "../../hooks/useViewTabsSync";
import { useAutoUpdate } from "../../hooks/useAutoUpdate";
import { useRegulationNotifications } from "../../hooks/useRegulationNotifications";
import { useMobileDrawerAutoClose } from "../../hooks/useMobileDrawerAutoClose";
import { useCoachToolBridge } from "../../hooks/useCoachToolBridge";
import { NAV_GROUPS, NAV_SECTIONS } from "../../lib/navSections";
import { PokemonDetailModal } from "../pokemon/PokemonDetailModal";
import { UpdaterModal } from "./UpdaterModal";
import { UpdaterErrorBanner } from "./UpdaterErrorBanner";
import { GlobalSearchPalette } from "../search/GlobalSearchPalette";
import { MoveDetailModal } from "../info/MoveDetailModal";
import { ItemDetailModal } from "../info/ItemDetailModal";
import { AbilityDetailModal } from "../info/AbilityDetailModal";
import { ExternalLinkDialog } from "./ExternalLinkDialog";
import { TypeLabModal } from "../ui/TypeLabModal";
import { FloatingWidgetDock } from "../ui/FloatingWidgetDock";
import { PlaybackProvider } from "../playback/PlaybackProvider";
import { useTypeLabStore } from "../../stores/typeLabStore";
import { isEditableTarget, matchesShortcut } from "../../lib/shortcut";

const SIDEBAR_COLLAPSED_WIDTH = 64;

export function AppShell() {
  const { t } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const docsMode = location.pathname.startsWith("/docs");
  const isMobile = useIsMobile();
  const android = isAndroidApp();
  useNavHistorySync();
  useViewTabsSync();
  useAutoUpdate(true);
  useRegulationNotifications();
  useDiscordPresence();
  useCoachToolBridge();
  const collapsed = useUiStore((s) => s.sidebarCollapsed);
  const sidebarWidthPx = useUiStore((s) => s.sidebarWidthPx);
  const setSidebarWidthPx = useUiStore((s) => s.setSidebarWidthPx);
  const contentWidth = useUiStore((s) => s.contentWidth);
  const mobileNavPlacement = useUiStore((s) => s.mobileNavPlacement);
  const [isResizing, setIsResizing] = useState(false);
  const [hoverHandle, setHoverHandle] = useState(false);
  const asideRef = useRef<HTMLElement>(null);

  useMobileDrawerAutoClose(isMobile);

  useEffect(() => {
    const root = document.documentElement;
    let timer: number | undefined;
    const onScroll = () => {
      root.classList.add("is-scrolling");
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(
        () => root.classList.remove("is-scrolling"),
        900,
      );
    };
    document.addEventListener("scroll", onScroll, true);
    return () => {
      document.removeEventListener("scroll", onScroll, true);
      if (timer) window.clearTimeout(timer);
      root.classList.remove("is-scrolling");
    };
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || isEditableTarget(event.target)) return;
      const shortcut = useUiStore.getState().quickTablesShortcut;
      if (!matchesShortcut(event, shortcut)) return;
      event.preventDefault();
      useTypeLabStore.getState().toggleOpen();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!isResizing) return;
    const startedCollapsed = useUiStore.getState().sidebarCollapsed;
    const onMove = (e: MouseEvent) => {
      const left = asideRef.current?.getBoundingClientRect().left ?? 0;
      const delta = e.clientX - left;
      if (startedCollapsed) {
        if (delta >= 150) {
          useUiStore.getState().setSidebarCollapsed(false);
          setSidebarWidthPx(delta);
        }
        return;
      }
      if (delta < 150) {
        useUiStore.getState().setSidebarCollapsed(true);
        setIsResizing(false);
        return;
      }
      setSidebarWidthPx(delta);
    };
    const onUp = () => setIsResizing(false);
    document.addEventListener("mousemove", onMove);
    document.addEventListener("mouseup", onUp);
    const prevCursor = document.body.style.cursor;
    const prevUserSelect = document.body.style.userSelect;
    document.body.style.cursor = "ew-resize";
    document.body.style.userSelect = "none";
    return () => {
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", onUp);
      document.body.style.cursor = prevCursor;
      document.body.style.userSelect = prevUserSelect;
    };
  }, [isResizing, setSidebarWidthPx]);

  // Single source of truth for the sidebar icons. Swapping the icon set is a
  // one-line change per item; labels/tooltips come from i18n.
  const navItems = NAV_SECTIONS.map((section) => ({
    ...section,
    label: t(section.labelKey),
  }));

  return (
    <PlaybackProvider>
    <div
      className="flex h-[100dvh] w-full flex-col overflow-hidden"
      style={{ backgroundColor: "var(--bg)", color: "var(--text)" }}
    >
      {isMobile ? !docsMode && <MobileTopbar /> : <Titlebar />}
      <UpdaterErrorBanner />
      <div className="flex min-h-0 flex-1">
      {isMobile && !collapsed && !docsMode && (
        <div
          data-testid="sidebar-scrim"
          className="fixed inset-0 z-30 bg-black/50"
          onClick={() => useUiStore.getState().setSidebarCollapsed(true)}
        />
      )}
      {!docsMode && (
      <aside
        ref={asideRef}
        className={cn(
          "flex shrink-0 flex-col border-r",
          isMobile ? "fixed inset-y-0 left-0 z-40" : "relative",
        )}
        style={{
          backgroundColor: "var(--bg-elev)",
          borderColor: "var(--border)",
          width: isMobile
            ? "280px"
            : collapsed
            ? `${SIDEBAR_COLLAPSED_WIDTH}px`
            : `${sidebarWidthPx}px`,
          transform: isMobile && collapsed ? "translateX(-100%)" : "translateX(0)",
          transition: isResizing ? "none" : "width 200ms ease, transform 220ms ease",
        }}
      >
        <div
          className={cn(
            "relative flex items-center gap-3 border-b px-4 py-4",
            collapsed && "justify-center px-2",
          )}
          style={{
            borderColor: "var(--border)",
            paddingTop: isMobile ? "max(env(safe-area-inset-top, 0px), 1rem)" : undefined,
            background:
              "linear-gradient(180deg, color-mix(in srgb, var(--accent-soft) 38%, transparent), transparent)",
          }}
        >
          <div className="relative shrink-0">
            <img
              src="/logo.png"
              alt="PumaSoft"
              className="h-10 w-10 rounded-full object-cover ring-1 ring-[var(--border)]"
            />
            {!collapsed && (
              <span
                className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2"
                style={{
                  backgroundColor: "var(--success)",
                  borderColor: "var(--bg-elev)",
                }}
              />
            )}
          </div>
          {!collapsed && (
            <div className="min-w-0 flex-1 pr-1">
              <div className="truncate text-[14px] font-bold leading-tight tracking-tight">
                {t("app.name")}
              </div>
              <div
                className="mt-1 line-clamp-2 text-[10px] leading-snug"
                style={{ color: "var(--text-muted)" }}
                title={t("app.tagline")}
              >
                {t("app.tagline")}
              </div>
            </div>
          )}
        </div>

        <nav className="flex-1 overflow-y-auto px-2.5 py-3">
          {NAV_GROUPS.map((group, groupIndex) => {
            const items = navItems.filter((item) => item.group === group.id);
            if (items.length === 0) return null;
            return (
              <div
                key={group.id}
                className={cn(
                  groupIndex > 0 && "mt-3",
                  collapsed && groupIndex > 0 && "border-t pt-3",
                )}
                style={
                  collapsed && groupIndex > 0
                    ? { borderColor: "var(--border)" }
                    : undefined
                }
              >
                {!collapsed && (
                  <div
                    className="px-2 pb-1 text-[8.5px] font-bold uppercase tracking-[0.16em]"
                    style={{ color: "var(--text-dim)" }}
                  >
                    {t(group.labelKey)}
                  </div>
                )}
                <ul className="space-y-0.5">
                  {items.map((item) => (
                    <li key={item.to}>
                      <NavLink
                        to={item.to}
                        title={item.label}
                        aria-label={item.label}
                        onClick={
                          isMobile
                            ? () => useUiStore.getState().setSidebarCollapsed(true)
                            : undefined
                        }
                        className={({ isActive }) =>
                          cn(
                            "group flex h-[34px] items-center gap-2.5 rounded-lg px-2 text-[13px] font-medium leading-none transition-all duration-150",
                            collapsed && "justify-center px-1.5",
                            isActive
                              ? "bg-[var(--accent-soft)] text-[var(--accent)] ring-1 ring-[var(--accent-soft)]"
                              : "text-[var(--text-muted)] hover:bg-[var(--bg-elev-strong)] hover:text-[var(--text)]",
                          )
                        }
                      >
                        {({ isActive }) => (
                          <>
                            <span
                              className={cn(
                                "flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-colors",
                                isActive
                                  ? "bg-[var(--accent)] text-[var(--bg)] shadow-[0_6px_16px_-8px_var(--accent)]"
                                  : "bg-[var(--bg-elev-strong)] text-[var(--text-muted)] group-hover:text-[var(--text)]",
                              )}
                            >
                              <item.icon
                                size={15}
                                strokeWidth={1.9}
                                aria-hidden
                              />
                            </span>
                            {!collapsed && (
                              <span
                                className="min-w-0 truncate leading-snug"
                                title={item.label}
                              >
                                {item.label}
                              </span>
                            )}
                          </>
                        )}
                      </NavLink>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </nav>

        <div
          className={cn("border-t px-3 py-3", collapsed && "px-2 py-2")}
          style={{
            borderColor: "var(--border)",
            paddingBottom: isMobile
              ? "max(env(safe-area-inset-bottom, 0px), 0.75rem)"
              : undefined,
          }}
        >
          <button
            type="button"
            onClick={() => navigate("/docs")}
            title={t("nav.docs")}
            aria-label={t("nav.docs")}
            className={cn(
              "mb-2 flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-[11px] font-medium transition-colors hover:bg-[var(--bg-elev-strong)]",
              collapsed && "justify-center px-1",
            )}
            style={{ color: "var(--text-dim)" }}
          >
            <BookOpen size={13} />
            {!collapsed && (
              <>
                <span className="truncate">{t("nav.docs")}</span>
                <span className="ml-auto text-[10px]">↗</span>
              </>
            )}
          </button>
          {collapsed ? (
            <div
              className="truncate text-center text-[10px] font-semibold"
              style={{ color: "var(--text-muted)" }}
              title={APP_VERSION}
            >
              {shortVersion(APP_VERSION)}
            </div>
          ) : (
            <div
              className="rounded-xl px-3 py-2"
              style={{ backgroundColor: "var(--bg-elev-strong)" }}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div
                    className="truncate text-[10px] font-semibold leading-tight"
                    title={APP_VERSION}
                  >
                    v{APP_VERSION.replace("-beta", "")}
                  </div>
                  <div
                    className="mt-0.5 text-[9px]"
                    style={{ color: "var(--text-dim)" }}
                  >
                    PumaSoft
                  </div>
                </div>
                {APP_VERSION.includes("beta") && (
                  <span
                    className="shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide"
                    style={{
                      backgroundColor: "var(--accent-soft)",
                      color: "var(--accent)",
                    }}
                  >
                    beta
                  </span>
                )}
              </div>
            </div>
          )}
        </div>
        {!isMobile && (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label={t("ui.resize_sidebar")}
            title={t("ui.resize_sidebar")}
            onMouseDown={(e) => {
              e.preventDefault();
              setIsResizing(true);
            }}
            onMouseEnter={() => setHoverHandle(true)}
            onMouseLeave={() => setHoverHandle(false)}
            onDoubleClick={() => {
              useUiStore.getState().setSidebarCollapsed(false);
              setSidebarWidthPx(SIDEBAR_WIDTH_DEFAULT);
            }}
            className={cn(
              "group absolute -right-1 top-0 z-30 flex h-full w-4 cursor-ew-resize items-center justify-center",
            )}
          >
            <span
              className="h-16 w-[3px] rounded-full transition-opacity"
              style={{
                backgroundColor: "var(--accent)",
                opacity: isResizing ? 0.9 : hoverHandle ? 0.55 : 0,
              }}
            />
          </div>
        )}
      </aside>
      )}
      <main
        id="app-main"
        className={cn(
          "min-h-0 flex-1",
          docsMode ? "overflow-hidden" : "overflow-y-auto",
        )}
        style={{
          paddingBottom: isMobile && !docsMode
            ? mobileNavPlacement !== "titlebar"
              ? "calc(80px + env(safe-area-inset-bottom, 0px))"
              : "max(env(safe-area-inset-bottom, 0px), 0px)"
            : undefined,
          paddingLeft: isMobile
            ? "env(safe-area-inset-left, 0px)"
            : undefined,
          paddingRight: isMobile
            ? "env(safe-area-inset-right, 0px)"
            : undefined,
        }}
      >
        <div
          className={
            docsMode
              ? "h-full min-h-0"
              : contentWidth === "full"
                ? "w-full px-3 py-4 md:px-4 md:py-5"
                : "mx-auto max-w-7xl px-3 py-4 md:px-6 md:py-6"
          }
        >
          <TabPanels />
        </div>
      </main>
      </div>
      <PokemonDetailModal />
      <MoveDetailModal />
      <ItemDetailModal />
      <AbilityDetailModal />
      <GlobalSearchPalette />
      <UpdaterModal />
      <ExternalLinkDialog />
      <TypeLabModal />
      {!docsMode && <FloatingWidgetDock />}
      {android && !docsMode && <MobileNavDock />}
    </div>
    </PlaybackProvider>
  );
}
