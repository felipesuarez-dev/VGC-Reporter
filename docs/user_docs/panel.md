# Novedades

**Novedades** es la entrada del **Panel Principal** y la pantalla de inicio. El Panel Principal tiene tres vistas en este orden: **Novedades** (vista inicial), **Torneos** y **Regulación**. Cada una responde una pregunta distinta sobre la misma temporada activa. La vista inicial se puede fijar con **Fijar como vista inicial**.

Las métricas del meta ya no viven aquí: se movieron a la página **Meta**, que tiene su propio acceso en el menú.

## Novedades

Es el feed de la temporada.

- **Resumen de la regulación**: nombre, fechas, roster y estado de la fuente.
- **Próximo reglamento**: tarjeta con degradé, riel de color y contador de días, horas, minutos y segundos.
- **Directo oficial**: el stream de Play! Pokémon cuando está realmente en vivo. Si no hay directo, muestra la última transmisión con su edad y duración.
- **Noticias oficiales**: vista previa dentro de la app, con enlace al original.
- **Últimas transmisiones**: se elige la transmisión pasada más reciente real; se descartan programados y estrenos.
- **Torneos recientes**: acceso directo a los resultados.
- **Paneles**: se arrastran, agrupan y colapsan. La disposición se guarda.

## Torneos

Reúne los eventos oficiales y de la comunidad.

- **Próximos torneos**: pestañas **Oficiales** y **Comunidad**. Los oficiales son eventos presenciales de Play! Pokémon; los de Comunidad son torneos online de Limitless, por eso su detalle no muestra mapa ni dirección. Cada pestaña pagina de 10 en 10.
- **Torneos recientes**: las mismas pestañas **Oficiales** y **Comunidad**, cada una con su búsqueda, país y paginación de 10 en 10.
- **Calendario**: vista mensual con eventos oficiales y de comunidad, paginada de 6 en 6 por grupo. Los grupos son colapsables.
- **Filtros de país y ciudad**: múltiples. El país local se preselecciona; si no hay datos, cae a “Todos”. El combo de ciudad solo muestra ciudades de los países elegidos y las agrupa por país.
- **Detalle**: abre el torneo con standings, Top Cut, rondas, equipos y enlaces a la fuente.

## Regulación

Es la hoja de referencia de la temporada.

- **Instantes oficiales** de inicio y fin en tu zona horaria.
- **Días de datos**: el rango UTC que usan las métricas.
- **Roster elegible** con sprites y búsqueda a todo el ancho.
- **Megas nuevas** de la regulación.
- **Objetos permitidos** en una cuadrícula amplia con buscador propio, sprite, nombre localizado, descripción, uso y los Pokémon que más lo usan.
- **Roster provisional**: si el roster oficial aún no está publicado, se hereda el set anterior y se añaden las especies anunciadas. Se marca como provisional y el equipo no es export-ready.

## Navegación y pestañas

- **Desktop**: las pestañas están en el titlebar. El `+` queda a la derecha de la última. Cada pestaña conserva scroll, filtros y reproducción.
- **Mobile**: el dock de vistas está abajo, centrado. Se puede fijar, dejar libre o mover a la barra superior.
- **Reproducción**: un iframe por stream activo. Cambiar de pestaña no mezcla ni detiene los reproductores de otra. Al salir de Novedades, el ajuste decide entre detener o pasar al mini-reproductor.

## Datos y fechas

La vista usa la regulación activa y su temporada. El rango de consulta solo decide qué se descarga; el rango analizado sale de las fechas reales que publica cada fuente y nunca incluye días futuros.

Si una fuente no publica un dato, la app no lo inventa. El estado y los warnings se consultan en **Meta → Procesamiento**.

## Atajos

- `Ctrl/Cmd + K`: búsqueda global.
- `Ctrl/Cmd + T`: abrir o cerrar Tablas.
- `Ctrl/Cmd + ,`: Ajustes.
- `Esc`: cerrar modal o paleta.

## Noticias oficiales (0.10.0)

Las noticias se piden en el idioma de la app cuando el sitio oficial lo publica (español, francés, italiano o alemán; si no, inglés). Al tocar una noticia se abre dentro de la app; antes la vista previa salía bloqueada.
