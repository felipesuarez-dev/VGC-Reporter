# VGC Reporter 0.8.0.20261128-beta

Versión centrada en **fuentes verificables, análisis competitivo y Coach IA**.
La app deja de depender de una sola foto del meta: infovgc pasa a ser la fuente
primaria de torneos, MetaVGC y Pokéos se muestran al lado sin mezclarse, y el
usuario puede calcular, construir, auditar y practicar dentro de la app.

## Cambios

- **infovgc primaria.** Uso, win rate, WR ajustado, Top 8 y cores 2/3/4 con su
  muestra, fecha y procedencia.
- **MetaVGC y Pokéos con gating.** MetaVGC aporta cores 3–6 y equipos para M-D;
  Pokéos solo aparece cuando su temporada publicada coincide con la activa y
  nunca inventa porcentajes de uso.
- **Anti-bot.** Single-flight por URL, throttle por host, `Retry-After`,
  reintento 5xx y UA honesto; Chrome solo en los hosts que lo exigen.
- **Regulación M-D.** Roster de activa y próxima, herencia provisional con
  Heatran/Dondozo/Tatsugiri, slug de Smogon 2027 y refresco exacto a las
  02:00 UTC.
- **Página Meta.** Uso, Cores, Comparar fuentes y Procesamiento; win rate y
  procedencia visibles en todos los paneles.
- **Calculadora.** Pestaña de Velocidad con SP, naturalezas, Viento Afín,
  Pañuelo, parálisis, Bolsa Inerte, Espacio Raro y SP necesarios.
- **Laboratorio.** Borrador o equipo guardado contra rival top, oficial, pegado
  o manual; matriz 6×6, plan de 4 + 2 leads, orden de turno y handoff al Coach
  con equipo, rival, campo, plan y matriz.
- **Constructor.** Stats finales, vista previa de Mega, auditoría de roles,
  cobertura, velocidad, legalidad, plan, notas y paste.
- **Coach IA.** OpenCode Go con streaming de contenido y razonamiento,
  historial local, herramientas de meta/legalidad/Lab, equipos guardados y uso
  en barras. La API key se configura solo en **Ajustes → Proveedores**;
  `OPENCODE_GO` queda como fallback de desarrollo.
- **Aprender y Docs.** Reglamentos con roster y fuentes, próximo reglamento en
  Panel y Regulación, y Docs in-app con los Markdown reales de `docs/`,
  búsqueda, TOC, diagramas Mermaid y changelog completo desde 0.0.1.
- **Modal Pokémon.** Resumen, Sets, Equipos top, Movimientos y Fuentes.

## Notas

- No hay tag ni release todavía: falta la validación de Felipe.
- El Coach usa la API de OpenCode Go; sin key o sin suscripción Go no responde.
- Las guías suben a 14 × 5 idiomas, con 9 secciones y fuentes por guía.
- El procesamiento de próximos/recientes todavía no muestra `SourceStatus` en
  la UI; el detalle vive en Meta → Procesamiento.

## Verificación

- 506 tests Rust, 266 tests frontend, `clippy -D warnings`, `cargo fmt --check`,
  build y 1459 claves × 5 locales en verde.
- `vgc-coach` 0.5.0 validado con 288 tests y PR #2 abierto.
