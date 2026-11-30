# KanimaSave

Plataforma multi-centro de gestión de paseos y operaciones de centros caninos: registro y autorización de paseos, trazabilidad, incidencias, veterinaria y un **recinto 3D isométrico** (Three.js) conectado a datos reales.

| App                     | Ruta              | Tecnología                                                           | Puerto dev |
| ----------------------- | ----------------- | -------------------------------------------------------------------- | ---------- |
| Panel de administración | `apps/admin-web`  | Angular 22 + Metronic 9 (Tailwind 4 + KTUI) + Three.js               | 4210       |
| PWA de campo (tablet)   | `apps/field-pwa`  | Ionic 9 + Angular 22 + IndexedDB (Dexie) + service worker            | 4310       |
| API                     | `apps/api`        | NestJS 12 + Prisma 7 + PostgreSQL 18 + MinIO + Socket.IO             | 3100       |
| Motor 3D                | `packages/scene`  | Three.js 0.187 (independiente de framework)                          | demo 5180  |
| Dominio compartido      | `packages/shared` | Reglas puras: fechas por zona horaria, prioridad, política GPP, DTOs | —          |

## Puesta en marcha (desarrollo)

Requisitos: Node 24, pnpm 10, Docker.

```bash
pnpm install
pnpm infra:up                         # PostgreSQL :5434 y MinIO :9010 (consola :9011)
cp .env.example apps/api/.env
pnpm --filter ./packages/* build
pnpm --filter api prisma:deploy       # migraciones (incluye invariantes SQL)
pnpm --filter api prisma:seed         # datos 100 % ficticios: 2 centros × 100 perros
pnpm dev                              # API + panel + PWA + watchers de paquetes
```

- Panel: http://localhost:4210 · PWA: http://localhost:4310 · API docs: http://localhost:3100/api/docs
- Usuarios demo (contraseña `KanimaSave2026!`): `admin`, `coordinacion`, `etologia`, `veterinaria`, `paseador.cms`, `marta` (licencia GPP vigente), `diego` (licencia GPP **caducada**), `vol01`…`vol12`.
- PWA: la primera vez inicie sesión como `coordinacion` para **registrar la tablet**; después cierre sesión y entre con un usuario de paseo.
- Escena 3D aislada: `pnpm --filter @kanimasave/scene demo` → http://localhost:5180

## Pruebas

```bash
pnpm test             # unitarios: shared, scene, api, admin-web, field-pwa
pnpm lint             # check:i18n (catálogos es/ca) + ESLint web/PWA + oxlint API
pnpm check:i18n       # solo traducciones: paridad es/ca, claves inexistentes o sin uso, textos sin traducir
pnpm test:api         # integración API contra PostgreSQL real (base kanimasave_test)
pnpm test:e2e         # Playwright: panel web y PWA offline (requiere `pnpm dev` y seed)
pnpm openapi          # regenera docs/api/openapi.json
```

Estado de la última ejecución y decisiones por defecto: [docs/implementation-plan.md](docs/implementation-plan.md).

## Arquitectura

```
apps/admin-web ─┐                 ┌─ PostgreSQL (Prisma, invariantes SQL, auditoría inmutable)
apps/field-pwa ─┼─ REST /api/v1 ──┤
   (IndexedDB)  └─ WebSocket ─────┴─ NestJS ── MinIO (bucket privado, URLs firmadas)
packages/scene ← escena 3D usada por panel y PWA
packages/shared ← reglas de negocio y contratos
```

Principios: el servidor es la fuente de verdad y aplica permisos; el WebSocket solo notifica; la PWA es offline-first con cola idempotente; la escena 3D **representa** el estado registrado y nunca afirma una localización (no hay GPS).

Documentación: [Guía de uso](docs/guia-de-uso.md) · [Tutorial guiado](docs/tutorial-guiado.md) · [ADRs](docs/adr) · [Runbooks](docs/runbooks) · [Despliegue Dokploy](infra/dokploy/README.md) · [OpenAPI](docs/api/openapi.json)

## Producción

Servidor propio con **Dokploy**: imágenes por commit construidas en CI (`infra/docker/*.Dockerfile`), compose en `infra/dokploy/compose.yaml`, HTTPS con Traefik, PostgreSQL/MinIO solo en red interna con volúmenes nombrados, backups externos. Ver [infra/dokploy/README.md](infra/dokploy/README.md).
