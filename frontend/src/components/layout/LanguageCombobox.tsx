import { useTranslation } from "react-i18next";
import { ChevronDown } from "lucide-react";
import { cn } from "../../lib/cn";
import { ipc } from "../../lib/ipc";
import { appLanguage } from "../../lib/locale";
import { SelectionMenu, type SelectionOption } from "./SelectionMenu";

interface Props {
  variant?: "default" | "titlebar";
  /** Tighter trigger used by the mobile topbar so controls fit at 360 px. */
  compact?: boolean;
}

interface LanguageOption {
  code: string;
  /** Short code shown in the trigger ("LAT", "ES"...). */
  short: string;
  label: string;
  flag: string;
}

// LatAm is the default Spanish (0.10.0). There is no flag for Latin America;
// Felipe asked for Chile's.
const LANGUAGES: LanguageOption[] = [
  { code: "es-419", short: "LAT", label: "Español (Latinoamérica)", flag: "🇨🇱" },
  { code: "es", short: "ES", label: "Español (España)", flag: "🇪🇸" },
  { code: "en", short: "EN", label: "English", flag: "🇬🇧" },
  { code: "pt", short: "PT", label: "Português", flag: "🇵🇹" },
  { code: "it", short: "IT", label: "Italiano", flag: "🇮🇹" },
  { code: "fr", short: "FR", label: "Français", flag: "🇫🇷" },
];

function resolveCode(raw: string): string {
  return appLanguage(raw);
}

export function LanguageCombobox({
  variant = "default",
  compact = false,
}: Props) {
  const { t, i18n } = useTranslation();
  const current = resolveCode(i18n.language);

  const change = async (code: string) => {
    await i18n.changeLanguage(code);
    localStorage.setItem("lang", code);
    try {
      await ipc.setSetting("language", code);
    } catch {
      // Settings may not exist on first launch; the language still changed.
    }
  };

  const options: SelectionOption[] = LANGUAGES.map((language) => ({
    id: language.code,
    label: language.label,
    keywords: language.code,
    leading: <span aria-hidden>{language.flag}</span>,
  }));
  const active = LANGUAGES.find((language) => language.code === current) ?? LANGUAGES[0];

  return (
    <SelectionMenu
      label={t("settings.language")}
      trigger={
        <>
          <span aria-hidden>{active.flag}</span>
          <span>{active.short}</span>
          {!compact && <ChevronDown className="h-3 w-3" />}
        </>
      }
      triggerClassName={cn(
        "rounded border uppercase tracking-wider",
        compact
          ? "h-8 min-w-9 justify-center gap-1 px-1 text-[10px]"
          : variant === "titlebar"
            ? "px-2 py-0.5 text-[10px]"
            : "px-2 py-0.5 text-xs",
      )}
      options={options}
      selectedId={current}
      onSelect={(code) => void change(code)}
      searchable
      searchPlaceholder={`${t("common.search")}…`}
      openUp={false}
      widthClass="w-64"
    />
  );
}
