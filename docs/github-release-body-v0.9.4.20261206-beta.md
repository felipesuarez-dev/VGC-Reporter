## Novedades

- **El equipo del Coach, a la vista y con nombre.** Lo que construye en Ejecutar aparece al instante en *Equipo en construcción* con el nombre que le puso la IA, como equipo nuevo. Ya no reutiliza el nombre ni el id del equipo que tenías cargado, así que guardarlo no pisa otro equipo. Una vez guardado, los cambios siguientes actualizan ese mismo equipo.
- **Validación de SP.** La validación de equipos revisa los SP de Champions: máximo 32 por stat y 66 en total.

## Correcciones

- **El Coach construye el equipo que propuso.** En Ejecutar validaba contra la regulación del borrador o la fijada en el Dashboard (por ejemplo M-C) en vez de la vigente, así que marcaba como ilegales a Pokémon del plan (Heatran, Regieleki) y los cambiaba por otros. Ahora valida siempre contra la regulación en vigor y construye el plan tal cual, cambiando solo lo imprescindible.
- **Sin bucles de «EVs sin asignar».** Los SP no contaban como repartidos: cada intento fallaba igual y el Coach repetía la misma llamada hasta agotar sus herramientas. Ahora cuentan, y si el modelo reenvía lo mismo con el mismo error se le avisa que cambie de estrategia.
- **«Validar equipo» entiende al modelo.** Rechazaba casi cualquier forma de enviar el equipo; ahora acepta las habituales y el esquema de la herramienta detalla cada campo.
- **Nunca una respuesta en blanco.** Al agotar las herramientas, el Coach responde qué quedó hecho, qué falta y por qué.
- **Planes legales.** En Planificar, el Coach valida el equipo antes de proponerlo (por ejemplo, no repite Banda Focus).

## Descarga

- Windows 10/11 (en-US): `VGC.Reporter_0.9.4_x64_en-US.msi`
- Windows 10/11 (es-ES): `VGC.Reporter_0.9.4_x64_es-ES.msi`
- Android 7+ (arm64): `VGC.Reporter_v0.9.4.20261206-beta_android.apk`
- Updater: `latest.json`

### SHA-256

- MSI en-US: `e2290528549e66906e9bf3a698c4f16e5dd728d1ddfe35ccb20763dae1239c67`
- MSI es-ES: `189a39b7ae62d3676aaf753d1ca65396e8f3e3c1c636f5a051e0b33982e2a71f`
- APK arm64: `a5089f5f3e2565749256da53262553daa81e3db38f2b9eab1d6564aff6bb28c4`

> Beta sin firma Authenticode en Windows. SmartScreen → Más información → Ejecutar de todas formas.
