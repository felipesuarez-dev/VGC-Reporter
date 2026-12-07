# VGC Reporter 0.9.5.20261206-beta

El Coach justifica con datos, habla el idioma de la app y deja el equipo y su
plan en el constructor.

## Novedades

- **Plan de partida en Markdown** (`GamePlanNotes`, Vista/Editar) sobre
  `team.notes`; se elimina la pestaña Notas.
- **Coach → plan de partida:** `update_team` acepta `notes`.
- **Cobertura:** resaltado de fila (tipo) y columna (Pokémon).

## Cambios

- **Idioma:** `coach_send` recibe `language`; sección «Idioma» en el prompt y
  herramienta `team_sheet` con nombres oficiales (`sheet` en `update_team`).
- **Justificación con datos** en los prompts del Coach.
- **Globo del Coach a todo el ancho.**
- **Mis equipos:** `markdownPreview` en el resumen de notas.
