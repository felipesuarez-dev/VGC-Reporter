# VGC Reporter 0.10.0.20261208-beta

## Novedades

- **es-419** por defecto: `LocalizedName.es419` (`names_es419.json`, GameWith), `lib/locale.ts` (`localName` es419 → es → en), `es-419.json` generado, migración única `es` → `es-419`.
- **Candados de stats** (`lib/statLocks.ts`, `uiStore.statLockMode`), apodo, badges de tipo (`SearchSelect.renderValue`).
- **Favoritos**: migración 010 `teams.favorite` (guardada), `set_team_favorite`.
- **Mi caja** (`/box`), `MoveLearners`, `NatureEffectTag`.
- **Discord Rich Presence** (`discord_presence.rs`, escritorio; falta `DISCORD_APP_ID`).

## Cambios

- Laboratorio: `threatened` (KO antes de actuar, prioridad con terreno de entrada, 1v1 perdido), `leadScore`/`leadBlocked` contra `rivalLeads`, razones; matriz con snap y espaciador.
- Noticias oficiales por idioma; `frame-src` con `champions-news.pokemon-home.com`.

## Correcciones

- Sprites de Mega Tatsugiri (todas las formas; Pokédex `*_parts` y HOME).
