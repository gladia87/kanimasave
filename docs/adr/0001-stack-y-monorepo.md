# ADR-0001 · Stack, versiones y monorepo

Estado: aceptada · 10/11/2026

## Contexto

La especificación fija Angular, Ionic, Three.js, NestJS, PostgreSQL, Prisma y MinIO, y propone monorepo pnpm/Nx.

## Decisión — matriz de compatibilidad verificada

| Pieza         | Versión                         | Motivo                                                              |
| ------------- | ------------------------------- | ------------------------------------------------------------------- |
| Node.js       | 24 LTS                          | Runtime de API y herramientas                                       |
| pnpm          | 10.34                           | Workspaces, lockfile                                                |
| TypeScript    | 6.0.x                           | Angular 22 exige `>=6.0 <6.1`                                       |
| Angular       | 22.2                            | Standalone + signals; panel zoneless, PWA con zone.js (Ionic)       |
| Ionic Angular | 9.0                             | Raíz `@ionic/angular` = API standalone (ya no existe `/standalone`) |
| NestJS        | 12.4 (ESM)                      | Imports relativos con `.js`, Vitest                                 |
| Prisma        | 7.10 + `@prisma/adapter-pg`     | Cliente generado en `src/generated`, `prisma.config.ts`             |
| PostgreSQL    | 18                              |                                                                     |
| three         | 0.187                           | `Timer` (Clock deprecado), `PCFShadowMap`                           |
| Metronic      | 9.5 (Tailwind 4 + KTUI 1.2)     | Fuentes CSS compiladas en el build de Angular                       |
| MinIO         | build comunitario `pgsty/minio` | Docker Hub dejó de publicar imágenes oficiales                      |

## Monorepo

Se usa **pnpm workspaces sin Nx**: con 3 apps y 2 paquetes, los scripts recursivos de pnpm bastan y se evita una capa más de herramientas. Los paquetes (`@kanimasave/shared`, `@kanimasave/scene`) compilan a `dist` con `tsc` (ESM, `nodenext`) y los consumen API y frontends como dependencias `workspace:*`.

`prisma/` vive en `apps/api/prisma` (y no en la raíz) porque la API es su único consumidor; los frontends nunca importan tipos de Prisma (contratos en `@kanimasave/shared/api-types`).

## Consecuencias

- Para iterar en la escena: `pnpm --filter @kanimasave/scene dev` (tsc -w) o la demo aislada `pnpm --filter @kanimasave/scene demo` (Vite, puerto 5180).
- Si el equipo crece, migrar a Nx es aditivo.
