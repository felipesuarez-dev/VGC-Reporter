import { useTranslation } from "react-i18next";
import { statLabel } from "../../lib/labels";
import { natureEffectOf } from "../../lib/natures";

/** "▲ Ata ▼ AtEsp" next to a nature name, so lists show what it changes. */
export function NatureEffectTag({ nature, className = "" }: { nature: string | null | undefined; className?: string }) {
  const { t } = useTranslation();
  const effect = natureEffectOf(nature);
  if (!nature) return null;
  if (!effect?.up || !effect.down) {
    return (
      <span className={`text-[9px] ${className}`} style={{ color: "var(--text-dim)" }}>
        {t("natures.neutral")}
      </span>
    );
  }
  return (
    <span
      className={`inline-flex items-center gap-1 text-[9px] tabular-nums ${className}`}
      title={t("natures.effect_hint", { up: statLabel(t, effect.up), down: statLabel(t, effect.down) })}
    >
      <span style={{ color: "var(--success)" }}>▲ {statLabel(t, effect.up)}</span>
      <span style={{ color: "var(--danger)" }}>▼ {statLabel(t, effect.down)}</span>
    </span>
  );
}
