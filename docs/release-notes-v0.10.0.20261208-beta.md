# VGC Reporter 0.10.0.20261208-beta

## Novedades

- **es-419** por defecto: `LocalizedName.es419` (`names_es419.json`, GameWith), `lib/locale.ts` (`localName` es419 → es → en), `es-419.json` generado, migración única `es` → `es-419`.
- **Candados de stats** (`lib/statLocks.ts`, `uiStore.statLockMode`), apodo, badges de tipo (`SearchSelect.renderValue`).
- **Favoritos**: migración 010 `teams.favorite` (guardada), `set_team_favorite`.
- **Mi caja** como pestaña de la Pokédex (`?tab=box`; `/box` redirige), `MoveLearners`, `NatureEffectTag`.
- `useOwnedSpecies` relee lo guardado antes de escribir y serializa con `scope`.
- **Discord Rich Presence** (`discord_presence.rs`, escritorio, `DISCORD_APP_ID` 1580002831656550472).
- `EntityChip` abre el detalle de movimiento/objeto/habilidad en toda la app.
- Discord: botones GitHub y descarga (`PROJECT_REPO_URL`, `PROJECT_DOWNLOAD_URL`).
- `resolveSpecies` resuelve Megas listadas por forma (`Tatsugiri-Mega` → `Tatsugiri-Curly-Mega`).

## Cambios

- Laboratorio: `threatened` (KO antes de actuar, prioridad con terreno de entrada, 1v1 perdido), `leadScore`/`leadBlocked` contra `rivalLeads`, razones; matriz con snap y espaciador.
- Noticias oficiales por idioma; `frame-src` con `champions-news.pokemon-home.com`.

## Correcciones

- Coach: `coach_set_conversation_team` guarda el equipo de la conversación tras `update_team` (bridge) y al guardar; al abrir, `latestConversationTeam` (guardado o último `update_team` del historial) + `conversationTeamAction` (seleccionar / cargar / ofrecer).
- Sprites de Mega Tatsugiri (todas las formas; Pokédex `*_parts`, HOME, `showdownSpriteFor`; caché `pokedex::all::v4`).
- Learnset de Megas y formas cosméticas desde la forma base (`learnset_candidates` / `learnsetIds`).
