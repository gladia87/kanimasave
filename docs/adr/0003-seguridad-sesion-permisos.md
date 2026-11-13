# ADR-0003 · Sesión, CSRF y permisos

Estado: aceptada · 10/11/2026

## Decisión

- **Sesión opaca en cookie** `kanimasave_sid` (`HttpOnly`, `Secure` en producción, `SameSite=Lax`), 32 bytes aleatorios; en BD solo su SHA-256. TTL absoluto 12 h e inactividad 60 min (servidor); la PWA además cierra sesión a los 15 min sin interacción.
- **CSRF**: token por sesión devuelto en `/auth/me` y exigido en `X-CSRF-Token` para toda escritura; los endpoints públicos (login, registro, invitación) comprueban `Origin`.
- **Contraseñas**: Argon2id (m=19 MiB, t=2, p=1), política mínima 10 caracteres con letras y números y sin contener el usuario; bloqueo 15 min tras 5 fallos; rate limit por IP; respuesta y tiempo homogéneos para usuario inexistente.
- **Autorización en servidor**: membresía por centro + permisos de capacidad (`dog.read.health`, `walk.write`, …). Recurso de otro centro → **404** (no revela existencia). DTOs de salida construidos por permiso (los campos restringidos no viajan).
- `walkerId` nunca se acepta del cliente (ValidationPipe `forbidNonWhitelisted`).
- **Auditoría** inmutable por trigger SQL; sanea secretos y texto clínico.

## Alternativas descartadas

- JWT en `localStorage`: prohibido por la especificación (tokens duraderos accesibles a JS).
- PIN como login: excluido del MVP.
