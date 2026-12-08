/** Translation key of the Discord activity text for a route. */
export function discordActivityKey(pathname: string): string {
  const section = pathname.split("/").filter(Boolean)[0] ?? "dashboard";
  const known = [
    "dashboard", "meta", "pokedex", "team-builder", "my-teams", "box", "top-teams",
    "calculator", "lab", "coach", "learn", "docs", "settings",
  ];
  return `discord.activity.${known.includes(section) ? section.replace(/-/g, "_") : "dashboard"}`;
}
