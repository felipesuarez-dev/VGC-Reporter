# VGC Reporter 0.9.4.20261206-beta

El Coach construye en Ejecutar el equipo que propuso en Planificar y lo deja en
Equipo en construcción con su nombre.

## Cambios

- **Equipo del Coach:** equipo nuevo con el nombre de la IA (sin heredar id ni
  nombre del equipo cargado); el panel lo muestra al construirlo y, al guardar,
  queda enlazado.
- **Validación de SP:** `StatPointsInvalid` (32 por stat, 66 en total).

## Correcciones

- **Regulación correcta:** `update_team` valida contra la regulación en vigor.
- **SP cuentan como repartidos:** fin del bucle de «EVs sin asignar»; aviso al
  modelo si reenvía el mismo equipo con el mismo error.
- **`validate_team` tolerante** y esquema detallado de las herramientas de equipo.
- **Ronda final** con instrucción de responder y aviso si el modelo termina vacío.
- **Prompts:** Planificar valida antes de proponer; Ejecutar construye el plan
  tal cual, cambia lo mínimo y nombra el equipo.
