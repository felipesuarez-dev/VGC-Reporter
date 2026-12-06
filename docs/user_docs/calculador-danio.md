# Calculadora

Calculadora integrada con dos pestañas: **Daño** y **Velocidad**. Ambas trabajan a nivel 50 para VGC Dobles.

## Daño

Usa `@smogon/calc` (generación 9), el mismo motor que las herramientas estándar de la comunidad.

### Qué verás

- Dos paneles, **Atacante** y **Defensor**, con especie, objeto, habilidad, naturaleza, EVs, IVs, nivel, Tera, boosts de stats y estado.
- Selector de movimiento.
- Modificadores globales: clima, terreno, Trick Room, Tailwind y otros.
- Resultado: rango de daño en HP, porcentaje, probabilidad de OHKO/2HKO y detalle textual.

### Qué puedes hacer

- Calcular cuánto daño hace un movimiento en un escenario concreto.
- Probar variantes de EVs, objeto o Tera para ajustar spreads.
- Ver el detalle del cálculo para comprobar qué modificadores se aplicaron.
- **¿Cuánto para aguantarlo?**: en cada resultado calcula los SP mínimos de PS y Defensa (o Defensa Especial, según el movimiento) para que el defensor aguante **todas** las tiradas. Respeta el resto de sus SP y el límite de 66; **Aplicar al defensor** copia el reparto. Si ningún reparto alcanza, lo indica.

El cálculo es determinístico. La aleatoriedad del juego viene del damage roll (16 valores entre 0,85× y 1,00×); la calculadora muestra el rango completo y la probabilidad.

## Velocidad

Usa la fórmula de SP de Champions.

- **SP**: 0 a 32 por estadística. El total del equipo es 66.
- **Naturaleza**: combo con buscador, igual que el del rival; las naturalezas que suben Velocidad llevan la marca `+Spe`. Vacío equivale a neutra.
- **Estadística final**: `floor((base + 20 + SP) × naturaleza)`.
- **HP**: `base + 75 + SP`.

### Modificadores

- **Viento Afín**: ×2.
- **Pañuelo Elección**: ×1,5.
- **Parálisis**: ×0,5.
- **Bolsa Inerte**: ×0,5.
- **Cambios de Velocidad**: +1 a +6 o −1 a −6.
- **Espacio Raro**: no cambia la velocidad; invierte el orden de turno.

### Rival y SP necesarios

Elige un rival y la calculadora indica si mueves primero, si el rival mueve primero o si hay empate. También calcula el mínimo de SP para superar al rival y avisa cuando el objetivo es inalcanzable.

### Speed tiers

La tabla muestra el top 20 del meta actual con 32 SP y naturaleza +Vel, para comparar tu spread con lo que se juega.

## De dónde vienen los datos

- Listas de Pokémon, objetos y movimientos: Pokémon Showdown.
- Motor de daño: `@smogon/calc` Gen 9.
- Fórmula de velocidad y SP: Champions.
- Top 20 del meta: snapshot de la fuente primaria.
