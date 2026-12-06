## Correcciones

- **Meta se quedaba cargando.** Con M-D, Labmaus aportó de golpe más de mil equipos y la app descargaba un pokepaste por cada uno, en serie: minutos en escritorio y, en Android, nunca terminaba. Ahora usa los pastes ya guardados, descarga unos pocos nuevos en cada carga y toma las especies del catálogo de Labmaus, así que todos los equipos cuentan desde la primera vez.
- **Meta más rápida en frío:** las fuentes se consultan en paralelo y ya no se pregunta a Smogon por el mes en curso, que todavía no se publica. La primera carga pasó de varios minutos a unos 40 segundos; después es instantánea.
- **Coach IA recuerda el último modelo.** Al abrir el Coach se volvía a elegir el primer modelo del catálogo y se guardaba encima de tu elección.
- **Docs:** el changelog de la app ahora incluye la versión 0.9.0.

## Descarga

- Windows 10/11 (en-US): `VGC.Reporter_0.9.1_x64_en-US.msi`
- Windows 10/11 (es-ES): `VGC.Reporter_0.9.1_x64_es-ES.msi`
- Android 7+ (arm64): `VGC.Reporter_v0.9.1.20261206-beta_android.apk`
- Updater: `latest.json`

### SHA-256

- MSI en-US: `75b8abe1de86351843db03c481ad0cb9c8acc9225cd991167d7e9a7bddb77ab`
- MSI es-ES: `63829d60c4d13359504be81db06f6b75847e09d720c98d19ddb0d4a0e5ed501f`
- APK arm64: `721d3f5eda44f8b7044fe4f9e1c50cdcadfbffa2935736beca0fc081cf1b98d8`

> Beta sin firma Authenticode en Windows. SmartScreen → Más información → Ejecutar de todas formas.
