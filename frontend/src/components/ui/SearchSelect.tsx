import { Command } from "cmdk";
import { Check, ChevronsUpDown, Loader2, Star, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../../lib/cn";

export interface SearchSelectProps<T> {
  value: T | null;
  options: T[];
  onChange: (value: T | null) => void;
  getOptionLabel?: (opt: T) => string;
  getOptionKey?: (opt: T) => string;
  renderOption?: (opt: T, selected: boolean) => React.ReactNode;
  /** How the chosen value looks in the closed field (defaults to its label). */
  renderValue?: (value: T) => React.ReactNode;
  /** Optional section heading per option; options keep their order and are
   * grouped under the first heading each group appears with. */
  getOptionGroup?: (opt: T) => string;
  /** Show the selected option first, marked with the accent star (as in the
   * language and theme menus) and separated from the rest by a line. */
  pinSelected?: boolean;
  placeholder?: string;
  emptyText?: string;
  allowClear?: boolean;
  disabled?: boolean;
  /** Opens immediately and shows a spinner while the options are fetched. */
  loading?: boolean;
  className?: string;
  triggerClassName?: string;
  /** Optional favorite/pinned option rendered with a star. */
  favorite?: T | null;
  onFavoriteChange?: (option: T) => void;
  favoriteTitle?: string;
}

export function SearchSelect<T>({
  value,
  options,
  onChange,
  getOptionLabel = (o) => String(o),
  getOptionKey,
  renderOption,
  renderValue,
  getOptionGroup,
  pinSelected = false,
  placeholder,
  emptyText,
  allowClear = true,
  disabled = false,
  loading = false,
  className,
  triggerClassName,
  favorite = null,
  onFavoriteChange,
  favoriteTitle,
}: SearchSelectProps<T>) {
  const { t } = useTranslation();
  const resolvedPlaceholder = placeholder ?? t("common.search_placeholder");
  const resolvedEmpty = emptyText ?? t("common.empty");
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  const keyOf = (opt: T) => (getOptionKey ? getOptionKey(opt) : getOptionLabel(opt));
  const pinned =
    pinSelected && value !== null
      ? (options.find((opt) => keyOf(opt) === keyOf(value)) ?? null)
      : null;
  const rest = pinned ? options.filter((opt) => keyOf(opt) !== keyOf(pinned)) : options;

  useEffect(() => {
    if (!open) return;
    function onClick(e: MouseEvent) {
      if (!containerRef.current?.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const display = value !== null ? getOptionLabel(value) : "";

  const renderItem = (opt: T) => {
                const label = getOptionLabel(opt);
                const k = keyOf(opt);
                const selected = value !== null && keyOf(value) === k;
                const isFavorite = favorite !== null && keyOf(favorite) === k;
                return (
                  <Command.Item
                    key={k}
                    value={label}
                    onSelect={() => {
                      onChange(opt);
                      setOpen(false);
                    }}
                    className={cn(
                      "flex cursor-pointer items-center gap-1 px-2 py-1.5 text-sm",
                      "text-[var(--text)] aria-selected:bg-[var(--bg-elev-strong)]",
                      pinSelected && selected && "bg-[var(--accent-soft)] text-[var(--accent)]",
                    )}
                  >
                    {onFavoriteChange && (
                      <button
                        type="button"
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded hover:text-amber-300"
                        style={{ color: "var(--text-muted)" }}
                        onPointerDown={(event) => event.stopPropagation()}
                        onMouseDown={(event) => event.stopPropagation()}
                        onClick={(event) => {
                          event.preventDefault();
                          event.stopPropagation();
                          onFavoriteChange(opt);
                        }}
                        title={favoriteTitle ?? t("dashboard.format_favorite")}
                        aria-label={
                          favoriteTitle ?? t("dashboard.format_favorite")
                        }
                        aria-pressed={isFavorite}
                      >
                        <Star
                          className={cn(
                            "h-3.5 w-3.5",
                            isFavorite && "fill-amber-300 text-amber-300",
                          )}
                        />
                      </button>
                    )}
                    <span className="flex min-w-0 flex-1 items-center justify-between gap-2">
                      {renderOption ? (
                        renderOption(opt, selected)
                      ) : (
                        <span className="truncate">{label}</span>
                      )}
                      {selected &&
                        (pinSelected ? (
                          <Star
                            size={13}
                            fill="currentColor"
                            className="shrink-0"
                            style={{ color: "var(--accent)" }}
                            aria-hidden
                          />
                        ) : (
                          <Check
                            className="h-4 w-4 shrink-0"
                            style={{ color: "var(--accent)" }}
                          />
                        ))}
                    </span>
                  </Command.Item>
                );
  };

  return (
    <div ref={containerRef} className={cn("relative", className)}>
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        className={cn(
          "input flex items-center justify-between gap-2 text-left",
          disabled && "cursor-not-allowed opacity-60",
          triggerClassName,
        )}
        style={!display ? { color: "var(--text-dim)" } : undefined}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
      >
        {value !== null && renderValue ? (
          <span className="flex min-w-0 flex-1 items-center">{renderValue(value)}</span>
        ) : (
          <span className="truncate">{display || resolvedPlaceholder}</span>
        )}
        <span
          className="flex items-center gap-1"
          style={{ color: "var(--text-muted)" }}
        >
          {allowClear && value !== null && !disabled && (
            <X
              className="h-4 w-4 hover:text-[var(--text)]"
              onClick={(e) => {
                e.stopPropagation();
                onChange(null);
              }}
            />
          )}
          <ChevronsUpDown className="h-4 w-4" />
        </span>
      </button>

      {open && (
        <div
          id={listId}
          className="absolute z-50 mt-1 w-full overflow-hidden rounded-lg border shadow-xl"
          style={{
            backgroundColor: "var(--bg-elev)",
            borderColor: "var(--border)",
          }}
        >
          <Command label={resolvedPlaceholder} className="flex flex-col">
            <Command.Input
              autoFocus
              placeholder={resolvedPlaceholder}
              className="w-full border-b bg-transparent px-3 py-2 text-sm outline-none placeholder:text-[var(--text-dim)]"
              style={{
                borderColor: "var(--border)",
                color: "var(--text)",
              }}
            />
            {loading ? (
              <div
                className="flex items-center gap-2 px-3 py-4 text-sm"
                style={{ color: "var(--text-dim)" }}
                role="status"
              >
                <Loader2 className="h-4 w-4 animate-spin" />
                {t("common.loading")}
              </div>
            ) : (
            <Command.List className="max-h-64 overflow-y-auto">
              <Command.Empty
                className="px-3 py-4 text-center text-sm"
                style={{ color: "var(--text-dim)" }}
              >
                {resolvedEmpty}
              </Command.Empty>
              {pinned && (
                <>
                  {renderItem(pinned)}
                  <Command.Separator
                    alwaysRender
                    className="mx-2 my-1 h-px"
                    style={{ backgroundColor: "var(--border)" }}
                  />
                </>
              )}
              {groupOptions(rest, getOptionGroup).map(([heading, group]) => {
                const items = group.map(renderItem);
                return heading === null ? (
                  items
                ) : (
                  <Command.Group
                    key={heading}
                    heading={heading}
                    className="[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:pt-2 [&_[cmdk-group-heading]]:text-[10px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-wide [&_[cmdk-group-heading]]:text-[var(--text-dim)]"
                  >
                    {items}
                  </Command.Group>
                );
              })}
            </Command.List>
            )}
          </Command>
        </div>
      )}
    </div>
  );
}

/** Groups in first-appearance order; a single null group when ungrouped. */
function groupOptions<T>(
  options: readonly T[],
  getOptionGroup: ((opt: T) => string) | undefined,
): [string | null, T[]][] {
  if (!getOptionGroup) return [[null, [...options]]];
  const groups = new Map<string, T[]>();
  for (const opt of options) {
    const key = getOptionGroup(opt);
    const list = groups.get(key) ?? [];
    list.push(opt);
    groups.set(key, list);
  }
  return [...groups.entries()];
}
