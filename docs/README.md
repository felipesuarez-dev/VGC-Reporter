# Documentación VGC-Reporter

Versión **0.8.0.20261128-beta**.

Aplicación nativa (Tauri 2 + Rust + React) para estadísticas de Pokémon VGC Champions (regulación activa) y construcción de equipos. Disponible en **desktop** (Windows) y **Android** (APK, API 24+).

Esta carpeta tiene dos secciones:

- [`technical_docs/`](./technical_docs/README.md) — para desarrolladores: arquitectura, servicios, adapters, pipelines, comandos IPC.
- [`user_docs/`](./user_docs/README.md) — para el usuario final, en español, una guía por módulo de la aplicación.

La app muestra estos mismos archivos en **Docs**, la página de documentación in-app. No hay una copia aparte: el frontend importa los Markdown de `docs/` en build time.

## Resumen de un vistazo

- **Backend**: Rust + Tauri 2.10. Clean architecture (`domain` ← `services` ← `adapters`/`storage` ← `commands`).
- **Frontend**: React 19 + TypeScript + Vite + Tailwind. Sólo consume IPC tipado (nunca HTTP directo). Responsive: mismo codebase para desktop y Android.
- **Datos**: avisos oficiales de Pokémon HOME (calendario y roster), infovgc (primario de torneos), MetaVGC y Pokéos (lado a lado, sin promediar), Labmaus, Limitless, PokéBase, PokéData, YouTube de Play! Pokémon (directo VGC), Smogon, Pokepaste, Pikalytics, Showdown y PokéAPI.
- **Cache**: SQLite con TTL por endpoint, single-flight y anti-bot.
- **Tipos compartidos**: generados con `ts-rs` desde Rust hacia `frontend/src/lib/types.generated.ts`.
- **Coach IA**: catálogo amplio de proveedores OpenAI-compatible (OpenCode Go, OpenAI, NVIDIA NIM, Cerebras, etc.), key por proveedor en Keychain/almacenamiento privado, streaming y herramientas de meta, especies, equipos, legalidad y Laboratorio.

Para empezar a contribuir en desktop: `bun run tauri:dev` (este proyecto usa **Bun** exclusivamente: `bun install`, `bun run`, `bunx`; nada de `npm`/`npx`).
Para Android: ver [`technical_docs/frontend/architecture.md`](./technical_docs/frontend/architecture.md#mobile-android).
