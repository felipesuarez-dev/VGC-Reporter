## Correcciones

- **El Coach construye el equipo que propuso.** En Ejecutar validaba contra la regulación del borrador o la fijada en el Dashboard (por ejemplo M-C) en vez de la vigente, así que marcaba como ilegales a Pokémon del plan (Heatran, Regieleki) y los cambiaba por otros. Ahora valida siempre contra la regulación en vigor y construye el plan tal cual, cambiando solo lo imprescindible.
- **Sin bucles de «EVs sin asignar».** Los SP de Champions no contaban como repartidos: cada intento fallaba igual y el Coach repetía la misma llamada hasta agotar sus herramientas. Ahora cuentan, y si el modelo reenvía lo mismo con el mismo error se le avisa que cambie de estrategia.
- **«Validar equipo» entiende al modelo.** Rechazaba casi cualquier forma de enviar el equipo; ahora acepta las habituales y el esquema de la herramienta detalla cada campo.
- **Nunca una respuesta en blanco.** Al agotar las herramientas, el Coach responde qué quedó hecho, qué falta y por qué.
- **Planes legales.** En Planificar, el Coach valida el equipo antes de proponerlo (por ejemplo, no repite Banda Focus).

## Descarga

- Windows 10/11 (en-US): `VGC.Reporter_0.9.3_x64_en-US.msi`
- Windows 10/11 (es-ES): `VGC.Reporter_0.9.3_x64_es-ES.msi`
- Android 7+ (arm64): `VGC.Reporter_v0.9.3.20261206-beta_android.apk`
- Updater: `latest.json`

### SHA-256

- MSI en-US: `90aad7adbdd155d39218f5dc90eef32c335e3a10caa6069331cc149f2a8af4a7`
- MSI es-ES: `d95f6bb6a7edf123dd64984bade39f9fdbda57cdf8b62ec475feb0fdb86b80ce`
- APK arm64: `e8f5a84bf5486b3b10e8c3271b1eb53c244cc720d70965e79e00a85ef610ea3f`

> Beta sin firma Authenticode en Windows. SmartScreen → Más información → Ejecutar de todas formas.
