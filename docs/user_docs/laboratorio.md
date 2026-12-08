# Laboratorio

El **Laboratorio** enfrenta tu equipo con un rival y calcula el matchup completo: daño, daño recibido, orden de turno y plan de cuatro a llevar con dos leads. Usa `@smogon/calc` a nivel 50 y respeta objetos, habilidades, naturalezas, SP y campo.

```mermaid
flowchart LR
  MY["Mi equipo"] --> MATCH["Matriz 6x6"]
  RIV["Rival"] --> MATCH
  FIELD["Campo"] --> MATCH
  MATCH --> PLAN["Plan 4 + 2"]
  MATCH --> COACH["Coach IA"]
  PLAN --> COACH
```

## Mi equipo y rival

El Laboratorio tiene dos lados independientes: **Mi equipo** y **Rival**. La matriz compara el equipo de la izquierda contra el de la derecha; el rival es el equipo de prueba, no un segundo análisis tuyo. El botón central **VS** intercambia ambos lados si quieres invertir el matchup.

Cada lado puede venir de la misma lista de fuentes:

- **Borrador**: el equipo que estás editando ahora en el Constructor. Se actualiza solo cuando cambias un slot.
- **Guardado**: cualquiera de tus equipos de Mis equipos.
- **Top del meta**: los equipos con mejor resultado de la fuente primaria. El selector muestra torneo y jugador.
- **Oficial**: los Top 8 de los últimos torneos oficiales de PokéBase.
- **Amenazas**: los seis Pokémon más usados de la regulación con su set más común (todas las fuentes fusionadas). El reparto de SP es estimado. Sirve para probar tu equipo contra el meta real.
- **Paste de Showdown**: pega un equipo y el Laboratorio lo importa con sus sets.
- **Manual**: elige hasta seis especies y activa **Completar sets probables** para rellenar objeto, habilidad, naturaleza y movimientos con el primer set publicado.

Los equipos con decklist usan sus sets reales. Los equipos sin decklist usan un set probable: la app lo indica para que no confundas una estimación con una lista confirmada. Cada tarjeta muestra la regulación, la temporada y cuántos slots están completos.

## Matriz

- La marca **«Te deja KO antes»** señala los cruces donde el rival gana el 1 contra 1.
- En el teléfono, la columna «Nuestro / suyo» queda fija y puedes deslizar hasta dejar **cualquier rival (del 1 al 6)** junto a ella; el scroll encaja columna por columna.


La matriz cruza tus seis miembros con los seis del rival.

- **Filas**: tu equipo.
- **Columnas**: el rival.
- **Celda**: el mejor daño que puedes hacer, el daño máximo que recibes y quién mueve primero.
- **Porcentaje**: es el máximo del mejor movimiento, no un promedio.
- **KO seguro / KO posible**: seguro si hasta la tirada mínima tumba; posible si solo la máxima llega.
- **Quién mueve primero**: primero cuenta la prioridad del mejor movimiento (Fake Out, Sucker Punch, Grassy Glide en Campo de Hierba…) y después la Velocidad, Viento Afín y Espacio Raro.
- **Movimiento ilegal**: se descarta. Nunca se muestra un 0 % falso.

La cabecera y la primera columna quedan fijas al hacer scroll. La leyenda explica los colores y el orden de turno.

## Campo

Los interruptores de campo se aplican a todo el cálculo:

- **Viento Afín nuestro** y **Viento Afín del rival**: duplican la velocidad del lado correspondiente.
- **Espacio Raro**: invierte el orden de velocidad sin cambiar el valor de la estadística.
- **Intimidación**: baja el Ataque del lado contrario salvo que tenga Cuerpo Puro, Foco Interno, Despiste, Ritmo Propio, Intrépido o similares; Tenacidad (Competitive) sube el Ataque Especial y Competitivo (Defiant) el Ataque.

El orden de turno de la matriz y de la tabla final usa estos modificadores.

## Plan

Desde la 0.10.0, los **leads** se eligen pensando en el turno 1: un Pokémon al que los leads probables del rival dejan KO antes de actuar, o al que dejan KO sin que pueda devolver el KO, no se ofrece como lead (sí puede entrar después). Cada Pokémon del plan dice **a quién gana** y **de quién cuidarse**. Un rival con Herbogénesis cuenta su Campo de Hierba en el turno 1, aunque el campo esté sin terreno, así que su Fitoimpulso cuenta con prioridad.


El plan elige cuatro Pokémon para llevar y dos leads.

- Prioriza el daño que puedes hacer, el daño que recibes y la ventaja de velocidad.
- Solo una Mega puede megaevolucionar por combate. Si llevas dos piedras, el plan elige una. La Mega se reconoce por la piedra real de la especie: Eviolite o Meganium no cuentan.
- El daño se cuenta hasta 100 %: un golpe exagerado contra un solo rival no pesa más que varios intercambios buenos.

### Lo que probablemente trae el rival

Si el rival tiene más de cuatro Pokémon, el Laboratorio estima sus 4 y sus 2 leads como en la vista previa del combate. Combina cómo le va a cada uno contra tu equipo, cuánto se usa en el meta y con qué frecuencia aparece junto al resto de su equipo. Es una estimación, no una lectura del rival. La tabla de orden de turno usa esos cuatro probables.
- Los reservas se muestran aparte de los leads.

## Orden de turno

La tabla final muestra, por lead, el orden de turno y el daño esperado. Sirve para detectar si tu lead gana la carrera de velocidad o si necesita Viento Afín para moverse primero.

## Analizar con el Coach

El botón **Analizar con el Coach** abre una conversación con todo el contexto ya cargado:

- Tu equipo y sus sets.
- El rival y su procedencia.
- El campo configurado.
- El plan de cuatro + dos.
- La matriz de daño y el orden de turno.

El Coach no vuelve a preguntar esos datos. Si no hay una API key configurada, la app te lleva a Ajustes → Proveedores.

## Requisitos

- Una regulación activa con roster cargado.
- Al menos un miembro con especie en tu equipo.
- Al menos un miembro en el rival para ver la matriz.
- La Pokédex local descargada para los sprites y los tipos.
