import { useTranslation } from "react-i18next";
import { cn } from "../../lib/cn";

type ContentWidth = "contained" | "full";

export function ContentWidthPreview({
  value,
  onChange,
}: {
  value: ContentWidth;
  onChange: (value: ContentWidth) => void;
}) {
  const { t } = useTranslation();
  const options: { value: ContentWidth; label: string }[] = [
    {
      value: "contained",
      label: t("settings.content_width_contained"),
    },
    {
      value: "full",
      label: t("settings.content_width_full"),
    },
  ];

  return (
    <div>
      <div
        role="radiogroup"
        aria-label={t("settings.content_width")}
        className="grid max-w-md grid-cols-2 gap-2"
      >
        {options.map((option) => {
          const selected = value === option.value;
          const contained = option.value === "contained";
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onChange(option.value)}
              className={cn(
                "rounded-xl border p-2 text-left transition-colors",
              )}
              style={{
                borderColor: selected ? "var(--accent)" : "var(--border)",
                backgroundColor: selected
                  ? "var(--accent-soft)"
                  : "var(--bg-elev)",
              }}
            >
              <div
                className="mb-1.5 flex items-center justify-between gap-1 text-[9px] font-semibold uppercase tracking-wide"
                style={{
                  color: selected ? "var(--accent)" : "var(--text-dim)",
                }}
              >
                <span className="truncate">{option.label}</span>
                <span
                  className="h-1.5 w-1.5 shrink-0 rounded-full border"
                  style={{
                    borderColor: selected ? "var(--accent)" : "var(--border)",
                    backgroundColor: selected
                      ? "var(--accent)"
                      : "transparent",
                  }}
                />
              </div>

              <div
                className="overflow-hidden rounded-md border"
                style={{
                  borderColor: "var(--border)",
                  backgroundColor: "var(--bg)",
                }}
              >
                <div
                  className="flex h-3 items-center gap-1 border-b px-1.5"
                  style={{
                    borderColor: "var(--border)",
                    backgroundColor: "var(--bg-elev-strong)",
                  }}
                >
                  <span
                    className="h-1 w-1 rounded-full"
                    style={{ backgroundColor: "var(--danger)" }}
                  />
                  <span
                    className="h-1 w-1 rounded-full"
                    style={{ backgroundColor: "var(--warning)" }}
                  />
                  <span
                    className="h-1 w-1 rounded-full"
                    style={{ backgroundColor: "var(--success)" }}
                  />
                </div>
                <div className={cn("p-1.5", contained && "px-5")}>
                  <div
                    className="space-y-1 rounded-sm border p-1.5"
                    style={{
                      borderColor: "var(--border)",
                      backgroundColor: "var(--bg-elev)",
                    }}
                  >
                    <div
                      className="h-1 w-3/4 rounded-full"
                      style={{ backgroundColor: "var(--text-dim)", opacity: 0.7 }}
                    />
                    <div
                      className="h-1 w-1/2 rounded-full"
                      style={{ backgroundColor: "var(--border)" }}
                    />
                    <div className="grid grid-cols-3 gap-1 pt-0.5">
                      {[0, 1, 2].map((index) => (
                        <span
                          key={index}
                          className="h-3 rounded-sm"
                          style={{
                            backgroundColor: "var(--bg-elev-strong)",
                            border: "1px solid var(--border)",
                          }}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </button>
          );
        })}
      </div>
      <p className="mt-1.5 text-[10px]" style={{ color: "var(--text-dim)" }}>
        {t("settings.content_width_preview")}
      </p>
    </div>
  );
}
