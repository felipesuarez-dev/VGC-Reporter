/**
 * Documentation source.
 *
 * The app renders the same Markdown files that live in `docs/`; there is no
 * second copy to keep in sync. Vite inlines the files at build time, so the
 * packaged app still works offline.
 */

const RAW_DOCS = import.meta.glob("../../../docs/**/*.md", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

export type DocGroupId = "usuario" | "tecnica" | "versiones";

export interface DocPage {
  slug: string;
  /** Path relative to `docs/`, e.g. `technical_docs/backend/architecture.md`. */
  file: string;
  title: string;
  summary: string;
  group: DocGroupId;
  subgroup: string;
  order: number;
  markdown: string;
}

export interface DocSubgroup {
  label: string;
  pages: DocPage[];
}

export interface DocGroup {
  id: DocGroupId;
  label: string;
  description: string;
  pages: DocPage[];
  subgroups: DocSubgroup[];
}

const GROUP_META: Record<DocGroupId, { label: string; description: string }> = {
  usuario: {
    label: "Guía de usuario",
    description: "Cómo usar la app, módulo por módulo, con el comportamiento real.",
  },
  tecnica: {
    label: "Documentación técnica",
    description: "Arquitectura, fuentes, pipelines, sync, updater y release.",
  },
  versiones: {
    label: "Versiones",
    description: "Notas de release y publicación de cada tag.",
  },
};

const SUBGROUP_ORDER: Record<DocGroupId, string[]> = {
  usuario: ["Introducción", "Módulos", "Avanzado"],
  tecnica: ["General", "Backend", "Frontend", "Pipelines"],
  versiones: ["Notas de versión", "GitHub"],
};

/**
 * Same order as the app sidebar (`NAV_SECTIONS`), so the docs menu mirrors the
 * product menu instead of an arbitrary file order.
 */
const USER_ORDER = [
  "README.md",
  "panel.md",
  "meta.md",
  "pokedex.md",
  "constructor-equipos.md",
  "mis-equipos.md",
  "top-equipos.md",
  "calculador-danio.md",
  "laboratorio.md",
  "coach.md",
  "aprender.md",
  "ajustes.md",
  "regulaciones.md",
  "sincronizacion.md",
];

const TECHNICAL_ORDER = [
  "README.md",
  "data-sources.md",
  "sync.md",
  "updater.md",
  "release.md",
  "backend/architecture.md",
  "backend/commands.md",
  "backend/services.md",
  "backend/adapters.md",
  "backend/storage.md",
  "backend/domain.md",
  "backend/coach.md",
  "frontend/architecture.md",
  "frontend/pages.md",
  "frontend/components.md",
  "frontend/stores.md",
  "frontend/ipc.md",
  "frontend/design-system.md",
  "frontend/docs.md",
  "frontend/learn.md",
  "pipelines/regulations.md",
  "pipelines/top-pokemon.md",
  "pipelines/top-teams.md",
  "pipelines/trending.md",
  "pipelines/champions-tournaments.md",
  "pipelines/official-tournaments.md",
];

function normalizeFile(key: string): string {
  const normalized = key.replace(/\\/g, "/");
  const marker = "/docs/";
  const index = normalized.lastIndexOf(marker);
  if (index >= 0) return normalized.slice(index + marker.length);
  if (normalized.startsWith("docs/")) return normalized.slice("docs/".length);
  return normalized;
}

function slugVersion(version: string): string {
  return version
    .replace(/^v/, "v")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

function slugFor(file: string): string {
  if (file === "README.md") return "resumen";

  if (file.startsWith("user_docs/")) {
    const rest = file.slice("user_docs/".length).replace(/\.md$/, "");
    return rest === "README" ? "usuario" : `usuario/${rest}`;
  }

  if (file.startsWith("technical_docs/")) {
    const rest = file.slice("technical_docs/".length).replace(/\.md$/, "");
    return rest === "README" ? "tecnica" : `tecnica/${rest}`;
  }

  if (file.startsWith("release-notes-")) {
    return `versiones/${slugVersion(file.slice("release-notes-".length).replace(/\.md$/, ""))}`;
  }

  if (file.startsWith("github-release-body-")) {
    return `publicacion/${slugVersion(
      file.slice("github-release-body-".length).replace(/\.md$/, ""),
    )}`;
  }

  return `otros/${slugVersion(file.replace(/\.md$/, ""))}`;
}

function groupFor(file: string): DocGroupId {
  if (file.startsWith("technical_docs/")) return "tecnica";
  if (file.startsWith("release-notes-") || file.startsWith("github-release-body-")) {
    return "versiones";
  }
  return "usuario";
}

function subgroupFor(file: string): string {
  if (file.startsWith("technical_docs/")) {
    if (file.startsWith("technical_docs/backend/")) return "Backend";
    if (file.startsWith("technical_docs/frontend/")) return "Frontend";
    if (file.startsWith("technical_docs/pipelines/")) return "Pipelines";
    return "General";
  }
  if (file.startsWith("release-notes-")) return "Notas de versión";
  if (file.startsWith("github-release-body-")) return "GitHub";
  if (file === "README.md" || file === "user_docs/README.md") return "Introducción";
  if (file === "user_docs/regulaciones.md" || file === "user_docs/sincronizacion.md") {
    return "Avanzado";
  }
  return "Módulos";
}

function versionDigits(file: string): number {
  const match = file.match(/(\d+(?:\.\d+)+)/);
  if (!match) return 0;
  return Number(match[1].replace(/\./g, "").slice(0, 14)) || 0;
}

function fallbackTitle(file: string): string {
  const base = file.split("/").pop()?.replace(/\.md$/, "") ?? file;
  return base
    .replace(/^(release-notes-|github-release-body-)/, "")
    .replace(/[-_]+/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function stripInlineMarkdown(value: string): string {
  return value
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/[*_~]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function firstHeading(markdown: string): string | null {
  let fenced = false;
  for (const line of markdown.split(/\r?\n/)) {
    if (line.trim().startsWith("```")) {
      fenced = !fenced;
      continue;
    }
    if (fenced) continue;
    const match = line.match(/^#\s+(.+?)\s*$/);
    if (match) return stripInlineMarkdown(match[1]);
  }
  return null;
}

function summaryFrom(markdown: string, fallback: string): string {
  const withoutTitle = markdown.replace(/^\s*#\s+.+(?:\r?\n)+/, "");
  const blocks = withoutTitle.split(/\n{2,}/);
  for (const raw of blocks) {
    const block = raw.trim();
    if (!block) continue;
    if (/^#{1,6}\s/.test(block)) continue;
    if (/^```/.test(block)) continue;
    if (/^[|>]/.test(block)) continue;
    const plain = stripInlineMarkdown(block.replace(/^[-*]\s+/gm, ""));
    if (plain.length >= 36) {
      return plain.length > 170 ? `${plain.slice(0, 167).trimEnd()}…` : plain;
    }
  }
  return fallback;
}

function orderFor(file: string): number {
  if (file === "README.md") return -10;
  if (file.startsWith("user_docs/")) {
    const relative = file.slice("user_docs/".length);
    const index = USER_ORDER.indexOf(relative);
    return index >= 0 ? index : 100;
  }
  if (file.startsWith("technical_docs/")) {
    const relative = file.slice("technical_docs/".length);
    const index = TECHNICAL_ORDER.indexOf(relative);
    return index >= 0 ? index : 100;
  }
  return 0;
}

const PAGES: DocPage[] = Object.entries(RAW_DOCS)
  .map(([key, markdown]) => {
    const file = normalizeFile(key);
    const group = groupFor(file);
    return {
      slug: slugFor(file),
      file,
      title: firstHeading(markdown) ?? fallbackTitle(file),
      summary: summaryFrom(markdown, "Documento de VGC Reporter."),
      group,
      subgroup: subgroupFor(file),
      order: orderFor(file),
      markdown,
    } satisfies DocPage;
  })
  .filter((page) => page.markdown.trim().length > 0)
  .sort((a, b) => {
    if (a.group !== b.group) {
      const groupOrder: DocGroupId[] = ["usuario", "tecnica", "versiones"];
      return groupOrder.indexOf(a.group) - groupOrder.indexOf(b.group);
    }
    if (a.group === "versiones") {
      return versionDigits(b.file) - versionDigits(a.file);
    }
    if (a.order !== b.order) return a.order - b.order;
    return a.file.localeCompare(b.file);
  });

export const DOC_PAGES: DocPage[] = PAGES;
export const RELEASE_PAGES = PAGES.filter(
  (page) => page.group === "versiones" && page.file.startsWith("release-notes-"),
);

export const DOC_BY_SLUG = new Map(PAGES.map((page) => [page.slug, page]));
export const DOC_BY_FILE = new Map(PAGES.map((page) => [page.file, page]));

export const DOC_GROUPS: DocGroup[] = (["usuario", "tecnica", "versiones"] as DocGroupId[])
  .map((id) => {
    const pages = PAGES.filter((page) => page.group === id);
    const labels = [
      ...SUBGROUP_ORDER[id].filter((label) => pages.some((page) => page.subgroup === label)),
      ...Array.from(new Set(pages.map((page) => page.subgroup))).filter(
        (label) => !SUBGROUP_ORDER[id].includes(label),
      ),
    ];
    return {
      id,
      label: GROUP_META[id].label,
      description: GROUP_META[id].description,
      pages,
      subgroups: labels.map((label) => ({
        label,
        pages: pages.filter((page) => page.subgroup === label),
      })),
    } satisfies DocGroup;
  })
  .filter((group) => group.pages.length > 0);

export function findDoc(slug: string | undefined): DocPage | null {
  const normalized = (slug ?? "").replace(/^\/+|\/+$/g, "");
  return DOC_BY_SLUG.get(normalized) ?? null;
}

export function neighborsOf(slug: string): { prev: DocPage | null; next: DocPage | null } {
  const index = PAGES.findIndex((page) => page.slug === slug);
  if (index < 0) return { prev: null, next: null };
  return {
    prev: index > 0 ? PAGES[index - 1] : null,
    next: index < PAGES.length - 1 ? PAGES[index + 1] : null,
  };
}

/** Removes the leading H1 because the page chrome already renders the title. */
export function stripFirstHeading(markdown: string): string {
  return markdown.replace(/^\s*#\s+.+(?:\r?\n)+/, "");
}

function resolveRelative(fromFile: string, href: string): string {
  const base = fromFile.split("/").slice(0, -1);
  for (const part of href.replace(/\\/g, "/").split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") {
      base.pop();
      continue;
    }
    base.push(part);
  }
  return base.join("/");
}

export interface ResolvedDocLink {
  slug: string;
  hash: string;
}

/** Resolves a Markdown link such as `./panel.md#settings` to an in-app page. */
export function resolveDocLink(
  currentFile: string,
  href: string,
): ResolvedDocLink | null {
  if (!href || /^[a-z]+:/i.test(href)) return null;
  const [pathPart, hash = ""] = href.split("#");
  if (!pathPart || !pathPart.endsWith(".md")) return null;
  const resolved = resolveRelative(currentFile, pathPart).replace(/^\/+/, "");
  const page = DOC_BY_FILE.get(resolved);
  return page ? { slug: page.slug, hash } : null;
}

/**
 * Turns a relative link to a repository file into a GitHub URL. This covers
 * references such as `../../src-tauri/src/lib.rs` inside the technical docs.
 */
export function resolveRepoPath(currentFile: string, href: string): string | null {
  if (!href || /^[a-z]+:/i.test(href) || href.startsWith("#")) return null;
  const [pathPart] = href.split("#");
  if (!pathPart) return null;
  const resolved = resolveRelative(currentFile, pathPart).replace(/^\/+/, "");
  if (!resolved || resolved.startsWith("..")) return null;
  return resolved;
}

export interface DocSearchResult {
  page: DocPage;
  snippet: string;
}

export function searchDocs(query: string): DocSearchResult[] {
  const term = query.trim().toLocaleLowerCase();
  if (term.length < 2) return [];
  const results: DocSearchResult[] = [];
  for (const page of DOC_PAGES) {
    const haystack = `${page.title}\n${page.summary}\n${page.markdown}`.toLocaleLowerCase();
    const index = haystack.indexOf(term);
    if (index < 0) continue;
    const start = Math.max(0, index - 80);
    const snippet = stripInlineMarkdown(page.markdown.slice(start, index + 180));
    results.push({
      page,
      snippet: snippet || page.summary,
    });
    if (results.length >= 40) break;
  }
  return results;
}
