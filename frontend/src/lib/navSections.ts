import type { LucideIcon } from "lucide-react";
import {
  Archive,
  BarChart3,
  Blocks,
  Bot,
  BookOpen,
  Calculator,
  FlaskConical,
  GraduationCap,
  LayoutDashboard,
  Settings as SettingsIcon,
  Trophy,
  UsersRound,
} from "lucide-react";

export type NavGroupId = "principal" | "competitivo" | "sistema";

export interface NavGroup {
  id: NavGroupId;
  labelKey: string;
}

export interface NavSection {
  to: string;
  labelKey: string;
  icon: LucideIcon;
  group: NavGroupId;
}

/** Visual grouping of the sidebar. The order here is the order on screen. */
export const NAV_GROUPS: NavGroup[] = [
  { id: "principal", labelKey: "nav.group_principal" },
  { id: "competitivo", labelKey: "nav.group_competitivo" },
  { id: "sistema", labelKey: "nav.group_sistema" },
];

/** Single source of truth for the sidebar, mobile views sheet and access grid. */
export const NAV_SECTIONS: NavSection[] = [
  { to: "/dashboard", labelKey: "nav.dashboard", icon: LayoutDashboard, group: "principal" },
  { to: "/meta", labelKey: "nav.meta", icon: BarChart3, group: "principal" },
  { to: "/pokedex", labelKey: "nav.pokedex", icon: BookOpen, group: "principal" },
  { to: "/team-builder", labelKey: "nav.team_builder", icon: Blocks, group: "competitivo" },
  { to: "/my-teams", labelKey: "nav.my_teams", icon: UsersRound, group: "competitivo" },
  { to: "/box", labelKey: "nav.box", icon: Archive, group: "competitivo" },
  { to: "/top-teams", labelKey: "nav.top_teams", icon: Trophy, group: "competitivo" },
  { to: "/calculator", labelKey: "nav.calculator", icon: Calculator, group: "competitivo" },
  { to: "/lab", labelKey: "nav.lab", icon: FlaskConical, group: "competitivo" },
  { to: "/coach", labelKey: "nav.coach", icon: Bot, group: "competitivo" },
  { to: "/learn", labelKey: "nav.learn", icon: GraduationCap, group: "competitivo" },
  { to: "/settings", labelKey: "nav.settings", icon: SettingsIcon, group: "sistema" },
];

export function sectionForPath(pathname: string): NavSection | undefined {
  return NAV_SECTIONS.find(
    (section) =>
      pathname === section.to || pathname.startsWith(`${section.to}/`),
  );
}
