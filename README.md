<div align="center">

<img src="assets/logo.png" alt="VGC Reporter" width="180" />

# VGC Reporter

**Estadísticas competitivas de Pokémon Champions y constructor de equipos, en desktop y Android.**

**Beta pública. Hecha con cariño, datos reales y mucho café. Si algo falla, repórtalo para iterar rápido.**

[![Versión][version-badge]][version-link]
[![Beta][beta-badge]](#descarga)
[![Tauri][tauri-badge]][tauri-link]
[![Rust][rust-badge]][rust-link]
[![React][react-badge]][react-link]
[![Licencia][license-badge]](LICENSE)
[![PumaSoft][pumasoft-badge]][pumasoft-link]

📖 [Read in English](README.en.md)

[Novedades 0.10](#novedades-de-la-010) · [Descarga](#descarga) · [Capturas](#capturas) · [Funciones](#funciones) · [Fuentes](#fuentes-de-datos) · [Arquitectura](#arquitectura) · [Desarrollo](#desarrollo) · [Créditos](#créditos-e-inspiración)

</div>

---

## Problema

Pokémon Champions llegó el 8 de abril de 2026 y se convirtió en la plataforma oficial de VGC 2026 / Worlds. Los datos están repartidos entre Pikalytics, Labmaus, Limitless, PokéBase, Smogon, champteams y los avisos de Pokémon HOME. Ninguna fuente tiene una API unificada, y mirar el meta, armar un equipo, probarlo contra el rival y prepararte para un torneo exige saltar entre cinco pestañas del navegador.

## Solución

VGC Reporter lo junta en una sola app de escritorio y Android, con todo el HTTP en Rust y caché local:

- **Meta multi-fuente**: el uso se fusiona entre fuentes con peso por muestra, nunca eligiendo una ganadora, y cada panel declara su procedencia y sus fechas.
- **Regulaciones dinámicas**: el calendario oficial manda. M-D y los sets futuros entran solos, con su roster, Megas y objetos.
- **Laboratorio**: tu equipo contra un rival (top, oficial, pegado, manual o **las amenazas del meta**), con matriz de daño, KO seguro/posible, orden de turno real y plan de 4 + 2.
- **Coach IA**: un asistente con herramientas reales (daño, matchup, amenazas, counters, tendencias, legalidad) sobre el proveedor que elijas, incluidos modelos gratis.
- **Constructor Champions**: 66 Stat Points, auditoría de roles, cobertura, velocidad y legalidad.
- **Torneos, directos, guías y glosario** en cinco idiomas, más sincronización LAN entre escritorio y móvil.

## Novedades de la 0.10

- **0.10.0 — Español LatAm y control del constructor**: **español latinoamericano** 🇨🇱 por defecto con los nombres oficiales LatAm (Baya Citrón, Acuatacleada…) en toda la app y el Coach; **candados de stats** en el constructor (por Pokémon y general, configurables en Ajustes); **apodo** y **badges de tipo** en los movimientos; **favoritos** fijados arriba en Mis equipos; **Mi caja** como pestaña de la Pokédex; **quién aprende cada movimiento** y enlaces a movimientos, objetos y habilidades desde la ficha de cada Pokémon; naturalezas con ▲▼; **Discord** con el logo de la app y botones a GitHub y la descarga; un **Laboratorio** que elige leads pensando en el turno 1 y una matriz mobile que alinea cualquier rival; Mega Tatsugiri y noticias oficiales arregladas.

## Novedades de la 0.9

- **0.9.7 — Sincronización arreglada**: el QR y el código vuelven a conectar (estaban rotos desde la 0.8.0), el QR anuncia todas las direcciones de tu red local sin VPN ni adaptadores vacíos, la búsqueda por código llega aunque se bloquee el broadcast y cada error se explica en tu idioma con qué hacer.
- **0.9.6 — Plan de partida en tu idioma**: el Coach entrega el plan por secciones y la app lo escribe en **Markdown con tablas** (equipo, leads, matchups) en el idioma de la app con los nombres oficiales; si llega en otro idioma, se rechaza y se rehace. El Coach conoce **cada validación del constructor**, el constructor tiene **Analizar con el Coach** y el chat usa **globos con punta**.
- **0.9.5 — Coach que explica y planifica**: justifica cada elección con datos, responde en el idioma de la app con los nombres oficiales de movimientos, habilidades y naturalezas, y en **Ejecutar** deja el equipo y su **plan de partida** en el constructor. Respuestas a todo el ancho de la conversación. El constructor gana un **Plan de partida en Markdown** (Vista / Editar, reemplaza Notas) y **Cobertura** resalta la fila del tipo y la columna del Pokémon que toques.
- **0.9.4 — Coach que construye de verdad**: en **Ejecutar** arma el mismo equipo que propuso en **Planificar**, lo valida contra la regulación vigente (aunque el Dashboard tenga fijado un set anterior) y lo deja en *Equipo en construcción* con el nombre que le puso la IA, como equipo nuevo (ya no pisa el equipo que tenías cargado). La validación ahora revisa los SP (máx. 32 por stat y 66 en total), el Coach no se queda en bucle repitiendo la misma llamada y nunca termina en blanco.
- **0.9.2**: errores del proveedor explicados (sin saldo, contexto, límite de uso), modelo y esfuerzo elegidos marcados con la estrella y Docs al día.
- **0.9.1**: Meta vuelve a cargar rápido (también en Android) y el Coach recuerda el último modelo.

### 0.9.0

- **Laboratorio** más exacto: la Mega se reconoce por la piedra real (Eviolite y Meganium ya no cuentan), **KO seguro / posible**, el orden de turno respeta la **prioridad** (Fake Out sale primero) e Intimidate respeta Cuerpo Puro, Competitivo, Tenacidad y compañía.
- **Rival "Amenazas del meta"** y **estimación de los 4 que trae el rival**, como en la vista previa del combate.
- **Coach IA**: las herramientas de daño y matchup ahora calculan de verdad; nuevas **counters**, **amenazas** y **tendencias semanales**; siguen funcionando si cambias de vista. Badge **Gratis** en los modelos sin costo (OpenRouter `:free`, NVIDIA NIM).
- **Mi caja**: marca los Pokémon que tienes y filtra Top Equipos a los que puedes armar.
- **Calculadora**: *¿Cuánto para aguantarlo?* calcula los SP mínimos de PS y defensa para resistir un golpe.
- **Pokédex** con orden **Reg. actual**, y en Regulación el filtro **Solo los que entran** cubre Pokémon y Megas.
- **Torneos**: pestañas Oficiales / Comunidad también en recientes; los torneos online no muestran mapa.
- **Mobile**: sin velo al abrir Docs, nada choca con la barra de estado y los controles flotantes vuelven a ser translúcidos en reposo.
- **Docs**: los diagramas se ven bien en temas oscuros dentro de la app y se leen en el teléfono.

## Capturas

<details>
<summary><strong>Ver galería</strong> (capturas de referencia por versión)</summary>

<div align="center">
  <img src="assets/screen-builder-locks-0.10.0.png" alt="Constructor en español LatAm con candados de stats, apodo y badges de tipo en los movimientos" width="92%" />
  <br/>
  <img src="assets/screen-lab-plan-0.10.0.png" alt="Laboratorio: plan con razones por Pokémon y matriz con «Te deja KO antes»" width="92%" />
  <br/>
  <img src="assets/screen-builder-mobile-0.10.0.png" alt="Constructor mobile con stats bloqueados" width="30%" />
  <img src="assets/screen-lab-matrix-mobile-0.10.0.png" alt="Matriz mobile con el último rival alineado junto a la columna fija" width="30%" />
  <br/>
  <img src="assets/screen-torneos-0.7.0.png" alt="Pestaña Torneos con Próximos torneos, 10 por página y filtros país/ciudad" width="92%" />
  <br/>
  <img src="assets/screen-feed-0.7.0.png" alt="Novedades con resumen de regulación y En vivo" width="46%" />
  <img src="assets/screen-pokedex-0.7.0.png" alt="Pokédex rediseñada con uso, tipos y filtros" width="46%" />
  <br/>
  <img src="assets/screen-live-collapsible-0.6.3.png" alt="Últimas transmisiones colapsables dentro de En vivo" width="92%" />
  <br/>
  <img src="assets/screen-official-topcut-0.7.0.png" alt="Top Cut colapsable de un torneo oficial" width="46%" />
  <img src="assets/screen-official-rounds-0.7.0.png" alt="Historial por rondas con victorias y derrotas" width="46%" />
  <br/>
  <img src="assets/screen-tables-0.7.0.png" alt="Tablas rápidas rediseñadas con matriz de tipos" width="46%" />
  <img src="assets/screen-learn-0.7.0.png" alt="Aprender con botón de recarga de datos" width="46%" />
  <br/>
  <img src="assets/screen-glossary-0.7.0.png" alt="Glosario con definición, ejemplo y fuente" width="46%" />
  <img src="assets/screen-settings-collapsible-0.7.0.png" alt="Ajustes con todos los grupos colapsados y Expandir todo" width="46%" />
  <br/>
  <img src="assets/screen-settings-quick-tables-0.7.0.png" alt="Tablas rápidas con select y control segmentado del mismo alto" width="92%" />
  <br/>
  <img src="assets/screen-settings-sync-labels-0.7.0.png" alt="Sincronización con etiquetas humanas, sin claves técnicas" width="92%" />
  <br/>
  <img src="assets/screen-tabs-desktop-0.7.0.png" alt="Pestañas de escritorio en el navbar con + junto a la lupa" width="92%" />
  <br/>
  <img src="assets/screen-tabs-mobile-0.7.0.png" alt="Dock mobile con + junto a la lupa y vistas abiertas" width="46%" />
  <img src="assets/screen-tabs-mobile-views-0.7.0.png" alt="Hoja de vistas abiertas y accesos en mobile" width="46%" />
  <br/>
  <img src="assets/screen-sync-select-0.7.0.png" alt="Sincronización con selección de equipos, ajustes y UI" width="46%" />
  <img src="assets/screen-qr-0.6.2.png" alt="QR de sincronización y código de 8 caracteres" width="46%" />
  <br/>
  <img src="assets/screen-treemap-0.6.2.png" alt="Treemap de uso del meta" width="46%" />
  <img src="assets/screen-mobile-nav-0.7.0.png" alt="Dock de navegación mobile con vistas abiertas" width="46%" />
  <br/>
  <img src="assets/screen-docs-home-0.8.0.png" alt="Docs in-app con portada, accesos y documentación real" width="92%" />
  <br/>
  <img src="assets/screen-docs-architecture-0.8.0.png" alt="Documentación técnica con diagrama Mermaid y tabla de capas" width="46%" />
  <img src="assets/screen-docs-changelog-0.8.0.png" alt="Changelog completo por versión con divisores elegantes" width="46%" />
</div>

</details>

> Capturas de referencia de la beta. La 0.8.0 añade **Meta** como página propia, **Laboratorio** con matriz y plan, **Coach IA** con OpenCode Go, **Docs in-app** con los Markdown reales y diagramas Mermaid, calculadora de Velocidad, constructor ampliado y sincronización de fuentes. Las capturas de 0.7.0 se conservan para Torneos, Top Cut, pestañas, sync, widgets y mobile.

## Descarga

Instaladores de **`v0.10.0.20261208-beta`**:

| Plataforma | Instalador | Notas |
|---|---|---|
| Windows 10/11 | `VGC.Reporter_0.10.0_x64_en-US.msi` | MSI sin firma Authenticode; SmartScreen → Más información → Ejecutar de todas formas |
| Android 7+ (arm64) | `VGC.Reporter_v0.10.0.20261208-beta_android.apk` | Sideload o updater interno; activa “Instalar apps desconocidas” |

**[Descargar desde el último release de GitHub](https://github.com/felipesuarez-dev/VGC-Reporter/releases/latest)**

> **Firma:** esta versión usa la llave de updater nueva de 0.5.0. Si una instalación anterior no ofrece la actualización automática, instala el MSI o APK manualmente. En Android, desinstala la versión previa si la firma no coincide.

En el primer arranque se descargan y cachean Pokédex, movimientos, objetos y habilidades. Después funciona offline hasta que expiren las cachés.

## Inicio rápido

```bash
bun install
bun run tauri:dev
```

## Funciones

| Área | Qué hace |
|---|---|
| **Panel Principal** | Novedades (inicio), **Torneos** y **Regulación**. Selector dinámico de regulación/temporada, rango de fechas compartido, drag & drop, colapsables y layouts Separados/Juntos en las tres vistas. **Pestañas de escritorio en el navbar** con `+` junto a la lupa; cada pestaña conserva ruta, scroll y su propia sesión de reproducción, sin reutilizar el reproductor de otra. |
| **Torneos** | Nueva pestaña con **Próximos torneos**, **Torneos recientes** y **Calendario**. Próximos pagina **10 eventos por grupo** con paginador independiente en Campeonatos, Locales y Limitless, filtros país/ciudad y grupos colapsables. Sin “Ver más/menos”. |
| **Meta** | Página propia con **Uso**, **Cores**, **Comparar fuentes** y **Procesamiento**. infovgc es la fuente primaria; MetaVGC y Pokéos se muestran lado a lado sin promediar. Cabeceras ordenables, muestra, fechas reales y procedencia por panel. Top Pokémon en barras, grid, treemap o tiers; top objetos/movimientos/habilidades con sus usuarios. |
| **Regulación** | Roster elegible, Megas, objetos permitidos con búsqueda, sprites, descripciones y porcentaje del total de equipos. Procedencia y confianza de cada fuente. |
| **Novedades** | Resumen de temporada → **En vivo** → **Noticias oficiales**. Las **últimas transmisiones** dentro de En vivo se colapsan y paginan 6 por página. Cada panel carga con su propio skeleton; se arrastran, agrupan y colapsan, y el layout se recuerda. Noticias oficiales en el idioma de la app y vista previa dentro de la app. |
| **En Vivo** | Pantallas de YouTube (YukS, Play! Pokémon, Wolfey, Cybertron, James Baek, PokeAlex, Moxie2D, MoxieBoosted, BlackStormGamesVGC, Pokémon Champions, Sekiam, THATSAplusONE). Hasta 9 en Vitrina 3×3. Solo se marca **en vivo** con señales fuertes de YouTube; estrenos, programados y “Live in…” se rechazan. Los canales offline muestran su **última transmisión real** con badge **No está en vivo**, “hace X” y duración. Cada tile se inicia con play (autoplay al primer click) y cada pestaña mantiene sus propios reproductores; al salir de Novedades, el ajuste de reproducción decide entre detenerlos o mostrarlos en el mini-reproductor. |
| **Próximos torneos** | Pestañas **Oficiales** (Play! Pokémon presencial + campeonatos de la temporada) y **Comunidad** (torneos online de Limitless, no oficiales; su detalle no muestra mapa). Los oficiales incluyen **LAIC, NAIC, EUIC, Regionales, Especiales y Worlds** con badge de nivel, rango de fechas, premio en efectivo, campeón si ya hay resultados y `.ics` multi-día. País y ciudad son **múltiples**; el país local de Ajustes preselecciona el filtro, la ciudad solo lista los países elegidos y agrupa por país. Los majors no se ocultan por el filtro local. **Paginador independiente de 10 por grupo** y grupos colapsables. |
| **Torneos recientes** | El mismo componente en **Panel → Torneos** y **Top Equipos**, con pestañas **Oficiales / Comunidad**: toda la fila abre el detalle, “Ver resultados” es igual para ambos y cada pestaña tiene búsqueda, filtro de país y paginación de 10 en 10. Oficiales con modal de resumen, fecha, sede, premio, campeón, standings (oficiales con respaldo de PokéData), **Top Cut con líneas de llaves**, historial completo por rondas con victorias en verde y derrotas en rojo, divisiones del evento y **equipos Top 8 de PokéBase** con respaldo de PokéData. |
| **Calendario** | Vive en **Torneos** o anclado en la barra de título. Día actual siempre marcado, dots por categoría, agrupación **Campeonatos oficiales / Torneos de la comunidad / Personales**, botón Hoy, filtro de ciudad solo para oficiales locales, multi-día, zona horaria y `.ics`. Cada grupo del día pagina 6 eventos. |
| **Noticias** | Avisos oficiales paginados, preview dentro de la app, skeleton/shimmer y “Abrir en el navegador”. |
| **Aprender** | Progreso, 14 guías de 9 secciones con fuentes y fecha de revisión, práctica de **10 preguntas/día** (tipos, velocidad, lead, naturaleza, Stat Points, cláusulas), trivia ampliada, **11 arquetipos con “Probar core”**, equipos iniciales, glosario de 80+ términos con **ejemplo en 5 idiomas y fuentes**, botón de recarga de datos y 6 insights con muestra/confianza. |
| **Tablas rápidas** | Atajo configurable (`Ctrl+T` por defecto) y ubicación **anclada en la barra de título** o **widget flotante** en el rail; ya no existe la card fijada en una página. Tipos con selección atacante/defensor; naturalezas en grid × stats con +10%/−10%; modo **Pantalla grande / Landscape**. |
| **Top Equipos** | Equipos de torneo de Labmaus/Limitless, equipos de comunidad/torneo de PokéBase y **Top 8 de torneos oficiales recientes** con insignia **Torneo oficial**; **Oficial** aparece en la línea de Fuentes. Filtros por rango de fechas, fuente, país, jugador, Pokémon y **Mi caja** (solo los equipos que puedes armar). Las métricas de uso no mezclan los equipos oficiales parciales. |
| **Constructor** | Abre por defecto en **Champions** (66 SP, 32 por stat, IVs 31, nivel 50, cláusulas) y permite **Showdown** (EVs/IVs) con conversión EV↔SP. Regulación dinámica con temporada activa; naturaleza con +10 %/▼−10 % o neutra y stats finales marcados. Pestañas **Equipo, Auditoría, Plan de partida, Cobertura, Velocidad y Legalidad**; el plan de partida tiene la **Estrategia** en Markdown con Vista/Editar (el Coach la escribe al construir, con tablas y en el idioma de la app) y la **Selección sugerida (4 + 2)**; botón **Analizar con el Coach** y Cobertura resalta la fila del tipo y la columna del Pokémon que toques; tipos, roles, objetos, habilidades y movimientos en el idioma de la app; vista previa de Mega, stats finales y Paste en la cabecera junto a Guardar. **0.10:** candados de stats por Pokémon y general (configurables en Ajustes), apodo con la especie debajo y badge de tipo en cada movimiento. |
| **Sincronización** | QR versionado + código de 8, sesión de 5 minutos, token obligatorio, un solo uso, estados visibles y fallback manual. El QR anuncia todas las direcciones de la red local (sin VPN ni link-local) y el receptor las prueba en orden; el código encuentra al emisor por broadcast y barrido de la subred; los errores se explican en el idioma de la app. El **emisor elige qué equipos/ajustes/UI envía** y el **receptor elige qué importar** de ese subconjunto; conflictos renombrar/reemplazar/omitir sobre lo seleccionado. |
| **Updater** | Desktop con diagnóstico y fallback MSI. Android descarga interna con progreso/cancelación, verificación de tamaño/SHA-256/firma y FileProvider; “Abrir en GitHub” queda como opción secundaria. |
| **Móvil** | Dock de navegación flotante con atrás/adelante, búsqueda, **`+` junto a la lupa**, vistas abiertas y accesos; fijo abajo centrado o libre arrastrable, activable/desactivable. Al activarse, el topbar oculta atrás/adelante/lupa para no duplicar controles. `100dvh` + safe-area en landscape y tablas táctiles. |
| **Mis equipos** | Persistencia SQLite, renombrar, **duplicar con icono**, eliminar con confirmación, importar y exportar varios equipos; cada tarjeta resume el plan de partida sin marcas de Markdown. Estrella de **favorito** que fija el equipo arriba. |
| **Calculadora** | Dos pestañas: **Daño** con `@smogon/calc` Gen 9 y **¿Cuánto para aguantarlo?** (SP mínimos de PS y defensa, aplicables al defensor), y **Velocidad** con la fórmula de SP de Champions, modificadores y SP necesarios para superar al rival. |
| **Laboratorio** | Tu equipo (borrador o guardado) contra un rival top, **oficial**, pegado, manual o **Amenazas del meta**. Matriz 6×6 con daño propio/recibido, **KO seguro/posible** y orden de turno con **prioridad**; Intimidate según habilidades; plan de 4 + 2 leads con una sola Mega (detectada por la piedra real); **estimación de los 4 del rival**; envío al Coach con todo el contexto. Leads elegidos por el turno 1 contra los leads probables del rival, con «gana a / cuidado con» por Pokémon; la matriz marca «Te deja KO antes» y en mobile alinea cualquier rival junto a la columna fija. |
| **Coach IA** | Catálogo de proveedores OpenAI-compatible con key por proveedor y badge **Gratis** en los modelos sin costo; modelo y esfuerzo elegidos marcados con la estrella y recordados. Streaming de contenido y razonamiento con los pasos de cada herramienta, historial local, **editar** y **detener** mensajes. Herramientas de meta, tendencias, especies, sets, equipos, legalidad, daño, matchup, **amenazas** y **counters** (corren aunque cambies de vista). **Planificar** propone y valida; **Ejecutar** construye ese equipo en *Equipo en construcción* con su nombre, movimientos, habilidad, naturaleza, SP y plan de partida, listo para guardar; el plan de partida queda en Markdown con tablas y en el idioma de la app. Justifica cada elección con datos, responde en el idioma de la app con los nombres oficiales y conoce cada validación del constructor. Los equipos del constructor se mandan a analizar con **Analizar con el Coach**. Conversación en globos con punta. Errores del proveedor explicados; las API keys se configuran solo en **Ajustes → Proveedores**. |
| **Docs** | Acceso discreto junto a la versión. Renderiza los Markdown reales de `docs/` con búsqueda, TOC, tablas, código y **diagramas Mermaid**; incluye guía de usuario, documentación técnica, notas de release y **changelog completo desde 0.0.1**. |
| **Pokédex** | Rediseñada: orden **Reg. actual** (solo la regulación en vigor), uso, generación o alfabeto; botón **Añadir a mi caja**; filtros con chips activos, cards con uso/tipos/BST, ficha con sets, stats, tipos, matchups y Pikalytics. Pestaña **Mi caja** con todos los filtros, naturalezas con ▲▼ y los Pokémon que aprenden cada movimiento. |
| **Ajustes** | Grupos General, Widgets y navegación, Reproducción y directos, Datos y fuentes, **Proveedores**, Sincronización y Avanzado. **Todas las secciones y cards son colapsables**, con Expandir/Contraer todo. Controles coherentes (switch/segmentado/checkbox/select), divisores sutiles entre opciones, etiquetas humanas en sync, slider de fuente con contraste por tema, navegación mobile, sync QR-first y key del Coach en Proveedores con uso en barras. Idioma **Español (Latinoamérica)** por defecto, candados de stats e interruptor de **Discord**. |
| **5 idiomas** | ES / EN / FR / IT / PT en UI, datos localizados y Learn. |

## Aprender

La página **Aprender** no es un muro de texto. Reúne:

- **Progreso** visual de guías leídas.
- **Equipos iniciales** desde torneos recientes y PokéBase, con “Ver más” y “Cargar en constructor”.
- **Práctica diaria**: **10 preguntas** de tipos, velocidad, leads, naturalezas, Stat Points y cláusulas, con explicación obligatoria, puntaje y racha.
- **Trivia de reglas** diaria con explicación.
- **Cores reales del meta** y **11 arquetipos** con roles, condición de victoria, cómo se juega, variantes y **Probar core** desde datos del meta actual.
- **Datos que importan**: mejor win rate con muestra, mejor top cut, amenaza emergente, respuesta anti-meta, speed control y objeto clave, con muestra/fuentes/confianza.
- **14 guías** de 9 secciones con ejemplos, errores, checklist, fuentes verificables y fecha de revisión.
- **Glosario** de 80+ términos, 6 categorías, buscador por término/definición/ejemplo, chips e índice alfabético, con **ejemplo competitivo en los cinco idiomas y fuentes** en modal.
- **Recarga de datos** en la cabecera para refrescar meta, Pokédex, Top Teams y trending cuando una fuente tarda.
- **Herramientas**: tablas rápidas, constructor, calculadora, regulación, Top Equipos y calendario.

## Fuentes de datos

| Fuente | Uso |
|---|---|
| Pokémon HOME / Champions notices | Calendario, temporada, roster oficial y Megas |
| infovgc | Fuente primaria de uso, win rate, Top 8 y cores de torneos |
| MetaVGC | Cores 3–6 y equipos de la regulación anunciada, sin promediar con infovgc |
| Pokéos | Ranked con gating por temporada, sin inventar uso |
| Labmaus | Equipos de torneo, trending y validación de regulación. Mientras no publica la etiqueta de un set nuevo, la app toma los torneos cuyo nombre lo indica (`REG M-D`) |
| Limitless VGC | Torneos, standings, decklists y próximos online |
| PokéBase | Equipos de torneo y comunidad de Pokémon Champions; equipos Top 8 de oficiales |
| Calendario oficial Championship Series | LAIC, NAIC, EUIC, Regionales, Especiales y Worlds; fechas, sede, premios y resultados |
| PokéData | Eventos presenciales, dirección, contacto y precio; standings de respaldo, equipos de todos los jugadores, divisiones `Masters`/`Master` y Top Cut derivado del historial cuando falta el HTML |
| Pokémon Zone | Agregador externo de torneos y equipos de Pokémon Champions (enlace, sin scraping) |
| Smogon | Fallback de ladder (chaos JSON mensual) |
| champteams | Uso de torneos de la comunidad con regulación declarada |
| Pokepaste | Pastes de equipos |
| Pikalytics | Breakdown por Pokémon |
| Showdown / PokéAPI | Pokédex, movimientos, objetos, habilidades, **piedras Mega** y traducciones |
| Victory Road | Regulación declarada de cada torneo oficial (p. ej. Las Vegas 2027 se jugó en M-C, ya con M-D en el ranked) |
| YouTube | Directos VGC |
| pokebase.app | Sprites de Megas inventadas por Champions |

**Sin scraping de APIs prohibidas:** PokéBase se lee de su página pública de equipos, respetando `robots.txt`, con caché de 12 h. Si PokéBase atribuye un equipo a otra fuente, se conserva y muestra esa atribución.

**Aviso legal:** PokéBase, PokéData y Pokémon Zone son sitios externos no afiliados, patrocinados ni respaldados por The Pokémon Company International Inc., Nintendo, Creatures Inc. ni GAME FREAK Inc., ni asociados de ninguna forma con ellos. Sus datos pueden ser no oficiales.

## Arquitectura

```mermaid
flowchart TD
  subgraph FE["React 19 · TypeScript · Vite · Tailwind"]
    Pages[Páginas] --> Hooks[Hooks]
    Hooks --> Stores[Zustand]
    Hooks --> IPC["ipc.ts tipado (ts-rs)"]
    I18n["i18next · 5 idiomas"] -.-> Pages
    Learn[Aprender] --> Content[Contenido 5 idiomas]
    TypeLab[TypeLab] --> TypeChart[typeChart.ts]
  end

  IPC -->|invoke| CMD
  subgraph BE["Rust · Tauri 2 · clean architecture"]
    CMD[commands/] --> SVC[services/]
    SVC --> DOM[domain/]
    SVC --> ADP[adapters/]
    SVC --> STO[storage/ SQLite]
    ADP --> HTTP[HttpClient + caché]
  end

  HTTP -.-> EXT["Labmaus · Limitless · PokéBase<br/>Pokémon HOME · Championships · Pokedata · Showdown · PokéAPI"]
```

Las dependencias apuntan siempre hacia dentro. `domain/` no conoce I/O; todo el HTTP pasa por `adapters/http_client.rs` y su caché SQLite.

## Sincronización

```mermaid
sequenceDiagram
  participant D as Desktop
  participant M as Móvil
  participant S as Sesión LAN temporal
  D->>S: inicia sesión (token, puerto)
  D-->>M: QR con URL + token
  M->>S: descarga bundle por Rust/reqwest
  M->>M: preview + conflictos
  M->>S: sesión de envío
  M-->>D: QR + código de 8
  D->>S: descubre por UDP y descarga
```

- Misma Wi-Fi; sin nube.
- QR para ambos sentidos; código de 8 para desktop, que no tiene cámara. El enlace manual queda en opciones avanzadas.
- **Emisor:** elige equipos, grupos de ajustes y preferencias de UI antes de crear la sesión.
- **Receptor:** elige qué importar del subconjunto recibido.
- Conflictos: renombrar, reemplazar u omitir solo los equipos seleccionados.
- Si la red bloquea la transferencia, se puede exportar/importar un archivo.

## Desarrollo

```bash
bun install
bun run tauri:dev
bun run --cwd frontend test
cd src-tauri && cargo test
```

Calidad antes de release:

```bash
bun scripts/check-locales.ts
bun scripts/bump-version.ts --check --tag v0.10.0.20261208-beta
cd src-tauri && cargo fmt --check && cargo clippy --all-targets -- -D warnings && cargo test
bun run --cwd frontend build && bun run --cwd frontend test
```

## Stack

| Capa | Tecnología |
|---|---|
| App | Tauri 2 (Windows MSI, Android APK arm64) · updater firmado con minisign |
| Frontend | React 19 · TypeScript 5 · Vite 6 · Tailwind CSS 3 · TanStack Query 5 · Zustand 5 · React Router 7 (hash) |
| UI y contenido | Recharts · Mermaid 12 · react-markdown · i18next (ES/EN/FR/IT/PT) · lucide-react |
| Motor competitivo | `@smogon/calc` 0.10 (Gen 9) · `lib/competitive` propio (matchup, plan, amenazas, supervivencia) |
| Backend | Rust 2021 (≥ 1.77) · tokio · reqwest 0.12 con rustls · serde · thiserror · tracing · chrono |
| Datos | SQLite (rusqlite 0.31 bundled + r2d2): caché HTTP con TTL, equipos, ajustes y Coach |
| Tipos | ts-rs: los tipos de TypeScript se generan desde Rust |
| Tooling | Bun 1.3 (sin npm) · Vitest · cargo test · clippy · release local con `scripts/release-local.ps1` |

## Créditos e inspiración

Ideas tomadas de proyectos de la comunidad y **reimplementadas desde cero**, con nuestros datos multi-fuente y tests; no se copió código de ninguno:

| Proyecto | Autor | Idea que inspiró |
|---|---|---|
| [vgc-teambuilder-plugin](https://github.com/rborkow/vgc-teambuilder-plugin) (MIT) | rborkow | Herramientas del Coach: counters, equipo vs amenazas y tendencias (sin enviar tus equipos a nadie) |
| [PokeChampions Core](https://github.com/DiegoARRFRA/pokechampions-core-showcase) | Diego de Arriba | KO garantizado/posible, *¿Cuánto para aguantarlo?* (EV Lab) y orden real del turno |
| [PokeDD](https://github.com/Seancheey/PokeDD) | Seancheey | Probar un Pokémon o equipo contra las amenazas del meta |
| [OpenTeamSheets](https://github.com/AllenZheng-05/OpenTeamSheets) (MIT) | AllenZheng-05 | Mi caja: filtrar equipos por los Pokémon que tienes |
| [Champions Forge](https://github.com/otterlyclueless/champions-forge) | otterlyclueless | Roles sugeridos y piedra Mega ligada a su especie |
| [pokemon-vgc-ai](https://github.com/Nolelle/pokemon-vgc-ai) | Nolelle | Estimar el bring-4 del rival en la vista previa |
| [Hilo de recursos de r/VGC](https://www.reddit.com/r/VGC/comments/1u6wlp8/) | comunidad r/VGC | Herramientas recomendadas en Aprender: VGC Multi Calc, NCP Calc, PokeSynergy, SlateDex |

Los nombres oficiales en español latinoamericano salen de la wiki de Pokémon Champions de [GameWith](https://gamewith.ai/pokemon-champions/es-mx) (`scripts/fetch-latam-names.ts`, una petición por segundo y versionados en el repo).

Gracias también a las fuentes de datos de la tabla de arriba, que hacen posible todo esto, y a [Victory Road](https://victoryroad.pro) por documentar el formato de cada torneo oficial.

## Licencia

MIT. VGC Reporter es un proyecto no oficial y sin fines de lucro. No está afiliado a Nintendo, The Pokémon Company, Game Freak ni Creatures Inc. Pokémon y sus nombres son marcas de sus respectivos dueños. Consulta `DISCLAIMER.txt`.

[version-badge]: https://img.shields.io/badge/version-0.10.0.20261208--beta-8b5cf6
[version-link]: https://github.com/felipesuarez-dev/VGC-Reporter/releases
[beta-badge]: https://img.shields.io/badge/status-beta-f59e0b
[tauri-badge]: https://img.shields.io/badge/Tauri-2-24C8DB
[tauri-link]: https://tauri.app
[rust-badge]: https://img.shields.io/badge/Rust-2021-000000
[rust-link]: https://www.rust-lang.org
[react-badge]: https://img.shields.io/badge/React-19-61DAFB
[react-link]: https://react.dev
[license-badge]: https://img.shields.io/badge/license-MIT-green
[pumasoft-badge]: https://img.shields.io/badge/by-PumaSoft-2b86ff
[pumasoft-link]: https://github.com/felipesuarez-dev
