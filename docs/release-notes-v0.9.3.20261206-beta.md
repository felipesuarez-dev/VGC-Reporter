# VGC Reporter 0.9.3.20261206-beta

El Coach construye en Ejecutar el equipo que propuso en Planificar.

## Correcciones

- **Regulación correcta:** `update_team` valida contra la regulación en vigor,
  no la del borrador ni la fijada en el Dashboard.
- **SP cuentan como repartidos:** fin del bucle de «EVs sin asignar»; aviso al
  modelo si reenvía el mismo equipo con el mismo error.
- **`validate_team` tolerante** y esquema detallado de las herramientas de equipo.
- **Ronda final** con instrucción de responder y aviso si el modelo termina vacío.
- **Prompts:** Planificar valida antes de proponer; Ejecutar construye el plan
  tal cual y cambia lo mínimo.
