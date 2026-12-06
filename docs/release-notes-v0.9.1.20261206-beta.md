# VGC Reporter 0.9.1.20261206-beta

Corrección rápida de 0.9.0, publicada el mismo día.

## Correcciones

- **Meta no terminaba de cargar**, sobre todo en Android. El arreglo de Labmaus
  de 0.9.0 sumó más de mil equipos de M-D y cada uno pedía su pokepaste en
  serie. Ahora se usan los pastes en caché, se descarga un presupuesto pequeño
  por carga (los mejores puestos primero) y las especies salen del catálogo de
  Labmaus. Las fuentes del meta se consultan en paralelo y Smogon ya no prueba
  el mes en curso.
- **Coach IA:** recuerda el último modelo usado por proveedor; antes se pisaba
  con el primero del catálogo al abrir la pantalla.
- **Docs:** el changelog incluye 0.9.0 y 0.9.1.
