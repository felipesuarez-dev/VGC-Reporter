# Guía del usuario

Bienvenido a **VGC-Reporter**, una aplicación nativa (desktop y Android) para seguir estadísticas de torneos Pokémon VGC Champions (regulación activa) y armar tus propios equipos competitivos.

## Qué puedes hacer

- **Novedades**: la entrada del **Panel Principal** y la pantalla de inicio. Tiene tres vistas: **Novedades** (inicial), **Torneos** y **Regulación**. Cada una responde una pregunta distinta sobre la misma temporada.
- **Meta**: uso, win rate, cores, comparación de fuentes y procesamiento. Es la página de estadísticas, separada de Novedades.
- **Pokédex**: buscar y filtrar cualquier Pokémon (incluido el orden **Reg. actual**), con stats, movimientos por tier de uso, sets competitivos, datos de Pikalytics y el botón **Añadir a mi caja**.
- **Constructor de equipos**: armar equipos con stats finales, vista previa de Mega, auditoría, plan de partida (Markdown), cobertura, velocidad y legalidad. Importar y copiar Showdown están en la cabecera.
- **Mis equipos**: guardar equipos localmente, editarlos, duplicarlos, exportarlos y eliminarlos con confirmación.
- **Top Equipos**: ver equipos campeones reales de torneos Champions recientes, filtrables por Pokémon, torneo, país o **Mi caja** (solo los que puedes armar).
- **Calculadora**: daño con `@smogon/calc` (con **¿Cuánto para aguantarlo?**) y velocidad con la fórmula de SP de Champions.
- **Laboratorio**: enfrentar tu equipo contra un rival top, oficial, pegado, manual o las **amenazas del meta**; matriz 6×6 con KO seguro/posible, orden de turno con prioridad, plan de 4 + 2 leads y lo que probablemente trae el rival.
- **Coach IA**: asistente con cualquier proveedor OpenAI-compatible (con modelos Gratis), streaming, historial, edición de mensajes, herramientas reales y equipo en construcción. Planificar propone; Ejecutar construye.
- **Aprender**: guías con fuentes y herramientas recomendadas por la comunidad, glosario, trivia y práctica diaria.
- **Ajustes**: idioma, tema, fuente, país, widgets, reproducción, datos, sincronización, proveedores y avanzado.
- **Docs**: acceso discreto junto a la versión del sidenav; muestra esta guía y la documentación técnica real del repositorio.

## Guías por módulo

Mismo orden que el menú de la app:

1. [Novedades](./panel.md)
2. [Meta](./meta.md)
3. [Pokédex](./pokedex.md)
4. [Constructor de equipos](./constructor-equipos.md)
5. [Mis equipos](./mis-equipos.md)
6. [Mi caja](./caja.md) (pestaña de la Pokédex)
7. [Top Equipos](./top-equipos.md)
8. [Calculadora](./calculador-danio.md)
9. [Laboratorio](./laboratorio.md)
10. [Coach IA](./coach.md)
11. [Aprender](./aprender.md)
12. [Ajustes](./ajustes.md)

### Guías avanzadas

- [Regulaciones y temporadas](./regulaciones.md)
- [Sincronización desktop ↔ Android](./sincronizacion.md)

## Primer uso

1. Abre la aplicación. La primera vez tarda unos segundos porque descarga la Pokédex de Showdown y la cachea localmente.
2. Ve a **Novedades** para ver el estado de la regulación activa y el feed.
3. Si quieres armar un equipo, entra al **Constructor**. Si tienes uno en formato Showdown, usa **Importar** en la cabecera.
4. Si quieres analizar un matchup, abre el **Laboratorio**. Si quieres preguntar en lenguaje natural, abre el **Coach**.
5. Configura la API key del Coach en **Ajustes → Proveedores**.

## Pestañas y reproducción

**Desktop**: las pestañas están en el titlebar y el `+` queda inmediatamente a la derecha de la última. Cada pestaña conserva su scroll y su reproducción; la pestaña inactiva pausa el video.

**Android**: el dock de vistas está abajo, centrado. Se puede fijar, dejar libre o mover a la barra superior. El `+` sigue junto a la lupa.

El ajuste de reproducción decide qué pasa al cambiar de página dentro de la misma pestaña: detener el video o pasarlo al mini-reproductor.

## Idioma y tema

**Desktop**: en el titlebar tienes el selector de idioma (ES/EN/FR/IT/PT) y el selector de tema (System, Gengar, Clefable, Incineroar, Tyranitar, Milotic, Sneasler y los demás temas disponibles).

**Android**: en la barra superior tienes los mismos botones de idioma y tema, más el botón de hamburguesa para abrir el menú lateral.

## Navegación en Android

- El menú lateral se abre con el botón de hamburguesa de la barra superior y se cierra con la X o tocando fuera.
- El **botón Atrás** del sistema cierra el modal o cajón abierto en ese momento. Si no hay ninguno abierto, navega hacia la pantalla anterior.
- Los tooltips de movimientos, objetos y habilidades se ajustan para no salirse de los bordes.

## Privacidad

- Tus **equipos guardados** viven solo en tu dispositivo (SQLite local). No se suben a ningún servidor.
- La app consulta fuentes públicas (avisos oficiales de Pokémon HOME, infovgc, MetaVGC, Pokéos, Labmaus, Limitless, PokéData, YouTube de Play! Pokémon, Pikalytics, Showdown, Smogon, PokéAPI y Pokepaste) para obtener estadísticas. No se envía información personal.
- Cada API key de proveedor se guarda en el Keychain del sistema o en el almacenamiento privado de Android. Los mensajes se envían al proveedor activo solo cuando usas el Coach.

## Créditos e inspiración

Algunas funciones nacieron de ideas de proyectos de la comunidad. Se **reimplementaron desde cero** con los datos de la app y sin copiar código:

- [vgc-teambuilder-plugin](https://github.com/rborkow/vgc-teambuilder-plugin) (rborkow, MIT): counters, equipo contra amenazas y tendencias del Coach.
- [PokeChampions Core](https://github.com/DiegoARRFRA/pokechampions-core-showcase) (Diego de Arriba): KO seguro/posible, *¿Cuánto para aguantarlo?* y orden real del turno.
- [PokeDD](https://github.com/Seancheey/PokeDD) (Seancheey): probar un equipo contra las amenazas del meta.
- [OpenTeamSheets](https://github.com/AllenZheng-05/OpenTeamSheets) (AllenZheng-05, MIT): Mi caja.
- [Champions Forge](https://github.com/otterlyclueless/champions-forge) (otterlyclueless): roles y piedra Mega ligada a su especie.
- [pokemon-vgc-ai](https://github.com/Nolelle/pokemon-vgc-ai) (Nolelle): estimar los 4 que trae el rival.
- [Hilo de recursos de r/VGC](https://www.reddit.com/r/VGC/comments/1u6wlp8/): herramientas recomendadas en Aprender.
- [GameWith](https://gamewith.ai/pokemon-champions/es-mx): nombres oficiales en español latinoamericano.

## Novedades de la 0.10

- **0.10.0**: español latinoamericano 🇨🇱 por defecto con los nombres oficiales LatAm; candados de stats, apodo y badges de tipo en el constructor; favoritos en Mis equipos; Mi caja como pestaña de la Pokédex; quién aprende cada movimiento; naturalezas con ▲▼; Discord con botones a GitHub y la descarga; Laboratorio que elige leads por el turno 1; Mega Tatsugiri y noticias oficiales arregladas.

## Novedades de la 0.9

- **0.9.0**: Laboratorio contra el meta (Amenazas, preview del rival, KO seguro/posible, prioridad), Coach con herramientas reales y edición de mensajes, Mi caja, *¿Cuánto para aguantarlo?*, tendencias semanales, orden Reg. actual, filtro de novedades para Megas, torneos oficiales en su regulación real (Las Vegas 2027 = M-C) y arreglos de mobile y Docs.
- **0.9.1**: Meta vuelve a cargar rápido (también en Android) y el Coach recuerda el último modelo.
- **0.9.2**: el Coach responde aunque agote sus herramientas, explica los errores del proveedor (sin saldo, contexto, límite de uso) y marca el modelo y el esfuerzo elegidos con la estrella; los modelos de NVIDIA NIM llevan el badge Gratis.
- **0.9.4**: el Coach construye en Ejecutar el mismo equipo que propuso en Planificar, validado contra la regulación vigente, y lo deja en Equipo en construcción con su nombre; la validación revisa los SP y el Coach ya no se queda en bucle ni termina en blanco.
- **0.9.5**: el Coach justifica cada elección con datos, responde en el idioma de la app con los nombres oficiales de movimientos, habilidades y naturalezas, y en Ejecutar deja el equipo y su plan de partida en el constructor; respuestas a todo el ancho; Plan de partida en Markdown (reemplaza Notas) y resaltado de fila/columna en Cobertura.
- **0.9.6**: el plan de partida del Coach llega en el idioma de la app, en Markdown con la tabla del equipo, leads y matchups; el Coach conoce cada validación del constructor; botón «Analizar con el Coach» en el constructor; globos del chat con punta.
- **0.9.7**: la sincronización por QR y por código vuelve a funcionar (estaba rota desde la 0.8.0), encuentra el otro dispositivo aunque haya VPN o varios adaptadores y explica cada error en tu idioma.

El detalle completo está en **Docs → Changelog**.
