# Sincronización LAN

## Objetivo

Transferir equipos, ajustes y preferencias de UI entre desktop y Android en la misma Wi-Fi sin nube. El QR es un **ticket de emparejamiento**, no el payload: los datos viajan por HTTP temporal entre los dos dispositivos.

```mermaid
sequenceDiagram
  autonumber
  participant E as Emisor
  participant R as Receptor

  E->>R: QR con ticket (code, token, host, port)
  R->>E: POST /sync + Authorization: Bearer
  E-->>R: bundle cifrado AES-256-GCM
  R->>R: valida Content-Length y tag
  R-->>E: 200 imported
```

## Ticket

```
vgcreporter://sync?v=3&code=AB23CD45&token=<32 hex>&host=192.168.1.20&port=51234&alt=10.0.0.4
```

- `host` + `alt` (0.9.7, opcional; las apps anteriores lo ignoran): `lan_addresses()` = la IP que el SO enruta primero (socket UDP conectado, sin enviar nada) y luego las IPv4 privadas (10/8, 172.16/12, 192.168/16) del listado de interfaces. Se descartan loopback, link-local (169.254) y CGNAT/VPN (100.64/10, Tailscale). Antes se anunciaba la primera IPv4 del SO, que podía ser una VPN o un adaptador virtual.
- `fetch_bundle` prueba `host` y luego cada `alt` con `connect_timeout` de 4 s.
- **Solo Rust valida el ticket.** `lib/sync.ts::parseSyncTicket` lo lee para mostrar el código y no exige versión (en 0.8.0–0.9.6 exigía `v=1` mientras Rust emitía `v=3`: todo QR fallaba). Se parsea a mano porque WebViews antiguos dejan `URL.hostname` vacío en esquemas propios.

El ticket es la **capacidad** de la sesión: quien lo tenga puede pedir el bundle
mientras la sesión viva (5 minutos). El token **no viaja en la URL**; el receptor
lo manda en `Authorization: Bearer <token>`.

## Cifrado y modelo de amenaza

El cuerpo viaja con **AES-256-GCM**. La clave se deriva del token con
**HKDF-SHA256** y un salt aleatorio por sesión:

```
wire = "VGC3" | salt(16) | nonce(12) | ciphertext | tag(16)
key  = HKDF-SHA256(ikm = token, salt = salt, info = "VGC-Reporter sync v3 aes-256-gcm", 32 B)
AAD  = "VGC3" | version
```

- **QR (recomendado)**: el token viaja fuera de banda. Un observador pasivo de la
  LAN no puede descifrar el bundle.
- **Código de 8 caracteres**: el pedido se difunde en claro por UDP y la respuesta
  lleva el ticket completo. Un sniffer que capture ese intercambio obtiene la
  capacidad. El cifrado protege el cuerpo HTTP, no el descubrimiento. El código
  no es un secreto criptográfico.
- **El cifrado no autentica al emisor**: un atacante activo en la LAN puede ofrecer
  otro bundle. La autenticidad no está en alcance de 0.8.0.
- **Límites**: el receptor valida `Content-Length`, lee por chunks y aborta al
  pasar `SYNC_MAX_WIRE_BYTES` (8 MiB + cabecera).
- **Versión**: el protocolo sube a v3. La app anterior no se empareja con esta.


- `code`: 8 caracteres del alfabeto `ABCDEFGHJKLMNPQRSTUVWXYZ23456789` (sin `I`, `O`, `0`, `1`).
- `token`: 128 bits aleatorios de `OsRng`, 32 caracteres hex.
- `version`: versión del formato de ticket; se valida antes de cualquier request.
- `host`/`port`: servidor temporal del emisor.
- El parser de Rust (`services/sync_service.rs`) y el de TypeScript (`lib/sync.ts`) aplican las mismas reglas.

## Sesión

- Duración: 300 segundos.
- Un solo uso: tras la primera respuesta correcta el servidor se cierra.
- Token obligatorio: token ausente o incorrecto responde `403`.
- Sesión usada: `409`; expirada: `410`; ruta desconocida: `404`.
- Payload máximo: 8 MiB (`SYNC_MAX_PAYLOAD_BYTES`).
- El bundle declara `schema`; un schema distinto se rechaza antes de importar.
- El descubrimiento UDP (`VGCREP1 FIND <code>`) devuelve la URL HTTP del emisor. Es un fallback; el QR sigue siendo el flujo principal.

## Estados

`waiting → connected → transferring → received → imported`

Estados terminales adicionales: `expired`, `cancelled`, `error`.

`SyncManager` guarda las sesiones en memoria, expone `sync_session_status`/`sync_cancel` y emite `sync-state` a la webview. El comando `sync_import` acepta el `code` opcional para marcar la sesión como importada en el emisor.

## Comandos

| Comando | Uso |
|---|---|
| `sync_send_options()` | Lista equipos y ajustes whitelisted agrupados para la selección del emisor. |
| `sync_start_send(ui_json, selection)` | Filtra el bundle por `SyncSendSelection` (equipos, ajustes, UI) y devuelve `SyncSession` con ticket, URL y contadores reales. |
| `sync_session_status(code)` | Estado actual y expiración. |
| `sync_cancel(code)` | Cierra la sesión temporal. |
| `sync_fetch(ticket)` | Acepta ticket versionado o URL HTTP legacy. |
| `sync_fetch_by_code(code)` | Descubre el ticket por UDP (`VGCREP2 FIND <code>` → `VGCREP2 TICKET <ticket>`) y descarga. |
| `sync_import(bundle, code?)` | Valida y guarda equipos/ajustes; marca la sesión. |

## Selección dinámica

- **Emisor:** `sync_send_options` devuelve equipos y ajustes whitelisted agrupados (`general`, `streams`, `overrides`). `SyncSendSelection { team_ids, setting_keys, include_ui }` filtra el bundle en Rust antes de abrir el servidor. Listas vacías significan “no enviar”, no “enviar todo”.
- **Receptor:** `filterSyncBundle` aplica `receiveTeamKeys`, `receiveSettingKeys` e `include_ui` antes de `prepareImport`/`sync_import`. Los conflictos se calculan solo sobre los equipos seleccionados.
- El bundle mantiene `schema = 1`; la selección es una decisión de la sesión, no un cambio de payload.
- Tests: `commands::sync::tests` (filtrado, selección vacía, UI-only) y `lib/sync.test.ts` (receptor).

## UI Android

Antes de `scan()`:

1. `checkPermissions()`.
2. Si el estado es `prompt`, `requestPermissions()`.
3. Solo con `granted` se abre `scan({ windowed: false, formats: [QRCode] })`.
4. Si el permiso quedó denegado/bloqueado, el botón **Abrir Ajustes** llama `openAppSettings()` del plugin de cámara.

El código manual y el ticket/URL avanzada quedan siempre visibles como fallback.

## Tests

- Rust: alfabeto, token 128 bits, ticket round-trip, versión/host/puerto inválidos, límite de payload, schema.
- Integración loopback: servidor temporal + `reqwest`, token incorrecto 403, primera descarga 200, segunda no entrega payload.
- Frontend: parser de ticket, normalización de código, conflictos y orden de estados.
- Hardware: escaneo real, QR vencido, código incorrecto, permiso bloqueado y transferencia en ambos sentidos.

## Descubrimiento por código (0.9.7)

- El emisor escucha UDP `47823` y responde con el **ticket** completo; el `host` primero es el de la misma /24 que quien preguntó (`ticket_for_peer`). En 0.8.0–0.9.6 respondía con la URL HTTP sin token y el receptor la descartaba: el código nunca funcionó.
- El receptor (`discovery_targets`) envía la sonda a `255.255.255.255`, al broadcast de cada /24 propia y en unicast a cada host de esa /24, una ronda por segundo durante 6 s. Motivo: Windows manda el broadcast global por un solo adaptador (con Tailscale o un 169.254 suele ser el equivocado) y muchas Wi-Fi Android descartan broadcasts. `ConnectionReset` (ICMP de hosts sin la app, en Windows) se ignora.

## Errores

`AppError::Sync(code)` serializa `{ kind: "sync", message: <code> }`. El frontend (`syncErrorKey`) lo traduce con `settings.sync_errors.<code>`; `http` → `unreachable`; lo desconocido → `generic`. El detalle técnico va al log (`tracing::warn!(code, detail, "sync failed")`), nunca a la UI. El estado de sesión (`SyncSessionStatus.error`) también lleva un código.

Códigos: `code_invalid`, `ticket_invalid`, `version_mismatch`, `no_answer`, `discovery_failed`, `unreachable`, `token_rejected`, `not_available`, `already_used`, `expired`, `peer_error`, `too_large`, `corrupt`, `crypto`, `interrupted`, `no_lan`, `server_failed`, `session_not_found`, `nothing_selected`, `team_invalid`.

## Logs

Solo lo que sirve para diagnosticar: direcciones anunciadas (`sync session announces these addresses`), inicio de envío con contadores, número de destinos de la búsqueda y quién respondió, cada dirección inalcanzable con su error, el estado HTTP del par, intentos con token incorrecto, la entrega del bundle con la IP del receptor y el bundle recibido (equipos, ajustes, versión del par).

## Tests 0.9.7

- `sync_by_code_finds_the_sender_and_fetches_the_bundle`: servidor + descubrimiento reales en loopback (reproduce el bug del código).
- `fetch_tries_the_alternative_hosts_when_the_first_fails`, `lan_addresses_skip_vpn_and_link_local…`, `discovery_reaches_the_subnet_even_without_broadcast`, `the_code_reply_puts_the_prober_subnet_first`, `errors_are_codes_the_ui_translates`.
- `syncParser.test.ts` usa el ticket exacto que escribe `format_ticket` (v3 + `alt`).
- Red real: `cargo test --lib live_lan_sync -- --ignored --nocapture` (anuncia, descubre por barrido y descarga por la IP LAN).
