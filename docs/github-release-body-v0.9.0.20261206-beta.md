## Novedades

- **Laboratorio contra el meta:** nuevo rival **Amenazas**, los seis Pokémon más usados de la regulación con su set más común (todas las fuentes fusionadas).
- **Lo que probablemente trae el rival:** con sus seis, el Laboratorio estima sus 4 y sus 2 leads como en la vista previa del combate (matchup contra tu equipo, uso y compañeros en el meta). La tabla de orden de turno usa esos cuatro.
- **KO seguro / KO posible:** cada celda distingue si hasta la tirada mínima tumba o solo la máxima.
- **Orden de turno real:** cuenta primero la prioridad del movimiento (Fake Out, Sucker Punch, Grassy Glide en Campo de Hierba) y después la Velocidad.
- **Coach IA con herramientas reales:** daño y matchup ahora calculan de verdad; nuevas **counters** (qué le gana a un Pokémon), **amenazas** (tu equipo contra el meta) y **tendencias semanales**. Siguen funcionando aunque cambies de vista mientras responde.
- **Coach: editar y detener como un chat moderno.** Edita cualquier mensaje tuyo y reenvíalo; el razonamiento de cada respuesta muestra las herramientas que usó.
- **Coach: modos claros.** En Planificar te indica que cambies el interruptor a Ejecutar; en Ejecutar construye el equipo y no termina con errores de legalidad.
- **Ajustes → Proveedores:** los proveedores conectados aparecen primero, separados y con badge **Conectado**.
- **Modelos gratis en el Coach:** badge **Gratis** y orden primero para los modelos sin costo de OpenRouter (`:free`) y NVIDIA NIM. NVIDIA lee la variable `NVIDIA`.
- **Mi caja:** marca en la Pokédex los Pokémon que tienes y filtra Top Equipos a los que puedes armar. Viaja con la Sincronización.
- **¿Cuánto para aguantarlo?:** la Calculadora encuentra los SP mínimos de PS y defensa para resistir todas las tiradas de un golpe y los aplica al defensor.
- **Tendencias semanales (todas las fuentes)** en Meta: quién sube y quién baja semana a semana dentro de la regulación.
- **Pokédex → Reg. actual:** nueva opción de orden que muestra solo los Pokémon de la regulación en vigor.
- **Torneos:** pestañas **Oficiales / Comunidad** también en torneos recientes.
- **Constructor:** rol **Pivot** en la auditoría y aviso cuando un Pokémon lleva una Mega Piedra que no es la suya.
- **Aprender:** herramientas recomendadas por la comunidad de r/VGC (VGC Multi Calc, NCP Calc, PokeSynergy, SlateDex, Showdown) en las fuentes de las guías.

## Correcciones

- **Diagramas en temas oscuros.** En la app instalada la política de seguridad bloqueaba los estilos de los diagramas: las cajas salían negras con el texto cortado. Ahora se ven bien en todos los temas.
- **Docs en el teléfono.** Al abrir Docs desde el menú ya no queda un velo oscuro encima, la cabecera y el menú no chocan con la barra de estado, y los diagramas y tablas se pueden leer desplazándolos.
- **Controles flotantes en Android.** El dock de navegación y los 3 puntos vuelven a ser semitransparentes cuando dejas de usarlos.
- **El dock libre** ya no se puede arrastrar bajo la barra de estado.
- **Solo los que entran en M-D:** el filtro ahora también limpia las **Megas elegibles** (antes mostraba las 85; ahora solo Heatran, Latias, Latios y Tatsugiri).
- **Eviolite y Meganium ya no cuentan como Mega** en el plan del Laboratorio ni en el del Constructor: la Mega se reconoce por la piedra real de la especie.
- **Intimidación** respeta Cuerpo Puro, Foco Interno, Despiste, Ritmo Propio, Intrépido y Coraza Reflejo; Competitivo y Tenacidad suben el stat que corresponde.
- **Coach:** las herramientas de daño y matchup devolvían siempre "abre la Calculadora o el Laboratorio"; si cambiabas de vista mientras respondía, se quedaba esperando 90 s. Los modelos gratis de OpenCode (bloqueados fuera de su app) ahora explican qué alternativa usar.
- **Torneos online** de la comunidad ya no muestran mapa.
- **Coach que dejaba de responder** tras salir de la pantalla a mitad de una respuesta: el historial quedaba con dos mensajes tuyos seguidos y algunos modelos (NVIDIA NIM) lo rechazaban. Ahora se repara solo, y salir pide confirmación.
- **Equipo del Coach sin imagen:** "Mega Heatran" y otros nombres escritos a mano ahora se reconocen y muestran su sprite en el Constructor.
- **Torneos oficiales en la regulación correcta:** el Regional de **Las Vegas** se jugó en **M-C** aunque el ranked ya estaba en M-D; la app lo asignaba a M-D por la fecha. Ahora cada torneo oficial usa la regulación con la que se jugó (dato de Victory Road), así que su Top 8 aparece en M-C y no contamina M-D.
- **Meta de M-D con Labmaus:** Labmaus aún no etiqueta los torneos de M-D (llegan como "Custom format" o como M-C). La app ahora reconoce los torneos cuyo nombre dice M-D y suma sus equipos: el meta de M-D pasa de ~400 a ~1.500 equipos.

## Importante

- Los modelos gratis de **OpenCode Zen** solo funcionan dentro de la app de OpenCode; para usar el Coach gratis aquí, elige un modelo **Gratis** de OpenRouter o NVIDIA NIM.
- Las tendencias semanales necesitan al menos dos semanas con datos; al empezar la regulación la tarjeta lo indica.

## Descarga

- Windows 10/11 (en-US): `VGC.Reporter_0.9.0_x64_en-US.msi`
- Windows 10/11 (es-ES): `VGC.Reporter_0.9.0_x64_es-ES.msi`
- Android 7+ (arm64): `VGC.Reporter_v0.9.0.20261206-beta_android.apk`
- Updater: `latest.json`

### SHA-256

- MSI en-US: `5daa94c565914db23a56663c7752f16dd599674513e67b8d21bcb682bf428a0`
- MSI es-ES: `845effcfbea64520f90915104bdac08571e9d142dbfffa8e4fba7a589d9f3ff`
- APK arm64: `98ac059fb61dc1c5330c27be61d21cfa8c1d210900f275026fd1ca467592fccb`

> Beta sin firma Authenticode en Windows. SmartScreen → Más información → Ejecutar de todas formas.
