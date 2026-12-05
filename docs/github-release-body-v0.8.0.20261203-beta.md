## Novedades

- **Regulación M-D completa:** roster oficial con sus formas regionales y alternativas, **objetos oficiales del set** (todas las Mega Piedras) y **Megas elegibles** reconstruidas: las de M-C que siguen siendo legales más **Latias, Latios, Heatran y Tatsugiri**.
- **Solo nuevos en esta regulación:** en Pokémon elegibles, activado por defecto cuando el set trae especies nuevas (en M-D: los Regis, Latias, Latios, Heatran, Dondozo, Tatsugiri y más). Se desactiva para ver el roster completo.
- **Aviso de regulación nueva:** notificación del sistema en escritorio y Android cuando aparece un set nuevo. Se configura en **Ajustes → Regulaciones**, con botón **Probar**; en Android el permiso se pide al activarlo.
- **Pokédex:** opción **Primero los de la regulación actual**, desactivada por defecto, que sube los elegibles sin ocultar el resto.
- **Filtro de país opcional:** Top equipos, torneos y clasificaciones muestran todos los países por defecto. **Ajustes → General → Filtrar por mi país automáticamente** lo vuelve a activar.
- **Fuentes verificables:** infovgc como fuente primaria (uso, win rate, WR ajustado, Top 8 y cores con muestra y fecha); MetaVGC y Pokéos lado a lado, sin promediar poblaciones. Una fuente que describe otra regulación se muestra, pero no mueve los números.
- **Página Meta:** Uso, Cores, Comparar fuentes y Procesamiento, con win rate y procedencia en cada panel.
- **Calculadora de Velocidad:** SP, naturaleza con buscador, Viento Afín, Pañuelo, parálisis, Bolsa Inerte, Espacio Raro y SP necesarios para superar o quedar bajo un rival.
- **Laboratorio:** tu equipo contra un rival top, oficial, pegado o manual; matriz 6×6, plan de 4 + 2 leads, orden de turno y envío al Coach con todo el contexto.
- **Constructor ampliado:** stats finales, vista previa de Mega, auditoría de roles, cobertura, velocidad, legalidad, plan y notas.
- **Coach IA multi-proveedor:** OpenCode Go, OpenAI, Anthropic, Gemini, OpenRouter, NVIDIA NIM y más; streaming, razonamiento, historial, herramientas y uso en barras. Cada proveedor guarda su propia API key en **Ajustes → Proveedores**.
- **Docs dentro de la app:** guías de usuario y documentación técnica con búsqueda, índice, diagramas y el changelog completo.
- **Guías 14 × 5 idiomas** con 9 secciones, fuentes y fecha de revisión.
- **Fechas separadas:** Regulación, Temporada y **Datos analizados** (UTC, nunca futuro) en una sola tarjeta.
- **Pestañas con estado propio:** cada pestaña conserva filtros, paginación, scroll y su reproducción.
- **Seguridad:** CSP estricta, permisos mínimos y **sync cifrado AES-256-GCM**.

## Correcciones

- **M-D mostraba solo a Meganium como Mega.** El roster oficial no trae formas Mega y el filtro aceptaba cualquier nombre que contuviera “mega”. Ahora las Megas se reconstruyen y Meganium ya no cuenta.
- **Sprites y especies nuevas de M-D.** Los nombres oficiales (“Raichu (Alolan Form)”, “Rotom (Heat Rotom)”) se traducen a los de la app: vuelven las imágenes y las formas regionales ya no aparecen como nuevas.
- **Constructor:** un equipo M-D con Mega (por ejemplo Mega Charizard Y o Mega Heatran) ya no se marca como ilegal.
- **Mega Tatsugiri** usa el arte de PokéBase porque Showdown no tiene su sprite.
- **Coach con otros proveedores:** Anthropic ya no responde “no devolvió modelos”; NVIDIA NIM ya no elige por defecto un modelo de código o de guardrails que no puede chatear; una key rechazada lo dice claramente.
- **Coach y variables de entorno:** además del nombre documentado se leen alias comunes (`OPEN_ROUTER`, `NVIDIA_NIM_API_KEY`, `GOOGLE_API_KEY`…).
- **Smogon** ya no consulta meses anteriores al inicio de la regulación (más de cien peticiones fallidas por carga en M-D).
- **Métricas:** ningún porcentaje fuera de 0–100, con denominadores reales por fuente y orden por uso antes de truncar.
- **Regulaciones:** M-D ya no lista frases del comunicado como si fueran Megas, y la regulación en vigor gana al aviso de la siguiente.

## Importante

- El protocolo de sync sube a **v3**: esta versión no se empareja con builds anteriores. Actualiza ambos dispositivos.
- Los avisos de regulación nueva funcionan mientras la app está abierta. La primera vez que abres la app solo registra los sets existentes, sin avisar.
- Hoy M-D tiene pocos datos de torneos: labmaus todavía no etiqueta torneos M-D y Smogon publica con un mes de atraso. El meta se irá completando solo.

## Descarga

- Windows 10/11 (en-US): `VGC.Reporter_0.8.0_x64_en-US.msi`
- Windows 10/11 (es-ES): `VGC.Reporter_0.8.0_x64_es-ES.msi`
- Android 7+ (arm64): `VGC.Reporter_v0.8.0.20261203-beta_android.apk`
- Updater: `latest.json`

### SHA-256

- MSI en-US: `502cb9755bf33787d1b1d1d44e019f5e8f938f5d04c350e7fcd5e14d56b7f4e4`
- MSI es-ES: `818d2eaa00060ffb62953298da7a89393001e9b665db24fdb27a0417e5adc8ce`
- APK arm64: `d88513dff6097797b075cd235fca0a66f7540e5e3ecdaf0f826b482d832e34f2`

> Beta sin firma Authenticode en Windows. SmartScreen → Más información → Ejecutar de todas formas.
