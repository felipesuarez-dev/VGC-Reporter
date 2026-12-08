# Mis equipos

Listado de los equipos que has guardado.

## Qué verás

- Una card por equipo con su nombre, formato, los 6 sprites y la fecha de última edición.

## Qué puedes hacer

- **Editar** un equipo: te lleva al *Constructor de equipos* con el equipo cargado.
- **Duplicar** con el icono de copia: crea una copia con el nombre «Copia de …» sin tocar el original.
- **Borrar** un equipo: siempre abre un modal de confirmación con el nombre; no se elimina hasta confirmar.
- **Crear nuevo**: atajo al constructor vacío.

## Dónde se guardan los datos

Los equipos se guardan localmente en una base de datos SQLite dentro de los datos de la aplicación. **No se suben a ningún servidor**. Si reinstalas la aplicación o cambias de PC sin migrar el archivo, perderás los equipos guardados.

Para hacer una copia de seguridad: usa el botón de exportar en el Constructor para cada equipo y pega el texto Showdown en un lugar seguro (un archivo de texto, un repo privado, etc.).

## Equipos del Coach

El Coach (modo Ejecutar) construye en el **equipo en construcción**. Para conservarlo, usa **Guardar equipo** en el Coach o guárdalo desde el Constructor. Si no se puede guardar, el mensaje dice por qué (por ejemplo, un objeto repetido: la cláusula de objetos no lo permite); pídele al Coach que lo corrija.

## Plan de partida en las tarjetas

Cada tarjeta muestra un resumen del **plan de partida** del equipo (lo que antes eran las notas), sin los símbolos de Markdown. El plan completo, con formato, está en el constructor → **Plan de partida**.

## Favoritos (0.10.0)

Toca la **estrella** de una tarjeta para fijar el equipo arriba; vuelve a tocarla para quitarlo. Los favoritos van primero y, dentro de cada grupo, el más reciente arriba. Funciona igual en el teléfono y en el PC, y la marca viaja con la sincronización.
