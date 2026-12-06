# Frontend — Docs in-app

La página **Docs** muestra los Markdown reales de `docs/` dentro de la app. No hay una copia aparte ni contenido duplicado en TypeScript: el frontend importa los archivos en build time y los renderiza.

```mermaid
flowchart LR
  MD["docs/**/*.md"] --> GLOB["import.meta.glob ?raw"]
  GLOB --> SRC["content/docsSource.ts"]
  SRC --> NAV["Sidebar y búsqueda"]
  SRC --> PAGE["Markdown page"]
  PAGE --> RM["react-markdown + remark-gfm"]
  PAGE --> MER["Mermaid"]
  CH["content/changelog.ts"] --> CL["Changelog"]
```

## Carga

`frontend/src/content/docsSource.ts` usa:

```ts
const RAW_DOCS = import.meta.glob("../../../docs/**/*.md", {
  query: "?raw",
  import: "default",
  eager: true,
});
```

- `?raw` inyecta el texto, no un módulo ejecutable.
- `eager` evita una petición por documento al abrir la página.
- Los archivos viajan en el bundle: Docs funciona offline.
- El path se normaliza a `docs/...` y se genera un slug estable.

## Grupos y slugs

| Archivo | Grupo | Slug |
|---|---|---|
| `docs/README.md` | Guía de usuario | `/docs/resumen` |
| `docs/user_docs/*.md` | Guía de usuario | `/docs/usuario/<archivo>` |
| `docs/technical_docs/**/*.md` | Documentación técnica | `/docs/tecnica/<ruta>` |
| `docs/release-notes-*.md` | Versiones | `/docs/versiones/<version>` |
| `docs/github-release-body-*.md` | Versiones / GitHub | `/docs/publicacion/<version>` |

El sidebar no lista las notas de release una por una: muestra un solo **Changelog**. Las notas siguen accesibles desde cada entrada del changelog y desde la portada.

## Render

`Docs.tsx` usa `react-markdown` con `remark-gfm` (tablas, listas de tareas y enlaces automáticos) y `rehype-slug` (ids de headings para el TOC).

- **Tablas**: se envuelven en un contenedor con scroll horizontal.
- **Código**: bloques con scroll, sin romper el layout en mobile.
- **Enlaces**: los `.md` relativos se resuelven a otra página de Docs; los enlaces externos pasan por `openExternal`; los archivos del repo abren GitHub.
- **TOC**: se construye leyendo los `h2`/`h3` renderizados, así los ids coinciden con los anchors reales.
- **Changelog**: `content/changelog.ts` guarda todas las versiones y tags; se renderiza como timeline, no como Markdown.

## Mermaid

Los bloques ` ```mermaid ` se detectan en el componente `pre` de `react-markdown` y se renderizan con `MermaidDiagram`.

- La librería se carga con `import("mermaid")` solo cuando aparece un diagrama.
- El tema se lee de las CSS variables (`--bg`, `--text`, `--accent`, `--border`) y se vuelve a renderizar solo cuando cambia la clase de tema.
- `securityLevel: "strict"` sanitiza el SVG.
- Los renders se serializan en una cola: dos diagramas montando a la vez no compiten por la configuración global de Mermaid.
- `DocMarkdown` está memoizado: el scroll que actualiza el TOC no remonta los diagramas.
- El spinner de carga es compacto. Si el diagrama falla, se muestra un aviso con **Reintentar**, no el código fuente.
- En tests (`MODE === "test"`) se usa el estado de error porque jsdom no puede medir texto SVG.
- **CSP de Tauri**: Mermaid colorea cada SVG con un `<style>` interno. Tauri inyecta por defecto nonces/hashes en `style-src`, y con un nonce presente el navegador ignora `'unsafe-inline'`: el `<style>` se descartaba y las cajas quedaban negras con texto recortado (en temas claros pasaba casi inadvertido). `tauri.conf.json` declara `"dangerousDisableAssetCspModification": ["style-src"]`; `script-src` conserva la protección inyectada. Vite dev no aplica la CSP, así que este fallo solo se ve en la app empaquetada: se reproduce con `vite build` + `vite preview` y un header CSP con nonce.
- `sequenceNumberColor` se fija al fondo del tema; sin él, los números de los diagramas de secuencia tomaban el color del círculo tras cambiar de tema.
- **Mobile** (< 768 px): el SVG se muestra a su ancho natural (`--mermaid-w`, leído del `viewBox` con `svgNaturalWidth`) y el contenedor hace scroll horizontal; encogido al ancho de pantalla era ilegible. Las tablas de los docs tienen `min-width: 560px` dentro de su envoltorio con scroll.

## Búsqueda

`searchDocs(query)` recorre título, resumen y Markdown. Devuelve hasta 40 resultados con un snippet alrededor de la coincidencia. La búsqueda se activa con 2 caracteres o más; `/` enfoca el campo.

## Agregar un documento

1. Crea el `.md` en `docs/user_docs/` o `docs/technical_docs/`.
2. Empieza con un `# Título`: se usa como título de la página.
3. Añade un párrafo de resumen después del título: se usa en el sidebar y la portada.
4. Si es una guía de usuario, agrega el archivo a `USER_ORDER` en `docsSource.ts`.
5. Si es técnica, agrega la ruta relativa a `TECHNICAL_ORDER`.
6. No hace falta tocar `Docs.tsx`: el glob y los grupos lo recogen en el siguiente build.

## Tests

- `frontend/src/content/docsSource.test.ts`: carga real, slugs únicos, metadata y enlaces relativos.
- `frontend/src/pages/Docs.test.tsx`: portada, página técnica y changelog.
- `frontend/src/components/docs/MermaidDiagram.tsx`: render bajo demanda y fallback.
