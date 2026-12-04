# VGC Reporter 0.8.0.20261203-beta

Primera versión publicada de la línea 0.8.0, a días del inicio de la
**Regulación M-D** (2 de diciembre de 2026, 02:00 UTC). Reúne el trabajo de las
builds internas del 25 y 28 de noviembre (fuentes verificables, página Meta,
Laboratorio, Coach IA, Docs in-app) y las correcciones de M-D que salieron al
probar la app con el set ya en vigor.

## Cambios

- **Regulación M-D completa.** El roster oficial se normaliza a los nombres de
  la app, los objetos salen de la página oficial del set (con todas las Mega
  Piedras) y las Megas elegibles se reconstruyen: las de M-C que siguen siendo
  legales más Latias, Latios, Heatran y Tatsugiri.
- **Solo nuevos en esta regulación.** Filtro de Pokémon elegibles activado por
  defecto cuando el set trae especies nuevas.
- **Aviso de regulación nueva.** Notificación del sistema en escritorio y
  Android, configurable en Ajustes → Regulaciones con botón de prueba.
- **Pokédex.** Opción "Primero los de la regulación actual", desactivada por
  defecto.
- **Filtro de país opcional.** Desactivado por defecto; se activa en Ajustes →
  General.
- **Calculadora de Velocidad.** Naturaleza con buscador.
- **Coach IA multi-proveedor.** Lista de modelos correcta en Anthropic y NVIDIA
  NIM, mensajes claros cuando se rechaza una key y alias de variables de
  entorno.
- **Fuentes.** Smogon solo consulta meses desde el inicio de la regulación; el
  probe de fuentes revisa también la regulación en vigor y su página de
  objetos.
- Todo lo de las builds 0.8.0 anteriores: infovgc primaria, MetaVGC y Pokéos
  con gating, página Meta, Laboratorio, constructor ampliado, Coach con
  historial y herramientas, guías 14 × 5 idiomas, Docs in-app, fechas
  separadas, pestañas con estado propio y sync v3 cifrado.

## Notas

- Los avisos de regulación nueva funcionan con la app abierta; el catálogo se
  revisa cada hora y en el instante exacto de cada cambio.
- M-D tiene pocos datos de torneos en sus primeros días: labmaus aún no
  etiqueta torneos M-D y Smogon publica con un mes de atraso. Una fuente que
  sigue describiendo M-C se muestra con peso 0 y no mueve los números.
- El sync v3 no se empareja con builds anteriores.

## Verificación

- 527 tests Rust (incluida la doble aplicación de migraciones), 304 tests
  frontend en 58 archivos, `clippy -D warnings`, `cargo fmt --check`, build del
  frontend y 1658 claves × 5 locales alineadas.
- `bun scripts/probe-sources.ts` sin FAIL: roster oficial de M-D (288
  entradas), 178 objetos elegibles, champteams y Smogon resueltos.
