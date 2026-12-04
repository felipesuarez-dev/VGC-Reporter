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

La variable `OPENCODE_GO` se usa solo como fallback de desarrollo. No sustituye la configuración del usuario ni se persiste.

## Modelo, esfuerzo y modo

Solo se ofrecen modelos de chat con tool calling.

- El modelo y el esfuerzo se guardan **por proveedor**: al volver al Coach o cambiar de proveedor se recupera la última elección, no el primer modelo del catálogo.
- Al cambiar de modelo, el esfuerzo de razonamiento guardado se valida.
- Si el modelo no declara esfuerzos, el selector de esfuerzo muestra su estado vacío.
- **Planificar** analiza, propone y compara sin tocar el equipo. **Ejecutar** aplica cambios al equipo en construcción con la herramienta `update_team`, valida y corrige.
- El razonamiento se muestra en un bloque colapsable; la respuesta final queda separada y renderiza Markdown (listas, tablas, código y negritas).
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

- **Meta**: uso, win rate, Top 8, cores y procedencia.
- **Especie**: tipos, stats base, habilidades, movimientos y sets.
- **Equipos**: top teams, equipos guardados y equipos oficiales.
- **Legalidad**: especie, objeto, movimiento, habilidad, duplicados y SP.
- **Laboratorio**: daño, velocidad, auditoría y matchup.

Las herramientas leen los mismos servicios que la interfaz. Si una fuente está caída, el Coach recibe el estado y lo dice; no rellena el hueco con una invención.

## Privacidad

- La API key nunca se muestra completa.
- Los mensajes se envían al proveedor activo.
- El historial y el equipo en construcción se guardan solo en tu dispositivo.
- Puedes borrar una conversación o toda la configuración desde Ajustes.

## Problemas frecuentes

- **Sin key**: ve a Ajustes → Proveedores y valida la key.
- **401/403**: revisa la key y el estado de la cuenta del proveedor; vuelve a guardarla.
- **Una herramienta tarda**: el timeout es de 180 segundos; puedes detener la generación.
- **El modelo no aparece**: el proveedor no lo lista como chat con tool calling.
- **Eliminar clave no desconecta**: si el proveedor usa una variable de entorno de desarrollo, la app también la desactiva al confirmar la eliminación.
