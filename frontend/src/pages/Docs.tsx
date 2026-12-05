import {
  Children,
  isValidElement,
  memo,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeSlug from "rehype-slug";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  ChevronRight,
  Code2,
  Database,
  ExternalLink,
  FileText,
  GitBranch,
  Menu,
  Search,
  X,
} from "lucide-react";
import { openExternal } from "../lib/openExternal";
import { APP_VERSION, shortVersion } from "../lib/version";
import { MermaidDiagram } from "../components/docs/MermaidDiagram";
import { useModalBack } from "../hooks/useModalBack";
import {
  CHANGELOG,
  type ChangelogEntry,
  type ChangeKind,
} from "../content/changelog";
import {
  DOC_GROUPS,
  DOC_PAGES,
  RELEASE_PAGES,
  findDoc,
  neighborsOf,
  resolveDocLink,
  resolveRepoPath,
  searchDocs,
  stripFirstHeading,
  type DocGroup,
  type DocPage,
  type DocSearchResult,
} from "../content/docsSource";

const REPO_URL = "https://github.com/felipesuarez-dev/VGC-Reporter";
const REPO_BLOB = `${REPO_URL}/blob/main`;

const SOURCES = [
  { label: "infovgc", url: "https://infovgc.com/meta" },
  { label: "MetaVGC", url: "https://metavgc.com/cores" },
  { label: "Pokéos", url: "https://www.pokeos.com/champions/battle-data" },
  { label: "Limitless", url: "https://play.limitlesstcg.com/" },
  { label: "Labmaus", url: "https://labmaus.net/" },
  { label: "PokéBase", url: "https://pokebase.app/pokemon-champions/tournaments" },
  { label: "PokéData", url: "https://pokedata.ovh/" },
  { label: "Smogon", url: "https://www.smogon.com/stats/" },
  { label: "Pikalytics", url: "https://www.pikalytics.com/" },
];

const FLOW = [
  {
    title: "Fuentes externas",
    detail: "infovgc, MetaVGC, Pokéos, Limitless, Labmaus",
  },
  {
    title: "HttpClient",
    detail: "caché SQLite, TTL por URL, single-flight y anti-bot",
  },
  {
    title: "Services",
    detail: "merge, fechas reales, procedencia y estado por fuente",
  },
  {
    title: "Commands IPC",
    detail: "handlers delgados y tipos ts-rs compartidos",
  },
  {
    title: "React",
    detail: "Meta, Laboratorio, Constructor, Coach y Docs",
  },
];

function headingId(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

export function Docs() {
  const { "*": splat } = useParams();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const slug = (splat ?? "").replace(/^\/+|\/+$/g, "");
  const page = findDoc(slug);
  const home = slug === "";
  const changelog = slug === "changelog";
  const [query, setQuery] = useState("");
  const [mobileNav, setMobileNav] = useState(false);
  useModalBack(mobileNav, () => setMobileNav(false));
  const mainRef = useRef<HTMLElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const searching = query.trim().length >= 2;
  const results = useMemo(
    () => (searching ? searchDocs(query) : []),
    [query, searching],
  );

  const go = (next: string) => {
    setQuery("");
    setMobileNav(false);
    navigate(next ? `/docs/${next}` : "/docs");
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }
      event.preventDefault();
      searchRef.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    // jsdom does not implement scrollTo; the browser path uses it.
    mainRef.current?.scrollTo?.({ top: 0 });
  }, [slug, query, searching, home, changelog]);

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden bg-[var(--bg)]">
      <header
        className="sticky top-0 z-30 shrink-0 border-b backdrop-blur"
        style={{
          borderColor: "var(--border)",
          backgroundColor: "color-mix(in srgb, var(--bg) 88%, transparent)",
          // On mobile this header replaces the app topbar, so it owns the
          // status-bar inset (inline: viewport-fit only honours inline env()).
          paddingTop: "env(safe-area-inset-top, 0px)",
        }}
      >
        <div className="flex w-full flex-wrap items-center gap-2 px-3 py-2.5 md:px-5 lg:px-7">
          <button
            type="button"
            className="btn-ghost h-8 shrink-0 text-[11px]"
            onClick={() => navigate("/dashboard")}
          >
            <ArrowLeft size={13} className="mr-1" />
            <span className="hidden sm:inline">{t("docs.back")}</span>
          </button>
          <div className="flex min-w-0 items-center gap-2">
            <span
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg"
              style={{ backgroundColor: "var(--accent-soft)", color: "var(--accent)" }}
            >
              <BookOpen size={14} />
            </span>
            <span className="truncate text-sm font-bold" style={{ color: "var(--text)" }}>
              {t("docs.title")}
            </span>
            <span
              className="hidden shrink-0 rounded-full border px-2 py-0.5 text-[9px] font-semibold sm:inline"
              style={{ borderColor: "var(--border)", color: "var(--text-dim)" }}
            >
              {shortVersion(APP_VERSION)}
            </span>
          </div>
          <label
            className="order-last flex h-9 w-full items-center gap-2 rounded-lg border px-3 sm:order-none sm:ml-auto sm:w-[min(24rem,48vw)]"
            style={{ borderColor: "var(--border)", backgroundColor: "var(--bg-elev)" }}
          >
            <Search size={13} style={{ color: "var(--text-dim)" }} />
            <input
              ref={searchRef}
              className="min-w-0 flex-1 bg-transparent text-xs outline-none"
              placeholder={t("docs.search")}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape") setQuery("");
              }}
            />
            {query ? (
              <button
                type="button"
                className="rounded p-0.5 hover:text-[var(--text)]"
                style={{ color: "var(--text-dim)" }}
                onClick={() => setQuery("")}
                aria-label={t("docs.clear_search")}
              >
                <X size={12} />
              </button>
            ) : (
              <kbd
                className="hidden rounded border px-1.5 py-0.5 text-[9px] sm:inline"
                style={{ borderColor: "var(--border)", color: "var(--text-dim)" }}
              >
                /
              </kbd>
            )}
          </label>
          <button
            type="button"
            className="btn-ghost h-9 w-9 shrink-0 p-0 lg:hidden"
            onClick={() => setMobileNav(true)}
            aria-label={t("docs.menu")}
          >
            <Menu size={16} />
          </button>
        </div>
      </header>

      <div className="grid min-h-0 w-full flex-1 grid-cols-1 lg:grid-cols-[260px_minmax(0,1fr)]">
        <aside
          className="hidden h-full min-h-0 border-r lg:block"
          style={{ borderColor: "var(--border)" }}
        >
          <DocsNav activeSlug={slug} onNavigate={go} />
        </aside>

        <main ref={mainRef} className="h-full min-h-0 min-w-0 overflow-y-auto">
          {searching ? (
            <SearchResults
              query={query}
              results={results}
              onNavigate={go}
              onClear={() => setQuery("")}
            />
          ) : home ? (
            <DocsHome onNavigate={go} />
          ) : changelog ? (
            <ChangelogPage />
          ) : page ? (
            <DocArticle key={page.slug} page={page} onNavigate={go} />
          ) : (
            <NotFound onNavigate={go} />
          )}
        </main>
      </div>

      {mobileNav && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            type="button"
            className="absolute inset-0 bg-black/60"
            aria-label={t("docs.close")}
            onClick={() => setMobileNav(false)}
          />
          <aside
            data-testid="docs-mobile-nav"
            className="absolute inset-y-0 left-0 flex w-[300px] max-w-[86vw] flex-col border-r shadow-2xl"
            style={{
              borderColor: "var(--border)",
              backgroundColor: "var(--bg-elev)",
              paddingTop: "env(safe-area-inset-top, 0px)",
              paddingBottom: "env(safe-area-inset-bottom, 0px)",
            }}
          >
            <div
              className="flex items-center gap-2 border-b px-4 py-3"
              style={{ borderColor: "var(--border)" }}
            >
              <BookOpen size={15} style={{ color: "var(--accent)" }} />
              <span className="text-sm font-bold" style={{ color: "var(--text)" }}>
                {t("docs.title")}
              </span>
              <button
                type="button"
                className="btn-ghost ml-auto h-8 w-8 p-0"
                onClick={() => setMobileNav(false)}
                aria-label={t("docs.close")}
              >
                <X size={15} />
              </button>
            </div>
            <div className="min-h-0 flex-1">
              <DocsNav activeSlug={slug} onNavigate={go} />
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}

function DocsNav({
  activeSlug,
  onNavigate,
}: {
  activeSlug: string;
  onNavigate: (slug: string) => void;
}) {
  const { t } = useTranslation();
  const item =
    "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[11px] leading-snug transition-colors hover:bg-[var(--bg-elev-strong)]";
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto px-2.5 py-4">
        <button
          type="button"
          onClick={() => onNavigate("")}
          className={item}
          style={{
            backgroundColor: activeSlug === "" ? "var(--accent-soft)" : "transparent",
            color: activeSlug === "" ? "var(--accent)" : "var(--text-muted)",
            fontWeight: activeSlug === "" ? 600 : 400,
          }}
        >
          <BookOpen size={12} />
          <span className="truncate">{t("docs.home")}</span>
        </button>
        <button
          type="button"
          onClick={() => onNavigate("changelog")}
          className={`${item} mt-0.5`}
          style={{
            backgroundColor:
              activeSlug === "changelog" ? "var(--accent-soft)" : "transparent",
            color: activeSlug === "changelog" ? "var(--accent)" : "var(--text-muted)",
            fontWeight: activeSlug === "changelog" ? 600 : 400,
          }}
        >
          <GitBranch size={12} />
          <span className="truncate">{t("docs.changelog")}</span>
          <span className="ml-auto text-[9px]" style={{ color: "var(--text-dim)" }}>
            {CHANGELOG.length}
          </span>
        </button>

        {DOC_GROUPS.filter((group) => group.id !== "versiones").map((group) => (
          <section key={group.id} className="mt-5">
            <div className="flex items-center justify-between gap-2 px-2">
              <h3
                className="text-[8.5px] font-bold uppercase tracking-[0.15em]"
                style={{ color: "var(--text-dim)" }}
              >
                {group.label}
              </h3>
              <span className="text-[8.5px]" style={{ color: "var(--text-dim)" }}>
                {group.pages.length}
              </span>
            </div>
            {group.subgroups.map((subgroup) => (
              <div key={subgroup.label} className="mt-2">
                {group.subgroups.length > 1 && (
                  <div
                    className="px-2 pb-0.5 text-[8.5px] uppercase tracking-[0.1em]"
                    style={{ color: "var(--text-dim)" }}
                  >
                    {subgroup.label}
                  </div>
                )}
                <ul className="space-y-px">
                  {subgroup.pages.map((page) => {
                    const active = activeSlug === page.slug;
                    return (
                      <li key={page.slug}>
                        <button
                          type="button"
                          onClick={() => onNavigate(page.slug)}
                          className={item}
                          title={page.title}
                          style={{
                            backgroundColor: active ? "var(--accent-soft)" : "transparent",
                            color: active ? "var(--accent)" : "var(--text-muted)",
                            fontWeight: active ? 600 : 400,
                          }}
                        >
                          <span className="truncate">{page.title}</span>
                          {active && <ChevronRight size={10} className="ml-auto shrink-0" />}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </section>
        ))}
      </div>

      <div
        className="border-t px-3 py-3"
        style={{ borderColor: "var(--border)" }}
      >
        <h3
          className="mb-1.5 text-[8.5px] font-bold uppercase tracking-[0.15em]"
          style={{ color: "var(--text-dim)" }}
        >
          {t("docs.sources")}
        </h3>
        <div className="flex flex-wrap gap-1">
          {SOURCES.map((source) => (
            <button
              key={source.label}
              type="button"
              className="rounded-full border px-2 py-0.5 text-[8.5px] hover:text-[var(--text)]"
              style={{ borderColor: "var(--border)", color: "var(--text-muted)" }}
              onClick={() => void openExternal(source.url)}
            >
              {source.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function DocsHome({ onNavigate }: { onNavigate: (slug: string) => void }) {
  const { t } = useTranslation();
  const user = DOC_GROUPS.find((group) => group.id === "usuario");
  const technical = DOC_GROUPS.find((group) => group.id === "tecnica");
  const versions = DOC_GROUPS.find((group) => group.id === "versiones");
  const stats = [
    { value: DOC_PAGES.length, label: t("docs.documents"), icon: FileText },
    { value: user?.pages.length ?? 0, label: t("docs.user_guide"), icon: BookOpen },
    { value: technical?.pages.length ?? 0, label: t("docs.technical"), icon: Code2 },
    { value: versions?.pages.length ?? 0, label: t("docs.versions"), icon: GitBranch },
  ];
  const quick = [
    {
      title: t("docs.user_guide"),
      hint: t("docs.user_guide_hint"),
      slug: "usuario",
      icon: BookOpen,
    },
    {
      title: t("docs.technical"),
      hint: t("docs.technical_hint"),
      slug: "tecnica",
      icon: Code2,
    },
    {
      title: t("docs.changelog"),
      hint: t("docs.changelog_hint"),
      slug: "changelog",
      icon: GitBranch,
    },
    {
      title: t("docs.sources"),
      hint: t("docs.sources_hint"),
      slug: "tecnica/data-sources",
      icon: Database,
    },
  ];

  return (
    <div className="px-4 py-6 md:px-6 lg:px-8 2xl:px-10">
      <section
        className="card-hero overflow-hidden rounded-2xl border p-5 md:p-7"
        style={{ borderColor: "var(--border)" }}
      >
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1.35fr)_minmax(330px,0.65fr)] xl:items-center">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span
                className="rounded-full border px-2 py-0.5 text-[8.5px] font-bold uppercase tracking-[0.14em]"
                style={{
                  borderColor: "color-mix(in srgb, var(--accent) 40%, transparent)",
                  color: "var(--accent)",
                }}
              >
                {t("docs.version")} · {shortVersion(APP_VERSION)}
              </span>
            </div>
            <h1
              className="mt-3 text-[2rem] font-black leading-[1.02] tracking-[-0.045em] md:text-[2.65rem]"
              style={{ color: "var(--text)" }}
            >
              {t("docs.hero_title")}
              <br />
              <span style={{ color: "var(--accent)" }}>{t("docs.hero_title_accent")}</span>
            </h1>
            <p
              className="mt-3 max-w-[80ch] text-[12.5px] leading-relaxed"
              style={{ color: "var(--text-muted)" }}
            >
              {t("docs.hero_subtitle")}
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              <button
                type="button"
                className="btn-primary h-9 text-[11px]"
                onClick={() => onNavigate("usuario")}
              >
                {t("docs.user_guide")}
                <ArrowRight size={13} className="ml-1" />
              </button>
              <button
                type="button"
                className="btn-ghost h-9 text-[11px]"
                onClick={() => onNavigate("tecnica")}
              >
                {t("docs.technical")}
              </button>
              <button
                type="button"
                className="btn-ghost h-9 text-[11px]"
                onClick={() => onNavigate("changelog")}
              >
                {t("docs.changelog")}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {stats.map((stat) => (
              <div
                key={stat.label}
                className="rounded-xl border p-3"
                style={{
                  borderColor: "var(--border)",
                  backgroundColor: "color-mix(in srgb, var(--bg-elev) 72%, transparent)",
                }}
              >
                <stat.icon size={13} style={{ color: "var(--accent)" }} />
                <div
                  className="mt-2 text-2xl font-black tabular-nums leading-none"
                  style={{ color: "var(--text)" }}
                >
                  {stat.value}
                </div>
                <div
                  className="mt-1 text-[9px] uppercase tracking-wide"
                  style={{ color: "var(--text-dim)" }}
                >
                  {stat.label}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="mt-6">
        <SectionTitle title={t("docs.start")} hint={t("docs.start_hint")} />
        <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
          {quick.map((item) => (
            <button
              key={item.slug}
              type="button"
              onClick={() => onNavigate(item.slug)}
              className="card group flex flex-col items-start p-3.5 text-left transition-colors hover:border-[var(--accent)]"
            >
              <span
                className="flex h-8 w-8 items-center justify-center rounded-lg"
                style={{ backgroundColor: "var(--accent-soft)", color: "var(--accent)" }}
              >
                <item.icon size={15} />
              </span>
              <span
                className="mt-2 text-[12px] font-semibold"
                style={{ color: "var(--text)" }}
              >
                {item.title}
              </span>
              <span
                className="mt-0.5 line-clamp-2 text-[10px] leading-snug"
                style={{ color: "var(--text-muted)" }}
              >
                {item.hint}
              </span>
              <span
                className="mt-2 inline-flex items-center gap-0.5 text-[9px] font-semibold"
                style={{ color: "var(--accent)" }}
              >
                {t("docs.open")}
                <ChevronRight size={10} />
              </span>
            </button>
          ))}
        </div>
      </section>

      <section className="mt-6 grid gap-3 xl:grid-cols-[minmax(0,1.35fr)_minmax(300px,0.65fr)]">
        <div className="card p-4 md:p-5">
          <SectionTitle title={t("docs.flow")} hint={t("docs.flow_hint")} />
          <div className="mt-4 flex flex-col gap-1 md:flex-row md:items-stretch md:gap-0">
            {FLOW.map((step, index) => (
              <div key={step.title} className="contents">
                <div
                  className="min-w-0 flex-1 rounded-xl border p-3"
                  style={{
                    borderColor: "var(--border)",
                    backgroundColor: "var(--bg-elev-strong)",
                  }}
                >
                  <div
                    className="text-[8px] font-bold uppercase tracking-[0.16em]"
                    style={{ color: "var(--accent)" }}
                  >
                    {String(index + 1).padStart(2, "0")}
                  </div>
                  <div
                    className="mt-1 text-[11px] font-semibold leading-snug"
                    style={{ color: "var(--text)" }}
                  >
                    {step.title}
                  </div>
                  <div
                    className="mt-0.5 text-[9px] leading-snug"
                    style={{ color: "var(--text-dim)" }}
                  >
                    {step.detail}
                  </div>
                </div>
                {index < FLOW.length - 1 && (
                  <div
                    aria-hidden
                    className="flex h-7 shrink-0 items-center justify-center md:h-auto md:w-8"
                  >
                    <svg
                      width="36"
                      height="12"
                      viewBox="0 0 36 12"
                      fill="none"
                      className="rotate-90 md:rotate-0"
                    >
                      <path
                        d="M1 6h29"
                        stroke="var(--text-dim)"
                        strokeWidth="1"
                        strokeLinecap="round"
                        opacity="0.7"
                      />
                      <circle cx="1.5" cy="6" r="1.4" fill="var(--accent)" />
                      <path
                        d="M27 2l5 4-5 4"
                        stroke="var(--accent)"
                        strokeWidth="1.6"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </div>
                )}
              </div>
            ))}
          </div>
          <p className="mt-3 text-[10px] leading-relaxed" style={{ color: "var(--text-dim)" }}>
            {t("docs.flow_caption")}
          </p>
        </div>

        <div className="card p-4 md:p-5">
          <SectionTitle title={t("docs.sources")} hint={t("docs.sources_hint")} />
          <div className="mt-3 flex flex-wrap gap-1.5">
            {SOURCES.map((source) => (
              <button
                key={source.label}
                type="button"
                className="rounded-full border px-2 py-0.5 text-[9px] hover:text-[var(--text)]"
                style={{ borderColor: "var(--border)", color: "var(--text-muted)" }}
                onClick={() => void openExternal(source.url)}
              >
                {source.label}
              </button>
            ))}
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2 text-[9px]">
            {[
              ["TTL", "1–24 h por endpoint"],
              ["Caché", "SQLite + single-flight"],
              ["Merge", "ln(1 + equipos)"],
              ["Procedencia", "fuente + fecha"],
            ].map(([label, value]) => (
              <div
                key={label}
                className="rounded-lg border p-2"
                style={{ borderColor: "var(--border)" }}
              >
                <div className="font-semibold" style={{ color: "var(--text)" }}>
                  {label}
                </div>
                <div style={{ color: "var(--text-dim)" }}>{value}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {user && (
        <section className="mt-8">
          <SectionTitle
            title={user.label}
            hint={user.description}
            action={
              <button
                type="button"
                className="text-[10px] font-semibold hover:underline"
                style={{ color: "var(--accent)" }}
                onClick={() => onNavigate("usuario")}
              >
                {t("docs.see_all")} →
              </button>
            }
          />
          <div className="mt-3 space-y-3">
            {user.subgroups.map((subgroup) => (
              <div key={subgroup.label}>
                <h3
                  className="text-[8.5px] font-bold uppercase tracking-[0.15em]"
                  style={{ color: "var(--text-dim)" }}
                >
                  {subgroup.label}
                </h3>
                <div className="mt-1.5 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                  {subgroup.pages.map((page) => (
                    <PageCard key={page.slug} page={page} onNavigate={onNavigate} />
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {technical && (
        <section className="mt-8">
          <SectionTitle
            title={technical.label}
            hint={technical.description}
            action={
              <button
                type="button"
                className="text-[10px] font-semibold hover:underline"
                style={{ color: "var(--accent)" }}
                onClick={() => onNavigate("tecnica")}
              >
                {t("docs.see_all")} →
              </button>
            }
          />
          <div className="mt-3 grid gap-2 md:grid-cols-2 xl:grid-cols-4">
            {technical.subgroups.map((subgroup) => (
              <div key={subgroup.label} className="card p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <h3
                    className="text-[8.5px] font-bold uppercase tracking-[0.14em]"
                    style={{ color: "var(--text-dim)" }}
                  >
                    {subgroup.label}
                  </h3>
                  <span className="text-[8.5px]" style={{ color: "var(--text-dim)" }}>
                    {subgroup.pages.length}
                  </span>
                </div>
                <ul className="mt-2 space-y-1">
                  {subgroup.pages.map((page) => (
                    <li key={page.slug}>
                      <button
                        type="button"
                        className="flex w-full items-center gap-1.5 text-left text-[10.5px] leading-snug hover:text-[var(--text)]"
                        style={{ color: "var(--text-muted)" }}
                        onClick={() => onNavigate(page.slug)}
                      >
                        <span
                          className="h-1 w-1 shrink-0 rounded-full"
                          style={{ backgroundColor: "var(--accent)" }}
                        />
                        <span className="truncate">{page.title}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="mt-8">
        <SectionTitle title={t("docs.recent")} hint={t("docs.recent_hint")} />
        <div className="mt-3 grid gap-3 xl:grid-cols-[minmax(0,1fr)_320px]">
          <div className="space-y-1.5">
            {RELEASE_PAGES.slice(0, 8).map((page) => (
              <button
                key={page.slug}
                type="button"
                className="group flex w-full items-center gap-3 rounded-lg border px-3 py-2 text-left transition-colors hover:border-[var(--accent)]"
                style={{ borderColor: "var(--border)", backgroundColor: "var(--bg-elev)" }}
                onClick={() => onNavigate(page.slug)}
              >
                <span
                  className="shrink-0 rounded-md px-2 py-1 font-mono text-[9px] font-semibold"
                  style={{ backgroundColor: "var(--accent-soft)", color: "var(--accent)" }}
                >
                  {versionFromTitle(page.title)}
                </span>
                <span className="min-w-0 flex-1">
                  <span
                    className="block truncate text-[11px] font-semibold"
                    style={{ color: "var(--text)" }}
                  >
                    {page.title}
                  </span>
                  <span
                    className="block truncate text-[9.5px]"
                    style={{ color: "var(--text-dim)" }}
                  >
                    {page.summary}
                  </span>
                </span>
                <ChevronRight
                  size={12}
                  className="shrink-0 opacity-40 group-hover:opacity-100"
                  style={{ color: "var(--accent)" }}
                />
              </button>
            ))}
          </div>

          <div className="card flex flex-col p-4">
            <div className="flex items-center gap-2">
              <GitBranch size={14} style={{ color: "var(--accent)" }} />
              <h3 className="text-[12px] font-bold" style={{ color: "var(--text)" }}>
                {t("docs.changelog")}
              </h3>
            </div>
            <p className="mt-1 text-[10px] leading-relaxed" style={{ color: "var(--text-muted)" }}>
              {t("docs.changelog_hint")}
            </p>
            <div className="mt-3 flex flex-wrap gap-1">
              {CHANGELOG.filter((entry) => entry.tag)
                .slice(0, 10)
                .map((entry) => (
                  <span
                    key={entry.version}
                    className="rounded border px-1.5 py-0.5 font-mono text-[8.5px]"
                    style={{ borderColor: "var(--border)", color: "var(--text-dim)" }}
                  >
                    v{entry.version}
                  </span>
                ))}
            </div>
            <button
              type="button"
              className="btn-ghost mt-3 h-8 text-[10px]"
              onClick={() => onNavigate("changelog")}
            >
              {t("docs.open_changelog")}
              <ArrowRight size={11} className="ml-1" />
            </button>
            <div
              className="mt-3 border-t pt-3 text-[9px]"
              style={{ borderColor: "var(--border)", color: "var(--text-dim)" }}
            >
              {CHANGELOG.length} versiones · {CHANGELOG.filter((entry) => entry.tag).length} tags
            </div>
          </div>
        </div>
      </section>

      <footer
        className="mt-8 flex flex-wrap items-center justify-between gap-2 border-t pt-4 text-[9.5px]"
        style={{ borderColor: "var(--border)", color: "var(--text-dim)" }}
      >
        <span>{t("docs.generated")}</span>
        <div className="flex items-center gap-3">
          <button
            type="button"
            className="inline-flex items-center gap-1 hover:text-[var(--text)]"
            onClick={() => void openExternal(REPO_URL)}
          >
            <ExternalLink size={10} />
            GitHub
          </button>
          <span>{shortVersion(APP_VERSION)}</span>
        </div>
      </footer>
    </div>
  );
}

function SectionTitle({
  title,
  hint,
  action,
}: {
  title: string;
  hint?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-2">
      <div className="min-w-0">
        <h2
          className="text-[14px] font-bold tracking-[-0.01em]"
          style={{ color: "var(--text)" }}
        >
          {title}
        </h2>
        {hint && (
          <p className="mt-0.5 text-[10px] leading-snug" style={{ color: "var(--text-dim)" }}>
            {hint}
          </p>
        )}
      </div>
      {action}
    </div>
  );
}

function PageCard({
  page,
  onNavigate,
}: {
  page: DocPage;
  onNavigate: (slug: string) => void;
}) {
  return (
    <button
      type="button"
      className="card group flex flex-col items-start p-3 text-left transition-colors hover:border-[var(--accent)]"
      onClick={() => onNavigate(page.slug)}
    >
      <div className="flex w-full items-center gap-1.5">
        <FileText size={11} style={{ color: "var(--accent)" }} />
        <span
          className="truncate text-[11px] font-semibold"
          style={{ color: "var(--text)" }}
        >
          {page.title}
        </span>
        <ChevronRight
          size={10}
          className="ml-auto shrink-0 opacity-0 transition-opacity group-hover:opacity-100"
          style={{ color: "var(--accent)" }}
        />
      </div>
      <span
        className="mt-1 line-clamp-2 text-[9.5px] leading-snug"
        style={{ color: "var(--text-muted)" }}
      >
        {page.summary}
      </span>
    </button>
  );
}

function DocArticle({
  page,
  onNavigate,
}: {
  page: DocPage;
  onNavigate: (slug: string) => void;
}) {
  const { t } = useTranslation();
  const articleRef = useRef<HTMLElement>(null);
  const [toc, setToc] = useState<{ id: string; label: string; level: number }[]>([]);
  const [activeId, setActiveId] = useState("");
  const { prev, next } = neighborsOf(page.slug);
  const group = DOC_GROUPS.find((item) => item.id === page.group);
  const minutes = Math.max(1, Math.round(page.markdown.split(/\s+/).length / 220));

  useEffect(() => {
    const root = articleRef.current;
    if (!root) return;
    const nodes = Array.from(root.querySelectorAll<HTMLElement>("h2, h3"));
    setToc(
      nodes
        .filter((node) => node.id)
        .map((node) => ({
          id: node.id,
          label: node.textContent ?? "",
          level: node.tagName === "H3" ? 3 : 2,
        })),
    );
    if (typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.find((entry) => entry.isIntersecting);
        if (visible) setActiveId(visible.target.id);
      },
      { rootMargin: "-80px 0px -72% 0px", threshold: [0, 1] },
    );
    nodes.forEach((node) => observer.observe(node));
    return () => observer.disconnect();
  }, [page.slug]);

  return (
    <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_230px]">
      <article
        ref={articleRef}
        className="min-w-0 px-4 py-6 md:px-6 lg:px-8 2xl:px-10"
      >
        <nav
          className="flex flex-wrap items-center gap-1 text-[9.5px]"
          style={{ color: "var(--text-dim)" }}
        >
          <button
            type="button"
            className="hover:text-[var(--text)]"
            onClick={() => onNavigate("")}
          >
            Docs
          </button>
          <ChevronRight size={9} />
          <span>{group?.label}</span>
          <ChevronRight size={9} />
          <span>{page.subgroup}</span>
        </nav>

        <div className="mt-3 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h1
              className="text-[1.65rem] font-black leading-[1.1] tracking-[-0.035em] md:text-[2rem]"
              style={{ color: "var(--text)" }}
            >
              {page.title}
            </h1>
            <p
              className="mt-2 max-w-[96ch] text-[12.5px] leading-relaxed"
              style={{ color: "var(--text-muted)" }}
            >
              {page.summary}
            </p>
          </div>
          <button
            type="button"
            className="btn-ghost h-8 shrink-0 text-[10px]"
            onClick={() => void openExternal(`${REPO_BLOB}/docs/${page.file}`)}
          >
            <ExternalLink size={11} className="mr-1" />
            {t("docs.edit")}
          </button>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[8.5px]">
          <span
            className="rounded-full border px-2 py-0.5"
            style={{ borderColor: "var(--border)", color: "var(--text-dim)" }}
          >
            {group?.label}
          </span>
          <span
            className="rounded-full border px-2 py-0.5"
            style={{ borderColor: "var(--border)", color: "var(--text-dim)" }}
          >
            {page.subgroup}
          </span>
          <span
            className="rounded-full border px-2 py-0.5 font-mono"
            style={{ borderColor: "var(--border)", color: "var(--text-dim)" }}
          >
            docs/{page.file}
          </span>
          <span
            className="rounded-full border px-2 py-0.5"
            style={{ borderColor: "var(--border)", color: "var(--text-dim)" }}
          >
            {minutes} min
          </span>
        </div>

        <DocMarkdown markdown={page.markdown} currentFile={page.file} />

        <div
          className="mt-8 grid gap-2 border-t pt-4 sm:grid-cols-2"
          style={{ borderColor: "var(--border)" }}
        >
          {prev ? (
            <button
              type="button"
              className="group rounded-lg border p-3 text-left transition-colors hover:border-[var(--accent)]"
              style={{ borderColor: "var(--border)" }}
              onClick={() => onNavigate(prev.slug)}
            >
              <span
                className="flex items-center gap-1 text-[8.5px] uppercase tracking-[0.14em]"
                style={{ color: "var(--text-dim)" }}
              >
                <ArrowLeft size={9} />
                {t("docs.prev")}
              </span>
              <span
                className="mt-1 block text-[11px] font-semibold"
                style={{ color: "var(--text)" }}
              >
                {prev.title}
              </span>
            </button>
          ) : (
            <span />
          )}
          {next && (
            <button
              type="button"
              className="group rounded-lg border p-3 text-right transition-colors hover:border-[var(--accent)] sm:col-start-2"
              style={{ borderColor: "var(--border)" }}
              onClick={() => onNavigate(next.slug)}
            >
              <span
                className="flex items-center justify-end gap-1 text-[8.5px] uppercase tracking-[0.14em]"
                style={{ color: "var(--text-dim)" }}
              >
                {t("docs.next")}
                <ArrowRight size={9} />
              </span>
              <span
                className="mt-1 block text-[11px] font-semibold"
                style={{ color: "var(--text)" }}
              >
                {next.title}
              </span>
            </button>
          )}
        </div>
      </article>

      <aside
        className="hidden border-l xl:block"
        style={{ borderColor: "var(--border)" }}
      >
        <div className="sticky top-0 max-h-[calc(100dvh-101px)] overflow-y-auto px-5 py-6">
          <h3
            className="text-[8.5px] font-bold uppercase tracking-[0.15em]"
            style={{ color: "var(--text-dim)" }}
          >
            {t("docs.toc")}
          </h3>
          <ul className="mt-2 space-y-1">
            {toc.map((item) => (
              <li key={item.id} style={{ paddingLeft: item.level === 3 ? 10 : 0 }}>
                <a
                  href={`#${item.id}`}
                  className="block text-[10px] leading-snug transition-colors hover:text-[var(--text)]"
                  style={{
                    color:
                      activeId === item.id ? "var(--accent)" : "var(--text-dim)",
                    fontWeight: activeId === item.id ? 600 : 400,
                  }}
                  onClick={(event) => {
                    event.preventDefault();
                    document.getElementById(item.id)?.scrollIntoView({
                      behavior: "smooth",
                      block: "start",
                    });
                    setActiveId(item.id);
                  }}
                >
                  {item.label}
                </a>
              </li>
            ))}
          </ul>
          <button
            type="button"
            className="mt-4 inline-flex items-center gap-1 text-[9px] hover:text-[var(--text)]"
            style={{ color: "var(--text-dim)" }}
            onClick={() => void openExternal(`${REPO_BLOB}/docs/${page.file}`)}
          >
            <ExternalLink size={9} />
            {t("docs.edit")}
          </button>
        </div>
      </aside>
    </div>
  );
}

const DocMarkdown = memo(function DocMarkdown({
  markdown,
  currentFile,
}: {
  markdown: string;
  currentFile: string;
}) {
  const navigate = useNavigate();
  return (
    <div className="doc-prose mt-6">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeSlug]}
        components={{
          a: ({ href = "", children }) => {
            if (href.startsWith("#")) {
              return (
                <a
                  href={href}
                  onClick={(event) => {
                    event.preventDefault();
                    document.getElementById(href.slice(1))?.scrollIntoView({
                      behavior: "smooth",
                      block: "start",
                    });
                  }}
                >
                  {children}
                </a>
              );
            }
            if (/^https?:\/\//i.test(href)) {
              return (
                <a
                  href={href}
                  onClick={(event) => {
                    event.preventDefault();
                    void openExternal(href);
                  }}
                >
                  {children}
                </a>
              );
            }
            if (href.startsWith("mailto:")) {
              return <a href={href}>{children}</a>;
            }
            const doc = resolveDocLink(currentFile, href);
            if (doc) {
              return (
                <a
                  href={`#/docs/${doc.slug}${doc.hash ? `#${doc.hash}` : ""}`}
                  onClick={(event) => {
                    event.preventDefault();
                    navigate(`/docs/${doc.slug}`);
                    if (doc.hash) {
                      window.setTimeout(() => {
                        document.getElementById(doc.hash)?.scrollIntoView({
                          behavior: "smooth",
                          block: "start",
                        });
                      }, 100);
                    }
                  }}
                >
                  {children}
                </a>
              );
            }
            const repoPath = resolveRepoPath(currentFile, href);
            if (repoPath) {
              return (
                <a
                  href={`${REPO_BLOB}/${repoPath}`}
                  onClick={(event) => {
                    event.preventDefault();
                    void openExternal(`${REPO_BLOB}/${repoPath}`);
                  }}
                >
                  {children}
                </a>
              );
            }
            return <span>{children}</span>;
          },
          table: ({ children }) => (
            <div className="doc-table-wrap">
              <table>{children}</table>
            </div>
          ),
          pre: ({ children }) => {
            const child = Children.toArray(children)[0];
            if (isValidElement(child)) {
              const props = child.props as {
                className?: string;
                children?: ReactNode;
              };
              if ((props.className ?? "").includes("language-mermaid")) {
                return (
                  <MermaidDiagram
                    code={String(props.children ?? "").replace(/\n$/, "")}
                  />
                );
              }
            }
            return <pre>{children}</pre>;
          },
        }}
      >
        {stripFirstHeading(markdown)}
      </ReactMarkdown>
    </div>
  );
});

function SearchResults({
  query,
  results,
  onNavigate,
  onClear,
}: {
  query: string;
  results: DocSearchResult[];
  onNavigate: (slug: string) => void;
  onClear: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="px-4 py-6 md:px-6 lg:px-8 2xl:px-10">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1
            className="text-[1.5rem] font-black tracking-[-0.03em]"
            style={{ color: "var(--text)" }}
          >
            {t("docs.search_results")}
          </h1>
          <p className="mt-1 text-[11px]" style={{ color: "var(--text-muted)" }}>
            {results.length} · “{query.trim()}”
          </p>
        </div>
        <button type="button" className="btn-ghost h-8 text-[10px]" onClick={onClear}>
          <X size={11} className="mr-1" />
          {t("docs.clear_search")}
        </button>
      </div>

      {results.length === 0 ? (
        <div
          className="card mt-4 p-6 text-center"
          style={{ borderColor: "var(--border)" }}
        >
          <Search size={20} className="mx-auto" style={{ color: "var(--text-dim)" }} />
          <p className="mt-2 text-[12px] font-semibold" style={{ color: "var(--text)" }}>
            {t("docs.no_results")}
          </p>
          <p className="mt-1 text-[10.5px]" style={{ color: "var(--text-muted)" }}>
            {t("docs.no_results_hint")}
          </p>
        </div>
      ) : (
        <div className="mt-4 grid gap-2">
          {results.map(({ page, snippet }) => (
            <button
              key={page.slug}
              type="button"
              className="card group flex flex-col items-start p-3 text-left transition-colors hover:border-[var(--accent)]"
              onClick={() => onNavigate(page.slug)}
            >
              <div className="flex w-full items-center gap-2">
                <span
                  className="rounded px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-wide"
                  style={{ backgroundColor: "var(--accent-soft)", color: "var(--accent)" }}
                >
                  {page.subgroup}
                </span>
                <span
                  className="truncate text-[12px] font-semibold"
                  style={{ color: "var(--text)" }}
                >
                  {page.title}
                </span>
                <span
                  className="ml-auto shrink-0 font-mono text-[8.5px]"
                  style={{ color: "var(--text-dim)" }}
                >
                  docs/{page.file}
                </span>
              </div>
              <p
                className="mt-1 line-clamp-2 text-[10.5px] leading-relaxed"
                style={{ color: "var(--text-muted)" }}
              >
                <Highlight text={snippet} term={query} />
              </p>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Highlight({ text, term }: { text: string; term: string }) {
  const needle = term.trim().toLocaleLowerCase();
  if (!needle) return <>{text}</>;
  const haystack = text.toLocaleLowerCase();
  const parts: ReactNode[] = [];
  let cursor = 0;
  let index = haystack.indexOf(needle);
  while (index >= 0) {
    parts.push(text.slice(cursor, index));
    parts.push(
      <mark
        key={`${index}-${parts.length}`}
        className="rounded px-0.5"
        style={{ backgroundColor: "var(--accent-soft)", color: "var(--text)" }}
      >
        {text.slice(index, index + needle.length)}
      </mark>,
    );
    cursor = index + needle.length;
    index = haystack.indexOf(needle, cursor);
  }
  parts.push(text.slice(cursor));
  return <>{parts}</>;
}

function NotFound({ onNavigate }: { onNavigate: (slug: string) => void }) {
  const { t } = useTranslation();
  return (
    <div className="flex min-h-[60dvh] flex-col items-center justify-center px-6 text-center">
      <BookOpen size={26} style={{ color: "var(--text-dim)" }} />
      <h1 className="mt-3 text-xl font-bold" style={{ color: "var(--text)" }}>
        {t("docs.not_found")}
      </h1>
      <p className="mt-1 max-w-[52ch] text-[11px]" style={{ color: "var(--text-muted)" }}>
        {t("docs.not_found_hint")}
      </p>
      <button
        type="button"
        className="btn-primary mt-4 h-9 text-[11px]"
        onClick={() => onNavigate("")}
      >
        <ArrowLeft size={12} className="mr-1" />
        {t("docs.home")}
      </button>
    </div>
  );
}

const CHANGE_LABEL: Record<ChangeKind, string> = {
  added: "Añadido",
  changed: "Cambiado",
  fixed: "Corregido",
  security: "Seguridad",
};

const CHANGE_COLOR: Record<ChangeKind, string> = {
  added: "var(--success)",
  changed: "var(--accent)",
  fixed: "var(--warning)",
  security: "var(--danger)",
};

function versionId(entry: ChangelogEntry): string {
  return `v${entry.version.replaceAll(".", "-")}`;
}

function versionFromTitle(title: string): string {
  const match = title.match(/(\d+\.\d+\.\d+)/);
  return match ? `v${match[1]}` : "release";
}

function releasePageFor(entry: ChangelogEntry): DocPage | undefined {
  const stamp = `v${entry.version}.${entry.date.replaceAll("-", "")}`;
  return RELEASE_PAGES.find((page) => page.file.includes(stamp));
}

function ChangelogPage() {
  const { t } = useTranslation();
  return (
    <div className="px-4 py-6 md:px-6 lg:px-8 2xl:px-10">
      <nav
        className="flex items-center gap-1 text-[9.5px]"
        style={{ color: "var(--text-dim)" }}
      >
        <span>Docs</span>
        <ChevronRight size={9} />
        <span>{t("docs.changelog")}</span>
      </nav>
      <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1
            className="text-[1.65rem] font-black tracking-[-0.035em] md:text-[2rem]"
            style={{ color: "var(--text)" }}
          >
            {t("docs.changelog")}
          </h1>
          <p
            className="mt-2 max-w-[92ch] text-[12.5px] leading-relaxed"
            style={{ color: "var(--text-muted)" }}
          >
            {t("docs.changelog_page_hint")}
          </p>
        </div>
        <div
          className="flex flex-wrap gap-1 text-[8.5px]"
          style={{ color: "var(--text-dim)" }}
        >
          <span
            className="rounded-full border px-2 py-0.5"
            style={{ borderColor: "var(--border)" }}
          >
            {CHANGELOG.length} versiones
          </span>
          <span
            className="rounded-full border px-2 py-0.5"
            style={{ borderColor: "var(--border)" }}
          >
            {CHANGELOG.filter((entry) => entry.tag).length} tags
          </span>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap gap-1">
        {CHANGELOG.filter((entry) => entry.tag)
          .slice(0, 12)
          .map((entry) => (
            <button
              key={entry.version}
              type="button"
              className="rounded-full border px-2 py-0.5 font-mono text-[8.5px] hover:text-[var(--text)]"
              style={{ borderColor: "var(--border)", color: "var(--text-dim)" }}
              onClick={() =>
                document.getElementById(versionId(entry))?.scrollIntoView({
                  behavior: "smooth",
                  block: "start",
                })
              }
            >
              v{entry.version}
            </button>
          ))}
      </div>

      <ChangelogView />
    </div>
  );
}

function ChangelogView() {
  const navigate = useNavigate();
  return (
    <div className="mt-7">
      {CHANGELOG.map((entry) => (
        <article
          key={entry.version}
          id={versionId(entry)}
          className="relative scroll-mt-20 border-l pb-9 pl-6"
          style={{ borderColor: "var(--border)" }}
        >
          <span
            aria-hidden
            className="absolute -left-[5px] top-1 h-2.5 w-2.5 rounded-full border-2"
            style={{
              borderColor: entry.current ? "var(--accent)" : "var(--text-dim)",
              backgroundColor: entry.current ? "var(--accent)" : "var(--bg)",
            }}
          />
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <h2
              className="text-[17px] font-bold tracking-[-0.01em]"
              style={{ color: "var(--text)" }}
            >
              v{entry.version}
            </h2>
            {entry.current && (
              <span
                className="rounded-full px-2 py-0.5 text-[8.5px] font-bold uppercase tracking-wide"
                style={{ backgroundColor: "var(--accent-soft)", color: "var(--accent)" }}
              >
                en curso
              </span>
            )}
            <span className="text-[10px]" style={{ color: "var(--text-dim)" }}>
              {entry.date}
            </span>
            <div className="ml-auto flex items-center gap-3">
              {releasePageFor(entry) && (
                <button
                  type="button"
                  className="inline-flex items-center gap-1 text-[9.5px] hover:underline"
                  style={{ color: "var(--text-dim)" }}
                  onClick={() =>
                    navigate(`/docs/${releasePageFor(entry)!.slug}`)
                  }
                >
                  <FileText size={9} />
                  notas
                </button>
              )}
              {entry.tag && (
                <button
                  type="button"
                  className="inline-flex items-center gap-1 text-[9.5px] hover:underline"
                  style={{ color: "var(--text-dim)" }}
                  onClick={() =>
                    void openExternal(`${REPO_URL}/releases/tag/${entry.tag}`)
                  }
                  title={entry.tag}
                >
                  <ExternalLink size={9} />
                  release
                </button>
              )}
            </div>
          </div>
          <p
            className="mt-1 text-[12.5px] leading-relaxed"
            style={{ color: "var(--text-muted)" }}
          >
            {entry.summary}
          </p>
          <div className="mt-4">
            {entry.sections.map((section, index) => (
              <div key={section.kind}>
                {index > 0 && (
                  <div
                    aria-hidden
                    className="h-px w-full"
                    style={{
                      background:
                        "linear-gradient(90deg, transparent, color-mix(in srgb, var(--border) 72%, transparent) 8%, color-mix(in srgb, var(--border) 72%, transparent) 92%, transparent)",
                    }}
                  />
                )}
                <div className="grid gap-2 py-3 md:grid-cols-[132px_minmax(0,1fr)] md:gap-4">
                  <h3
                    className="pt-0.5 text-[9px] font-bold uppercase tracking-[0.14em]"
                    style={{ color: CHANGE_COLOR[section.kind] }}
                  >
                    {CHANGE_LABEL[section.kind]}
                  </h3>
                  <ul className="space-y-1">
                    {section.items.map((item) => (
                      <li
                        key={item}
                        className="flex gap-2 text-[12px] leading-relaxed"
                        style={{ color: "var(--text-muted)" }}
                      >
                        <span
                          aria-hidden
                          className="mt-[0.55em] h-1 w-1 shrink-0 rounded-full"
                          style={{ backgroundColor: CHANGE_COLOR[section.kind] }}
                        />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            ))}
          </div>
        </article>
      ))}
    </div>
  );
}

// Exported for tests and for future cross-linking from the dashboard.
export { headingId, DOC_PAGES };
