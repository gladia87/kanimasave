# KanimaSave · Plan de implementación y estado

Última actualización: 11/11/2026. Referencia: `CANOPIA_ESPECIFICACION_TECNICA_CLAUDE_CODE.md` v1.1.

## Estado por fase

| Fase                                   | Estado                       | Evidencia                                                                                                                                                                                                                                               |
| -------------------------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0 · Arranque y arquitectura            | **Hecha**                    | Monorepo pnpm, Angular 22 + Ionic 9 + NestJS 12, Compose local, CI, `.env.example`, escena Three.js visible                                                                                                                                             |
| 1 · Identidad, centros, datos base     | **Hecha (MVP)**              | Login usuario/contraseña (Argon2id, bloqueo, rate limit), invitaciones, autorregistro con aprobación, RBAC por centro, perros/boxes/fotos MinIO, auditoría inmutable, importación CSV/XLSX con previsualización, boxes enlazados a `sceneKey`           |
| 2 · Paseos y autorizaciones            | **Hecha (MVP)**              | Motor de políticas GPP/restricciones, salidas de 1-4 perros, inicio/cierre/corrección idempotentes, `ActiveDogWalk` con PK, lista diaria, veterinaria, incidencias, alertas, informes; escena reacciona a `walk.started/completed`                      |
| 3 · PWA offline                        | **Hecha (MVP)**              | Ionic + IndexedDB (Dexie), cola con orden causal e idempotencia, 5 estados de sincronización, conflictos supervisados, quiosco con enrolamiento de tablet, snapshot de permisos con caducidad; E2E offline en verde                                     |
| 4 · Escena 3D completa                 | **Hecha (MVP), optimizable** | Low-poly procedimental, boxes reales + demo, veterinaria, comedor, acceso, caminos, perros y paseadores animados en rutas ilustrativas, etiquetas con anti-solape, selección por raycasting, filtros, modos de cámara, fallback 2D, render bajo demanda |
| 5 · Piloto, endurecimiento, despliegue | **Pendiente**                | Requiere servidor, dominios, backups externos y validación con HG (§13)                                                                                                                                                                                 |

## Pruebas (resultado de la última ejecución local)

| Suite                             | Comando                                 | Resultado                                                                                                                                                           |
| --------------------------------- | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Dominio compartido                | `pnpm --filter @kanimasave/shared test` | 19/19                                                                                                                                                               |
| Escena 3D (manifest, utilidades)  | `pnpm --filter @kanimasave/scene test`  | 6/6                                                                                                                                                                 |
| API unitarios                     | `pnpm --filter api test`                | 3/3                                                                                                                                                                 |
| API integración (PostgreSQL real) | `pnpm test:api`                         | 23/23 — concurrencia, doble cierre, idempotencia, IDOR, filtrado de campos, CSRF, bloqueo, autorregistro, auditoría inmutable, sync con conflictos y reloj desviado |
| Panel web unitarios               | `pnpm --filter admin-web test`          | 3/3                                                                                                                                                                 |
| PWA unitarios                     | `pnpm --filter field-pwa test`          | 2/2                                                                                                                                                                 |
| E2E web                           | `pnpm test:e2e --project=web`           | 8/8 — escena 3D, selección por raycasting, lista diaria, fallback sin WebGL, privacidad de voluntariado; catalán: detección, cambio en caliente, CSV en catalán     |
| E2E PWA                           | `pnpm test:e2e --project=pwa`           | 2/2 — enrolamiento, paseo completo sin conexión, sincronización; acceso en catalán y cambio de idioma                                                               |
| Linter + traducciones             | `pnpm lint`                             | `check:i18n` sin incidencias; ESLint web y PWA 0 errores / 0 avisos; oxlint API sin errores                                                                         |

## Decisiones aplicadas por defecto (§13) — confirmar con el promotor

1. **Dispositivos**: solo tablet de centro enrolada para registrar paseos (la PWA exige dispositivo registrado por coordinación).
2. **Piloto**: Help Guau primero; CAACB con configuración de colores propia ya soportada.
3. **Permisos**: mínimo privilegio. Las celdas «según política» de §5.1 están **desactivadas** (ver `packages/shared/src/permissions.ts`).
4. **Offline GPP**: bloqueo de GPP/restringidos si la instantánea de permisos ha caducado (12 h por defecto, configurable por centro).
5. **Fotos**: buckets privados, URLs firmadas de 15 min, sin EXIF; en demo, retratos ilustrados ficticios.
6. **Recinto**: escena demo marcada como ilustrativa en pantalla hasta tener planos reales.
7. **Perro sin restricciones y sin autorización individual**: aviso con confirmación auditada (`unrestrictedWithoutAuthorization = 'confirm'`). Pendiente de definir qué supuestos son «no restringidos».
8. **Registro de voluntariado**: invitación y autorregistro activos; aprueba quien tenga `user.manage` (coordinación/administración).
9. **Duraciones**: objetivo 30 min, aviso < 10 o > 60, alerta de paseo sin cerrar a 120 min, alerta por 3 días sin paseo.

## Riesgos abiertos

- **i18n**: web y PWA en castellano y catalán (ADR-0006). Pendiente: revisión lingüística del catalán por el centro piloto y traducir contenido generado por el servidor (títulos de alertas, validaciones de importación), que hoy se guarda en castellano.
- **Correo transaccional**: no hay; las invitaciones devuelven el enlace para entregarlo por canal seguro.
- **Recuperación de contraseña**: pendiente (depende del correo transaccional).
- **Delta de sincronización**: `GET /sync/changes` devuelve el catálogo completo acotado (~100 perros); suficiente para el MVP, revisar si crece el volumen.
- **Rendimiento 3D en tablet real**: medido solo con render por software (SwiftShader). Medir 30 FPS objetivo en el dispositivo del piloto.
- **Modelos GLB**: la escena es procedimental (sin GLB). El cargador GLTF queda para modelos reales cuando existan diseños.
- **Revocación offline**: sin red no se puede garantizar revocación en tiempo real; mitigado con caducidad de la instantánea.
- **Logout offline en tablet compartida**: la cookie HttpOnly no se puede borrar desde JS; se marca la sesión local como cerrada y el siguiente login la sustituye.
