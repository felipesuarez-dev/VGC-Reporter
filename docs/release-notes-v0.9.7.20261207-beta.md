# VGC Reporter 0.9.7.20261207-beta

Sincronización LAN reparada (rota desde 0.8.0, commit `46e896c`).

## Correcciones

- QR: `lib/sync.ts` exigía ticket `v=1` y Rust emite `v=3`; el parser TS ya no
  valida versión (lo decide Rust) y no usa `new URL`.
- Código: `serve_discovery` respondía con la URL sin token; ahora responde con
  el ticket (`ticket_for_peer`). Test e2e `sync_by_code_finds_the_sender_and_fetches_the_bundle`.
- Errores: `AppError::Sync(code)` + `settings.sync_errors.*` en 5 idiomas.

## Cambios

- `lan_addresses()` (ruta del SO + IPv4 privadas, sin VPN/link-local) y
  `alt_hosts` en el ticket (`&alt=`); `fetch_bundle` prueba cada host.
- `discovery_targets`: broadcast global + broadcast /24 + barrido unicast /24.
- Logs de diagnóstico de sync; Regla 11 en `CLAUDE.md`.
