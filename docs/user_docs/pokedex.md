# Pokédex

La Pokédex es el catálogo completo de Pokémon, filtrable y ordenable.

## Qué verás

- Grid rediseñado de cards con sprite, nombre, tipos, uso, generación, base stat total y barra de uso.
- Filtros: búsqueda por nombre, tipo, ability, movimiento, generación, debilidades/fortalezas; chips de filtros activos y contador de resultados.
- El filtro de **tipo** usa el mismo combo con búsqueda que habilidad y movimiento. El combo de movimiento abre al instante y muestra un spinner mientras carga la lista.
- Selector de orden: **Reg. actual** (solo los Pokémon elegibles en la regulación en vigor, ordenados por uso), por uso en el meta, por generación o alfabético. Al cambiar el orden se muestra un spinner sobre la cuadrícula atenuada hasta que las cards terminan de reordenarse.
- Sin bloque de tablas rápidas: ahora viven en el widget flotante o ancladas en la barra de título.

## Qué puedes hacer

- **Reg. actual** filtra la Pokédex a la regulación en vigor aunque Novedades
  tenga fijado un set archivado.
- **Mi caja**: en la ficha de cada Pokémon, el botón **Añadir a mi caja** lo
  marca como tuyo. Top Equipos usa esa lista para mostrarte solo los equipos
  que puedes armar. Una Mega cuenta si tienes su forma base; las formas
  regionales son Pokémon distintos. La lista viaja con la Sincronización.
- Click en una card para abrir el **detalle** del Pokémon.
- En el detalle:
  - Stats base con barras visuales.
  - Tipos y debilidades/resistencias calculadas.
  - Moves agrupados por tier de uso (Common, Very Common, etc.) en el meta actual.
  - Sets competitivos curados (de Pikalytics Commons).
  - Datos de Pikalytics: items más comunes, abilities, EVs típicos, compañeros frecuentes, Tera más jugado.
  - Calculador rápido de matchups por tipo.
- Volver atrás conservando los filtros y la posición de scroll.

## De dónde vienen los datos

- **Stats, tipos, abilities, sprites**: de Pokémon Showdown.
- **Sets y datos detallados de meta** (items, EVs, compañeros): de Pikalytics, página Champions Tournaments.
- **Nombres y descripciones bilingües (ES/EN)**: de PokéAPI.
- **Tier de moves**: calculado a partir del meta actual de torneos Champions (M-C).

Todo se cachea localmente para que la próxima visita sea instantánea.

## Novedades de la 0.10

- **Pestaña Mi caja**: arriba, «Pokédex / Mi caja (N)» cambia entre todo el Pokédex y tus Pokémon, con los mismos filtros (ver [Mi caja](./caja.md)).
- **Naturalezas**: en el detalle, cada naturaleza más usada dice qué stat sube (▲) y cuál baja (▼).
- **Enlaces**: en la ficha de un Pokémon, cada movimiento, objeto y habilidad (pestaña Movimientos, sets y más usados) es un enlace: tócalo para abrir su detalle. Las Megas muestran los movimientos de su forma base.
- **Movimientos**: al abrir un movimiento verás **los Pokémon que lo aprenden** (Megas incluidas); el interruptor deja ver solo los legales de la regulación vigente o todos. Tocar uno abre su ficha.
- **Nombres**: en español latinoamericano se usan los nombres oficiales LatAm (por ejemplo «Acuatacleada» en vez de «Envite Acuático»).
