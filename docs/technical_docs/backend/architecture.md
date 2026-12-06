# Backend — Arquitectura

Rust sobre Tauri 2. Clean architecture en cuatro capas. La regla es simple: las dependencias apuntan hacia el dominio y el dominio no conoce ni Tauri, ni HTTP, ni SQLite.

```mermaid
flowchart LR
  UI["React + IPC"] --> CMD["commands"]
  CMD --> SVC["services"]
  SVC --> DOM["domain"]
  SVC --> ADP["adapters"]
  SVC --> STO["storage"]
  ADP --> EXT[("Fuentes externas")]
  STO --> DB[("SQLite")]
```

## Capas

| Capa | Responsabilidad | Ejemplos | Regla |
|---|---|---|---|
| `domain/` | Entidades, value objects y validaciones | `Pokemon`, `Team`, `EvSpread`, `Format`, `Nature`, `MetaSnapshot`, `ChampionsReport` | Sin I/O. Solo `serde`, `chrono` y `ts-rs`. |
| `services/` | Casos de uso y orquestación | `MetaService`, `TopTeamsService`, `CoachService`, `TrendingService`, `PokedexService`, `TeamService`, `ChampionsReportService`, `labmaus_regulation`, `aggregation::trends` | Reciben adapters y repos por `Arc`. No saben nada de Tauri. |
| `adapters/` | Clientes HTTP y resolución de sprites | `HttpClient`, `InfovgcClient`, `MetaVgcClient`, `LimitlessClient`, `LabmausClient`, `ShowdownClient`, `SmogonClient`, `PokepasteClient`, `PikalyticsClient`, `PokeApiClient`, `VictoryRoadClient` | No contienen reglas de negocio. |
| `storage/` | Persistencia SQLite y migraciones | `TeamRepo`, `CacheRepo`, `CoachRepo`, `SettingsRepo` | Pool `r2d2` + SQLite `bundled`. No formatean datos para la UI. |
| `commands/` | Handlers `#[tauri::command]` | `commands/meta.rs`, `commands/teams.rs`, `commands/coach.rs` | Delgados: extraen `State<AppState>`, delegan al service y devuelven `Result<T, AppError>`. |

## Flujo de una petición

```mermaid
sequenceDiagram
  autonumber
  participant UI as React
  participant CMD as command
  participant SVC as service
  participant ADP as adapter
  participant DB as SQLite

  UI->>CMD: invoke("get_meta_overview", payload)
  CMD->>SVC: get_overview(...)
  SVC->>ADP: fetch y normalización
  ADP-->>SVC: payload de la fuente
  SVC->>DB: cache.write(...)
  SVC-->>CMD: MetaOverview
  CMD-->>UI: JSON tipado
```

El frontend nunca llama a una fuente externa directamente: todo pasa por un comando IPC y cada respuesta conserva su procedencia.

## AppState

`AppState` se construye una vez en `AppState::bootstrap` (`src-tauri/src/state.rs`). Contiene el pool de SQLite y los services compartidos como `Arc`.

```rust
pub struct AppState {
    pub db: DbPool,
    pub meta: MetaService,
    pub pokedex: Arc<PokedexService>,
    pub sets: SetsService,
    pub teams: TeamService,
    pub top_teams: TopTeamsService,
    pub champions: ChampionsReportService,
    pub upcoming: UpcomingTournamentsService,
    pub translations: TranslationsService,
    pub pikalytics: PikalyticsService,
    pub trending: TrendingService,
    pub updater: UpdaterService,
    pub regulations: RegulationService,
    pub settings: Arc<SettingsRepo>,
    pub sync: SyncManager,
    pub coach: CoachService,
}
```

Cada command recibe `state: State<AppState>` y obtiene de ahí el service que necesita. No se construyen clients HTTP dentro de un handler.

## Errores

`error::AppError` usa `thiserror` y se serializa al frontend con una forma plana y estable:

```json
{ "kind": "validation", "message": "El equipo tiene 70 SP; el máximo es 66." }
```

| Variante | `kind` IPC | Origen | Cuándo usarla |
|---|---|---|---|
| `Http(String)` | `http` | `reqwest` | Timeout, 429, TLS o respuesta inválida de una fuente. |
| `Db(rusqlite::Error)` | `db` | SQLite | Migración, constraint o consulta fallida. |
| `Io(std::io::Error)` | `io` | Sistema de archivos | No se pudo leer o escribir un archivo. |
| `Serde(serde_json::Error)` | `serde` | JSON | Payload con forma inesperada. |
| `NotFound(String)` | `not_found` | Dominio o storage | Equipo, torneo o conversación inexistente. |
| `Validation(String)` | `validation` | Dominio | Error que el usuario puede corregir: equipo ilegal, SP de más, nombre vacío. |
| `Internal(String)` | `internal` | Invariante | Fallo inesperado o bug; no se usa para validaciones. |

```rust
#[derive(Debug, thiserror::Error)]
pub enum AppError {
    #[error("HTTP error: {0}")]
    Http(String),

    #[error("database error: {0}")]
    Db(#[from] rusqlite::Error),

    #[error("io error: {0}")]
    Io(#[from] std::io::Error),

    #[error("serde error: {0}")]
    Serde(#[from] serde_json::Error),

    #[error("not found: {0}")]
    NotFound(String),

    #[error("validation error: {0}")]
    Validation(String),

    #[error("internal error: {0}")]
    Internal(String),
}
```

La serialización no expone el `Debug` de Rust: traduce cada variante a `{ kind, message }`.

```rust
impl Serialize for AppError {
    fn serialize<S>(&self, serializer: S) -> Result<S::Ok, S::Error>
    where
        S: serde::Serializer,
    {
        let (kind, message) = match self {
            AppError::Http(message) => ("http", message.clone()),
            AppError::Db(error) => ("db", error.to_string()),
            AppError::Io(error) => ("io", error.to_string()),
            AppError::Serde(error) => ("serde", error.to_string()),
            AppError::NotFound(message) => ("not_found", message.clone()),
            AppError::Validation(message) => ("validation", message.clone()),
            AppError::Internal(message) => ("internal", message.clone()),
        };

        SerializableError {
            kind: kind.into(),
            message,
        }
        .serialize(serializer)
    }
}
```

### Reglas de errores

- Nada de `unwrap()` ni `expect()` fuera de `bootstrap`/`main`.
- Los errores externos se convierten en el borde: `reqwest::Error` pasa a `AppError::Http`.
- `Validation` es para datos que el usuario puede corregir; `Internal` es para bugs.
- Un command devuelve `AppResult<T>`; la UI recibe siempre `{ kind, message }`.
- No se incluyen tokens, rutas privadas ni secretos en el mensaje.
- Si una fuente falla, el service decide si hay fallback. El command no improvisa.

## Tipos compartidos con el frontend

Todo struct o enum de `domain/` que cruza IPC lleva `ts-rs`:

```rust
#[derive(serde::Serialize, serde::Deserialize, ts_rs::TS)]
#[ts(export, export_to = "../../frontend/src/lib/types.generated.ts")]
pub struct Team {
    // ...
}
```

`frontend/src/lib/types.generated.ts` se regenera con `cargo test` y no se edita a mano. Si el archivo cambia, el gate de release falla hasta que el diff esté limpio.

## Concurrencia

- `futures::future::join_all` se usa en pipelines pesados: Pokepaste, standings de Champions y top teams.
- La concurrencia de red está limitada (16 en los pipelines que resuelven muchos Pokepaste).
- `HttpClient` mantiene un pool `reqwest`, single-flight por URL y throttle por host.
- No se bloquea el runtime async con operaciones de SQLite de larga duración.
- Los services no comparten estado mutable global; `AppState` es la única composición.

## Observabilidad

| Nivel | Uso |
|---|---|
| `tracing::error!` | Fallo que impide completar la operación. |
| `tracing::warn!` | Fuente caída, dato descartado o fallback activo. |
| `tracing::info!` | Arranque, cambio de regulación y eventos de estado. |
| `tracing::debug!` | Detalle de pipelines, caché y llamadas a fuentes. |

Los logs se escriben en la consola y en un archivo rotativo dentro del directorio de datos de la app. Nada de `println!`.

## Reglas de dependencia

- `domain` no importa `tauri`, `reqwest` ni `rusqlite`.
- `services` no importa `tauri`.
- `commands` no contiene lógica de negocio; solo valida la entrada, llama al service y mapea el resultado.
- `adapters` y `storage` implementan infraestructura; las reglas viven en `domain`/`services`.
- Un cambio de fuente externa no debe tocar la UI: se resuelve en el adapter y el service.

## Cambios de 0.9

- `services/labmaus_regulation.rs`: qué torneos de Labmaus pertenecen a una regulación mientras Labmaus no publica su etiqueta (por nombre, `plan`/`tournament_belongs`/`team_belongs`).
- `adapters/victoryroad_client.rs`: regulación declarada de cada torneo oficial; `ChampionsReportService` la consulta solo para eventos a ≤ 21 días de un cambio de set.
- `services/aggregation/trends.rs` + `MetaService::weekly_trends`: tendencias semanales multi-fuente.
- `MetaService::get_meta` y `overview` consultan sus fuentes en paralelo (`tokio::join!`, `join_all`); los pokepastes de Labmaus usan los cacheados y un presupuesto de descargas por carga (`PASTE_FETCH_BUDGET`).
- `PokedexService::mega_stones` (`list_mega_stones`): piedra → especie desde `items.js` de Showdown.
- `CoachService`: `normalize_history`, `truncate_from` (`coach_truncate`), evento `coach:step`, ronda final sin herramientas y `explain_provider_error`.
