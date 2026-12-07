import { useState } from "react";
import { useTranslation } from "react-i18next";
import { SegmentedControl } from "../ui/FormControls";
import { MarkdownText } from "../ui/MarkdownText";

type View = "preview" | "edit";

/**
 * The team's game plan in Markdown (stored in `team.notes`). The Coach writes
 * it when it builds a team; the user can read it rendered or edit the source.
 */
export function GamePlanNotes({
  value,
  onChange,
}: {
  value: string;
  onChange: (next: string) => void;
}) {
  const { t } = useTranslation();
  const [view, setView] = useState<View>(value.trim() ? "preview" : "edit");
  return (
    <section className="card space-y-2">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold" style={{ color: "var(--text)" }}>
            {t("team_builder.game_plan_title")}
          </h2>
          <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
            {t("team_builder.game_plan_hint")}
          </p>
        </div>
        <SegmentedControl<View>
          value={view}
          onChange={setView}
          options={[
            { value: "preview", label: t("team_builder.game_plan_preview") },
            { value: "edit", label: t("team_builder.game_plan_edit") },
          ]}
        />
      </div>
      {view === "edit" ? (
        <textarea
          className="input min-h-[16rem] w-full font-mono text-xs leading-relaxed"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={t("team_builder.notes_placeholder")}
          aria-label={t("team_builder.game_plan_title")}
        />
      ) : value.trim() ? (
        <div className="max-w-none overflow-x-auto text-sm">
          <MarkdownText text={value} />
        </div>
      ) : (
        <p className="text-xs" style={{ color: "var(--text-dim)" }}>
          {t("team_builder.game_plan_empty")}
        </p>
      )}
    </section>
  );
}
