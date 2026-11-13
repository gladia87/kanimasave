# ADR-0002 · Escena Three.js del recinto

Estado: aceptada · 10/11/2026

## Decisión

- Motor 3D en un paquete independiente de framework (`packages/scene`, clase `KanimaSaveScene`) que usan el panel (`SceneCanvasComponent`) y la PWA (vista opcional).
- **Geometría procedimental low-poly** (sin GLB): cada edificio, bloque de boxes y personaje se fusiona en una sola geometría con color por vértice (1 draw call por objeto). Árboles con `InstancedMesh`. Resultado típico: ~110–230 draw calls con 100 perros.
- `OrthographicCamera` isométrica, `OrbitControls` limitados (azimut ±43°, polar 35°–66°, zoom 0,9–7, pan acotado al recinto). Ratón: izquierdo desplaza, derecho rota. Táctil: un dedo desplaza, dos dedos zoom/rotación.
- **Manifest versionado** (`SceneManifest`): única fuente de coordenadas. Los datos de negocio solo aportan `locationId`/`sceneKey`; los boxes reales sin `sceneKey` válida ocupan slots libres y el resto se muestran como «demo».
- **Render bajo demanda**: el bucle solo corre si hay animación (paseos, alertas críticas, transiciones); 60 FPS máx. en calidad alta, 30 en baja; se pausa si la pestaña o el canvas no son visibles. `devicePixelRatio` acotado.
- **Paseos ilustrativos**: los perros `ON_WALK` recorren rutas decorativas; la posición es determinista a partir de la hora de inicio. Rótulo permanente: «Representación del estado del paseo (no es localización GPS)».
- **Etiquetas HTML** (`<button>`) ancladas a objetos 3D, con anti-solape greedy por prioridad (emergencia > pendiente > paseo > box), icono + texto (nunca solo color) y navegables con teclado.
- **Selección** por raycasting con IDs de dominio (`userData`), priorizando perros/paseadores sobre volúmenes de box.
- **Fallback 2D** (`ZonePlanComponent`): automático sin WebGL o ante pérdida de contexto, y elegible por el usuario (preferencia guardada).
- `dispose()` libera renderer, controles, listeners, geometrías, materiales y texturas.

## Consecuencias

- Sin dependencias de modelos externos ni presupuesto GLB en el MVP (0 MB). Si llegan modelos, `GLTFLoader` encaja en los builders por tipo.
- La identidad nunca se deduce del color del modelo: los abrigos son decorativos y deterministas por id.
