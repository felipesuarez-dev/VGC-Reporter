import { useTranslation } from "react-i18next";
import { useLocalize, type LocalizeKind } from "../../hooks/useTranslations";
import { useDescribe } from "../../hooks/useEntityDescriptions";
import { useMoveSummary } from "../../hooks/useMoveCatalog";
import { MoveCategoryIcon } from "../pokemon/MoveCategoryIcon";
import { TypeBadge } from "../pokemon/TypeBadge";
import { Tooltip } from "../ui/Tooltip";
import { cn } from "../../lib/cn";
import { prettifyItemName } from "../../lib/labels";
import { ItemSprite } from "../items/ItemSprite";
import {
  useAbilityDetailStore,
  useItemDetailStore,
  useMoveDetailStore,
} from "../../stores/entityDetailStore";

interface Props {
  kind: LocalizeKind;
  name: string | null | undefined;
  className?: string;
  /** Click opens the move/item/ability detail (default). */
  linked?: boolean;
}

export function EntityChip({ kind, name, className, linked = true }: Props) {
  const { t } = useTranslation();
  const localize = useLocalize();
  const describe = useDescribe();
  const moveSummary = useMoveSummary();
  const openMove = useMoveDetailStore((s) => s.open);
  const openItem = useItemDetailStore((s) => s.open);
  const openAbility = useAbilityDetailStore((s) => s.open);
  if (!name) return null;
  // Every move, item or ability chip is a link to its detail (0.10.0: the
  // move detail was only reachable from the global search).
  const open =
    !linked
      ? null
      : kind === "move"
        ? openMove
        : kind === "item"
          ? openItem
          : kind === "ability"
            ? openAbility
            : null;
  const activate = (event: { stopPropagation: () => void; preventDefault: () => void }) => {
    if (!open || !name) return;
    event.stopPropagation();
    event.preventDefault();
    open(name);
  };
  const localized = localize(kind, name);
  const label =
    kind === "item" && localized === name
      ? prettifyItemName(name)
      : localized || name;
  const kindLabel = t(`entity.${kind}`);
  const description = describe(kind, name);
  const summary = kind === "move" ? moveSummary(name) : null;

  const tooltip = (
    <div className="space-y-1">
      <div
        className="flex items-center gap-1.5 text-[11px] font-semibold"
        style={{ color: "var(--text)" }}
      >
        {kind === "item" && <ItemSprite name={name} size={18} />}
        <span>{label}</span>
        {summary && <TypeBadge type={summary.type_} />}
        {summary && (
          <span
            className="inline-flex items-center gap-0.5 rounded-full border px-1 py-[1px] text-[9px] uppercase tracking-wide"
            style={{
              color: "var(--text-muted)",
              borderColor: "var(--border)",
            }}
            title={t(`tooltip.move_category.${summary.category.toLowerCase()}`)}
          >
            <MoveCategoryIcon category={summary.category} />
            {t(`tooltip.move_category.${summary.category.toLowerCase()}`)}
          </span>
        )}
      </div>
      <div
        className="text-[10px] uppercase tracking-wide"
        style={{ color: "var(--text-dim)" }}
      >
        {kindLabel}
      </div>
      {description && (
        <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>
          {description}
        </div>
      )}
    </div>
  );

  return (
    <Tooltip content={tooltip}>
      <span
        className={cn(
          open
            ? "cursor-pointer underline decoration-dotted decoration-[var(--text-dim)] underline-offset-2 hover:text-[var(--accent)] hover:decoration-[var(--accent)]"
            : "cursor-help underline decoration-dotted decoration-[var(--text-dim)] underline-offset-2",
          className,
        )}
        role={open ? "link" : undefined}
        tabIndex={open ? 0 : undefined}
        onClick={open ? activate : undefined}
        onKeyDown={
          open
            ? (event) => {
                if (event.key === "Enter" || event.key === " ") activate(event);
              }
            : undefined
        }
        data-testid={open ? `entity-link-${kind}` : undefined}
      >
        {kind === "item" && (
          <ItemSprite
            name={name}
            size={16}
            className="mr-1 inline-block align-[-3px]"
          />
        )}
        {label}
      </span>
    </Tooltip>
  );
}
