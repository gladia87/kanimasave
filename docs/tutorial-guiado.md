# Tutorial guiado y centro de ayuda (panel web)

Nota técnica para mantener el tutorial (Shepherd.js) y las preguntas frecuentes. La decisión y la licencia están en [ADR-0007](adr/0007-tutorial-guiado-shepherd.md); la guía para usuarios, en [guia-de-uso.md](guia-de-uso.md).

## Piezas

| Archivo                                                   | Qué hace                                                                                                                            |
| --------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `apps/admin-web/src/app/core/tour/tour-steps.ts`          | Pasos declarativos (`TOUR_STEPS`), áreas (`TOUR_MODULES`) y `selectTourSteps()` (filtro por permisos y orden).                      |
| `apps/admin-web/src/app/core/tour/guided-tour.service.ts` | `GuidedTour`: carga Shepherd bajo demanda, navega a la ruta de cada paso, espera a su elemento, recuerda si la persona lo completó. |
| `apps/admin-web/src/styles/tour.css`                      | Tema de Shepherd con los tokens de Metronic/KanimaSave (claro y oscuro). No se importa `shepherd.css`.                              |
| `apps/admin-web/src/app/features/help/`                   | Página `/ayuda`: recorrido completo, guías por área y FAQ (`faq.ts`).                                                               |
| `apps/admin-web/src/app/core/i18n/help.{es,ca}.ts`        | Textos del tutorial y FAQ, en un catálogo aparte de carga diferida (`I18n.loadHelp()`).                                             |

Puntos de entrada en la interfaz: botón **?** de la cabecera (`data-testid="help-menu"` → `start-tour`), invitación en la vista general para quien aún no hizo el recorrido (`tour-invite`) y la entrada **Ayuda** del menú.

## Comportamiento

- **Recorrido completo** (`tour.start()`): todas las áreas, con bienvenida y despedida. Al terminarlo se guarda `kanimasave.tour.seen.<userId>` en `localStorage`; saltarlo guarda `kanimasave.tour.dismissed.<userId>`. Con cualquiera de los dos desaparecen la invitación y el punto del botón **?**.
- **Guía por área** (`tour.start('walks')`): solo los pasos de esa área.
- **Permisos**: un paso con `perms` solo se incluye si la persona tiene alguno de ellos.
- **Elemento ausente o invisible** (sin datos, pantalla estrecha, menú lateral plegado): el paso se muestra centrado, sin flecha. Se espera hasta 5 s a que aparezca.
- **Interacción**: el elemento resaltado no recibe clics (`canClickTarget: false`) para que la persona no salga del recorrido por accidente. Teclado: ← → para navegar, Esc para salir.
- Cerrar sesión durante el recorrido lo cancela.

## Añadir o cambiar un paso

1. Marque el elemento en la plantilla con `data-tour="mi-ancla"` (atributo estático o `[attr.data-tour]`). Use un contenedor estable que exista aunque no haya datos.
2. Añada la entrada en `TOUR_STEPS`:
   ```ts
   { id: 'miPaso', module: 'walks', icon: 'ki-route', route: '/paseos', target: 'mi-ancla', on: 'left' },
   ```
   - `route`: se navega a ella antes de mostrar el paso.
   - `on`: posición del texto. Omítala en regiones más altas que la ventana (tablas): el elemento se resalta y el texto va centrado.
   - `extra`: otros `data-tour` a resaltar a la vez.
   - `perms`: permisos (basta uno).
3. Añada `tour.miPaso.title` y `tour.miPaso.text` en `help.es.ts` **y** `help.ca.ts`. El texto admite HTML sencillo (`<p>`, `<b>`, `<ul><li>`).
4. `pnpm check:i18n` y `pnpm --filter admin-web test` (el test `tour-steps.spec.ts` comprueba que cada paso y cada FAQ tienen sus textos en los dos idiomas).

Un área nueva: añádala a `TOUR_MODULES`, a `MODULE_ICONS` de `help.component.ts` y sus textos `tour.module.<área>.title|text`.

## Añadir una pregunta frecuente

1. Entrada en `FAQ` (`features/help/faq.ts`): `{ id: 'miPregunta', cat: 'walks', link: { path: '/paseos', label: 'nav.liveWalks' } }` (`link` es opcional).
2. Textos `faq.miPregunta.q` y `faq.miPregunta.a` en `help.es.ts` y `help.ca.ts`.

El buscador ignora tildes y mayúsculas y busca en pregunta y respuesta.

## Catálogo de ayuda diferido

Los textos del tutorial y las FAQ ocupan ~18 kB por idioma, así que no van en el bundle inicial: `I18n.loadHelp()` los descarga (resolver de `/ayuda` y antes de iniciar el tutorial) y, una vez pedidos, también al cambiar de idioma. En el catálogo principal (`es.ts`/`ca.ts`) solo quedan los textos del botón **?** y de la invitación. `tools/check-i18n.mjs` verifica las partes diferidas (`parts: ['help']`) junto con el catálogo principal.

## Estilo

`tour.css` reproduce lo estructural de Shepherd (visibilidad, flecha, capa oscura, bloqueo de clics) con los tokens del tema (`--popover`, `--border`, `--primary`…) y los botones usan las clases `kt-btn` de KTUI. No se importa `shepherd.css` porque sus reglas sin `@layer` ganarían a los botones de KTUI. El contador «Paso n de total» y la barra de progreso los alimenta `GuidedTour` con `--cnp-tour-label` y `--cnp-tour-progress`.
