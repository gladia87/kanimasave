# ADR-0005 · Integración de Metronic 9 en el panel Angular

Estado: aceptada · 10/11/2026

## Decisión

- Se compila **Tailwind 4 dentro del build de Angular** (`@tailwindcss/postcss`) con las fuentes CSS del starter kit de Metronic v9.5 (`config.ktui.css`, `demo1.css`, subconjunto de `components/`) y `@keenthemes/ktui/styles.css`. Así las utilidades usadas en las plantillas se generan (el `styles.css` precompilado de Metronic solo contiene las clases de sus propias páginas).
- Layout **layout-1/demo1** (sidebar fijo + cabecera fija), tema oscuro azul petróleo/turquesa definido sobre los tokens KTUI (`--background`, `--primary`, …). `data-kt-theme-switch-mode="dark"` para que el `KTThemeSwitch` no fuerce el modo claro.
- Interacción KTUI declarativa (`data-kt-dropdown`, `KTModal` vía wrapper Angular `cnp-modal`, `KTToast`). `KTComponents.init()` tras el primer render del shell.
- Keenicons servidos desde `public/metronic/vendors/keenicons`.
- Se excluyen componentes Metronic que requieren vendors no usados (color picker, calendarios, datatables, mapas, dropzone).

## Consecuencias

- Bundle CSS ~240 kB (dev). La CSP de producción no permite scripts en línea: el inicializador de tema es un fichero.
