# Despliegue en servidor propio con Dokploy

Esquema de despliegue de producción y staging (§10). Los valores marcados como _pendiente_ dependen de decisiones del promotor (§13.3): hardware, dominio, correo transaccional, destino de backups, RPO/RTO.

## 1. Proyectos y entornos

- Un proyecto Dokploy `kanimasave` con dos entornos independientes: `staging` y `production`.
- Cada entorno es un servicio **Docker Compose** apuntando a `infra/dokploy/compose.yaml` del repositorio.
- Variables (pestaña _Environment_), nunca en Git:

| Variable                                  | Ejemplo                                                | Notas                                               |
| ----------------------------------------- | ------------------------------------------------------ | --------------------------------------------------- |
| `TAG`                                     | `sha-1a2b3c4`                                          | Imagen versionada por commit (CI)                   |
| `REGISTRY`                                | `ghcr.io/<org>`                                        | Registro de contenedores                            |
| `POSTGRES_PASSWORD`                       | —                                                      | Generada, distinta por entorno                      |
| `MINIO_ROOT_USER` / `MINIO_ROOT_PASSWORD` | —                                                      | Solo administración de MinIO                        |
| `S3_ACCESS_KEY` / `S3_SECRET_KEY`         | —                                                      | Usuario de servicio con política limitada al bucket |
| `S3_PUBLIC_URL`                           | `https://files.<dominio>`                              | Endpoint HTTPS para URLs firmadas                   |
| `WEB_ORIGIN` / `PWA_ORIGIN`               | `https://panel.<dominio>` / `https://paseos.<dominio>` | CORS y comprobación de Origin                       |
| `COOKIE_DOMAIN`                           | _(vacío)_                                              | Vacío = cookie del host. Ver §3                     |
| `BOOTSTRAP_ADMIN_USERNAME` / `_PASSWORD`  | _(opcional)_                                           | Admin de despliegue: ver nota debajo                |

**Administrador de despliegue.** Si se definen `BOOTSTRAP_ADMIN_USERNAME` y `BOOTSTRAP_ADMIN_PASSWORD`, la API garantiza al arrancar (y tras «Reiniciar datos de prueba») que ese usuario existe, está activo, tiene esa contraseña y el rol ADMIN en todos los centros activos. No aplica la política de contraseñas de la app (solo avisa en el log). Para retirarlo: quitar las variables y desactivar el usuario desde el panel.

## 2. Dominios y HTTPS (Traefik / Let's Encrypt de Dokploy)

No se duplica el proxy inverso: Traefik de Dokploy enruta por **dominio y prefijo**.

| Dominio (pendiente) | Servicio    | Puerto | Ruta                                                   |
| ------------------- | ----------- | ------ | ------------------------------------------------------ |
| `panel.<dominio>`   | `admin-web` | 8080   | `/`                                                    |
| `panel.<dominio>`   | `api`       | 3100   | `/api` y `/socket.io` (WSS)                            |
| `paseos.<dominio>`  | `field-pwa` | 8080   | `/`                                                    |
| `paseos.<dominio>`  | `api`       | 3100   | `/api` y `/socket.io` (WSS)                            |
| `api.<dominio>`     | `api`       | 3100   | `/` (docs/health; opcional)                            |
| `files.<dominio>`   | `minio`     | 9000   | `/` (solo si se usan subidas firmadas desde navegador) |

Al servir la API bajo el **mismo dominio** que cada frontend, la cookie de sesión es de primera parte (`HttpOnly; Secure; SameSite=Lax`) y no hace falta CORS para los clientes. La consola de MinIO (9001) **no** se publica.

### Staging actual: nginx frontal (192.168.10.231) en lugar de dominios de Dokploy

`compose.server-build.yaml` publica puertos en el servidor Dokploy (192.168.10.107) y el nginx frontal termina TLS y enruta por prefijo:

| Servicio    | Puerto host | Ruta en nginx                                                          |
| ----------- | ----------- | ---------------------------------------------------------------------- |
| `admin-web` | 8110        | `/` de `kanimasave.gladiatech.com` (panel)                             |
| `field-pwa` | 8111        | `/` de `kanimasave-app.gladiatech.com` (PWA)                           |
| `api`       | 8112        | `/api/` y `/socket.io/` de ambos dominios (WebSocket)                  |
| `minio`     | 8113        | `/kanimasave-private/` del panel (`S3_PUBLIC_URL` = dominio del panel) |

Variables en Dokploy: `WEB_ORIGIN=https://kanimasave.gladiatech.com`, `PWA_ORIGIN=https://kanimasave-app.gladiatech.com`, `S3_PUBLIC_URL=https://kanimasave.gladiatech.com`. Las URLs firmadas de fotos son de tipo ruta (`/<bucket>/<objeto>`), así que MinIO cuelga del dominio del panel sin dominio propio; nginx debe conservar `Host` y la ruta tal cual.

```nginx
# Panel: kanimasave.gladiatech.com
server {
  listen 443 ssl; http2 on;
  server_name kanimasave.gladiatech.com;
  # ssl_certificate / ssl_certificate_key: los de tu nginx
  client_max_body_size 12m;
  proxy_set_header Host $host;
  proxy_set_header X-Real-IP $remote_addr;
  proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  proxy_set_header X-Forwarded-Proto $scheme;

  location / { proxy_pass http://192.168.10.107:8110; }
  location /api/ { proxy_pass http://192.168.10.107:8112; }
  location /socket.io/ {
    proxy_pass http://192.168.10.107:8112;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_read_timeout 1h;
  }
  # Fotos y vídeos (URLs firmadas de MinIO): sin reescritura de ruta ni de Host.
  # Los vídeos de incidencias se suben directamente a MinIO (hasta MEDIA_MAX_VIDEO_BYTES,
  # 200 MB por defecto): aquí el límite del cuerpo debe ser mayor que el general de 12 MB.
  location /kanimasave-private/ {
    proxy_pass http://192.168.10.107:8113;
    proxy_buffering off;
    proxy_request_buffering off;
    client_max_body_size 210m;
    proxy_send_timeout 600s;
    proxy_read_timeout 600s;
  }
}

# PWA de campo: kanimasave-app.gladiatech.com
server {
  listen 443 ssl; http2 on;
  server_name kanimasave-app.gladiatech.com;
  client_max_body_size 12m;
  proxy_set_header Host $host;
  proxy_set_header X-Real-IP $remote_addr;
  proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  proxy_set_header X-Forwarded-Proto $scheme;

  location / { proxy_pass http://192.168.10.107:8111; }
  location /api/ { proxy_pass http://192.168.10.107:8112; }
  location /socket.io/ {
    proxy_pass http://192.168.10.107:8112;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_read_timeout 1h;
  }
}
```

## 3. Release

1. CI construye y publica `kanimasave-api`, `kanimasave-admin-web`, `kanimasave-field-pwa` con etiquetas `sha-<commit>` y `main`.
2. **Migraciones**: el servicio `migrate` del compose ejecuta `prisma migrate deploy` en cada despliegue y la API no arranca hasta que termina bien. Nunca `prisma migrate dev` ni seeds de demo en producción (el seed se niega con `NODE_ENV=production`). Excepción explícita: el botón de administración «Reiniciar datos de prueba» relanza el seed demo en segundo plano y **borra todos los datos**; está activo por defecto y se apaga con `DEMO_RESET_ENABLED=false` (hacerlo en cuanto haya datos reales).
3. **Staging** (`develop.gladiatech.com`, proyecto KanimaSave → entorno `staging`) usa `compose.server-build.yaml`: Dokploy clona `main` con una deploy key de solo lectura y compila en el servidor. Un webhook del repo (push a `main`) dispara el redespliegue automático. **Producción** usa `compose.yaml` con `TAG=sha-<commit>` de las imágenes del CI (requiere registro `ghcr.io` con token `read:packages` en Dokploy) y se despliega a mano.
4. Smoke tests: `GET https://api.<dominio>/api/v1/health/ready` → `200 {status:"ready"}`; login de prueba en staging.
5. Rollback: volver al `TAG` anterior. Las migraciones deben ser compatibles hacia atrás durante una versión (expand → migrate → contract).

## 4. Backups (obligatorio antes del piloto)

- **PostgreSQL**: backup programado de Dokploy (o `pg_dump` en cron) a almacenamiento S3 **externo al servidor**, cifrado, con retención definida. La copia de configuración de Dokploy **no** sustituye este backup.
- **MinIO**: versionado del bucket + réplica (`mc mirror`/replicación) a destino externo; o backup de volumen `kanimasave_minio` con la función de volúmenes de Dokploy.
- **Prueba de restauración** periódica en entorno aislado (`docs/runbooks/backup-restore.md`). RPO/RTO: _pendiente de aprobación_.

## 5. Bucket privado

```bash
mc alias set kanimasave https://files.<dominio> $MINIO_ROOT_USER $MINIO_ROOT_PASSWORD
mc mb --ignore-existing kanimasave/kanimasave-private
mc anonymous set none kanimasave/kanimasave-private
mc version enable kanimasave/kanimasave-private
# Con versionado, los temporales `*.upload` (fotos y vídeos antes de validar) quedan como versiones
# no actuales: se caducan para no duplicar el espacio de los vídeos.
mc ilm rule add --noncurrent-expire-days 7 kanimasave/kanimasave-private
mc admin user add kanimasave $S3_ACCESS_KEY $S3_SECRET_KEY
mc admin policy attach kanimasave readwrite --user $S3_ACCESS_KEY   # sustituir por política limitada al bucket
```
