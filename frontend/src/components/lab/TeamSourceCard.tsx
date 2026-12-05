import { useTranslation } from "react-i18next";
import { Wrench } from "lucide-react";
import { SearchSelect } from "../ui/SearchSelect";
import { ToggleSwitch } from "../ui/FormControls";
import { PokemonSprite } from "../pokemon/PokemonSprite";
import { showdownSpriteFor } from "../../lib/spriteUrl";
import { useLocalize } from "../../hooks/useTranslations";
import { cn } from "../../lib/cn";
import type {
  Pokemon,
  Team,
  TopTeam,
  TopTeamsMeta,
} from "../../lib/types";

export type TeamSource =
  | "draft"
  | "saved"
  | "top"
  | "official"
  | "threats"
  | "paste"
  | "manual";

export interface TeamSideState {
  source: TeamSource;
  savedId: string;
  topIndex: number;
  officialIndex: number;
  paste: string;
  pastedTeam: Team | null;
  manual: string[];
  probableSets: boolean;
}

interface TeamSourceCardProps {
  number: number;
  title: string;
  hint: string;
  state: TeamSideState;
  onChange: (next: TeamSideState) => void;
  team: Team | null;
  teams: Team[];
  topTeams: TopTeam[];
  topMeta: TopTeamsMeta | null | undefined;
  officialTeams: TopTeam[];
  officialLoading: boolean;
  pokedex: Pokemon[];
  regulationLabel: string;
  season: string | null;
  pasteError: string | null;
  onImportPaste: (text: string) => Promise<void> | void;
  onSwap?: () => void;
}

const SOURCE_KEYS: { value: TeamSource; key: string }[] = [
  { value: "draft", key: "lab.source_draft" },
  { value: "saved", key: "lab.source_saved" },
  { value: "top", key: "lab.source_top" },
  { value: "official", key: "lab.source_official" },
  { value: "threats", key: "lab.source_threats" },
  { value: "paste", key: "lab.source_paste" },
  { value: "manual", key: "lab.source_manual" },
];

export function TeamSourceCard({
  number,
  title,
  hint,
  state,
  onChange,
  team,
  teams,
  topTeams,
  topMeta,
  officialTeams,
  officialLoading,
  pokedex,
  regulationLabel,
  season,
  pasteError,
  onImportPaste,
  onSwap,
}: TeamSourceCardProps) {
  const { t } = useTranslation();
  const selectedTeam = teams.find((entry) => String(entry.id) === state.savedId) ?? teams[0] ?? null;
  const selectedTop = topTeams[state.topIndex] ?? topTeams[0] ?? null;
  const selectedOfficial = officialTeams[state.officialIndex] ?? officialTeams[0] ?? null;
  const count = team?.members.filter((member) => member.species.trim()).length ?? 0;

  const update = (patch: Partial<TeamSideState>) =>
    onChange({ ...state, ...patch });

  return (
    <section className="card flex min-w-0 flex-col gap-3 p-4">
      <header className="flex items-start gap-2.5">
        <span
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-black"
          style={{
            backgroundColor: "var(--accent-soft)",
            color: "var(--accent)",
          }}
        >
          {number}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-bold" style={{ color: "var(--text)" }}>
              {title}
            </h2>
            <span
              className="rounded-full border px-1.5 py-0.5 text-[8.5px] font-semibold tabular-nums"
              style={{
                borderColor: count > 0 ? "var(--accent)" : "var(--border)",
                color: count > 0 ? "var(--accent)" : "var(--text-dim)",
              }}
            >
              {count}/6
            </span>
            {onSwap && (
              <button
                type="button"
                className="ml-auto rounded p-1 hover:bg-[var(--bg-elev-strong)]"
                title={t("lab.swap_sides")}
                aria-label={t("lab.swap_sides")}
                style={{ color: "var(--text-dim)" }}
                onClick={onSwap}
              >
                <Wrench size={11} />
              </button>
            )}
          </div>
          <p className="mt-0.5 text-[10px] leading-snug" style={{ color: "var(--text-dim)" }}>
            {hint}
          </p>
        </div>
      </header>

      <div className="grid grid-cols-4 gap-1" role="group" aria-label={t("lab.team_source")}>
        {SOURCE_KEYS.map((source) => {
          const active = state.source === source.value;
          return (
            <button
              key={source.value}
              type="button"
              className={cn(
                "rounded-md border px-1.5 py-1 text-[9.5px] font-medium transition-colors",
                active ? "shadow-sm" : "hover:bg-[var(--bg-elev-strong)]",
              )}
              style={{
                borderColor: active ? "var(--accent)" : "var(--border)",
                backgroundColor: active ? "var(--accent-soft)" : "var(--bg-elev)",
                color: active ? "var(--accent)" : "var(--text-muted)",
              }}
              aria-pressed={active}
              onClick={() => update({ source: source.value })}
            >
              {t(source.key)}
            </button>
          );
        })}
      </div>

      {state.source === "draft" && (
        <p className="text-[10px]" style={{ color: "var(--text-dim)" }}>
          {t("lab.source_draft_hint")}
        </p>
      )}

      {state.source === "saved" && (
        selectedTeam ? (
          <SearchSelect<Team>
            value={selectedTeam}
            options={teams}
            onChange={(next) => {
              if (next?.id != null) update({ savedId: String(next.id) });
            }}
            getOptionLabel={(entry) =>
              `${entry.name || t("lab.unnamed")} · ${entry.members.filter((member) => member.species).length}/6`
            }
            getOptionKey={(entry) => String(entry.id ?? "")}
            allowClear={false}
            triggerClassName="h-9"
          />
        ) : (
          <p className="text-[10px]" style={{ color: "var(--text-dim)" }}>
            {t("lab.no_saved")}
          </p>
        )
      )}

      {state.source === "top" && (
        <div className="space-y-1">
          {topTeams.length > 0 ? (
            <SearchSelect<TopTeam>
              value={selectedTop}
              options={topTeams}
              onChange={(next) =>
                update({ topIndex: next ? Math.max(0, topTeams.indexOf(next)) : 0 })
              }
              getOptionLabel={(entry) =>
                `${entry.tournament} · ${entry.player ?? "—"}${entry.placing ? ` · #${entry.placing}` : ""}`
              }
              getOptionKey={(entry) =>
                `${entry.tournament}-${entry.player}-${entry.placing}`
              }
              allowClear={false}
              triggerClassName="h-9"
            />
          ) : (
            <p className="text-[10px]" style={{ color: "var(--text-dim)" }}>
              {t("common.loading")}
            </p>
          )}
          <p className="text-[9px]" style={{ color: "var(--text-dim)" }}>
            {topMeta
              ? t("lab.top_teams_source", {
                  teams: topMeta.teams_analyzed,
                  source: topMeta.source,
                })
              : t("lab.source_empty")}
          </p>
        </div>
      )}

      {state.source === "official" && (
        <div className="space-y-1">
          <SearchSelect<TopTeam>
            value={selectedOfficial}
            options={officialTeams}
            loading={officialLoading}
            onChange={(next) =>
              update({
                officialIndex: next
                  ? Math.max(0, officialTeams.indexOf(next))
                  : 0,
              })
            }
            getOptionLabel={(entry) =>
              `${entry.tournament} · ${entry.player ?? "—"}${entry.placing ? ` · #${entry.placing}` : ""}`
            }
            getOptionKey={(entry) =>
              `${entry.tournament}-${entry.player}-${entry.placing}-${entry.shared_at ?? ""}`
            }
            allowClear={false}
            triggerClassName="h-9"
            emptyText={t("lab.official_empty")}
          />
          <p className="text-[9px]" style={{ color: "var(--text-dim)" }}>
            {officialLoading
              ? t("common.loading")
              : t("lab.official_source", { teams: officialTeams.length })}
          </p>
        </div>
      )}

      {state.source === "threats" && (
        <p className="text-[10px]" style={{ color: "var(--text-dim)" }}>
          {t("lab.threats_hint", { count: team?.members.length ?? 0 })}
        </p>
      )}

      {state.source === "paste" && (
        <div className="space-y-1.5">
          <textarea
            className="input min-h-[7.5rem] w-full font-mono text-[10px]"
            placeholder={t("lab.paste_placeholder")}
            value={state.paste}
            onChange={(event) => update({ paste: event.target.value })}
          />
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="btn-ghost h-8 text-[10px]"
              disabled={!state.paste.trim()}
              onClick={() => void onImportPaste(state.paste)}
            >
              {t("lab.import_paste")}
            </button>
            {state.pastedTeam && (
              <span className="text-[9px]" style={{ color: "var(--success)" }}>
                {t("lab.paste_ready")}
              </span>
            )}
          </div>
          {pasteError && (
            <p className="text-[9px]" style={{ color: "var(--danger)" }}>
              {pasteError}
            </p>
          )}
        </div>
      )}

      {state.source === "manual" && (
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-1.5">
            {state.manual.map((species, index) => (
              <SearchSelect<Pokemon>
                key={index}
                value={pokedex.find((entry) => entry.name === species) ?? null}
                options={pokedex}
                onChange={(value) => {
                  const next = [...state.manual];
                  next[index] = value?.name ?? "";
                  update({ manual: next });
                }}
                getOptionLabel={(entry) => entry.name}
                getOptionKey={(entry) => entry.id}
                placeholder={t("lab.slot", { slot: index + 1 })}
                triggerClassName="h-8 text-[10px]"
                allowClear={false}
              />
            ))}
          </div>
          <ToggleSwitch
            checked={state.probableSets}
            onChange={(probableSets) => update({ probableSets })}
            label={t("lab.probable_sets")}
          />
          <p className="text-[9px]" style={{ color: "var(--text-dim)" }}>
            {t("lab.probable_sets_hint")}
          </p>
        </div>
      )}

      <div className="mt-auto">
        <TeamSlots team={team} emptyLabel={t("lab.slot_empty")} />
        <div className="mt-2 flex flex-wrap items-center gap-1 text-[9px]" style={{ color: "var(--text-dim)" }}>
          <span>{regulationLabel}</span>
          <span>·</span>
          <span>{season || t("lab.no_season")}</span>
          <span>·</span>
          <span className="tabular-nums">{count}/6</span>
        </div>
      </div>
    </section>
  );
}

function TeamSlots({
  team,
  emptyLabel,
}: {
  team: Team | null;
  emptyLabel: string;
}) {
  const localize = useLocalize();
  return (
    <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-6 xl:grid-cols-3">
      {Array.from({ length: 6 }, (_, index) => {
        const member = team?.members[index] ?? null;
        const species = member?.species?.trim() ?? "";
        return (
          <div
            key={index}
            className={cn(
              "flex min-w-0 items-center gap-1.5 rounded-lg border px-1.5 py-1.5",
              !species && "border-dashed",
            )}
            style={{
              borderColor: species ? "var(--border)" : "var(--border)",
              backgroundColor: species ? "var(--bg-elev)" : "transparent",
            }}
          >
            {species ? (
              <PokemonSprite
                url={showdownSpriteFor(species)}
                name={species}
                size={26}
                className="shrink-0"
              />
            ) : (
              <span
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-dashed text-[8px]"
                style={{ borderColor: "var(--border)", color: "var(--text-dim)" }}
              >
                {index + 1}
              </span>
            )}
            <span className="min-w-0">
              <span
                className="block truncate text-[9.5px] font-medium"
                style={{ color: species ? "var(--text)" : "var(--text-dim)" }}
              >
                {species || emptyLabel}
              </span>
              <span
                className="block truncate text-[8.5px]"
                style={{ color: "var(--text-dim)" }}
              >
                {localize("item", member?.item) || ""}
              </span>
            </span>
          </div>
        );
      })}
    </div>
  );
}
