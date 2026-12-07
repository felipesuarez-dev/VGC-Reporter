## Correcciones

- **Sincronización por QR.** El teléfono rechazaba todo QR escaneado antes de conectarse: desde la 0.8.0 la app esperaba un formato de QR antiguo.
- **Sincronización por código.** El dispositivo que envía respondía sin la llave de la sesión y el que recibe descartaba la respuesta, así que el código nunca conectaba desde la 0.8.0.
- **Errores en inglés.** Los errores de sincronización salían en inglés aunque la app estuviera en otro idioma.

## Cambios

- **Encuentra el otro dispositivo.** El QR lleva todas las direcciones de tu red local y el receptor las prueba en orden. Se descartan VPN (como Tailscale) y adaptadores sin red, que antes podían quedar anunciados.
- **Código más robusto.** La búsqueda llega al otro dispositivo aunque la Wi-Fi o Windows bloqueen el broadcast.
- **Errores que se entienden.** Cada uno dice qué pasó y qué hacer (misma Wi-Fi, QR vencido, firewall del PC, versiones distintas…), en los 5 idiomas.
- **Registro técnico** de cada sincronización para diagnosticar problemas.

## Descarga

- Windows 10/11 (en-US): `VGC.Reporter_0.9.7_x64_en-US.msi`
- Windows 10/11 (es-ES): `VGC.Reporter_0.9.7_x64_es-ES.msi`
- Android 7+ (arm64): `VGC.Reporter_v0.9.7.20261207-beta_android.apk`
- Updater: `latest.json`

### SHA-256

- MSI en-US: `(se completa tras el build)`
- MSI es-ES: `(se completa tras el build)`
- APK arm64: `(se completa tras el build)`

> Actualiza **los dos dispositivos** a la 0.9.7: una app anterior no encuentra el código.
>
> Beta sin firma Authenticode en Windows. SmartScreen → Más información → Ejecutar de todas formas.
