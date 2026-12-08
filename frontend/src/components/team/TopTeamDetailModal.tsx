import { useEffect } from "react";
import { NatureEffectTag } from "../pokemon/NatureEffectTag";
import { useTranslation } from "react-i18next";
import { X } from "lucide-react";
import { canonicalSpeciesId, type EvStatSpread, type TopTeam } from "../../lib/types";
import { PokemonSprite } from "../pokemon/PokemonSprite";
import { EntityChip } from "../info/EntityChip";
import { usePokedexStore } from "../../stores/pokedexStore";
import { TeamActions } from "./TeamActions";

interface Props {
  team: TopTeam | null;
  onClose: () => void;
}

function formatEvs(evs: EvStatSpread): string {
  const parts: string[] = [];
  if (evs.hp) parts.push(`${evs.hp} HP`);
  if (evs.atk) parts.push(`${evs.atk} Atk`);
  if (evs.def) parts.push(`${evs.def} Def`);
  if (evs.spa) parts.push(`${evs.spa} SpA`);
  if (evs.spd) parts.push(`${evs.spd} SpD`);
  if (evs.spe) parts.push(`${evs.spe} Spe`);
  return parts.join(" / ") || "—";
}

export function TopTeamDetailModal({ team, onClose }: Props) {
  const { t } = useTranslation();
  const openPokemonDetail = usePokedexStore((s) => s.openDetail);

  useEffect(() => {
    if (!team) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (usePokedexStore.getState().selectedPokemonId) return;
      onClose();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [team, onClose]);

  if (!team) return null;

  const hasRichInfo = team.members.some(
    (m) => m.ability || (m.moves && m.moves.length > 0),
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-4"
      onClick={onClose}
    >
      <div
        className="modal-scroll relative max-h-[90vh] w-full max-w-7xl overflow-y-auto rounded-xl border p-5 shadow-2xl"
        style={{
          backgroundColor: "var(--bg-elev)",
          borderColor: "var(--border)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <button
          className="absolute right-3 top-3 rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-elev-strong)] hover:text-[var(--text)]"
          onClick={onClose}
          aria-label={t("pokemon_detail.close")}
        >
          <X size={18} />
        </button>

        <header className="mb-4 flex flex-wrap items-start justify-between gap-3 pr-8">
          <div>
            <h2 className="text-xl font-bold" style={{ color: "var(--text)" }}>
              {team.player ?? "—"}
            </h2>
            <p className="mt-1 text-xs" style={{ color: "var(--text-dim)" }}>
              {t("top_teams.tournament")}: {team.tournament}
              {team.placing != null && (
                <> · {t("top_teams.placing")}: #{team.placing}</>
              )}
              {team.record && <> · {t("top_teams.record")}: {team.record}</>}
            </p>
          </div>
        </header>

        <div className="mb-3">
          <TeamActions team={team} onNavigate={onClose} />
        </div>

        {!hasRichInfo && (
          <p className="mb-3 text-[11px]" style={{ color: "var(--text-dim)" }}>
            {t("top_teams.limited_info")}
          </p>
        )}

        <section
          aria-label={t("top_teams.members")}
          className="grid grid-cols-1 gap-3 lg:grid-cols-2"
        >
          {team.members.map((m, i) => (
            <div
              key={i}
              className="rounded-lg border p-3"
              style={{
                borderColor: "var(--border)",
                backgroundColor: "var(--bg-elev)",
              }}
            >
              <div className="flex items-start gap-3">
                <button
                  type="button"
                  onClick={() => openPokemonDetail(canonicalSpeciesId(m.species))}
                  className="flex aspect-square h-24 w-24 shrink-0 items-center justify-center rounded transition hover:bg-[var(--bg-elev-strong)]"
                  aria-label={m.species}
                  title={m.species}
                >
                  <PokemonSprite
                    url={m.sprite_url}
                    fallbackUrl={m.sprite_fallback_url}
                    homeUrl={m.home_sprite_url ?? undefined}
                    name={m.species}
                    size={96}
                    variant="hd"
                  />
                </button>
                <div className="min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => openPokemonDetail(canonicalSpeciesId(m.species))}
                    className="text-left text-sm font-semibold underline decoration-dotted decoration-[var(--text-dim)] underline-offset-2 hover:text-[var(--accent)]"
                    style={{ color: "var(--text)" }}
                  >
                    {m.species}
                  </button>
                  <div className="mt-1 space-y-0.5 text-[11px]">
                    {m.item && (
                      <div style={{ color: "var(--text-muted)" }}>
                        <span style={{ color: "var(--text-dim)" }}>
                          {t("top_teams.item")}:
                        </span>{" "}
                        <EntityChip kind="item" name={m.item} />
                      </div>
                    )}
                    {m.ability && (
                      <div style={{ color: "var(--text-muted)" }}>
                        <span style={{ color: "var(--text-dim)" }}>
                          {t("top_teams.ability")}:
                        </span>{" "}
                        <EntityChip kind="ability" name={m.ability} />
                      </div>
                    )}
                    {m.nature && (
                      <div style={{ color: "var(--text-muted)" }}>
                        <span style={{ color: "var(--text-dim)" }}>
                          {t("team_builder.nature")}:
                        </span>{" "}
                        {t(`natures.${m.nature}`, { defaultValue: m.nature })}{" "}
                        <NatureEffectTag nature={m.nature} />
                      </div>
                    )}
                    {m.evs && (
                      <div style={{ color: "var(--text-muted)" }}>
                        <span style={{ color: "var(--text-dim)" }}>EVs:</span>{" "}
                        <span
                          className="tabular-nums"
                          style={{ color: "var(--text)" }}
                        >
                          {formatEvs(m.evs)}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              </div>
              {m.moves && m.moves.length > 0 && (
                <div className="mt-2">
                  <div
                    className="text-[10px] uppercase tracking-wide"
                    style={{ color: "var(--text-dim)" }}
                  >
                    {t("top_teams.moves")}
                  </div>
                  <ul className="mt-1 grid grid-cols-2 gap-x-2 gap-y-1 text-[11px]">
                    {m.moves.map((mv, j) => (
                      <li key={j} style={{ color: "var(--text)" }}>
                        • <EntityChip kind="move" name={mv} />
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          ))}
        </section>
      </div>
    </div>
  );
}
