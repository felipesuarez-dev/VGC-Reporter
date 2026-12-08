# Constructor de equipos

Pantalla para armar equipos VGC Champions con validación contra la regulación activa y análisis competitivo. El equipo se guarda localmente y queda disponible en **Mis equipos**.

## Cabecera

- **Nombre del equipo**.
- **Candado general** (sobre los seis Pokémon): bloquea o desbloquea los stats de todos.
- **Guardar**.
- **Analizar con el Coach**: abre el Coach con una petición de análisis del equipo en construcción (legalidad, roles, amenazas del meta, velocidad y daño). Revisa el mensaje y envíalo; el Coach no cambia el equipo hasta que se lo pidas.
- **Importar Showdown** y **Copiar Showdown**. El formato Showdown se importa y se exporta desde aquí; no hay una pestaña Paste separada.
- **Nuevo equipo** para empezar de cero. Un equipo nuevo abre siempre en **Champions**.
- **Regulación**: el combo se alimenta del catálogo en vivo y muestra el código y la temporada activa. Un equipo nuevo y vacío sigue automáticamente la regulación activa; al elegir una regulación a mano o cargar/importar un equipo, la selección se respeta.

## Pestañas

### Equipo

Seis slots. Por cada miembro:

- Especie, objeto, habilidad, naturaleza, Tera type y hasta cuatro movimientos.
- Nivel y modo de construcción.
- **Naturaleza**: debajo del selector se indica qué stat sube (+10 %), cuál baja (−10 %) o si es neutra. La rejilla de stats finales marca el stat subido en verde con ▲ y el bajado en rojo con ▼.
- Objetos, habilidades y movimientos se muestran en el idioma de la app, con el nombre canónico como respaldo. Los términos propios del meta (Lead, Wall, Sweeper, SP) se mantienen.
- **Stats finales a nivel 50** con los SP y la naturaleza elegidos.
- **Vista previa de la Mega** cuando lleva la piedra correcta. Un equipo puede llevar dos piedras, pero solo una megaevoluciona por combate.
- **Modo Showdown**: EVs e IVs, nivel libre.
- **Modo Champions**: 66 Stat Points, máximo 32 por stat, IVs 31 y nivel 50. Los stats se convierten al cambiar de modo.

### Auditoría

Detecta roles cubiertos y ausentes, debilidades compartidas y huecos ofensivos por STAB. Sirve para ver si el equipo tiene respuesta para lo que el meta usa más.

- **Pivot** (U-turn, Volt Switch, Flip Turn, Parting Shot…) aparece como rol, pero no se marca como carencia.
- Avisa cuando un Pokémon lleva una **Mega Piedra que no es la suya**: es legal, pero no megaevolucionará.

### Plan de partida

La pestaña tiene dos bloques.

**Estrategia**: el plan escrito del equipo. Acepta Markdown (títulos, listas, negritas, tablas).

- **Vista** lo muestra formateado; **Editar** muestra el texto para cambiarlo. Si el equipo no tiene plan, abre directo en Editar.
- Cuando el Coach construye un equipo en modo Ejecutar, deja aquí su plan: resumen, tabla del equipo (objeto, habilidad, naturaleza, movimientos y SP), rol de cada Pokémon, tabla de leads (cuándo y por qué), tabla de matchups clave y recordatorios. Va en el idioma de la app y con los nombres oficiales.
- Es el mismo texto que antes estaba en **Notas** (esa pestaña ya no existe): las notas de tus equipos guardados aparecen aquí.

**Selección sugerida (4 + 2)**: la elección automática de cuatro Pokémon para llevar y dos leads.

- Prioriza daño, daño recibido y ventaja de velocidad.
- Solo una Mega puede megaevolucionar. Una Mega se reconoce por la piedra real de la especie (datos de Showdown): Eviolite o Meganium no cuentan.
- Los reservas quedan separados de los leads.
- Cada pick muestra su objeto localizado; los leads muestran “Lead · objeto”.

### Cobertura

- Resumen accionable: debilidades compartidas, huecos ofensivos, tipos sin protección y tipos cubiertos.
- Matriz defensiva por miembro y por tipo, con los tipos en el idioma de la app.
- La fila superior resume el problema; la matriz muestra el detalle.
- Rojo es débil, verde resiste, 0× es inmunidad y — es neutro.
- Toca un **tipo** para resaltar su fila o un **Pokémon** para resaltar su columna; el resto se atenúa. Con los dos elegidos, la celda donde se cruzan queda marcada. Vuelve a tocar para quitar el resaltado.

### Velocidad

Compara tus seis contra el top 20 del meta.

- Stats finales con SP y naturaleza.
- Viento Afín, Pañuelo Elección, parálisis, Bolsa Inerte, cambios de stat y Espacio Raro.
- Busca el mínimo de SP para superar a un rival y avisa cuando el objetivo es inalcanzable.

### Legalidad

Valida especie, objeto, movimiento, habilidad, duplicados y SP contra la regulación seleccionada. Si hay violaciones, no se puede guardar hasta corregirlas. El Coach usa exactamente estas mismas reglas cuando valida o construye un equipo.

## Importar Showdown

1. Pulsa **Importar Showdown**.
2. Pega el texto en formato Showdown.
3. La app reconoce los miembros y los sets.
4. Si un Pokémon no se reconoce, aparece un diálogo para resolverlo manualmente.
5. Si la fuente no expone todos los datos, la app marca los campos faltantes antes de guardar.

## Guardar y reutilizar

- **Guardar** crea o actualiza el equipo en Mis equipos.
- El **Laboratorio** puede cargar el borrador o cualquier equipo guardado.
- El **Coach** puede cargar el borrador o un equipo guardado como equipo en construcción.

## De dónde vienen los datos

- Lista de Pokémon, objetos, habilidades y movimientos: Pokémon Showdown.
- Movimientos válidos por especie (learnsets): combinación de Showdown y datos curados.
- Reglas de la regulación: catálogo dinámico desde el calendario oficial y el roster publicado.
- Stats y velocidad: fórmulas de Champions (SP) o Showdown (EVs), según el modo.

## Candados de stats (0.10.0)

Cada Pokémon tiene un **candado** junto a «Stat Points». Con el candado cerrado, los stats se ven como barras y no se pueden mover: así no cambias los SP sin querer al deslizar la pantalla en el teléfono. Toca el candado (se ve abierto) para editarlos.

- El **candado general**, arriba de los seis, bloquea o desbloquea todos a la vez y dice cuántos están desbloqueados.
- En **Ajustes → General → Candados de stats** eliges el modo: **Bloqueados al abrir** (por defecto), **Recordar** (como los dejaste) o **Sin candados**.

## Apodo y tipos de los movimientos

- **Apodo**: opcional, como en el juego. Con apodo, el slot muestra el apodo y debajo la especie. Se exporta a Showdown como `Apodo (Especie)`.
- Cada movimiento elegido muestra el **badge de su tipo**, igual que en la lista para elegir.
