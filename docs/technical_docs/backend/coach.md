# Backend — Coach IA

El Coach es un asistente con herramientas que corre sobre OpenCode Go o cualquier proveedor OpenAI-compatible del catálogo. La app no guarda la API key en el frontend: el backend la lee de un almacén seguro por proveedor, habla con su endpoint y reenvía el streaming a la UI por eventos de Tauri.

```mermaid
flowchart LR
  UI["Coach page"] --> CMD["commands/coach.rs"]
  CMD --> SVC["CoachService"]
  SVC --> PROV["coach_provider.rs<br/>presets y proveedor activo"]
  SVC --> VAULT["SecretVault<br/>key por proveedor"]
  SVC --> REPO["CoachRepo"]
  SVC --> CLIENT["OpenCodeGoClient<br/>OpenAI-compatible genérico"]
  CLIENT --> API["Proveedor activo"]
```

## Componentes

| Componente | Archivo | Responsabilidad |
|---|---|---|
| `CoachService` | `services/coach_service.rs` | Casos de uso, historial, streaming, herramientas, proveedor activo y abortos. |
| `coach_provider` | `services/coach_provider.rs` | Catálogo de presets, resolución de URL base/modelos/uso y lectura de variables de entorno. |
| `OpenCodeGoClient` | `services/open_code_go.rs` | Transporte HTTP/SSE y parseo genérico de modelos/uso OpenAI-compatible. |
| `SecretVault` | `services/coach_secret.rs` | Keychain del sistema o archivo privado por proveedor. |
| `CoachRepo` | `storage/coach_repo.rs` | Conversaciones, mensajes y equipo asociado en SQLite. |
| `commands/coach.rs` | `commands/coach.rs` | Superficie IPC: estado, proveedor, key, modelos, uso, conversaciones y envío. |

## Proveedores

`PRESETS` define el catálogo. Cada preset aporta `base_url`, `models_url`, un `usage_url` opcional, su variable de entorno y si es personalizado.

| Grupo | Presets |
|---|---|
| OpenCode | `opencode-go`, `opencode` (Zen). |
| Grandes labs | `openai`, `anthropic`, `google`, `deepseek`, `xai`, `mistral`, `moonshot`, `zai`. |
| Routers y agregadores | `openrouter`, `huggingface`, `together`, `fireworks`, `novita`. |
| Inferencia | `groq`, `cerebras`, `sambanova`, `nvidia`, `hyperbolic`, `nebius`, `deepinfra`, `siliconflow`, `qwen`, `minimax`. |
| Personalizado | `custom` con `coach_base_url`; las rutas se derivan como `<base>/models` y `<base>/chat/completions`. |

Variables de entorno aceptadas (fallback de desarrollo): el nombre documentado del preset más alias, por ejemplo `OPEN_ROUTER` para OpenRouter, `NVIDIA` para NVIDIA NIM y `OPENCODE_GO` también para Zen (una cuenta de OpenCode sirve en ambos).

**Modelos gratis**: `parse_models` marca `CoachModel.free` cuando el listado lo prueba: costo `cost.text.input/output.price = 0` (OpenCode), `pricing.prompt/completion = "0"` o sufijo `:free` (OpenRouter). Un proveedor sin datos de precio nunca se marca gratis. OpenCode bloquea sus modelos gratis fuera de su cliente y responde `FreeUsageLimitError`; `chat_stream` lo traduce a un mensaje que sugiere OpenRouter `:free` o NVIDIA NIM.

`set_provider` guarda el id activo y limpia modelo/effort para que la UI elija uno válido del nuevo catálogo. `coach_usage` devuelve `null` cuando el proveedor no publica uso.

El cliente es OpenAI-compatible: usa `Authorization: Bearer`, `stream: true`, `stream_options.include_usage`, `reasoning_effort` y `tools`. Añade `x-opencode-session` solo a los proveedores OpenCode, cabeceras de atribución a OpenRouter y `anthropic-version` a Anthropic. Las variantes de esfuerzo se leen de `variants` y, si no existen, de `capabilities.reasoning.effort`.

## Modos Plan / Build

`coach_send` recibe `mode`. El backend antepone `prompts/coach/plan.md` o `build.md` al system prompt:

- `plan`: solo analiza, propone y compara; no recibe la herramienta `update_team`.
- `build`: recibe `update_team` y el prompt para editar el equipo en construcción paso a paso. La UI normaliza los seis slots, aplica el equipo al store del Constructor, valida con `validate_team` y devuelve las violaciones al modelo para que corrija.

El modo vive en `uiStore` (persistido). El catálogo de herramientas se construye con `tools_json(mode)` para que Plan no pueda mutar el equipo.

## Preferencias por proveedor

`coach_model::<provider>` y `coach_effort::<provider>` guardan la elección de cada proveedor. `switch_provider` guarda las preferencias del proveedor anterior y carga las del nuevo; `set_preference` escribe el valor global y la copia por proveedor. Así cambiar de proveedor o volver al Coach no reinicia el modelo al primero del catálogo.

## Uso y tokens por segundo

`usage()` solo devuelve datos para proveedores con `usage_url` (OpenCode Go). Para la respuesta final, `CoachService` mide el tiempo del stream, lee `completion_tokens` y añade `elapsed_ms` y `tokens_per_second` al JSON de uso antes de guardarlo en `coach_messages.usage_json` y emitir `coach:done`. La UI muestra entrada, salida, razonamiento, costo y tok/s; el reset se formatea en 24 h.

## API key

| Plataforma | Almacenamiento |
|---|---|
| Windows / macOS / Linux | Keychain del sistema (`com.pumasoft.vgcreporter` + id del proveedor). |
| Android | Archivo privado `secrets/<provider>.key`. |
| Fallback | Archivo privado si el Keychain falla. |
| Desarrollo | Variables como `OPENCODE_GO`, `OPENAI_API_KEY` o `NVIDIA_API_KEY`, solo en memoria. |

`set_key(provider_id, key)` valida la key: OpenCode Go contra `/usage`; el resto contra `/models` con `Bearer`. `delete_key(provider_id)` borra la credencial, verifica que ya no se puede leer y escribe `coach_env_disabled::<provider> = 1` para que una variable de entorno de desarrollo no mantenga el proveedor conectado. Guardar una key nueva vuelve a habilitar el fallback. `get_key` nunca se expone al frontend.

`status()` devuelve `providers` con `connected` por proveedor, el proveedor activo, su nombre, modelo, effort y uso. La UI solo muestra estados humanos: Keychain, archivo privado, variable de entorno (desarrollo) o sin configurar.

## Streaming

```mermaid
sequenceDiagram
  autonumber
  participant UI as React
  participant CMD as command
  participant SVC as CoachService
  participant API as Proveedor activo

  UI->>CMD: coachSend(...)
  CMD->>SVC: send(...)
  SVC->>API: POST /chat/completions (stream)
  API-->>SVC: SSE content / reasoning / tool_calls
  SVC-->>UI: coach:delta
  SVC-->>UI: coach:tool
  UI->>CMD: coachToolResult(...)
  CMD->>SVC: tool_result(...)
  SVC->>API: siguiente ronda
  API-->>SVC: respuesta final
  SVC-->>UI: coach:done
```

Eventos:

| Evento | Payload | Uso |
|---|---|---|
| `coach:delta` | `conversation_id`, `kind`, `text` | Contenido o razonamiento en vivo. |
| `coach:tool` | `conversation_id`, `call_id`, `name`, `arguments` | La UI ejecuta una herramienta de frontend. |
| `coach:done` | `conversation_id` | Cierra el estado de carga e invalida las queries. |
| `coach:error` | `conversation_id`, `message` | Error de red, key o límite. |

El bucle de herramientas tiene un máximo de **8 rondas**. Si el modelo no pide más herramientas, se guarda el mensaje final y se emite `coach:done`. `coachAbort` marca un `AtomicBool` y corta el stream.

## Herramientas

| Herramienta | Ejecuta | Devuelve |
|---|---|---|
| `get_format_state` | Rust | Regulación, temporada, fechas y roster. |
| `get_meta_usage` | Rust | Snapshot fusionado; `top` recorta especies (no torneos). |
| `get_meta_trends` | Rust | `MetaService::weekly_trends`: subidas, bajadas y serie semanal multi-fuente. |
| `get_cores` | Rust | Cores publicados de tamaño 2–6. |
| `get_species` | Rust | Tipos, stats base y habilidades. |
| `get_sets` | Rust | Sets publicados por especie. |
| `get_top_teams` | Rust | Equipos top con miembros y sets. |
| `list_teams` | Rust | Equipos guardados. |
| `get_team` | Rust | Un equipo guardado por id. |
| `validate_team` | Rust | Errores de legalidad. |
| `damage_calc` | Frontend | Rango min/max (% PS), `ko` (`guaranteed`/`possible`/`none`) y prioridad. |
| `speed_tiers` | Frontend | Velocidad mín., neutra y máx. a nivel 50. |
| `audit_team` | Frontend | Roles cubiertos y ausentes. |
| `matchup` | Frontend | Matriz completa, plan 4 + 2 y orden por pareja. |
| `threats` | Frontend | Equipo contra el top-N del meta (sets más comunes); amenazas sin respuesta. |
| `counters` | Frontend | Especies del meta que le ganan a una dada, ordenadas por daño, aguante y velocidad. |

Las herramientas de frontend viven en `frontend/src/lib/coach/tools.ts`: un registro `nombre → handler` con dependencias inyectadas (`CoachToolDeps`), probado sin red. Las ejecuta `useCoachToolBridge`, montado una sola vez en `AppShell`, no la página del Coach: si el usuario cambia de vista mientras el modelo responde, la herramienta igual contesta y el backend no queda esperando los 90 s del timeout. El progreso se publica en `coachToolStore` y la página solo lo lee. Daño, matchup, amenazas y counters reutilizan `lib/competitive/{calc,matchup,threats}.ts`, el mismo motor del Laboratorio. Las de Rust usan los mismos services que la interfaz, así que respetan caché, procedencia y validaciones.

## Historial

`CoachRepo` guarda:

- `coach_conversations`: id, título, modelo, effort, equipo asociado, fechas.
- `coach_messages`: rol, contenido, razonamiento, tool calls y `tool_call_id`.

El historial se lista al abrir la página. El título se puede renombrar y la conversación se puede eliminar con confirmación. El equipo asociado se guarda como JSON para que el Coach lo recupere sin volver a pedirlo.

## Límites y errores

- Timeout HTTP del cliente: **180 s**.
- Máximo de rondas de herramientas: **20** (`MAX_TOOL_ROUNDS`). La última ronda se envía **sin herramientas**, así que el modelo responde con lo que tiene en vez de terminar en error.
- `normalize_history` repara el historial antes de cada envío: une mensajes de usuario seguidos, cierra rondas de herramientas interrumpidas y descarta resultados huérfanos (plantillas estrictas como NVIDIA NIM los rechazaban).
- `explain_provider_error` traduce los fallos del proveedor: sin saldo o cuota (402, `insufficient_quota`), contexto excedido, modelo inexistente (404), límite de peticiones (429), caída (5xx) y `FreeUsageLimitError` de OpenCode. `finish_reason: length` agrega una nota de respuesta cortada.
- Errores del Coach se registran en el log (`emit_error`).
- La ronda final agrega una instrucción (no se guarda) para que el modelo responda con lo que tiene; si aun así devuelve texto vacío, se muestra un aviso en vez de un mensaje en blanco.
- `validate_team` (Rust) acepta el equipo como `{members:[…]}`, como lista o como un solo miembro (`team_from_tool_args`); los campos desconocidos se ignoran y `stat_points` alimenta los EVs. El esquema JSON de las herramientas de equipo (`team_schema`) detalla cada campo.
- `update_team` (webview) valida contra la **regulación en vigor** (no la del borrador ni la fijada en el Dashboard), copia `stat_points` a los EVs y devuelve `regulation`; si la misma lista de violaciones se repite, agrega `note` para que el modelo no reenvíe lo mismo.
- `update_team` trata como **equipo nuevo** el que tiene otras especies que el borrador: limpia `id`/fechas y usa el `name` del modelo (o `Coach <código> <fecha>`). Con las mismas especies conserva id y nombre. La página selecciona el borrador cuando cambia durante una respuesta y, al guardar, enlaza el borrador al id guardado.
- `Violation::StatPointsInvalid` (modo Champions): más de 32 SP en un stat o más de 66 en total.
- **Idioma (0.9.5)**: `coach_send` recibe `language` (el de i18n) y `coach_system_prompt(mode, language)` agrega la sección «Idioma». La herramienta de webview `team_sheet` (y el campo `sheet` del resultado de `update_team`) devuelve el equipo con los nombres oficiales de `get_translation_table` y las naturalezas/tipos de i18n; el prompt obliga a copiarlos.
- **Equipo de la conversación (0.10.0)**: `coach_conversations.team_json` se actualiza con `coach_set_conversation_team` (el bridge lo llama tras un `update_team` aplicado, usando el `conversation_id` del último `coach:step`; la página lo llama al guardar el equipo). Al abrir una conversación, `lib/coach/conversationTeam.ts`: `latestConversationTeam` (el guardado, o el último `update_team` del historial si trae otros Pokémon) y `conversationTeamAction` (seleccionar el guardado o su gemelo por nombre y especies / cargar en el borrador / ofrecer si el borrador tiene otro equipo sin guardar).
- **Plan de partida (0.9.6)**: `update_team` acepta `game_plan` (`summary`, `roles[]`, `leads[]` con `lead`/`when`/`why`, `matchups[]` con `threat`/`answer`, `tips[]`) y, por compatibilidad, `notes`. El webview (`lib/coach/gamePlan.ts`) escribe el Markdown: título, tabla del equipo con los nombres de `team_sheet`, secciones y tablas con encabezados de i18n (`coach.game_plan.*`). `nameLocalizer` cambia nombres en inglés de movimientos/habilidades/objetos/naturalezas por los oficiales; `wrongLanguage` (palabras función) rechaza prosa en otro idioma: se guarda solo la tabla y el resultado trae `game_plan_issue` para que el modelo lo rehaga. Sin `game_plan` en un equipo nuevo también hay `game_plan_issue`.
- **Validaciones del constructor**: `system.md` § «Validaciones del constructor» explica cada `Violation::kind` y su corrección, y lo que la validación no revisa. El test `validation_prompt_tests::the_prompt_explains_every_builder_violation` hace un `match` exhaustivo: una violación nueva no compila hasta tener nombre y el test falla hasta que el prompt la explique.
- Regla de EVs: un miembro cuenta como repartido si tiene EVs **o** SP (`EvsNotAssigned` solo si ambos son cero).
- Sin key: `Validation` con un mensaje que lleva a Ajustes → Proveedores.
- Un error de una herramienta se devuelve al modelo como resultado; no tumba la conversación.

## Privacidad

- La key nunca se devuelve al frontend ni se escribe en logs.
- Los mensajes se envían al proveedor activo solo cuando el usuario envía uno.
- El historial y el equipo asociado viven en SQLite local.
- Borrar la key deja el Coach en estado desconectado, sin borrar el historial.
- Cada proveedor tiene su propia entrada; borrar una no afecta a las demás.

## Edición, pasos y modelos gratis

- `coach_truncate(id, message_id)` aborta la respuesta en curso y borra ese mensaje y los siguientes; la UI lo usa para **Editar**.
- `coach:step` (`CoachStep`) se emite al empezar y terminar **cada** herramienta, de Rust o del webview; `useCoachToolBridge` lo vuelca en `coachToolStore`.
- `CoachModel.free`: precio cero en el listado (OpenCode, OpenRouter `:free`) o proveedor de plan gratuito (`FREE_TIER_PROVIDERS`: NVIDIA NIM).
- El frontend no sobrescribe la preferencia guardada al cargar: espera `coachStatus` y solo persiste cuando el usuario elige o cuando el modelo mostrado es el guardado.
