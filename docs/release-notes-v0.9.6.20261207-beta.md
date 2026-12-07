# VGC Reporter 0.9.6.20261207-beta

Plan de partida del Coach en el idioma de la app y con formato; el Coach
conoce las validaciones del constructor.

## Novedades

- **Constructor → Analizar con el Coach** (`coachHandoffStore`).
- **Globos con punta** (`.chat-bubble-*` en `styles.css`).

## Cambios

- **`update_team.game_plan`** estructurado; `lib/coach/gamePlan.ts` escribe el
  Markdown (tabla del equipo, leads, matchups) con encabezados i18n.
- **`system.md` § Validaciones del constructor** + test exhaustivo sobre
  `Violation`.
- Títulos «Estrategia» y «Selección sugerida (4 + 2)».

## Correcciones

- Plan guardado en inglés y sin formato: `wrongLanguage` lo rechaza
  (`game_plan_issue`) y `nameLocalizer` cambia los nombres por los oficiales.
