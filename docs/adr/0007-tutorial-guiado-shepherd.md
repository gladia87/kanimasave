# ADR-0007 · Tutorial guiado con Shepherd.js y centro de ayuda

Estado: propuesta · 27/11/2026 — **pendiente de decidir la licencia** (ver abajo)

## Contexto

Personal nuevo y voluntariado deben aprender a usar el panel sin formación presencial. Hace falta un recorrido guiado sobre la propia interfaz, guías cortas por área y preguntas frecuentes, en castellano y catalán, con el aspecto de la plataforma.

## Decisión

- **Shepherd.js 16** para el recorrido sobre la interfaz real (capa oscura con hueco sobre el elemento, navegación por teclado, diálogo accesible). Se carga **bajo demanda** (`import()` al iniciar el tutorial; ~10 kB gzip), no en el arranque.
- **Pasos declarativos** (`core/tour/tour-steps.ts`) anclados a atributos `data-tour`, no a clases de estilo, para que los cambios visuales no rompan el tutorial. Filtro por permisos; si el elemento no está, el paso se centra.
- **Tema propio** (`styles/tour.css`) con los tokens de Metronic/KanimaSave y botones KTUI; no se importa `shepherd.css` (sus reglas sin capa anulan `kt-btn`).
- **Textos en un catálogo i18n diferido** (`help.{es,ca}.ts`, `I18n.loadHelp()`), verificado por `check:i18n`. Mantiene el bundle inicial dentro del presupuesto de 1050 kB.
- **Centro de ayuda** en `/ayuda` (todos los roles) y botón **?** en la cabecera. Invitación no intrusiva en la vista general para quien no ha hecho el recorrido: el tutorial **nunca arranca solo** (no bloquea a quien ya sabe usarlo ni a las pruebas E2E).
- Solo panel web. La PWA de campo no lleva tutorial; sus preguntas están en las FAQ del panel y en `docs/guia-de-uso.md`.

## Licencia — acción necesaria

Shepherd.js 16 se distribuye bajo **AGPL-3.0** y su autor exige **licencia comercial** para productos comerciales (https://shepherdjs.dev/pricing). Si KanimaSave es un producto comercial o se presta como servicio a terceros sin publicar su código bajo AGPL, hay que **comprar la licencia comercial** antes de desplegar en producción, o sustituir la librería.

Alternativas con licencia MIT si no se adquiere: **driver.js** (ligera, API parecida) o un componente propio. El diseño facilita el cambio: los pasos (`TOUR_STEPS`), los textos y las anclas `data-tour` son independientes de la librería; solo habría que reescribir `guided-tour.service.ts` y `tour.css`.

## Consecuencias

- Cada pantalla nueva o rediseñada debe conservar sus `data-tour` (o actualizar `TOUR_STEPS`). `tour-steps.spec.ts` comprueba que pasos y FAQ tienen textos en ambos idiomas.
- La preferencia «tutorial visto» es por persona y navegador (`localStorage`), no se sincroniza entre dispositivos.
