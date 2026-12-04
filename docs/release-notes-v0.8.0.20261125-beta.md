# VGC Reporter 0.8.0.20261125-beta

Versión centrada en **datos confiables** y en que las pestañas sean espacios de
trabajo reales. Los porcentajes de Métricas dejan de mostrar valores imposibles,
las fechas separan regulación, temporada y datos analizados, cada pestaña conserva
su estado sin recargar y el sync LAN pasa a viajar cifrado.

## Cambios

- **Métricas con una semántica única y documentada.** Dos bases explícitas: **equipos** (uso de la especie, win rate, top cut) y **apariciones** (ítems, movimientos, habilidades, naturalezas, tera y compañeros de cada especie). Ningún porcentaje puede salir de 0–100. Sneasler ya no muestra Acrobatics 824.5 %.
- **Denominadores reales.** El agregador cuenta sets por especie en lugar de inferirlos, y cada fuente se normaliza a la base de su lista antes del merge: Limitless publicaba cuota de slots y Pikalytics/Champteams cuota de sets.
- **Orden antes de truncar.** Las listas se ordenan por uso y después se recortan; antes se cortaban por orden alfabético sobre un `BTreeMap` y “top 5” era “los 5 primeros por letra”.
- **Conteos verificados.** `teams_analyzed` reemplaza los conteos que sumaban especies o equipos de forma ambigua, y la fuente primaria de equipos es siempre una que reporta equipos reales.
- **Nada se esconde en el frontend.** Se elimina el filtro que descartaba filas con más de 100.5 %.
- **Tres rangos de fecha.** Regulación (vigencia oficial), Temporada (M-8) y **Datos analizados** (primer y último día UTC con datos reales). Los rangos oficiales se muestran en hora local y los datos nunca son futuros.
- **Una sola tarjeta de fechas** en Novedades, Métricas y Regulación; se elimina la duplicación que mostraba dos rangos distintos en la misma vista.
- **Pestañas independientes de verdad.** Cada pestaña mantiene su vista montada: sub-pestaña, calendario abierto, filtros, paginación y scroll sobreviven al cambio, sin recargar.
- **Reproducción por pestaña.** La pestaña inactiva se pausa y no emite audio; al volver se reanuda solo lo que estaba sonando. El mini sigue siendo exclusivo de la pestaña activa.
- **Torneos recientes oficiales:** toda la fila abre el detalle del jugador, con Enter y Espacio, y el chevron no hace doble toggle.
- **En vivo, variante A:** un destacado grande y un rail lateral con los demás directos; las últimas transmisiones mantienen su grilla.
- **Últimas transmisiones alineadas:** misma altura de título, pie anclado y sin saltos al cargar miniaturas.
- **Stats del Pokémon:** los dos más altos y los dos más bajos se destacan con color, flecha y texto para lectores de pantalla, con leyenda.
- **Pokédex:** el selector de Orden usa el control segmentado compartido y el texto activo pasa a `--text`; nuevo test de contraste WCAG AA en los nueve temas.
- **Navegación móvil:** tres posiciones — **abajo centrada**, **libre** y **en la barra superior**— más un slider de tamaño propio (90–120 %) que no depende del tamaño de fuente. Apagar el dock ya no esconde los controles: los mueve al navbar.
- **Seguridad:** CSP estricta sin scripts inline, capability mínima y **sync v3 cifrado con AES-256-GCM**, token en cabecera, comparación en tiempo constante y tope de transferencia.

## Notas

- El protocolo de sync sube a **v3**: las versiones anteriores de la app no pueden emparejarse con esta. El usuario debe actualizar ambos dispositivos.
- El orden de los porcentajes globales puede cambiar respecto de 0.7.0 porque ahora siguen una única base documentada.
- Una pestaña inactiva no reproduce audio por diseño.

## Verificación

- 456 tests Rust, 229 tests frontend, `clippy -D warnings`, `cargo fmt --check` y `check-locales` en verde.
- Validación visual en 1440×900 y 390×844.
