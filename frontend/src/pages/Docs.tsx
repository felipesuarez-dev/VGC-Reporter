import { useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { BookOpen, ChevronRight, FileText, Search } from "lucide-react";
import { openExternal } from "../lib/openExternal";

interface DocSection {
  heading: string;
  body: string;
}

interface Doc {
  slug: string;
  title: Record<"es" | "en", string>;
  summary: Record<"es" | "en", string>;
  sections: Record<"es" | "en", DocSection[]>;
}

const DOCS: Doc[] = [
  {
    slug: "meta",
    title: { es: "Meta y fuentes", en: "Meta and sources" },
    summary: {
      es: "Cómo leer uso, win rate, cores y procedencia sin mezclar poblaciones.",
      en: "How to read usage, win rate, cores and provenance without mixing populations.",
    },
    sections: {
      es: [
        { heading: "Fuente primaria", body: "infovgc es la fuente primaria de torneos. Muestra uso, win rate, WR ajustado, Top 8 y cores. La cabecera y el filtro por defecto usan infovgc." },
        { heading: "Fuentes lado a lado", body: "MetaVGC y Pokéos se muestran como columnas separadas. No se promedian con infovgc porque describen poblaciones distintas." },
        { heading: "Fechas", body: "El rango analizado sale de las fechas reales que publica cada fuente y nunca incluye días futuros. El rango de consulta solo decide qué torneos se descargan." },
        { heading: "Cores", body: "Los cores se agrupan por tamaño (2–6) y por fuente. El mínimo de equipos por defecto es 5 para infovgc." },
      ],
      en: [
        { heading: "Primary source", body: "infovgc is the primary tournament source. It provides usage, win rate, adjusted WR, Top 8 and cores. The header and default filter use infovgc." },
        { heading: "Side-by-side sources", body: "MetaVGC and Pokéos are shown as separate columns. They are never averaged with infovgc because they describe different populations." },
        { heading: "Dates", body: "The analyzed range comes from the real dates each source publishes and never includes future days. The query range only decides which tournaments are downloaded." },
        { heading: "Cores", body: "Cores are grouped by size (2–6) and by source. The default minimum sample is 5 teams for infovgc." },
      ],
    },
  },
  {
    slug: "coach",
    title: { es: "Coach IA", en: "AI Coach" },
    summary: {
      es: "OpenCode Go, modelos, effort, herramientas e historial local.",
      en: "OpenCode Go, models, effort, tools and local history.",
    },
    sections: {
      es: [
        { heading: "API key", body: "La key se valida contra /usage antes de guardarse. En escritorio vive en el Keychain; en Android, en el almacenamiento privado de la app. Nunca se devuelve al frontend." },
        { heading: "Modelos", body: "Solo se ofrecen modelos de chat con tool calling. Si el modelo no declara esfuerzos de razonamiento, el selector de effort se oculta." },
        { heading: "Herramientas", body: "El Coach puede consultar regulación, uso, cores, especies, sets, equipos y legalidad. Daño y matchup se ejecutan en la Calculadora y el Laboratorio." },
        { heading: "Privacidad", body: "Los mensajes se envían a OpenCode Go; el historial y el equipo en construcción se guardan en SQLite local." },
      ],
      en: [
        { heading: "API key", body: "The key is validated against /usage before saving. On desktop it lives in the Keychain; on Android in the app's private storage. It is never returned to the frontend." },
        { heading: "Models", body: "Only chat models with tool calling are offered. If a model does not declare reasoning efforts, the effort selector is hidden." },
        { heading: "Tools", body: "The Coach can query regulation, usage, cores, species, sets, teams and legality. Damage and matchup run in the Calculator and the Lab." },
        { heading: "Privacy", body: "Messages are sent to OpenCode Go; history and the team draft are stored in local SQLite." },
      ],
    },
  },
  {
    slug: "laboratorio",
    title: { es: "Laboratorio", en: "Lab" },
    summary: {
      es: "Matriz 6×6, plan de 4 + 2 leads y orden de turno.",
      en: "6×6 matrix, four-to-bring plan with two leads and turn order.",
    },
    sections: {
      es: [
        { heading: "Equipos", body: "Puedes usar un equipo guardado, el borrador actual, un equipo top del meta, un paste de Showdown o seis especies manuales." },
        { heading: "Sets", body: "Los equipos con decklist usan sus sets reales. Los manuales usan el primer set publicado como set probable y se marcan como tal." },
        { heading: "Matriz", body: "Cada celda muestra el daño máximo nuestro / suyo y quién mueve primero, con Viento Afín y Espacio Raro." },
        { heading: "Plan", body: "El plan elige cuatro a llevar y dos leads por daño, daño recibido y ventaja de velocidad; solo una Mega puede megaevolucionar." },
      ],
      en: [
        { heading: "Teams", body: "Use a saved team, the current draft, a top meta team, a Showdown paste or six manual species." },
        { heading: "Sets", body: "Teams with a decklist use their real sets. Manual teams use the first published set as a probable set and are marked as such." },
        { heading: "Matrix", body: "Each cell shows our maximum damage / theirs and who moves first, with Tailwind and Trick Room." },
        { heading: "Plan", body: "The plan picks four to bring and two leads from damage, damage taken and speed advantage; only one Mega can mega-evolve." },
      ],
    },
  },
  {
    slug: "calculadora",
    title: { es: "Calculadora", en: "Calculator" },
    summary: {
      es: "Daño y Velocidad con la fórmula de Champions.",
      en: "Damage and Speed with the Champions formula.",
    },
    sections: {
      es: [
        { heading: "Daño", body: "Usa @smogon/calc a nivel 50 y respeta objetos, habilidades, naturaleza, EVs y clima/terreno." },
        { heading: "Velocidad", body: "HP usa base + 75 + SP; el resto usa floor((base + 20 + SP) × naturaleza). Los SP son 0–32." },
        { heading: "Modificadores", body: "La pestaña de Velocidad aplica Viento Afín, Pañuelo Elección, parálisis, Bolsa Inerte, cambios de stat y Espacio Raro." },
        { heading: "SP necesarios", body: "La calculadora busca el mínimo de SP para superar al rival y avisa cuando el objetivo es inalcanzable." },
      ],
      en: [
        { heading: "Damage", body: "Uses @smogon/calc at level 50 and respects items, abilities, nature, EVs and weather/terrain." },
        { heading: "Speed", body: "HP uses base + 75 + SP; every other stat uses floor((base + 20 + SP) × nature). SP are 0–32." },
        { heading: "Modifiers", body: "The Speed tab applies Tailwind, Choice Scarf, paralysis, Iron Ball, stat stages and Trick Room." },
        { heading: "SP needed", body: "The calculator finds the minimum SP to outspeed the rival and warns when the target is unreachable." },
      ],
    },
  },
  {
    slug: "constructor",
    title: { es: "Constructor", en: "Team builder" },
    summary: {
      es: "Stats finales, Mega, auditoría, cobertura, velocidad y legalidad.",
      en: "Final stats, Mega, audit, coverage, speed and legality.",
    },
    sections: {
      es: [
        { heading: "Stats", body: "Cada slot muestra las estadísticas finales a nivel 50 con los SP y la naturaleza elegidos." },
        { heading: "Mega", body: "Al llevar la piedra correcta aparece la vista previa de la Mega. Un equipo puede llevar dos piedras, pero solo una megaevoluciona por combate." },
        { heading: "Auditoría", body: "Detecta roles cubiertos y ausentes, debilidades compartidas y huecos ofensivos por STAB." },
        { heading: "Legalidad", body: "Valida especie, objeto, movimiento, habilidad, duplicados y SP contra la regulación seleccionada." },
      ],
      en: [
        { heading: "Stats", body: "Each slot shows level-50 final stats with the chosen SP and nature." },
        { heading: "Mega", body: "With the right stone the Mega preview appears. A team may carry two stones, but only one can mega-evolve per battle." },
        { heading: "Audit", body: "Detects covered and missing roles, shared weaknesses and STAB offensive gaps." },
        { heading: "Legality", body: "Validates species, item, move, ability, duplicates and SP against the selected regulation." },
      ],
    },
  },
  {
    slug: "reglamentos",
    title: { es: "Reglamentos", en: "Regulations" },
    summary: {
      es: "Roster, fechas, Megas nuevas y transición exacta.",
      en: "Roster, dates, new Megas and exact transition.",
    },
    sections: {
      es: [
        { heading: "Calendario", body: "El catálogo se construye desde el calendario oficial. Una regulación anunciada aparece como próxima sin esperar una versión nueva." },
        { heading: "Roster", body: "Si el roster oficial aún no está publicado, se hereda el set anterior y se añaden las especies anunciadas; se marca como provisional." },
        { heading: "Transición", body: "La app refresca el catálogo a las 02:00 UTC del cambio y sigue la regulación activa si el usuario no fijó una." },
        { heading: "Fuentes", body: "Cada regulación muestra el estado de Labmaus, Limitless, Champteams y Smogon, con su detalle y verificación." },
      ],
      en: [
        { heading: "Calendar", body: "The catalog is built from the official calendar. An announced regulation appears as upcoming without waiting for a new release." },
        { heading: "Roster", body: "If the official roster is not published yet, the previous set is inherited and announced species are added; it is marked provisional." },
        { heading: "Transition", body: "The app refreshes the catalog at 02:00 UTC on the change and follows the active regulation unless the user pinned one." },
        { heading: "Sources", body: "Each regulation shows Labmaus, Limitless, Champteams and Smogon status with detail and verification." },
      ],
    },
  },
  {
    slug: "changelog",
    title: { es: "Changelog", en: "Changelog" },
    summary: {
      es: "Cambios por versión, de la más reciente a la más antigua.",
      en: "Changes by version, newest first.",
    },
    sections: {
      es: [
        { heading: "0.8.0 · en curso", body: "infovgc primaria, MetaVGC y Pokéos con gating, página Meta, calculadora de velocidad, laboratorio, constructor ampliado, Coach IA, reglamentos y próxima regulación." },
        { heading: "0.7.0 · 2026-11-23", body: "Torneos oficiales y de comunidad, Top Cut, PokéData, Pokédex, rail de widgets, dock móvil, pestañas de escritorio y reproducción por pestaña." },
        { heading: "0.6.x", body: "Regulaciones dinámicas, fechas por fuente, sync cifrado y mejoras de Aprender." },
        { heading: "0.5.0", body: "Primera versión con equipos, calculadora de daño, Top Teams y métricas multi-fuente." },
      ],
      en: [
        { heading: "0.8.0 · in progress", body: "infovgc primary, MetaVGC and Pokéos gating, Meta page, speed calculator, lab, expanded builder, AI Coach, regulations and upcoming regulation." },
        { heading: "0.7.0 · 2026-11-23", body: "Official and community tournaments, Top Cut, PokéData, Pokédex, widget rail, mobile dock, desktop tabs and per-tab playback." },
        { heading: "0.6.x", body: "Dynamic regulations, per-source dates, encrypted sync and Learn improvements." },
        { heading: "0.5.0", body: "First release with teams, damage calculator, Top Teams and multi-source metrics." },
      ],
    },
  },
];

const SOURCES = [
  { label: "infovgc", url: "https://infovgc.com/meta" },
  { label: "MetaVGC", url: "https://metavgc.com/cores" },
  { label: "Pokéos", url: "https://www.pokeos.com/champions/battle-data" },
  { label: "Limitless", url: "https://play.limitlesstcg.com/" },
  { label: "Labmaus", url: "https://labmaus.net/" },
  { label: "PokéBase", url: "https://pokebase.app/pokemon-champions/tournaments" },
];

export function Docs() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();
  const [query, setQuery] = useState("");
  const lang: "es" | "en" = i18n.language.toLowerCase().startsWith("es") ? "es" : "en";
  const active = DOCS.find((doc) => doc.slug === slug) ?? DOCS[0];
  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return DOCS;
    return DOCS.filter((doc) =>
      `${doc.title[lang]} ${doc.summary[lang]} ${doc.sections[lang]
        .map((section) => `${section.heading} ${section.body}`)
        .join(" ")}`
        .toLowerCase()
        .includes(term),
    );
  }, [query, lang]);

  return (
    <div className="space-y-4">
      <header>
        <h1 className="flex items-center gap-2 text-2xl font-bold">
          <BookOpen size={22} />
          {t("docs.title")}
        </h1>
        <p className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>
          {t("docs.subtitle")}
        </p>
      </header>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[15rem_minmax(0,1fr)]">
        <aside className="card space-y-2">
          <label className="flex h-9 items-center gap-2 rounded-lg border px-2" style={{ borderColor: "var(--border)" }}>
            <Search size={13} style={{ color: "var(--text-dim)" }} />
            <input
              className="min-w-0 flex-1 bg-transparent text-xs outline-none"
              placeholder={t("docs.search")}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          <ul className="space-y-0.5">
            {filtered.map((doc) => (
              <li key={doc.slug}>
                <button
                  type="button"
                  onClick={() => navigate(`/docs/${doc.slug}`)}
                  className="flex w-full items-center justify-between gap-1 rounded-md px-2 py-1.5 text-left text-[11px]"
                  style={{
                    backgroundColor: active.slug === doc.slug ? "var(--accent-soft)" : "transparent",
                    color: active.slug === doc.slug ? "var(--accent)" : "var(--text)",
                  }}
                >
                  <span className="truncate">{doc.title[lang]}</span>
                  <ChevronRight size={11} />
                </button>
              </li>
            ))}
          </ul>
          <div className="border-t pt-2" style={{ borderColor: "var(--border)" }}>
            <h3 className="mb-1 text-[10px] font-semibold uppercase" style={{ color: "var(--text-dim)" }}>
              {t("docs.sources")}
            </h3>
            <div className="flex flex-wrap gap-1">
              {SOURCES.map((source) => (
                <button
                  key={source.label}
                  type="button"
                  className="rounded-full border px-2 py-0.5 text-[9px]"
                  style={{ borderColor: "var(--border)", color: "var(--text-muted)" }}
                  onClick={() => openExternal(source.url)}
                >
                  {source.label}
                </button>
              ))}
            </div>
          </div>
        </aside>

        <article className="card space-y-3">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-bold" style={{ color: "var(--text)" }}>
              <FileText size={17} />
              {active.title[lang]}
            </h2>
            <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
              {active.summary[lang]}
            </p>
          </div>
          <div className="space-y-3">
            {active.sections[lang].map((section) => (
              <section key={section.heading}>
                <h3 className="text-sm font-semibold" style={{ color: "var(--text)" }}>
                  {section.heading}
                </h3>
                <p className="mt-0.5 text-[12px] leading-relaxed" style={{ color: "var(--text-muted)" }}>
                  {section.body}
                </p>
              </section>
            ))}
          </div>
        </article>
      </div>
    </div>
  );
}
