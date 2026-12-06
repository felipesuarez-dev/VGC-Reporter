# VGC Reporter 0.9.0.20261206-beta

Versión centrada en exactitud y en la experiencia móvil, a pocos días del
inicio de la **Regulación M-D** y con el Regional de **Las Vegas** jugándose
todavía en M-C. Reúne la auditoría del Laboratorio, un Coach IA con
herramientas reales e ideas de la comunidad reimplementadas desde cero.

## Cambios

- **Laboratorio contra el meta.** Rival "Amenazas" con los seis Pokémon más
  usados y su set más común, y estimación de los 4 que trae el rival (matchup,
  uso y compañeros en el meta).
- **Cálculos más exactos.** KO seguro o posible según la tirada mínima, orden de
  turno con prioridad (Fake Out, Sucker Punch, Grassy Glide), Intimidación según
  la habilidad del objetivo y Mega reconocida por su piedra real.
- **Coach IA.** Daño y matchup calculan de verdad; nuevas herramientas de
  counters, amenazas y tendencias semanales; editar mensajes; todas las
  herramientas visibles mientras piensa y en el razonamiento de cada respuesta;
  modos guiados (Planificar indica cambiar a Ejecutar; Ejecutar construye sin
  errores de legalidad); badge Gratis en modelos sin costo y NVIDIA NIM desde la
  variable `NVIDIA`.
- **Mi caja.** Pokémon propios marcados en la Pokédex y filtro de Top Equipos a
  los que puedes armar, con Sincronización.
- **Calculadora.** "¿Cuánto para aguantarlo?" busca los SP mínimos de PS y
  defensa para resistir todas las tiradas.
- **Meta.** Tendencias semanales con todas las fuentes.
- **Pokédex y Regulación.** Orden "Reg. actual" y filtro "Solo los que entran"
  para Pokémon y Megas.
- **Torneos.** Pestañas Oficiales / Comunidad también en recientes; los torneos
  online no muestran mapa; cada torneo oficial usa la regulación con la que se
  jugó.
- **Ajustes.** Proveedores conectados primero y con badge.
- **Aprender.** Herramientas recomendadas por la comunidad de r/VGC.
- **Docs y README.** Guías al día, docs legibles en el teléfono, README ES/EN
  con novedades, stack real y créditos.

## Correcciones

- **Diagramas en temas oscuros** en la app instalada (la política de seguridad
  bloqueaba sus estilos).
- **Mobile:** velo al abrir Docs, choque con la barra de estado y controles
  flotantes que no volvían a ser semitransparentes.
- **Las Vegas** aparecía como torneo M-D; se jugó en M-C.
- **Labmaus** no aportaba equipos a M-D porque aún no etiqueta el set; ahora se
  reconocen los torneos cuyo nombre dice M-D.
- **Megas elegibles** sin filtrar por "Solo los que entran".
- **Eviolite y Meganium** contaban como Mega en los planes.
- **Coach** que dejaba de responder tras salir de la pantalla a mitad de una
  respuesta, y equipos con objeto repetido que no se podían guardar.
- **Sprites** de equipos escritos como "Mega Heatran".
