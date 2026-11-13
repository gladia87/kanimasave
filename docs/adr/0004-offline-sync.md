# ADR-0004 · Offline-first y sincronización

Estado: aceptada · 10/11/2026

## Decisión

- Service worker de Angular solo para **app y assets**. Los datos de negocio viven en **IndexedDB (Dexie)**: `dogs`, `locations`, `snapshots` (permisos), `activeWalks`, `pendingOps`, `meta` (sesión sin contraseña y dispositivo), `photos` (miniaturas) y `kv`.
- Cada acción escribe estado visible + operación de cola en **una transacción** IndexedDB.
- Operación: `id` UUID (clave de idempotencia), `deviceId`, `actorId`, `centerId`, hora del dispositivo, `dependsOn` (orden causal inicio → cierre) y `payload`. El **id del paseo lo genera el cliente**, de modo que el cierre offline referencia un paseo aún no confirmado.
- `POST /sync/batch`: aplica en orden; cada resultado `APPLIED | DUPLICATE | REJECTED | CONFLICT`. El servidor guarda `SyncOperation` en la misma transacción del comando (idempotencia atómica). Misma clave con payload distinto → `IDEMPOTENCY_KEY_REUSED`.
- **Conflicto** (perro ya en paseo desde otra tablet): no se sobrescribe; la operación queda `CONFLICT`, sus dependientes `DEPENDENCY_FAILED`, y se crea alerta `SYNC_CONFLICT` para supervisión.
- Horas offline: se usa la del dispositivo acotada a `[ahora − 48 h, ahora]` y nunca anterior al inicio del paseo.
- Disparadores: arranque, reconexión, vuelta a primer plano, tras cada acción, manual y cada 60 s; backoff exponencial con jitter; timeout 20 s; lotes de 50.
- **Atribución**: solo se envían operaciones de la persona con sesión; las de otras personas quedan en la tablet atribuidas a ellas hasta su siguiente login online.
- Permisos offline: instantánea con caducidad (`offlineSnapshotMaxHours`). Caducada → bloqueo de GPP y restringidos.

## Consecuencias

- Background Sync no es requisito. Borrar los datos del navegador pierde la cola pendiente: se avisa en la pantalla de sincronización y se solicita almacenamiento persistente.
