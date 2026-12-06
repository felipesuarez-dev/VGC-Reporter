# Meta

La página **Meta** reúne el estado competitivo de la regulación activa. Está separada de Novedades para que el feed no mezcle noticias con estadísticas. Tiene cuatro pestañas: **Uso**, **Cores**, **Comparar fuentes** y **Procesamiento**.

## Uso

Es la vista principal. Muestra el uso de cada especie, su win rate, los equipos que la usan y su presencia en Top 8.

- **Fuente primaria**: infovgc. Es la fuente de torneos que entra al merge principal.
- **Fuentes lado a lado**: MetaVGC y Pokéos se pueden elegir en el selector, pero se muestran como columnas separadas. No se promedian con infovgc porque describen poblaciones distintas.
- **Todas las fuentes**: mezcla las fuentes compatibles y etiqueta la procedencia. Una fuente que publica otra regulación se conserva como evidencia, no se suma.
- **Cabeceras ordenables**: puedes ordenar por especie, uso, equipos, win rate o Top 8. La flecha indica el sentido; vuelve a hacer click para invertirlo.
- **Vistas**: barras, cuadrícula, treemap y tier list. Cambiar de vista no cambia los datos, solo la forma de leerlos.
- **Detalle**: al hacer click en una especie se abre su ficha con stats, sets, movimientos, habilidades y equipos.

Cada panel muestra su fuente y su fecha. Si una fuente no publica un valor, la app no lo inventa.

### Tendencias semanales

En el panel de tendencias, **Tendencias semanales (todas las fuentes)** compara el uso semana a semana dentro de la regulación, con todas las fuentes fusionadas (no solo una ladder). Muestra quién sube y quién baja, con una mini línea por semana. Las semanas con menos de 8 equipos se muestran como hueco y no cuentan. Hacen falta al menos dos semanas con datos: al empezar una regulación la tarjeta lo indica en vez de inventar movimiento. La primera carga de cada semana nueva tarda unos segundos; después queda en caché.

## Cores

Los cores son combinaciones de dos a seis especies que aparecen juntas en equipos reales.

- Se agrupan por tamaño y por fuente.
- Se exige una muestra mínima de equipos antes de mostrar un core; si no se alcanza, no aparece.
- Cada core indica cuántos equipos lo usan, su win rate y su procedencia.
- Los cores de MetaVGC y Pokéos no se suman a los de infovgc: se consultan en su propia fuente.

## Comparar fuentes

Compara la misma regulación en dos o más fuentes sin mezclar poblaciones.

- **infovgc**: torneos, uso, win rate, Top 8 y cores.
- **MetaVGC**: cores de 3 a 6 y equipos de la regulación anunciada.
- **Pokéos**: ranked, con gating por temporada. Solo aparece si su temporada publicada coincide con la activa.
- **Limitless y Labmaus**: torneos y equipos que alimentan el merge.
- **Smogon**: ladder mensual, con peso menor.

La comparación sirve para detectar diferencias, no para promediar. Una especie puede tener 20 % en infovgc y 12 % en otra fuente: son poblaciones distintas y así se muestran.

## Procesamiento

Es la auditoría de la página.

- **Estado por fuente**: `ok`, `empty`, `error` o `stale`.
- **Muestra**: equipos analizados y tamaño de la muestra.
- **Fechas**: rango real de datos, no el rango de consulta.
- **Warnings**: avisos de fuente caída, bloqueo, formato distinto o datos insuficientes.
- **Actualizar ahora**: fuerza la red e invalida el snapshot. No se ejecuta en cada render; el TTL y el single-flight evitan golpear la fuente.

## Fechas y regulación

La página usa la regulación activa y su temporada. El rango de fechas se puede ampliar, pero el rango analizado siempre sale de las fechas reales que publica cada fuente y nunca incluye días futuros.

Si la temporada termina en el futuro, la app no anuncia datos que todavía no existen. El detalle de los tres rangos —regulación, temporada y datos— está en la tarjeta de fechas.

## Fuentes

- [infovgc](https://infovgc.com/meta)
- [MetaVGC](https://metavgc.com/cores)
- [Pokéos](https://www.pokeos.com/champions/battle-data)
- [Limitless](https://play.limitlesstcg.com/)
- [Labmaus](https://labmaus.net/)
- [Smogon](https://www.smogon.com/stats/)

## Primera carga

Las fuentes se consultan en paralelo. La primera carga de una regulación nueva puede tardar unos segundos; después queda en caché. Los equipos de Labmaus cuentan desde la primera carga por sus especies, y sus objetos y movimientos se completan en las cargas siguientes.
