import { useTranslation } from "react-i18next";
import { PokemonSprite } from "../pokemon/PokemonSprite";
import { showdownSpriteFor } from "../../lib/spriteUrl";
import { finalStats, STAT_KEYS } from "../../lib/competitive/stats";
import { evsToStatPoints } from "../../lib/champions";
import { canonicalSpeciesId } from "../../lib/types";
import type { BuildMode, Pokemon, TeamMember } from "../../lib/types";
import { natureLabel } from "../../lib/labels";
import { useLocalize } from "../../hooks/useTranslations";
import { cn } from "../../lib/cn";

interface TeamRosterProps {
  members: TeamMember[];
  buildMode: BuildMode;
  pokedex: Pokemon[];
  className?: string;
}

/**
 * Compact, complete view of a team: sprite, item, ability, nature, the four
 * moves and the six final Champions stats. Two columns keep the whole team
 * visible inside the Coach rail without a page scrollbar.
 */
export function TeamRoster({
  members,
  buildMode,
  pokedex,
  className,
}: TeamRosterProps) {
  const { t } = useTranslation();
  const slots =
    members.length >= 6
      ? members.slice(0, 6)
      : [...members, ...Array.from({ length: 6 - members.length }, () => null)];

  return (
    <div className={cn("grid grid-cols-2 gap-1.5", className)}>
      {slots.map((member, index) =>
        member?.species ? (
          <RosterCard
            key={`${member.species}-${index}`}
            member={member}
            buildMode={buildMode}
            pokedex={pokedex}
          />
        ) : (
          <div
            key={`empty-${index}`}
            className="flex min-h-[6rem] items-center justify-center rounded-lg border border-dashed px-2 text-[9px]"
            style={{ borderColor: "var(--border)", color: "var(--text-dim)" }}
          >
            {t("coach.empty_slot")}
          </div>
        ),
      )}
    </div>
  );
}

function RosterCard({
  member,
  buildMode,
  pokedex,
}: {
  member: TeamMember;
  buildMode: BuildMode;
  pokedex: Pokemon[];
}) {
  const { t } = useTranslation();
  const localize = useLocalize();
  const speciesId = canonicalSpeciesId(member.species);
  const baseName = member.species.replace(/-Mega(-[XY])?$/i, "");
  const mon =
    pokedex.find(
      (entry) => entry.id === speciesId || entry.name === member.species,
    ) ??
    pokedex.find(
      (entry) => entry.name === baseName || entry.id === canonicalSpeciesId(baseName),
    );

  const pointsTotal = STAT_KEYS.reduce(
    (sum, stat) => sum + (member.stat_points?.[stat] ?? 0),
    0,
  );
  const sp =
    buildMode === "champions" || pointsTotal > 0
      ? member.stat_points
      : evsToStatPoints(member.evs);
  const stats = mon ? finalStats(mon.base_stats, sp, member.nature) : null;
  const spSpread = STAT_KEYS.map(
    (stat) => `${t(`stats.${stat}`)} ${sp[stat] ?? 0}`,
  ).join(" · ");
  const moves = Array.from(
    { length: 4 },
    (_, index) => member.moves[index]?.trim() ?? "",
  );

  return (
    <div
      className="min-w-0 rounded-lg border p-1.5"
      style={{ borderColor: "var(--border)", backgroundColor: "var(--bg-elev)" }}
    >
      <div className="flex min-w-0 items-center gap-1.5">
        <PokemonSprite
          url={showdownSpriteFor(member.species)}
          name={member.species}
          size={24}
          className="shrink-0"
        />
        <div className="min-w-0 flex-1">
          <div
            className="truncate text-[10.5px] font-semibold leading-tight"
            style={{ color: "var(--text)" }}
            title={
              member.nickname
                ? `${member.nickname} (${member.species})`
                : member.species
            }
          >
            {member.species}
          </div>
          <div
            className="truncate text-[8.5px] leading-tight"
            style={{ color: "var(--text-dim)" }}
            title={localize("item", member.item) || undefined}
          >
            {localize("item", member.item) || "—"}
          </div>
        </div>
      </div>

      <div
        className="mt-1 truncate text-[9px] leading-tight"
        style={{ color: "var(--text-muted)" }}
        title={[
          localize("ability", member.ability) || "—",
          member.nature ? natureLabel(t, member.nature) : "—",
          spSpread,
        ].join(" · ")}
      >
        {localize("ability", member.ability) || "—"} ·{" "}
        {member.nature ? natureLabel(t, member.nature) : "—"}
      </div>

      <div className="mt-1 grid grid-cols-3 gap-x-1.5 gap-y-0.5">
        {STAT_KEYS.map((stat) => (
          <div key={stat} className="flex min-w-0 items-baseline justify-between gap-0.5">
            <span className="text-[7.5px] uppercase" style={{ color: "var(--text-dim)" }}>
              {t(`stats.${stat}`)}
            </span>
            <span
              className="text-[9.5px] font-semibold tabular-nums"
              style={{ color: "var(--text)" }}
            >
              {stats ? stats[stat] : "—"}
            </span>
          </div>
        ))}
      </div>

      <div className="mt-1 grid grid-cols-2 gap-1">
        {moves.map((move, index) => {
          const label = localize("move", move);
          return (
            <span
              key={index}
              className="truncate rounded px-1 py-0.5 text-[8.5px] leading-tight"
              style={{
                backgroundColor: "var(--bg-elev-strong)",
                color: label ? "var(--text)" : "var(--text-dim)",
              }}
              title={label || undefined}
            >
              {label || "—"}
            </span>
          );
        })}
      </div>
    </div>
  );
}
