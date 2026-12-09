# Coach IA

El **Coach** es un asistente competitivo que consulta los datos de la app y responde con streaming. Funciona con OpenCode Go o con cualquier proveedor OpenAI-compatible del catálogo y puede usar herramientas de meta, especies, equipos, legalidad y Laboratorio.

```mermaid
flowchart LR
  USER["Pregunta"] --> COACH["Coach"]
  COACH --> TOOLS["Herramientas"]
  TOOLS --> DATA["Meta, especies, equipos, legalidad y Lab"]
  DATA --> COACH
  COACH --> ANSWER["Respuesta"]
```

## Configuración

La API key se configura en **Ajustes → Proveedores**. Es el único lugar para colocarla, reemplazarla o quitarla.

- Hay presets para OpenCode Go, OpenAI, Anthropic, Google Gemini, OpenRouter, OpenCode Zen, DeepSeek, xAI, Mistral, Groq, Together, Fireworks, NVIDIA NIM, Cerebras, SambaNova, Hyperbolic, Nebius, DeepInfra, SiliconFlow, Moonshot/Kimi, Qwen, MiniMax, Novita, Z.AI (GLM) y Hugging Face.
- Cualquier otro servicio OpenAI-compatible se configura con **Otro (OpenAI compatible)** y su URL base.
- Cada proveedor guarda su propia key en el Keychain del sistema (escritorio) o en el almacenamiento privado de la app (Android).
- OpenCode Go valida la key contra `/usage`; el resto la valida contra `/models`.
- La app nunca devuelve la key completa al frontend.
- **Eliminar clave** pide confirmación y deja el proveedor desconectado. Si había una variable de entorno de desarrollo, también se desactiva para ese proveedor.

Las variables de entorno (`OPENCODE_GO`, `OPEN_ROUTER`/`OPENROUTER_API_KEY`, `NVIDIA`/`NVIDIA_API_KEY`…) se usan solo como fallback de desarrollo. No sustituyen la configuración del usuario ni se persisten.

### Modelos gratis

El selector marca con **Gratis** los modelos que el proveedor publica con costo cero y los pone primero:

- **OpenRouter**: los modelos `:free` (por ejemplo los Nemotron gratuitos). Funcionan con cualquier key de OpenRouter, sin saldo.
- **NVIDIA NIM**: la key gratuita de desarrollador da acceso a modelos como Nemotron Lightning o GLM Flash, con límites de uso.
- **OpenCode Zen**: lista modelos gratis (`big-pickle`, `*-free`), pero OpenCode solo los permite dentro de su propia app. Desde VGC Reporter devuelven `FreeUsageLimitError` y el Coach lo explica; para usarlos aquí hace falta OpenCode Go.

Los modelos gratis tienen límites de uso y pueden responder más lento.

## Modelo, esfuerzo y modo

Solo se ofrecen modelos de chat con tool calling.

- El modelo y el esfuerzo se guardan **por proveedor**: al volver al Coach o cambiar de proveedor se recupera la última elección, no el primer modelo del catálogo.
- Al cambiar de modelo, el esfuerzo de razonamiento guardado se valida.
- Si el modelo no declara esfuerzos, el selector de esfuerzo muestra su estado vacío.
- **Planificar** analiza, propone y compara sin tocar el equipo. Cuando el plan está listo, el Coach te indica que cambies el interruptor **Modo** a **Ejecutar**; él no puede cambiarlo.
- **Ejecutar** construye directamente en el equipo en construcción, valida y corrige hasta que no queden errores (por ejemplo, un objeto repetido). Después lo guardas con **Guardar equipo** o desde el Constructor.
- **Detener** corta la respuesta en curso. **Editar** (bajo cada mensaje tuyo) lo vuelve a cargar en el cuadro de texto: al enviar, ese mensaje y todo lo que vino después se reemplazan.
- Si sales del Coach mientras responde, la app pregunta antes; salir detiene la respuesta, pero lo que ya aplicó al equipo se mantiene.
- El panel **Equipo en construcción** se pliega con la flecha; **Constructor ↗** lo abre en el Constructor.
- El razonamiento se muestra en un bloque colapsable; la respuesta final queda separada y renderiza Markdown (listas, tablas, código y negritas).
- Mientras piensa, el Coach muestra cada herramienta que usa (con su dato principal, como la especie). En cada respuesta, el bloque de razonamiento lista las herramientas de ese turno.
- Cada respuesta muestra herramientas usadas, tokens de entrada/salida/razonamiento, costo y **tokens por segundo**. La respuesta se puede copiar.

## Uso

El consumo se consulta al proveedor activo y se muestra como tres barras:

- **Diario**: ventana corta de uso (rolling).
- **Semanal**: consumo de la semana.
- **Mensual**: consumo del mes.

Cada barra muestra el porcentaje una sola vez y, debajo, solo la fecha de reinicio. OpenCode Go publica estas tres ventanas; los demás proveedores muestran “Este proveedor no publica uso”. El uso no se guarda en la base local.

## Conversaciones

- **Nueva conversación**: crea un hilo vacío.
- **Historial**: lista los hilos guardados con título, fecha y modelo.
- **Renombrar** y **eliminar**: se hacen desde el historial; eliminar pide confirmación.
- **Detener**: corta la generación en curso.
- **Reintentar**: vuelve a enviar el último mensaje.
- Al salir del Coach se detiene la generación en curso; al volver no se mezclan dos respuestas en el mismo hilo.
- Enviar un mensaje nuevo cancela cualquier generación anterior de esa conversación.

Los mensajes, las llamadas a herramientas y el razonamiento se guardan en SQLite local. El contenido se envía al proveedor activo para generar la respuesta.

## Equipo en construcción

El panel lateral muestra los equipos que puedes cargar:

- **Borrador actual**: el equipo que estás editando en el Constructor.
- **Equipos guardados**: todos los equipos de Mis equipos, con su regulación y fecha.

El Coach no carga un equipo automáticamente. Tú eliges cuál usar. Al seleccionarlo, el panel muestra los seis slots con sprite, objeto, habilidad, naturaleza, los cuatro movimientos y las seis estadísticas finales de Champions. Si el equipo está incompleto, el Coach lo indica y puede pedirte que completes los slots.

## Herramientas

El Coach puede llamar a estas herramientas:

| Herramienta | Qué hace |
|---|---|
| Regulación | Regulación activa, temporada, fechas y estado del roster. |
| Meta | Uso, win rate y Top 8 con todas las fuentes fusionadas. |
| Tendencias | Quién sube y quién baja semana a semana en la regulación. |
| Cores | Cores publicados del tamaño pedido. |
| Especie y sets | Tipos, stats, habilidades, movimientos y sets publicados. |
| Equipos | Top teams, equipos guardados y equipos oficiales. |
| Legalidad | Especie, objeto, movimiento, habilidad, duplicados y SP. |
| Daño | Rango de daño, KO seguro o posible y prioridad del movimiento. |
| Velocidad | Rango de Velocidad de cada especie a nivel 50. |
| Auditoría | Roles que cubre el equipo y los que le faltan. |
| Matchup | Matriz completa de dos equipos, plan de 4 y leads. |
| Amenazas | Tu equipo contra los Pokémon más usados de la regulación. |
| Counters | Pokémon del meta que le ganan a una especie. |

Daño, matchup, amenazas y counters usan el mismo motor que el Laboratorio y los sets más comunes del meta; nada se envía a servicios externos aparte del proveedor de IA. Las herramientas siguen funcionando aunque cambies de vista mientras el Coach responde. Si una fuente está caída, el Coach recibe el estado y lo dice; no rellena el hueco con una invención.

## Privacidad

- La API key nunca se muestra completa.
- Los mensajes se envían al proveedor activo.
- El historial y el equipo en construcción se guardan solo en tu dispositivo.
- Puedes borrar una conversación o toda la configuración desde Ajustes.

## Problemas frecuentes

- **Sin key**: ve a Ajustes → Proveedores y valida la key.
- **Sin saldo o cuota**: el proveedor no tiene créditos; recarga o elige un modelo con badge **Gratis**.
- **La conversación no cabe en el contexto**: abre una conversación nueva o usa un modelo con más contexto.
- **El modelo ya no está disponible**: elige otro en el selector.
- **Límite de peticiones**: espera un momento y reintenta.
- **Respuesta cortada**: el modelo llegó a su límite de tokens; escribe «continúa».
- **Idioma**: el Coach responde en el idioma de la app (en español latinoamericano usa los nombres oficiales LatAm, como «Baya Citrón») y usa los nombres oficiales de movimientos, habilidades, objetos, naturalezas y tipos (salen de las tablas de la app, no los traduce el modelo). No hace falta pedírselo.
- **Justificación**: cada Pokémon, objeto y reparto de SP viene con su porqué y los datos que lo respaldan (uso, Top 8, cálculos de daño o velocidad).
- **Plan de partida**: en Ejecutar, el Coach escribe el plan (resumen, roles, leads, matchups y recordatorios) y la app lo guarda en el constructor, pestaña **Plan de partida → Estrategia**, en Markdown con la tabla del equipo y tablas de leads y matchups. Siempre va en el idioma de la app: si el modelo lo escribe en otro idioma, la app lo rechaza y el Coach lo rehace. Los nombres en inglés de movimientos, habilidades y objetos se cambian por los oficiales.
- **Validaciones**: el Coach conoce cada regla de la pestaña **Legalidad** del constructor (especie y objeto legales, cláusulas de especie y objeto, 4 movimientos, objeto, habilidad y naturaleza, SP hasta 32 por stat y 66 en total) y cómo corregirla. Solo marca como ilegal lo que la app marca.
- **Analizar un equipo del constructor**: en el constructor, **Analizar con el Coach** abre esta pantalla con la petición escrita; revísala y envíala.
- **Globos**: los mensajes son globos con punta; la del Coach apunta a su avatar.
- **Equipo de cada conversación** (0.10.0): la conversación recuerda el equipo que armó el Coach (o el que guardaste desde ella). Al reabrirla, ese equipo vuelve: si está en Mis equipos se selecciona; si no, se carga en *Equipo en construcción*. Si en construcción tienes otro equipo sin guardar, no se pisa: aparece un aviso con **Cargar**. Las conversaciones anteriores a la 0.10.0 recuperan su equipo del historial.
- **Dónde queda el equipo**: lo que construye en Ejecutar aparece en **Equipo en construcción** con el nombre que le puso la IA. Es un equipo nuevo: no reemplaza al que tenías cargado. Usa **Guardar equipo** para conservarlo; después, los cambios del Coach actualizan ese mismo equipo.
- **Equipo distinto al plan**: en Ejecutar el Coach construye el plan tal cual y, si algo es ilegal (por ejemplo un objeto repetido), cambia lo mínimo y lo explica. Valida siempre contra la regulación en vigor, aunque el Dashboard tenga fijado un set anterior.
- **Muchas herramientas**: cada respuesta tiene un presupuesto de herramientas; si se agota, el Coach responde con lo que obtuvo e indica qué faltó.
- **401/403**: revisa la key y el estado de la cuenta del proveedor; vuelve a guardarla.
- **Una herramienta tarda**: el timeout es de 180 segundos; puedes detener la generación.
- **El modelo no aparece**: el proveedor no lo lista como chat con tool calling.
- **Eliminar clave no desconecta**: si el proveedor usa una variable de entorno de desarrollo, la app también la desactiva al confirmar la eliminación.
