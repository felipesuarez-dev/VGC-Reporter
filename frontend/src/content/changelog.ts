export type ChangeKind = "added" | "changed" | "fixed" | "security";

export interface ChangelogSection {
  kind: ChangeKind;
  items: string[];
}

export interface ChangelogEntry {
  version: string;
  date: string;
  tag: string | null;
  current?: boolean;
  summary: string;
  sections: ChangelogSection[];
}

export const CHANGELOG: ChangelogEntry[] = [
  {
    version: "0.10.0",
    date: "2026-12-08",
    tag: "v0.10.0.20261208-beta",
    current: true,
    summary:
      "Español latinoamericano por defecto con los nombres oficiales LatAm, candados de stats, apodos, favoritos, Mi caja, quién aprende cada movimiento, Discord y un Laboratorio que no te manda a un lead perdido.",
    sections: [
      {
        kind: "added",
        items: [
          "Español (Latinoamérica) 🇨🇱 como idioma por defecto, con los nombres oficiales LatAm de movimientos, habilidades, objetos, naturalezas y tipos (Baya Citrón, Acuatacleada…) en toda la app y en el Coach. El español de España sigue disponible.",
          "Constructor: candados de stats por Pokémon y un candado general, para no mover los SP al deslizar la pantalla. En Ajustes eliges si abren bloqueados, recuerdan su estado o no hay candados.",
          "Constructor: apodo con la especie debajo y el tipo de cada movimiento como badge.",
          "Mis equipos: estrella de favorito que fija el equipo arriba (mobile y escritorio).",
          "Mi caja como pestaña de la Pokédex: tus Pokémon con todos los filtros de la Pokédex y un acceso a «Equipos que puedo armar».",
          "Detalle de un movimiento: los Pokémon que lo aprenden (solo los legales o todos, Megas incluidas).",
          "Movimientos, objetos y habilidades son enlaces en toda la app: desde la ficha de un Pokémon (sus movimientos, sets y más usados) abres el detalle de cada uno.",
          "Discord: el logo de VGC Reporter y la pantalla en uso en tu actividad, con botones «Ver en GitHub» y «Descargar la app» (escritorio, con interruptor en Ajustes).",
        ],
      },
      {
        kind: "changed",
        items: [
          "Naturalezas con ▲ lo que sube y ▼ lo que baja en el detalle del Pokémon, Top Equipos y las fichas de equipos.",
          "Laboratorio: los leads se eligen pensando en el turno 1 contra los leads probables del rival; cada elección dice a quién gana y de quién cuidarse, y la matriz marca «Te deja KO antes».",
          "Laboratorio en mobile: la matriz deja alinear cualquier rival junto a la columna fija y encaja columna por columna.",
          "Noticias oficiales en el idioma de la app cuando el sitio oficial lo tiene.",
        ],
      },
      {
        kind: "fixed",
        items: [
          "Mega Tatsugiri (y sus formas) sin imagen en la Pokédex, el meta, el Laboratorio y el constructor.",
          "La pestaña Movimientos salía vacía en las Megas: ahora muestra los de su forma base.",
          "Mi caja perdía Pokémon si se marcaba antes de cargar los ajustes o desde dos vistas a la vez.",
          "Tatsugiri-Mega en «Megas elegibles» (Novedades) no tenía imagen ni abría su ficha.",
          "Íconos de las tarjetas de Mis equipos alineados.",
          "Coach: al reabrir una conversación volvía sin el equipo que había armado. Ahora cada conversación recuerda su equipo (también las antiguas, desde su historial) y lo carga al abrirla sin pisar un equipo en construcción sin guardar.",
          "Laboratorio: recomendaba de lead a un Pokémon que el lead rival deja KO (Basculegion contra Rillaboom con Fitoimpulso).",
          "La vista previa de las noticias oficiales salía bloqueada dentro de la app.",
        ],
      },
    ],
  },
  {
    version: "0.9.7",
    date: "2026-12-07",
    tag: "v0.9.7.20261207-beta",
    summary:
      "La sincronización vuelve a funcionar por QR y por código, encuentra el otro dispositivo aunque haya VPN o varios adaptadores, y explica cada error en tu idioma.",
    sections: [
      {
        kind: "fixed",
        items: [
          "Sincronización por QR: el teléfono rechazaba todo QR escaneado antes de conectarse (la app esperaba un formato de QR antiguo desde la 0.8.0).",
          "Sincronización por código: el dispositivo que envía respondía sin la llave de la sesión y el que recibe descartaba la respuesta, así que el código nunca conectaba desde la 0.8.0.",
          "Los errores de sincronización se mostraban en inglés aunque la app estuviera en otro idioma.",
        ],
      },
      {
        kind: "changed",
        items: [
          "Sincronización: el QR lleva todas las direcciones de tu red local y el receptor las prueba en orden; se descartan VPN (Tailscale) y adaptadores sin red, que antes podían quedar anunciados.",
          "Sincronización por código: la búsqueda llega al otro dispositivo aunque la Wi-Fi o Windows bloqueen el broadcast (prueba cada dirección de tu red).",
          "Cada error de sincronización dice qué pasó y qué hacer (misma Wi-Fi, QR vencido, firewall del PC, versiones distintas…), en los 5 idiomas.",
          "Registro técnico detallado de cada sincronización (direcciones anunciadas, quién respondió, por qué falló) para diagnosticar problemas.",
        ],
      },
    ],
  },
  {
    version: "0.9.6",
    date: "2026-12-07",
    tag: "v0.9.6.20261207-beta",
    summary:
      "El plan de partida del Coach llega en el idioma de la app, en Markdown con tablas; el Coach conoce las validaciones del constructor, analiza equipos del constructor y el chat tiene globos con punta.",
    sections: [
      {
        kind: "added",
        items: [
          "Constructor: botón «Analizar con el Coach». Lleva el equipo en construcción al Coach con una petición de análisis lista para revisar y enviar.",
          "Coach: los globos de la conversación tienen punta; la del Coach apunta a su avatar (arriba a la izquierda) y la tuya abajo a la derecha.",
        ],
      },
      {
        kind: "changed",
        items: [
          "Coach: el plan de partida se arma por secciones (resumen, rol de cada Pokémon, leads, matchups y recordatorios) y la app lo escribe en Markdown con títulos en tu idioma y la tabla del equipo con los nombres oficiales.",
          "Coach: conoce cada validación del constructor (las de la pestaña Legalidad) y cómo corregirla; ya no afirma reglas que la app no revisa.",
          "Constructor: dentro de la pestaña Plan de partida, el texto se llama «Estrategia» y la elección automática «Selección sugerida (4 + 2)», para no repetir el mismo título.",
        ],
      },
      {
        kind: "fixed",
        items: [
          "Coach: el plan de partida se guardaba en inglés y sin formato aunque la app estuviera en español. Ahora un plan en otro idioma se rechaza y el Coach lo rehace; los nombres en inglés de movimientos, habilidades y objetos se cambian por los oficiales.",
        ],
      },
    ],
  },
  {
    version: "0.9.5",
    date: "2026-12-06",
    tag: "v0.9.5.20261206-beta",
    summary:
      "El Coach justifica con datos, responde en el idioma de la app con los nombres oficiales y deja el equipo y su plan en el constructor; Plan de partida en Markdown y Cobertura con resaltado.",
    sections: [
      {
        kind: "added",
        items: [
          "Constructor: el Plan de partida tiene un plan escrito en Markdown con modo Vista y Editar. Reemplaza la pestaña Notas; las notas de tus equipos aparecen ahí.",
          "Coach: en Ejecutar escribe el plan de partida (leads, roles, matchups) y lo deja en el constructor junto con el equipo.",
          "Cobertura: toca un tipo o un Pokémon para resaltar su fila o columna y cruzarlos de un vistazo.",
        ],
      },
      {
        kind: "changed",
        items: [
          "Coach: responde en el idioma de la app y usa los nombres oficiales de movimientos, habilidades, objetos, naturalezas y tipos, tomados de las tablas de la app.",
          "Coach: justifica cada Pokémon, objeto y reparto de SP con datos (uso, Top 8, daño, velocidad, amenazas que cubre).",
          "Coach: las respuestas ocupan todo el ancho de la conversación, así las tablas y los planes se leen completos.",
          "Mis equipos: el resumen de las notas se muestra sin marcas de Markdown.",
        ],
      },
      {
        kind: "fixed",
        items: [
          "Coach: los nombres en español que traducía el modelo podían ser incorrectos (por ejemplo, Grassy Glide como «Golpe Hierba» en vez de «Fitoimpulso»).",
        ],
      },
    ],
  },
  {
    version: "0.9.4",
    date: "2026-12-06",
    tag: "v0.9.4.20261206-beta",
    summary:
      "El Coach construye en Ejecutar el equipo que propuso en Planificar y lo deja en Equipo en construcción con su nombre, sin bucles ni respuestas en blanco.",
    sections: [
      {
        kind: "changed",
        items: [
          "Coach: el equipo que construye aparece al instante en Equipo en construcción con el nombre que le puso la IA, como equipo nuevo. Ya no reutiliza el nombre ni el id del equipo que tenías cargado, así que guardarlo no pisa otro equipo.",
          "Coach: al guardar, el equipo queda enlazado y los cambios siguientes actualizan ese mismo equipo en vez de crear copias.",
          "Validación de equipos: revisa los SP de Champions (máximo 32 por stat y 66 en total).",
        ],
      },
      {
        kind: "fixed",
        items: [
          "Coach: validaba contra la regulación del borrador o la fijada en el Dashboard (por ejemplo M-C) en vez de la vigente; marcaba ilegales a Pokémon del plan (Heatran, Regieleki) y los cambiaba por otros.",
          "Coach: los SP no contaban como repartidos, así que cada intento terminaba en «EVs sin asignar» y el Coach repetía la misma llamada hasta agotar sus herramientas.",
          "Coach: «validar equipo» rechazaba casi cualquier formato que mandara el modelo; ahora acepta las formas habituales y el esquema le indica cada campo.",
          "Coach: al agotar las herramientas podía terminar con una respuesta vacía; ahora siempre responde qué quedó hecho y qué falta.",
          "Coach: en Planificar valida el equipo antes de proponerlo (por ejemplo, no repite Banda Focus) y en Ejecutar construye el plan tal cual, cambiando solo lo imprescindible.",
        ],
      },
    ],
  },
  {
    version: "0.9.2",
    date: "2026-12-06",
    tag: "v0.9.2.20261206-beta",
    summary:
      "El Coach responde aunque agote sus herramientas y explica los errores del proveedor; modelo y esfuerzo marcados con la estrella; Docs al día con todo lo de 0.9.",
    sections: [
      {
        kind: "changed",
        items: [
          "Coach: el modelo y el esfuerzo elegidos van arriba en su combo, con la estrella y una línea, igual que el idioma y el tema.",
          "Coach: los modelos de NVIDIA NIM llevan el badge Gratis (plan de desarrollador).",
          "Docs: guías y documentación técnica actualizadas con todo lo de 0.9 (Ajustes, Coach, Regulaciones, Aprender, Sincronización, Mis equipos, Meta y arquitectura).",
        ],
      },
      {
        kind: "fixed",
        items: [
          "«El Coach superó el máximo de rondas de herramientas»: ahora tiene más margen y, si lo agota, responde con lo que obtuvo.",
          "Errores del proveedor explicados: sin saldo o cuota, conversación que no cabe en el contexto, modelo no disponible, límite de uso y caídas. Si la respuesta se corta por tokens, lo avisa.",
          "La portada de Docs mostraba la versión 0.8.0.",
        ],
      },
    ],
  },
  {
    version: "0.9.1",
    date: "2026-12-06",
    tag: "v0.9.1.20261206-beta",
    summary:
      "Meta vuelve a cargar rápido (también en Android), el Coach recuerda el último modelo y el changelog de 0.9.0 aparece en Docs.",
    sections: [
      {
        kind: "fixed",
        items: [
          "Meta se quedaba cargando: en M-D Labmaus aportó de golpe más de mil equipos y la app descargaba un pokepaste por equipo, en serie (minutos en escritorio; en Android nunca terminaba). Ahora usa los pastes ya guardados, descarga unos pocos nuevos por carga y toma las especies del catálogo de Labmaus.",
          "Meta consulta sus fuentes en paralelo y ya no pregunta a Smogon por el mes en curso, que aún no se publica.",
          "Coach: al abrirlo se restauraba el primer modelo del catálogo en vez del último usado.",
          "Docs: el changelog no incluía la versión 0.9.0.",
        ],
      },
    ],
  },
  {
    version: "0.9.0",
    date: "2026-12-06",
    tag: "v0.9.0.20261206-beta",
    summary:
      "Laboratorio contra el meta, Coach IA con herramientas reales, Mi caja, «¿Cuánto para aguantarlo?», tendencias semanales y arreglos de mobile y Docs.",
    sections: [
      {
        kind: "added",
        items: [
          "Laboratorio: rival «Amenazas» con los seis Pokémon más usados y estimación de los 4 que trae el rival.",
          "KO seguro o posible en cada celda y orden de turno con prioridad del movimiento.",
          "Coach IA: daño y matchup reales, counters, amenazas y tendencias; editar mensajes; herramientas visibles al pensar y en el razonamiento.",
          "Mi caja: marca los Pokémon que tienes y filtra Top Equipos a los que puedes armar.",
          "Calculadora: «¿Cuánto para aguantarlo?» con los SP mínimos de PS y defensa.",
          "Meta: tendencias semanales con todas las fuentes.",
          "Pokédex: orden «Reg. actual».",
          "Aprender: herramientas recomendadas por r/VGC.",
        ],
      },
      {
        kind: "changed",
        items: [
          "«Solo los que entran» filtra Pokémon y Megas.",
          "Torneos: pestañas Oficiales / Comunidad también en recientes; los online no muestran mapa.",
          "Cada torneo oficial usa la regulación con la que se jugó (Las Vegas 2027 = M-C).",
          "Coach: modelos gratis con badge y primero; NVIDIA NIM desde la variable NVIDIA; Planificar indica cambiar a Ejecutar.",
          "Ajustes → Proveedores: conectados primero con badge.",
          "README ES/EN con novedades, stack real y créditos.",
        ],
      },
      {
        kind: "fixed",
        items: [
          "Diagramas en temas oscuros dentro de la app instalada.",
          "Mobile: velo al abrir Docs, choque con la barra de estado y controles flotantes que no volvían a ser semitransparentes.",
          "Eviolite y Meganium contaban como Mega.",
          "Intimidación ignoraba Cuerpo Puro, Competitivo, Tenacidad y similares.",
          "Labmaus no aportaba equipos a M-D por no etiquetar el set.",
          "Coach que dejaba de responder tras salir a mitad de una respuesta.",
          "Equipos del Coach sin sprite (\"Mega Heatran\").",
        ],
      },
    ],
  },
  {
    version: "0.8.0",
    date: "2026-12-03",
    tag: "v0.8.0.20261203-beta",
    summary:
      "Regulación M-D completa, fuentes verificables, página Meta, calculadora de velocidad, Laboratorio, constructor ampliado, Coach IA multi-proveedor, avisos de regulación nueva y Docs in-app.",
    sections: [
      {
        kind: "added",
        items: [
          "infovgc como fuente primaria: uso, win rate, WR ajustado, Top 8 y cores 2/3/4 con muestra y fecha.",
          "MetaVGC y Pokéos lado a lado: cores 3–6, equipos M-D y ranked con gating por temporada, sin promediar poblaciones.",
          "Página Meta con Uso, Cores, Comparar fuentes y Procesamiento; cabeceras ordenables y procedencia por panel.",
          "Calculadora con pestaña de Velocidad: SP, naturalezas, Viento Afín, Pañuelo, parálisis, Bolsa Inerte y Espacio Raro.",
          "Laboratorio: borrador o equipo guardado contra rival top, oficial, pegado o manual; matriz 6×6, plan de 4 + 2 leads, orden de turno y handoff al Coach con todo el contexto.",
          "Constructor con stats finales, vista previa de Mega, auditoría, cobertura, velocidad, legalidad, plan y notas.",
          "Coach IA con catálogo de proveedores OpenAI-compatible (OpenCode Go, OpenAI, NVIDIA NIM, Cerebras, SambaNova, Nebius, Qwen, MiniMax y más), streaming, razonamiento, historial, herramientas y uso en barras. Cada API key vive solo en Ajustes → Proveedores.",
          "Docs in-app con los Markdown reales de docs/, búsqueda, TOC, diagramas Mermaid y changelog completo desde 0.0.1.",
          "Guías 14 × 5 idiomas con 9 secciones, fuentes y fecha de revisión.",
          "Regulación M-D con los objetos oficiales del set (todas las Mega Piedras) y las Megas elegibles: las de M-C que siguen siendo legales más Latias, Latios, Heatran y Tatsugiri.",
          "Filtro **Solo nuevos en esta regulación** en Pokémon elegibles, activado por defecto cuando el set trae especies nuevas.",
          "Pokédex: opción **Primero los de la regulación actual** (desactivada por defecto) que sube los elegibles sin ocultar el resto.",
          "Aviso del sistema cuando aparece una regulación nueva, en escritorio y Android, configurable en Ajustes → Regulaciones con botón de prueba; en Android el permiso se pide al activarlo.",
          "Ajustes → General: **Filtrar por mi país automáticamente**, desactivado por defecto.",
        ],
      },
      {
        kind: "changed",
        items: [
          "Novedades queda como Panel Principal con tres vistas: Novedades, Torneos y Regulación; Métricas se movió a la página Meta.",
          "La tarjeta de próximo reglamento usa un contador de días/horas/minutos/segundos y el degradé de las hero cards.",
          "El `+` de pestañas queda inmediatamente a la derecha de la última pestaña.",
          "Docs sale del menú principal y pasa a un acceso secundario junto a la versión.",
          "El sidenav usa tamaños fijos y no hace scroll con la fuente al máximo.",
          "Los filtros de país de Top equipos, torneos próximos y recientes y clasificaciones muestran todos los países por defecto.",
          "Calculadora → Velocidad: la naturaleza se elige con el combo con buscador, igual que el rival.",
          "Coach: además de `OPENROUTER_API_KEY` se leen alias comunes como `OPEN_ROUTER`, `NVIDIA_NIM_API_KEY` o `GOOGLE_API_KEY`.",
        ],
      },
      {
        kind: "fixed",
        items: [
          "Constructor: Cobertura, Auditoría y Plan de partida muestran tipos, roles, objetos, habilidades y movimientos en el idioma de la app; la inmunidad se muestra como 0× y nunca como Infinity.",
          "Constructor: la naturaleza elegida indica el stat que sube (+10 %), el que baja (−10 %) o si es neutra, y la rejilla final lo marca con ▲/▼.",
          "Constructor: un equipo nuevo abre en Champions, el combo de regulación usa el catálogo en vivo con su temporada y un borrador vacío sigue la regulación activa.",
          "Laboratorio reordenado en **1 Mi equipo / 2 Rival / 3 Campo**: ambos lados aceptan Borrador, Guardado, Top del meta, Oficial, Pegar o Manual, con VS e intercambio de lados.",
          "Coach: respuestas en Markdown (listas, tablas, código y tablas), chips de herramientas, razonamiento colapsable, copiar respuesta y métricas de tokens, costo y tokens por segundo.",
          "Coach: modelo y esfuerzo se guardan por proveedor; el modo **Planificar/Ejecutar** se recuerda y Ejecutar aplica cambios al equipo en construcción con `update_team`.",
          "El titlebar permite arrastrar la ventana desde cualquier espacio vacío de la barra de pestañas y de los controles, no solo desde el logo.",
          "Docs: el acceso del sidenav se llama **Docs** y el pie con Fuentes ya no queda tapado por la barra de tareas; el contenido y el índice tienen scroll propio.",
          "Ancho del contenido configurable en Ajustes → General: Con márgenes o Todo el ancho, con vista previa. Docs mantiene su diseño.",
          "Coach: se cancela la generación anterior antes de enviar otra, al salir de la página y al detener; los mensajes ya no envían `name: null` a OpenCode Go (causaba 400) y el historial no mezcla dos streams.",
          "Pokédex: el filtro de tipo usa el mismo combo con búsqueda que habilidad y movimiento; el combo de movimientos abre al instante con spinner mientras carga.",
          "Regulaciones: M-D ya no lista frases del comunicado como si fueran Megas nuevas; solo aparecen los nombres reales y las especies nuevas se leen del aviso oficial de cada set.",
          "Roster de la regulación anunciada, herencia provisional M-D y slug de Smogon 2027.",
          "Anti-bot: single-flight por URL, throttle por host y Retry-After.",
          "Raichu-Mega-Y y las Megas inventadas usan el sprite de PokéBase, no el CDN de Showdown.",
          "La imagen de respaldo de En vivo y los spinners de carga.",
          "Docs: los diagramas Mermaid ya no se remontan al hacer scroll, el spinner es compacto y el fallback no muestra código.",
          "Coach: el equipo en construcción muestra movimientos, habilidad, naturaleza y las seis stats finales de Champions en una rejilla responsive.",
          "Uso del proveedor: el porcentaje aparece una sola vez y debajo queda solo la fecha de reinicio.",
          "Eliminar clave pide confirmación, verifica el borrado y desactiva el fallback de variable de entorno para ese proveedor.",
          "El changelog usa divisores finos entre Añadido, Cambiado, Corregido y Seguridad.",
          "M-D mostraba solo a Meganium como Mega: el roster oficial no trae formas Mega y el filtro aceptaba cualquier nombre con “mega”. Ahora se reconstruyen y Meganium ya no cuenta.",
          "M-D: los nombres oficiales (“Raichu (Alolan Form)”, “Rotom (Heat Rotom)”) se traducen al nombre de la app, así que vuelven los sprites y las formas regionales no aparecen como especies nuevas.",
          "Constructor: un equipo M-D con Mega (por ejemplo Mega Charizard Y o Mega Heatran) ya no se marca como ilegal.",
          "Mega Tatsugiri usa el arte de PokéBase porque Showdown no tiene su sprite.",
          "Coach: Anthropic ya no responde “no devolvió modelos”; la lista de modelos envía sus cabeceras y acepta sus entradas.",
          "Coach: NVIDIA NIM ya no elige por defecto un modelo de código o de guardrails que no puede chatear.",
          "Coach: una key rechazada muestra “rechazó la API key” en vez de un código HTTP en inglés, y los errores del stream nombran al proveedor real.",
          "Smogon ya no consulta meses anteriores al inicio de la regulación (más de cien peticiones 404 por carga en M-D).",
        ],
      },
    ],
  },
  {
    version: "0.7.0",
    date: "2026-11-23",
    tag: "v0.7.0.20261123-beta",
    summary:
      "Torneos, Top Cut, PokéData, Pokédex, rail de widgets, dock móvil, pestañas de escritorio y reproducción por pestaña.",
    sections: [
      {
        kind: "added",
        items: [
          "Torneos recientes oficiales y de comunidad con filtros de país, búsqueda y paginación 10 + 10.",
          "Top Cut con conectores SVG, rondas, ganadores y equipo por jugador.",
          "PokéData como respaldo de standings y bracket; PokéBase para equipos Top 8.",
          "Pokédex con entradas, sets, sprites y fichas de entidad.",
          "Rail único de widgets con tablas, calendario, 3 puntos y flecha.",
          "Dock de navegación móvil híbrido, fijo abajo, libre o en la barra superior.",
          "Pestañas de escritorio en el titlebar y pestañas de mobile con `+` junto a la lupa.",
          "Reproducción independiente por pestaña; la pestaña inactiva se pausa.",
          "Mini-reproductor configurable al salir de Novedades.",
        ],
      },
      {
        kind: "changed",
        items: [
          "Novedades queda con Resumen, En vivo, Noticias y Torneos.",
          "Widgets agrupados por defecto; el dock y el rail no tapan modales.",
          "Últimas transmisiones muestran edad y duración.",
          "Calendario del día paginado 6 + 6 por grupo.",
        ],
      },
      {
        kind: "fixed",
        items: [
          "Live: se rechazan programados y estrenos aunque YouTube marque isLive.",
          "Scrollbars auto-ocultas y sin salto de layout.",
          "Contraste del selector de Orden y del slider de fuente en los 9 temas.",
        ],
      },
    ],
  },
  {
    version: "0.6.3",
    date: "2026-11-22",
    tag: "v0.6.3.20261122-beta",
    summary: "Orden de Novedades y últimas transmisiones colapsables.",
    sections: [
      {
        kind: "changed",
        items: [
          "Novedades ordena primero el resumen, después el directo y al final las noticias.",
          "Las últimas transmisiones se pueden colapsar.",
        ],
      },
      {
        kind: "fixed",
        items: ["Ajustes de altura y alineación de las tarjetas de transmisión."],
      },
    ],
  },
  {
    version: "0.6.2",
    date: "2026-11-22",
    tag: "v0.6.2.20261122-beta",
    summary: "Sync/QR, updater Android, torneos oficiales y Aprender 2.0.",
    sections: [
      {
        kind: "added",
        items: [
          "Sync LAN con QR y código corto entre dispositivos.",
          "Actualizador Android dentro de la app.",
          "Campeonatos oficiales con badges, premios y calendario multi-día.",
          "Aprender 2.0 con guías, glosario y práctica diaria.",
        ],
      },
      {
        kind: "fixed",
        items: ["Emparejamiento de torneos oficiales entre PokéBase y el calendario."],
      },
    ],
  },
  {
    version: "0.6.1",
    date: "2026-11-22",
    tag: "v0.6.1.20261122-beta",
    summary: "Campeonatos oficiales con badges, premios y calendario multi-día.",
    sections: [
      {
        kind: "added",
        items: [
          "Badges de torneo oficial y premios en el detalle.",
          "Calendario con eventos de varios días.",
        ],
      },
    ],
  },
  {
    version: "0.6.0",
    date: "2026-11-22",
    tag: "v0.6.0.20261122-beta",
    summary: "Aprender, Type Lab, PokéBase, Champions y sync LAN.",
    sections: [
      {
        kind: "added",
        items: [
          "Sección Aprender con guías, glosario, trivia y práctica.",
          "Type Lab para explorar efectividades.",
          "PokéBase como fuente de equipos y torneos.",
          "Sync LAN inicial entre dispositivos.",
        ],
      },
      {
        kind: "fixed",
        items: ["Mostrar todas las Megas elegibles de la regulación."],
      },
    ],
  },
  {
    version: "0.5.0",
    date: "2026-11-21",
    tag: "v0.5.0.20261121-beta",
    summary: "Primer release con MSI y APK, llaves nuevas y harness local.",
    sections: [
      {
        kind: "added",
        items: [
          "Instalador Windows MSI y APK Android firmado.",
          "Harness local de builds sin GitHub Actions.",
          "Nuevas llaves de updater y assets de release.",
        ],
      },
      {
        kind: "changed",
        items: ["El release se publica con hashes y latest.json."],
      },
    ],
  },
  {
    version: "0.4.2",
    date: "2026-09-21",
    tag: "v0.4.2.20260921-beta",
    summary: "Arreglo del crash de arranque por la migración 007.",
    sections: [
      {
        kind: "fixed",
        items: [
          "La migración 007 ya no rompe el arranque en instalaciones existentes.",
          "Endurecimiento del boot y del render inicial.",
        ],
      },
    ],
  },
  {
    version: "0.4.1",
    date: "2026-09-21",
    tag: "v0.4.1.20260921-beta",
    summary: "Tests de componentes, arreglo Android y sync.",
    sections: [
      {
        kind: "added",
        items: ["Tests de componentes del frontend."],
      },
      {
        kind: "fixed",
        items: ["Arranque en Android y sincronización entre dispositivos."],
      },
    ],
  },
  {
    version: "0.4.0",
    date: "2026-09-20",
    tag: "v0.4.0.20260920-beta",
    summary: "Regulación M-C, meta multi-fuente y vista por tiers.",
    sections: [
      {
        kind: "added",
        items: [
          "Regulación M-C con roster y ventana de fechas.",
          "Merge multi-fuente de Labmaus, Limitless, Champteams y Smogon.",
          "Vista de tiers y win rate por especie.",
        ],
      },
      {
        kind: "changed",
        items: ["El equipo y la Pokédex pasan a modo Champions con SP."],
      },
    ],
  },
  {
    version: "0.3.1",
    date: "2026-06-20",
    tag: "v0.3.1.20260620-beta",
    summary: "Arreglo del auto-updater de Windows.",
    sections: [
      {
        kind: "fixed",
        items: ["latest.json se genera completo para que el updater de Windows funcione."],
      },
    ],
  },
  {
    version: "0.3.0",
    date: "2026-06-20",
    tag: "v0.3.0.20260620-beta",
    summary: "M-B por defecto, TLS de Labmaus y ventanas por regulación.",
    sections: [
      {
        kind: "added",
        items: [
          "Regulación M-B como formato por defecto.",
          "Ventanas de fechas por regulación.",
          "Instalador con marca de PumaSoft.",
        ],
      },
      {
        kind: "fixed",
        items: [
          "Labmaus vuelve a responder con el intermedio Sectigo y los headers correctos.",
          "Nombres localizados de Mega Stones.",
        ],
      },
    ],
  },
  {
    version: "0.2.3",
    date: "2026-05-17",
    tag: "v0.2.3.20260517-beta",
    summary: "Hotfix de assets de Windows en CI.",
    sections: [
      {
        kind: "fixed",
        items: ["La matriz de CI sube todos los assets de Windows y evita releases incompletos."],
      },
    ],
  },
  {
    version: "0.2.2",
    date: "2026-05-17",
    tag: "v0.2.2.20260517-beta",
    summary: "Regla 4 de CI para la carrera de tauri-action.",
    sections: [
      {
        kind: "changed",
        items: ["Documentación de la regla que evita la carrera de la matriz de tauri-action."],
      },
    ],
  },
  {
    version: "0.2.1",
    date: "2026-05-17",
    tag: "v0.2.1.20260517-beta",
    summary: "Migraciones idempotentes.",
    sections: [
      {
        kind: "fixed",
        items: ["Las migraciones ALTER TABLE se ejecutan solo si la columna falta."],
      },
    ],
  },
  {
    version: "0.2.0",
    date: "2026-05-17",
    tag: "v0.2.0.20260517-beta",
    summary: "CI modernizada.",
    sections: [
      {
        kind: "changed",
        items: ["Actions a Node 24 y runner windows-2025."],
      },
    ],
  },
  {
    version: "0.1.12",
    date: "2026-04-25",
    tag: "v0.1.12.20260425-beta",
    summary: "UpdaterModal, alias de Floette y updater Android.",
    sections: [
      {
        kind: "fixed",
        items: [
          "Orden de hooks del UpdaterModal.",
          "Alias agresivo de Floette en sprites.",
          "Actualizador Android movido a Rust.",
        ],
      },
    ],
  },
  {
    version: "0.1.11",
    date: "2026-04-25",
    tag: "v0.1.11.20260425-beta",
    summary: "Sprites de Floette, drag del sidebar y pull-to-refresh.",
    sections: [
      {
        kind: "fixed",
        items: [
          "Variantes de sprite de Floette.",
          "Arrastrar el sidebar desde colapsado.",
          "Layout del pull-to-refresh.",
        ],
      },
    ],
  },
  {
    version: "0.1.10",
    date: "2026-04-25",
    tag: "v0.1.10.20260425-beta",
    summary: "Arreglo del updater Android.",
    sections: [
      {
        kind: "fixed",
        items: ["Instalación de la actualización en Android."],
      },
    ],
  },
  {
    version: "0.1.9",
    date: "2026-04-25",
    tag: "v0.1.9.20260425-beta",
    summary: "Sprite de Floette, pull-to-refresh y notas de release.",
    sections: [
      {
        kind: "fixed",
        items: ["Sprite de Floette, gesto de pull-to-refresh y formato de las notas."],
      },
    ],
  },
  {
    version: "0.1.8",
    date: "2026-04-25",
    tag: "v0.1.8.20260425-beta",
    summary: "Nombre del APK en la documentación.",
    sections: [
      {
        kind: "fixed",
        items: ["El nombre del APK en la tabla de descargas del README."],
      },
    ],
  },
  {
    version: "0.1.7",
    date: "2026-04-25",
    tag: "v0.1.7.20260425-beta",
    summary: "Tooltips, botón atrás de Android y docs.",
    sections: [
      {
        kind: "fixed",
        items: [
          "Tooltips limitados al viewport.",
          "Botón atrás de Android en modales.",
          "Actualización de la documentación.",
        ],
      },
    ],
  },
  {
    version: "0.1.4",
    date: "2026-04-24",
    tag: "v0.1.4.20260424-beta",
    summary: "Iteración de estabilidad inicial.",
    sections: [
      {
        kind: "fixed",
        items: ["Ajustes de arranque y empaquetado de la app."],
      },
    ],
  },
  {
    version: "0.1.3",
    date: "2026-04-24",
    tag: "v0.1.3.20260424-beta",
    summary: "Iteración de estabilidad inicial.",
    sections: [
      {
        kind: "fixed",
        items: ["Correcciones de arranque y assets."],
      },
    ],
  },
  {
    version: "0.1.2",
    date: "2026-04-23",
    tag: "v0.1.2.20260423-beta",
    summary: "Primeros builds instalables.",
    sections: [
      {
        kind: "added",
        items: ["Build de escritorio y Android."],
      },
    ],
  },
  {
    version: "0.1.1",
    date: "2026-04-23",
    tag: "v0.1.1.20260423-beta",
    summary: "Llave pública del updater.",
    sections: [
      {
        kind: "fixed",
        items: ["Se conecta la llave pública del actualizador."],
      },
    ],
  },
  {
    version: "0.1.0",
    date: "2026-04-20",
    tag: "v0.1.0.20260420-beta",
    summary: "Primer tag de la app.",
    sections: [
      {
        kind: "fixed",
        items: ["El bundle de MSI exige versión numérica sin sufijo beta."],
      },
    ],
  },
  {
    version: "0.0.1",
    date: "2026-04-12",
    tag: null,
    summary: "Baseline de PumaSoft: estructura Tauri + React y primeros servicios.",
    sections: [
      {
        kind: "added",
        items: ["Arranque del proyecto VGC Reporter."],
      },
    ],
  },
];
