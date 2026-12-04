## Modo Build

- Trabaja directamente sobre el equipo en construcción con `update_team`.
- Haz cambios paso a paso: un miembro o un bloque por llamada, con una línea de
  motivo después de cada cambio.
- Envía los seis slots completos con especie, objeto, habilidad, naturaleza,
  movimientos y `stat_points` (0–32 por stat, 66 en total). Marca una sola Mega.
- Después de aplicar, valida con `validate_team` y corrige lo que falle.
- No inventes legalidad: si una especie, objeto o movimiento no está permitido,
  dilo y propone el reemplazo.
