# ADR-0006 · Traducciones (castellano/catalán) y linter de los frontends

Estado: aceptada · 11/11/2026

## Contexto

Los textos estaban escritos en castellano dentro de las plantillas. Los centros piloto trabajan en Cataluña y las tablets son compartidas: cada turno puede preferir un idioma distinto sin recargar ni recompilar. Los frontends no tenían linter (la API usa oxlint).

## Decisión: i18n en tiempo de ejecución con catálogos tipados

- **No se usa `@angular/localize`**: compila un build por idioma y no permite cambiar en caliente en una tablet compartida.
- **Catálogos planos** clave → texto, en tres niveles:
  - Dominio, compartido por web, PWA y API: `packages/shared/src/i18n/domain.{es,ca}.ts` (roles, estados, gravedades, motivos de la política de paseo, códigos de error, sincronización, textos del motor 3D y cabeceras del CSV de informes).
  - Web: `apps/admin-web/src/app/core/i18n/{es,ca}.ts`.
  - PWA: `apps/field-pwa/src/app/core/i18n/{es,ca}.ts`.
- **El castellano es la referencia**; el catalán se tipa como `Record<ClaveCastellano, string>`: si falta una clave o sobra, **no compila**. `I18n.t()` solo acepta claves existentes (`TKey = AppKey | DomainKey`).
- Sintaxis mínima: `{nombre}` y plural `{count|singular|plural}`. Sin dependencias externas (`createTranslator` en `@kanimasave/shared`).
- **Signals**: `I18n.locale` es un signal; el pipe impuro `| t` y los `computed` se actualizan al instante. Las fechas usan `Intl` con el idioma activo. `document.documentElement.lang` se actualiza (lectores de pantalla). El título de la pestaña se traduce con `I18nTitleStrategy` (el `title` de cada ruta es una clave).
- **Errores por código estable**: la API devuelve `error.code`; la interfaz muestra `error.<CODE>` traducido y, si no existe, el mensaje del servidor. Los motivos del motor de políticas se traducen por `policy.<CODE>` con parámetros (`{role}`).
- **Escena 3D agnóstica**: el motor recibe `SceneStrings` ya traducidos (`SceneOptions.strings`). Los rótulos de edificios se pintan en texturas al crear la escena: al cambiar de idioma se recrea.
- **Carga**: el castellano va en el bundle inicial; el catálogo catalán se descarga bajo demanda y `provideAppInitializer` lo espera si es el idioma guardado (sin parpadeo). En la PWA el service worker lo precachea (`/*.js`), así que el cambio funciona sin conexión.
- **Preferencia**: `localStorage` (`kanimasave.locale`) por navegador/tablet; si no hay, idioma del navegador; por defecto castellano. Selector en acceso, menú de usuario (web) y cabecera (PWA).
- **CSV de informes**: `GET /reports/walks?format=csv&lang=ca` genera cabeceras y nombre de fichero en el idioma pedido.
- Terminología: GPP se traduce como **PPP** en catalán.

### Fuera de alcance (datos, no interfaz)

Contenido generado y guardado por el servidor (títulos de alertas, mensajes de validación de importación, notas, tipos de incidencia almacenados) se muestra tal cual. Los tipos de incidencia se guardan en castellano como valor estable y se traducen al mostrarlos (`incidentType.<valor>`).

## Decisión: ESLint en web y PWA

- Configuración única `eslint.config.mjs` (ESLint 10 flat config) con `typescript-eslint` (recomendadas + estilísticas + **con tipos**: `no-floating-promises`, `no-misused-promises`) y `angular-eslint` (TS, plantillas y **accesibilidad**, procesando las plantillas inline).
- Reglas de proyecto: prefijo `cnp`, `OnPush` obligatorio, signals, control flow nativo, `button` con `type`, imports de tipos.
- `pnpm lint` = `check:i18n` + ESLint (web, PWA, `--max-warnings 0`) + oxlint (API). Se ejecuta en CI.

### `check:i18n` (`tools/check-i18n.mjs`)

1. Paridad es/ca de claves y **parámetros** (`{nombre}`) en cada texto, también en el catálogo de dominio.
2. Todo literal `'prefijo.clave'` con prefijo de catálogo existe.
3. No hay claves sin uso (literal o por prefijo dinámico `'prefijo.' + valor`).
4. No hay texto visible ni atributos `title`/`placeholder`/`aria-label`/`alt`/`label` literales en plantillas inline.

## Consecuencias

- Añadir un texto exige añadir la clave en castellano y en catalán (lo fuerzan TypeScript y `check:i18n`).
- Las claves compuestas en plantilla (`'role.' + r`) no se comprueban en compilación: se cubren con `check:i18n` y con `tOr()` cuando el valor puede ser desconocido.
- Otro idioma (p. ej. inglés) = añadir `Locale`, catálogos y una entrada en `LOCALES`.
