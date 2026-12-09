# Ajustes

Ajustes reúne las preferencias de la app. Todas las secciones y subsecciones
son **colapsables**; la barra superior permite **Expandir todo** / **Contraer
todo** y el estado se recuerda entre sesiones.

## Novedades de la 0.10

- **Idioma**: **Español (Latinoamérica)** 🇨🇱 es el idioma por defecto, con los nombres oficiales LatAm. Quien tenía «Español» pasa a LatAm una sola vez al actualizar; «Español (España)» sigue en el selector de idioma.
- **Candados de stats** (General): Bloqueados al abrir, Recordar o Sin candados. Ver [Constructor](./constructor-equipos.md).
- **Discord** (General, solo escritorio): muestra el logo de VGC Reporter y la pantalla que usas en tu actividad de Discord. Solo un texto genérico («Armando un equipo»), nunca nombres de equipos ni notas, y dos botones: «Ver en GitHub» y «Descargar la app» (Discord a veces no te muestra tus propios botones; los demás sí los ven). Necesita Discord abierto en el PC.

## Grupos

- **General**: idioma, tamaño de fuente, zona horaria y país local. Por defecto
  los filtros de país muestran **todos los países**. Activa **Filtrar por mi
  país automáticamente** para que próximos torneos, calendario, torneos
  recientes, Top Equipos y clasificaciones abran filtrados por tu país local
  (solo si hay datos de tu país; si no, muestran todos). Elegir un país a mano
  en cualquier filtro siempre se respeta.
- **Widgets y navegación**: widgets flotantes, calendario, tablas rápidas y
  navegación mobile.
- **Directos y pantallas**: reproducción al cambiar de página y lista editable de
  pantallas de YouTube (máximo 12).
- **Datos y fuentes**: formato/regulación preferida, sincronización del catálogo,
  auto-seguir la regulación activa, aviso de regulación nueva y overrides
  avanzados por fuente.
- **Proveedores**: API key del Coach por proveedor, modelo, esfuerzo y uso.
  Es el único lugar para colocar, reemplazar o quitar una key.
- **Sincronización**: QR/código, envío y recepción selectiva.
- **Avanzado**: enlaces externos, diagnóstico, logs y disclaimer.

**Otras fuentes** incluye Labmaus, Pikalytics, PokéBase, Pokémon Zone, PokéData,
Porygon Labs, Champions Lab y Limitless. Debajo de la lista aparece el aviso
legal: son sitios externos no afiliados, patrocinados ni respaldados por The
Pokémon Company International, Nintendo, Creatures Inc. ni GAME FREAK Inc.

## Widgets flotantes

- **Agrupar widgets flotantes** está activo por defecto. Las tablas, el
  calendario y la flecha de volver arriba comparten un **único rail vertical**
  con el mismo tamaño, borde y separador.
- El botón de **3 puntos** despliega los widgets con animación y se transforma en
  **X**; al cerrarlo bajan y se desvanecen.
- **Esquina del rail**: abajo a la derecha (por defecto) o abajo a la izquierda.
- En mobile el rail se coloca **por encima del dock de navegación** para que
  ambos convivan sin taparse.
- Desactivar la agrupación muestra cada widget en su propio botón, sin cambiar
  el rail ni la flecha.
- En reposo (unos segundos sin tocarlos), el rail de widgets y el dock de navegación vuelven a ser semitransparentes; al tocarlos se ponen opacos.

## Calendario

- **Anclado en barra de título**: el botón del calendario aparece en el titlebar
  de escritorio y abre el panel desde ahí.
- **Widget flotante**: se une al rail de widgets; no tiene esquina ni posición
  independiente.

## Tablas rápidas

- **Anclado en barra de título**: muestra el botón de Tablas en el titlebar; el
  atajo sigue disponible.
- **Widget flotante** (por defecto): las tablas se unen al rail de widgets.
- **Pestaña inicial**: Tipos o Naturalezas.
- **Atajo de teclado**: haz clic en el grabador y pulsa la combinación. `Ctrl+T`
  abre y cierra; `Esc` cancela y `Retroceso` restaura `Ctrl+T`.
- El modo **Pantalla grande / Landscape** amplía las celdas para uso táctil.

## Navegación mobile

- **Activar navegación flotante**: activo por defecto en la app Android. Sustituye los
  botones de atrás/adelante/lupa del topbar; el topbar conserva menú, título,
  tema e idioma. En escritorio no se monta.
- **Posición**: fija abajo centrada (por defecto) o libre arrastrable con el
  asa de la derecha. No hay opción de esquina.
- **Restablecer posición**: devuelve el dock libre al centro inferior.
- El dock incluye historial, búsqueda y la hoja de **vistas abiertas** con
  accesos a todas las secciones. En escritorio no se muestra.
- El dock en modo libre no se puede arrastrar bajo la barra de estado ni la de gestos del teléfono.
- Al navegar, el menú lateral se cierra solo; abrir Docs ya no deja un velo encima.

## Reproducción

- **Reproducción al cambiar de página**: **Detener el video** cierra el directo
  al salir de Novedades dentro de la misma pestaña; **Mini-reproductor en la
  esquina** (por defecto) lo mantiene visible mientras navegas. La elección se
  guarda y se aplica a cada pestaña.
- Cada pestaña conserva sus propios reproductores: un directo encendido en una
  pestaña no se reutiliza en otra. Al cerrar la pestaña se cierran sus videos.
- Puedes encender varios tiles en la misma pestaña; cada uno tiene su propio
  reproductor, su botón **Detener** y su mini si sales de la página.
- El mini se coloca a la izquierda del rail de widgets (encima del dock en
  mobile) y permite cerrar el video o abrirlo en YouTube.
- Los reproductores se cargan de forma diferida y muestran un spinner grande;
  así entrar a Novedades no bloquea la interfaz.

## Coherencia visual

Ajustes usa un solo lenguaje de controles en toda la app:

- **Switch** para preferencias on/off.
- **Control segmentado** para elegir entre opciones excluyentes (posición,
  pestaña inicial, reproducción, conflictos de sync).
- **Checkbox** solo para listas de selección múltiple o confirmaciones.
- **Select** de 36 px para listas largas.

Los ajustes que se comparten por sincronización muestran nombres humanos
(“Labmaus · Regulación M-C”), nunca claves técnicas. El slider de tamaño de
fuente tiene pista de progreso y anillo de contraste en todos los temas. Dentro
de cada card, una línea fina separa las opciones; no se dibuja sobre acciones
como “Abrir tablas rápidas”.

## Proveedores

- **Ancho del contenido**: **Con márgenes** mantiene la columna centrada; **Todo el ancho** elimina los bordes laterales y usa la ventana completa. La vista previa muestra ambos casos. Docs conserva su propio diseño.
- **Proveedor**: catálogo con OpenCode Go, OpenAI, Anthropic, Google Gemini,
  OpenRouter, OpenCode Zen, DeepSeek, xAI, Mistral, Groq, Together, Fireworks,
  NVIDIA NIM, Cerebras, SambaNova, Hyperbolic, Nebius, DeepInfra, SiliconFlow,
  Moonshot/Kimi, Qwen, MiniMax, Novita, Z.AI (GLM) y Hugging Face. Para cualquier otro
  servicio OpenAI-compatible se elige **Otro** y se pega su URL base.
- **API key por proveedor**: cada proveedor guarda su propia key; cambiar de
  proveedor no borra las demás. OpenCode Go se valida contra `/usage`; el resto
  contra `/models`. Si el proveedor rechaza la key, el mensaje lo dice tal cual.
- **Almacenamiento**: Keychain del sistema en escritorio; almacenamiento privado
  de la app en Android.
- **Modelo y esfuerzo**: solo se ofrecen modelos de chat con tool calling; los
  de código, embeddings, guardrails o detección (por ejemplo los que NVIDIA NIM
  lista junto a los de chat) se descartan. El esfuerzo se oculta si el modelo
  no declara niveles de razonamiento.
- **Uso**: tres barras (diario, semanal y mensual) con el porcentaje una sola vez
  y la fecha de reinicio. Solo OpenCode Go publica las tres ventanas.
- **Eliminar clave**: pide confirmación, borra la credencial y deja el proveedor
  desconectado; también desactiva una variable de entorno de desarrollo para ese
  proveedor.
- Las variables de entorno son solo un fallback de desarrollo; no sustituyen la
  configuración del usuario. Se lee el nombre documentado de cada proveedor
  (`OPENCODE_GO`, `OPENAI_API_KEY`, `OPENROUTER_API_KEY`, `NVIDIA_API_KEY`…) y
  algunos alias comunes: `OPEN_ROUTER` para OpenRouter, `NVIDIA_NIM_API_KEY` o
  `NGC_API_KEY` para NVIDIA, `GOOGLE_API_KEY` para Gemini y `CLAUDE_API_KEY`
  para Anthropic.

### Orden, modelos gratis y preferencias

- El combo **Proveedor** muestra primero los **Conectados** (con badge **Conectado**) y después los **Sin conectar**.
- En el Coach, los modelos sin costo llevan el badge **Gratis** y aparecen primero: los `:free` de OpenRouter y todo el catálogo de **NVIDIA NIM** (plan de desarrollador, con límites de uso). Los gratis de OpenCode Zen solo funcionan dentro de la app de OpenCode.
- El **modelo** y el **esfuerzo** se recuerdan por proveedor. En ambos combos la opción elegida va arriba, marcada con la estrella y separada por una línea, igual que el idioma y el tema.
- Variables de entorno aceptadas para desarrollo: el nombre documentado de cada proveedor y alias como `OPEN_ROUTER`, `NVIDIA` u `OPENCODE_GO`.


## Sincronización

El emisor elige equipos, grupos de ajustes y preferencias de UI antes de crear
la sesión. El receptor elige qué importar del subconjunto recibido. Los
conflictos de nombre se resuelven solo sobre los equipos marcados.
