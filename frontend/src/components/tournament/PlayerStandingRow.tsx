import { ChevronDown } from "lucide-react";
import { useTranslation } from "react-i18next";
import { countryFlag } from "../../lib/countries";

export interface PlayerStandingRowProps {
  place: string | number | null;
  country: string | null | undefined;
  name: string;
  record: string | null | undefined;
  expanded: boolean;
  canExpand: boolean;
  onToggle: () => void;
}

/**
 * One official standings row.
 *
 * The whole row is the control: clicking anywhere, Enter or Space toggles the
 * expanded rounds. The chevron is a visual affordance only (not a second tab
 * stop) and stops propagation so a click on it toggles exactly once. A row
 * without matches or team is inert.
 */
export function PlayerStandingRow({
  place,
  country,
  name,
  record,
  expanded,
  canExpand,
  onToggle,
}: PlayerStandingRowProps) {
  const { t } = useTranslation();

  const handleKeyDown = (event: React.KeyboardEvent<HTMLTableRowElement>) => {
    if (event.key !== "Enter" && event.key !== " " && event.key !== "Spacebar") {
      return;
    }
    event.preventDefault();
    onToggle();
  };

  return (
    <tr
      data-player-row
      className={
        canExpand
          ? "cursor-pointer border-t transition-colors hover:bg-[var(--bg-elev-strong)]"
          : "border-t"
      }
      style={{ borderColor: "var(--border)" }}
      tabIndex={canExpand ? 0 : undefined}
      aria-expanded={canExpand ? expanded : undefined}
      aria-disabled={canExpand ? undefined : true}
      aria-label={
        canExpand
          ? t(expanded ? "official.hide_rounds" : "official.show_rounds", {
              player: name,
            })
          : undefined
      }
      onClick={canExpand ? onToggle : undefined}
      onKeyDown={canExpand ? handleKeyDown : undefined}
    >
      <td className="px-2 py-1.5 font-mono" style={{ color: "var(--text-dim)" }}>
        {place ?? "—"}
      </td>
      <td className="px-2 py-1.5">
        <span className="mr-1">{countryFlag(country)}</span>
        {name}
      </td>
      <td
        className="px-2 py-1.5 font-mono"
        style={{ color: "var(--text-muted)" }}
      >
        {record ?? "—"}
      </td>
      <td className="px-1 py-1 text-center">
        <button
          type="button"
          tabIndex={-1}
          aria-hidden="true"
          className="inline-flex h-6 w-6 items-center justify-center rounded-md transition-colors hover:bg-[var(--bg-elev-strong)] disabled:cursor-default disabled:opacity-25"
          style={{ color: "var(--text-dim)" }}
          disabled={!canExpand}
          onClick={(event) => {
            event.stopPropagation();
            onToggle();
          }}
        >
          <ChevronDown
            size={12}
            className={
              expanded ? "rotate-180 transition-transform" : "transition-transform"
            }
          />
        </button>
      </td>
    </tr>
  );
}
