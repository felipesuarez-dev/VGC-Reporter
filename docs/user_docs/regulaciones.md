# Regulaciones y temporadas

VGC Reporter sigue la regulación de Pokémon Champions que TPC tiene publicada.
No tienes que actualizar la app cuando cambia el set.

## Dónde se ve

- **Panel**: el selector de formato muestra la regulación activa y su temporada,
  por ejemplo `Regulación M-C (M-8)`. Las regulaciones cerradas aparecen como
  archivadas; las que todavía no empiezan aparecen deshabilitadas con la fecha
  de inicio.
- **Ajustes → Regulaciones**: muestra la regulación activa, la última
  sincronización, cuántas especies son elegibles y cuántas Megas nuevas trae.
  También tiene el botón para actualizar el catálogo.
- La lista de **especies nuevas** y **Megas nuevas** sale del aviso oficial de
  cada set. No está fijada en el código: si TPC anuncia M-E, M-F o cualquier
  set futuro, la app lo descubre y muestra solo los nombres reales, no frases
  del comunicado. Mientras el roster completo no se publica, esas especies
  anunciadas mantienen el set usable; el roster oficial las reemplaza en
  cuanto aparece.
- **Constructor**: los selectores de especie, objeto y movimiento se filtran
  con la lista oficial de la regulación elegida.
- **Mis equipos**: cada equipo muestra la regulación en la que fue creado.

## Seguir la regulación activa

La opción **"Seguir automáticamente la regulación activa"** viene activada. Si
TPC publica un set nuevo, la app cambiará el formato por ti.

Si eliges otro formato manualmente, la app respeta esa elección y deja de
cambiarla. Vuelve a activar la casilla para regresar al seguimiento automático.

## Temporadas

La temporada activa se toma del aviso oficial (`M-8`, por ejemplo) y se
actualiza en el mismo instante UTC que publica TPC, normalmente a las 02:00
UTC. El cambio no depende de la zona horaria de tu equipo, pero la app muestra
ese instante convertido a **tu zona horaria**.

En Chile, `2026-11-04T02:00:00Z` se ve como el **3 de noviembre a las 23:00**.
Los torneos se agrupan por día calendario UTC, así que el primer día completo
de competencia es el **4 de noviembre** y el último es el **1 de diciembre**.
Por eso verás dos líneas:

- **Temporada M-8**: instantes oficiales en tu hora local.
- **Días de datos**: 4 nov → 1 dic, el rango que usan las métricas.

Las métricas parten del 4 de noviembre a propósito: el 3 de noviembre los
torneos todavía pertenecen a la temporada anterior.

## Objetos y Pokémon elegibles

En la vista **Regulación** cada Pokémon y cada objeto permitido muestra su
sprite, nombre localizado y **porcentaje de uso** de la temporada. Puedes
ordenar ambas listas por uso (de mayor a menor) o alfabéticamente.

- **Solo los que entran en {código}** viene activado cuando el set trae
  novedades y filtra a la vez la lista de Pokémon y la de **Megas**: muestra
  solo lo que no era elegible en la regulación anterior (en M-D, por ejemplo, Latias, Latios, Heatran, Dondozo, Tatsugiri
  y los Regis). Desactívalo para ver el roster completo. Las formas regionales
  o alternativas de una especie que ya estaba (Raichu de Alola, Rotom Lavado)
  no cuentan como nuevas.
- Los **objetos** salen de la página oficial "Eligible Held Items" del set, que
  incluye cada Mega Piedra. Si esa página no responde, la app conserva la lista
  del set anterior y lo deja anotado en el log.

### Megas elegibles

La página oficial de Pokémon elegibles solo lista especies base, sin formas
Mega. La app arma la lista de Megas así:

1. Las Megas del set anterior cuya especie base sigue siendo elegible.
2. Las Megas que el aviso oficial anuncia como nuevas (en M-D: Latias, Latios,
   Heatran y Tatsugiri).

Esas Megas también cuentan como especies legales, así que el Constructor valida
un equipo con, por ejemplo, Mega Charizard Y o Mega Heatran. Las Megas
inventadas para Pokémon Champions que Showdown no tiene usan el arte de
pokebase.

### Aviso de regulación nueva

Con **Ajustes → Datos y fuentes → Regulaciones → Avisarme cuando aparezca una
regulación nueva** (activado por defecto), la app manda una notificación del
sistema la primera vez que ve un set nuevo en el calendario oficial o en los
torneos. Funciona mientras la app está abierta: el catálogo se revisa cada hora
y justo en el instante de cada cambio. En Android el permiso se pide al
activar la opción; si lo rechazas, la opción se apaga y la app te indica que lo
actives en los ajustes del sistema. **Probar** manda una notificación de prueba.
La primera vez que abres la app solo registra los sets existentes, sin avisar.

En los objetos, al hacer click se abre su ficha con la imagen y el efecto. Si
PokéAPI no tiene la descripción o el sprite, la app prueba fuentes alternativas
(Showdown / PokémonDB) y, si ninguna responde, muestra un placeholder en vez de
romper la vista. Un elemento que no aparece en el top de uso medido muestra
`—`, no un 0% inventado.

## Opciones avanzadas

Dentro de Regulaciones hay un apartado **Opciones avanzadas** con overrides de
las fuentes de datos:

- etiqueta de Labmaus
- código de Limitless
- slug de Smogon

Son solo para emergencias, por ejemplo si una fuente cambia un identificador
antes de que salga una actualización. **Volver a la configuración automática**
borra los tres valores y refresca el catálogo.

## Si el aviso oficial se atrasa

La app primero intenta el calendario oficial. Si no hay ninguna regulación
activa y el aviso aún no está publicado, busca torneos recientes con decklists
reales de la nueva etiqueta. Si encuentra datos suficientes, activa el set como
**validado por fuentes** y lo marca con una advertencia. En cuanto TPC publica
el aviso oficial, la app lo reemplaza y quita la advertencia.

## Torneos y fuentes alrededor del cambio de set

- **Torneos oficiales**: cada uno cuenta en la regulación con la que se jugó, no por su fecha. El Regional de **Las Vegas 2027** (4–6 de diciembre de 2026) se jugó en **M-C** aunque el ranked ya estaba en M-D, así que su Top 8 aparece en M-C. El formato se toma de Victory Road; si un evento no lo declara, se usa la fecha.
- **Labmaus** tarda en publicar la etiqueta de un set nuevo. Mientras falta, la app toma los torneos cuyo nombre indica el set (por ejemplo «REG M-D») aunque Labmaus los marque como «Custom format» o como el set anterior. Cuando publica la etiqueta, se usa sola.
