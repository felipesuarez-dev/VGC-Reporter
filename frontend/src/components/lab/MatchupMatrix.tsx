import { useEffect, useRef, useState } from "react";
import { AlertTriangle, ArrowLeft, ArrowRight } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useLocalize } from "../../hooks/useTranslations";
import { koLabel, type DamageState } from "../../lib/competitive/calc";
import type { MatchupCell } from "../../lib/competitive/matchup";
import { showdownSpriteFor } from "../../lib/spriteUrl";
import type { TeamMember } from "../../lib/types";
import { PokemonSprite } from "../pokemon/PokemonSprite";

/**
 * 6×6 grid of our team (rows) against the rival (columns): best damage dealt,
 * best damage taken, KO class and who acts first.
 */
export function MatchupMatrix({
  ours,
  theirs,
  matrix,
}: {
  ours: TeamMember[];
  theirs: TeamMember[];
  matrix: MatchupCell[][];
}) {
  const { t } = useTranslation();
  const localize = useLocalize();
  // Mobile: any rival column can be scrolled up against the fixed
  // "ours/theirs" column. Without a trailing spacer the scroll stopped once
  // the last column touched the right edge, so only the first rivals could be
  // lined up (Felipe, 0.10.0). Snap points land on whole columns.
  const scroller = useRef<HTMLDivElement>(null);
  const stickyHead = useRef<HTMLTableCellElement>(null);
  const firstRival = useRef<HTMLTableCellElement>(null);
  const [spacer, setSpacer] = useState(0);
  const [stickyWidth, setStickyWidth] = useState(0);
  useEffect(() => {
    const measure = () => {
      const view = scroller.current?.clientWidth ?? 0;
      const sticky = stickyHead.current?.offsetWidth ?? 0;
      const column = firstRival.current?.offsetWidth ?? 0;
      setStickyWidth(sticky);
      setSpacer(Math.max(0, view - sticky - column));
    };
    measure();
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    if (observer && scroller.current) observer.observe(scroller.current);
    return () => observer?.disconnect();
  }, [theirs.length]);

  const formatDamage = (value: number | null, state: DamageState) => {
    if (value === null) return "—";
    if (state === "immune") return "0×";
    if (value > 0 && value < 1) return "<1%";
    return `${value.toFixed(0)}%`;
  };

  const stateText = (state: DamageState, move: string | null) => {
    if (state === "immune") return t("lab.immune");
    if (state === "no-moves") return t("lab.no_moves");
    if (state === "no-damage") return t("lab.no_damage_moves");
    if (state === "unknown") return t("lab.calc_unknown");
    return localize("move", move) || "—";
  };

  return (
    <section className="card space-y-3 p-0">
      <div className="flex flex-wrap items-end justify-between gap-3 px-4 pt-4">
        <div>
          <h2 className="text-sm font-semibold" style={{ color: "var(--text)" }}>
            {t("lab.matrix_title")}
          </h2>
          <p className="mt-0.5 text-[10px]" style={{ color: "var(--text-dim)" }}>
            {t("lab.matrix_hint")}
          </p>
        </div>
        <div className="flex flex-wrap gap-3 text-[9px]" style={{ color: "var(--text-dim)" }}>
          <span className="inline-flex items-center gap-1">
            <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: "var(--success)" }} />
            {t("lab.we_win")}
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: "var(--danger)" }} />
            {t("lab.they_win")}
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: "var(--warning)" }} />
            {t("lab.neutral")}
          </span>
          <span>{t("lab.matrix_states_hint")}</span>
        </div>
      </div>

      <div
        ref={scroller}
        className="snap-x snap-mandatory overflow-x-auto px-4 pb-4"
        style={{ scrollPaddingLeft: stickyWidth + 16 }}
        data-testid="matrix-scroller"
      >
        <table className="w-full min-w-[46rem] border-separate border-spacing-0 text-left text-[10px]">
          <thead>
            <tr style={{ color: "var(--text-dim)" }}>
              <th
                ref={stickyHead}
                className="sticky left-0 z-10 border-b px-2 py-2 font-medium"
                style={{ backgroundColor: "var(--bg-elev)", borderColor: "var(--border)" }}
              >
                {t("lab.ours_theirs")}
              </th>
              {theirs.map((member, col) => (
                <th
                  key={member.species}
                  ref={col === 0 ? firstRival : undefined}
                  className="snap-start border-b px-1 py-2 text-center font-medium"
                  style={{ borderColor: "var(--border)" }}
                >
                  <span className="flex flex-col items-center gap-0.5">
                    <PokemonSprite
                      url={showdownSpriteFor(member.species)}
                      name={member.species}
                      size={26}
                    />
                    <span className="max-w-[5.5rem] truncate">{member.species}</span>
                  </span>
                </th>
              ))}
              {spacer > 0 && <th aria-hidden="true" style={{ minWidth: spacer, width: spacer }} className="md:hidden" />}
            </tr>
          </thead>
          <tbody>
            {ours.map((member, row) => (
              <tr key={member.species}>
                <th
                  className="sticky left-0 z-10 border-b px-2 py-1.5 text-left font-medium"
                  style={{
                    backgroundColor: "var(--bg-elev)",
                    borderColor: "var(--border)",
                    color: "var(--text)",
                  }}
                >
                  <span className="flex items-center gap-1.5">
                    <PokemonSprite
                      url={showdownSpriteFor(member.species)}
                      name={member.species}
                      size={24}
                    />
                    <span className="max-w-[6rem] truncate">{member.species}</span>
                  </span>
                </th>
                {theirs.map((rival, col) => {
                  const cell = matrix[row]?.[col];
                  if (!cell) {
                    return (
                      <td
                        key={rival.species}
                        className="border-b"
                        style={{ borderColor: "var(--border)" }}
                      />
                    );
                  }
                  const known =
                    cell.out !== null && cell.incoming !== null;
                  const compare = known
                    ? cell.out! > cell.incoming!
                      ? "win"
                      : cell.out! < cell.incoming!
                        ? "lose"
                        : "tie"
                    : null;
                  const tone =
                    compare === "win"
                      ? "var(--success)"
                      : compare === "lose"
                        ? "var(--danger)"
                        : compare === "tie"
                          ? "var(--warning)"
                          : "var(--text-dim)";
                  const background =
                    compare === "win"
                      ? "color-mix(in srgb, var(--success) 9%, transparent)"
                      : compare === "lose"
                        ? "color-mix(in srgb, var(--danger) 8%, transparent)"
                        : "color-mix(in srgb, var(--bg-elev-strong) 70%, transparent)";
                  const outLabel = stateText(cell.outState, cell.outMove);
                  const inLabel = stateText(
                    cell.incomingState,
                    cell.incomingMove,
                  );
                  const ko =
                    cell.outKo === "guaranteed"
                      ? t("lab.ko_guaranteed")
                      : cell.outKo === "possible"
                        ? t("lab.ko_possible")
                        : koLabel(cell.out);
                  return (
                    <td
                      key={rival.species}
                      className="border-b p-1"
                      style={{ borderColor: "var(--border)" }}
                    >
                      <div
                        className="rounded-lg border px-1.5 py-1 text-center"
                        title={`${outLabel} (${formatDamage(cell.out, cell.outState)}) · ${inLabel} (${formatDamage(cell.incoming, cell.incomingState)})${ko ? ` · ${ko}` : ""}`}
                        style={{
                          borderColor:
                            compare === "win"
                              ? "color-mix(in srgb, var(--success) 35%, var(--border))"
                              : compare === "lose"
                                ? "color-mix(in srgb, var(--danger) 35%, var(--border))"
                                : "var(--border)",
                          backgroundColor: background,
                        }}
                      >
                        {cell.threatened && (
                          <div
                            className="flex items-center justify-center gap-0.5 text-[8px] font-semibold"
                            style={{ color: "var(--danger)" }}
                            title={t("lab.threatened_hint")}
                          >
                            <AlertTriangle size={8} />
                            {t("lab.threatened")}
                          </div>
                        )}
                        <div className="flex items-baseline justify-center gap-1 tabular-nums">
                          <span className="text-[12px] font-bold" style={{ color: tone }}>
                            {formatDamage(cell.out, cell.outState)}
                          </span>
                          <span className="text-[9px]" style={{ color: "var(--text-dim)" }}>
                            / {formatDamage(cell.incoming, cell.incomingState)}
                          </span>
                        </div>
                        <div
                          className="mt-0.5 flex items-center justify-center gap-0.5 text-[8.5px]"
                          style={{
                            color:
                              cell.order === "first"
                                ? "var(--success)"
                                : cell.order === "second"
                                  ? "var(--danger)"
                                  : "var(--warning)",
                          }}
                        >
                          {cell.order === "first" ? (
                            <ArrowRight size={8} />
                          ) : cell.order === "second" ? (
                            <ArrowLeft size={8} />
                          ) : (
                            "="
                          )}
                          <span className="max-w-[5.5rem] truncate">
                            {outLabel}
                            {ko && cell.outState === "ok" ? ` · ${ko}` : ""}
                          </span>
                        </div>
                      </div>
                    </td>
                  );
                })}
                {spacer > 0 && <td aria-hidden="true" className="md:hidden" />}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
