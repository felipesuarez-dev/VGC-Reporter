# Frontend — Pages

`frontend/src/pages/`. Una página por ruta, named export.

## Dashboard.tsx
Panel Principal con tres vistas: **Novedades**, **Torneos** y **Regulación**. Las métricas del meta viven en `Meta.tsx`.

- **Novedades**: `RegulationFeed` con resumen de regulación, próximo reglamento, live VGC, noticias oficiales y últimas transmisiones.
- **Torneos**: `TournamentsView` con Próximos torneos (paginador independiente de 10 por grupo y grupos colapsables), Torneos recientes (mismo componente que Top Teams, con card completa, filtros y 10 + 10) y Calendario (6 por grupo del día). Los oficiales abren un modal con Top Cut, rondas, divisiones y equipos PokéBase/PokéData.
- **Regulación**: `RegulationInfoView` con roster y objetos legales, uso %, sprites, descripciones y modales.
- Las tres vistas usan el mismo `PanelBoard` (Separados/Juntos, drag & drop, colapsables y persistencia).
- IPC: `getMetaStats`, `listChampionsTournaments`, `getTournamentStandings`, `getTrending`, `listUpcomingTournaments`, `getOfficialTournamentStandings`, `getOfficialTournamentTeams`, `getOfficialTournamentDetail`, `getAllowedSpecies`, `getAllowedItems`.
- Stores: `dashboardStore` (formato, vista y filas/colapsos por vista), `pokedexStore`, `uiStore` (timezone/país de próximos, widgets y tablas).

## Meta.tsx
Página `/meta` con cuatro pestañas: **Uso**, **Cores**, **Comparar fuentes** y **Procesamiento**.

- **Uso**: selector de fuente, rango de fechas, Top Pokémon (barras, cuadrícula, treemap y tier list), top items/moves/abilities, trending y links a fuentes. Las cabeceras de la tabla ordenan por especie, uso, equipos, win rate o Top 8.
- **Cores**: `MetaCores` agrupa cores 2–6 por fuente y muestra muestra, win rate y procedencia.
- **Comparar fuentes**: `MetaSourcesCompare` pone infovgc, MetaVGC, Pokéos, Limitless, Labmaus y Smogon lado a lado sin promediar poblaciones.
- **Procesamiento**: `DataProcessingCard` con estado, muestra, fechas reales, warnings y actualización forzada.
- IPC: `getMetaOverview`, `getRegulationTransition`.
- Stores: `dashboardStore` (`format`, `sourceFilter`, `topPokemonView`, `metricsPanels`, `dateRanges`), `pokedexStore` (ficha de especie).

## Lab.tsx
Laboratorio de matchup.

- **Mi equipo**: borrador del Constructor o equipo guardado.
- **Rival**: top del meta, oficiales (PokéBase), **Amenazas** (top 6 del meta con su set más común, `threats.ts`), paste de Showdown o seis especies manuales.
- **Matriz 6×6**: daño máximo propio, daño recibido y orden de turno; Viento Afín y Espacio Raro.
- **Plan**: cuatro a llevar, dos leads y una sola Mega (por piedra real, `mega.ts`); **preview del rival** con `predictRivalBring` (`preview.ts`).
- **Cálculo**: `lib/competitive/matchup.ts` (`buildMatrix`, `scoreCandidates`), KO seguro/posible y orden con prioridad (`turnOrder`).
- **Coach**: `Analizar con el Coach` envía equipo, rival, campo, plan y matriz a una conversación nueva.
- IPC: `listTeams`, `getTopTeams`, `getOfficialTournamentTeams`, `listPokemon`, `getPokemonSets`, `importShowdownText`.
- Stores: `teamBuilderStore` (borrador), `dashboardStore` (formato).

## Coach.tsx
Asistente sobre el proveedor OpenAI-compatible activo.

- **Conexión**: selector de proveedor, estado, modelo, effort y uso; la key se gestiona en Ajustes → Proveedores.
- **Historial**: lista, nueva conversación, renombrar y eliminar con confirmación.
- **Streaming**: contenido, razonamiento colapsable, detener y reintentar.
- **Herramientas**: meta, tendencias, especies, sets, equipos, legalidad, daño, velocidad, auditoría, matchup, amenazas y counters. Las de webview viven en `lib/coach/tools.ts` y las ejecuta `useCoachToolBridge` (montado en `AppShell`).
- **Mensajes**: editar (`coachTruncate`), detener, herramientas del turno en el razonamiento (`lib/coach/turnTools.ts`) y confirmación al salir si está respondiendo (`useBlocker`).
- **Selectores**: modelo y esfuerzo con `pinSelected` (elegido arriba con estrella) y badge Gratis.
- **Equipo en construcción**: borrador y equipos guardados; el usuario elige cuál cargar.
- IPC: `coachStatus`, `coachUsage`, `coachModels`, `coachListConversations`, `coachGetConversation`, `coachCreateConversation`, `coachSend`, `coachAbort`, `coachToolResult`, `coachSetPreference`, `coachDeleteConversation`, `listPokemon`.
- Stores: `teamBuilderStore` (equipo en construcción).

## Docs.tsx
Documentación in-app.

- Carga los Markdown reales de `docs/` con `import.meta.glob(..., { query: "?raw", eager: true })`.
- Sidebar por grupos (Guía de usuario, Documentación técnica), búsqueda y TOC.
- Render con `react-markdown` + `remark-gfm` + `rehype-slug`.
- Los bloques `mermaid` se renderizan con `MermaidDiagram` (carga bajo demanda y tema de la app).
- El changelog vive en `content/changelog.ts` y lista todas las versiones y tags.

## Learn.tsx
Página **Aprender** (`/learn`): hero con progreso persistido, equipos iniciales desde Top Teams, práctica de 10 preguntas/día (`lib/learn/practice.ts`), trivia ampliada, 11 arquetipos con “Probar core” dinámico, 12 guías, glosario de 80+ términos con modal e índice, y 6 cards de insights con muestra/confianza. Usa `getMetaStats`, `getTrending`, `listPokemon`, `getTopTeams` y `useTeamBuilder`.

## Pokedex.tsx
Pokédex rediseñada con filtros: búsqueda por nombre, tipo, ability, move, generación, weak/strong matchups; chips de filtros activos y contador de resultados. Sort por usage / generación / alfabético. Al cambiar el orden, la cuadrícula se atenúa y muestra un spinner hasta que las cards se reordenan; la actualización de la store se difiere un frame para que el estado de carga se pinte. Sin bloque de QuickTables.

- IPC: `listPokemon`, `searchPokemon`, `getPokemon`, `getPokemonSets`, `getLearnsetsIndex`, `getMoveCatalog`, `getPikalyticsEntry`.
- Stores: `pokedexStore` (sort, modal target, scrollY), `dashboardStore` (formato).

## TeamBuilder.tsx
Formulario de 6 miembros con pestañas **Champions/Showdown**. Showdown usa EVs/IVs; Champions usa 66 Stat Points (32 por stat), IVs 31 y nivel 50; al cambiar de modo se convierten evs/stat_points. El valor interno `BuildMode::Classic` se conserva para no romper equipos guardados. Importar/exportar Showdown text. Validación contra la regulación.

- IPC: `saveTeam`, `getTeam`, `importShowdownText`, `exportTeamToShowdown`, `validateTeam`, `listMoves`, `listMovesForSpecies`, `listPokemon`, `listItems`.
- Stores: `teamBuilderStore` (draft, pendingImport).

## MyTeams.tsx
Listado de equipos guardados como cards. Acciones: editar, duplicar (clon con `id=null` y nombre localizado), borrar con `DeleteTeamConfirmModal`, crear nuevo.

- IPC: `listTeams`, `saveTeam`, `deleteTeam`.

## TopTeams.tsx
Equipos campeones filtrables por Pokémon, torneo y país. La sección de recientes reutiliza `RecentTournamentsSection` (mismo comportamiento que Panel → Torneos), más el modal de detalle por equipo con export Showdown. El proveedor **Oficial** consulta `listChampionsTournaments` + `getOfficialTournamentTeams` para los últimos cuatro eventos oficiales, mapea los Top 8 de PokéBase a `TopTeam` y los marca con `official: true`; **Todas las fuentes** antepone hasta 8 oficiales. Esas consultas usan `queryKeys.championsReport` y `queryKeys.officialTeams`. La línea de `SourcesChip` incluye **Oficial** (`includeOfficial`). El filtro local usa solo los países de los equipos de comunidad y exige 3 filas: un Top 8 oficial no activa el filtro ni oculta la lista comunitaria.

- IPC: `getTopTeams`, `listChampionsTournaments`, `getOfficialTournamentTeams`, `getTournamentStandings` (a través del componente compartido).

## DamageCalc.tsx
Calculadora de daño (`@smogon/calc` Gen 9) con clima, terreno y modificadores de stats.

- IPC: `listPokemon`, `listMovesForSpecies`, `listItems`.

## Settings.tsx
Idioma, tema, tamaño de fuente, zona horaria global, país local, widgets, tablas rápidas, pantallas en vivo, formato favorito, regulaciones, sync y overrides avanzados. Todos los grupos y cards son colapsables (`settingsCollapsed`), con Expandir/Contraer todo.

- IPC: `getSettings`, `setSetting`, `getRegulations`, `refreshRegulations`, `getRegulationStatus`.
- Stores: `dashboardStore` (favoriteFormat), `uiStore` (timeZone, homeCountry, fontSizePx, settingsCollapsed, floatingWidgetsGrouped, calendarMode, quickTablesMode, mobileNavEnabled).


## Pokedex, tablas y próximos

- `Pokedex.tsx` ya no monta `QuickTables`; las tablas viven en el dock flotante o se abren desde el titlebar/atajo.
- `UpcomingTournamentsSection.tsx` separa `official` (`play-pokemon`) y `limitless`; los filtros de país/ciudad solo aplican a oficiales. Pagina 10 eventos por grupo con paginador independiente y colapsa Mayores/Locales/Limitless.

## Constructor (0.9.5)

- Pestañas: Equipo, Auditoría, **Plan de partida**, Cobertura, Velocidad y Legalidad. La pestaña y el campo de cabecera **Notas** se eliminaron: `team.notes` se edita en `GamePlanNotes` (Markdown, Vista/Editar) sobre `TeamPlanPanel`.
- Cobertura: `TeamCoveragePanel` guarda `focusType`/`focusSpecies` en estado local; atenúa lo que no está en la fila/columna y marca la celda de cruce.
- Mis equipos: `markdownPreview(team.notes)` en la tarjeta.
- Coach: el globo de respuesta ocupa todo el ancho (`flex-1`, `w-full`, scroll horizontal para tablas); los del usuario siguen compactos.

## Constructor y Coach (0.9.6)

- Constructor: botón **Analizar con el Coach** en la cabecera; usa `coachHandoffStore` (como el Laboratorio) con `team_builder.coach_prompt` y navega a `/coach`, que ya selecciona el equipo en construcción.
- Pestaña Plan de partida: `team_builder.game_plan_title` = «Estrategia» y `team_analysis.plan_title` = «Selección sugerida (4 + 2)», para no repetir el título de la pestaña.
- Coach: globo del Coach con punta arriba a la izquierda (hacia el avatar) y esquina recta; el del usuario, abajo a la derecha.

## 0.10.0

- Mi caja es la pestaña `?tab=box` de `pages/Pokedex.tsx` (filtra con `isOwned`; `/box` redirige ahí). Top Equipos acepta `?buildable=1`. `useOwnedSpecies` relee el ajuste antes de cada escritura y serializa las mutaciones (`scope`).
- Novedades → Megas elegibles usa `resolveSpecies`, que resuelve Megas listadas por forma (`Tatsugiri-Mega` → `Tatsugiri-Curly-Mega`).
- Mis equipos: estrella con actualización optimista (`lib/teamOrder.ts`, mismo orden que el SQL).
- Pokédex: interruptor «Solo mi caja».
- Laboratorio: `scoreCandidates(..., { rival, rivalLeads: rivalPlan.leads })` → leads por turno 1.
