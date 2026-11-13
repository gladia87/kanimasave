# Runbook · Backup y restauración

> Objetivos RPO/RTO **pendientes de aprobación** (§10.2). Probar la restauración al menos mensualmente en un entorno aislado.

## PostgreSQL

Backup manual (además del programado en Dokploy hacia S3 externo):

```bash
docker exec <postgres> pg_dump -U kanimasave -d kanimasave -Fc -f /tmp/kanimasave.dump
docker cp <postgres>:/tmp/kanimasave.dump ./kanimasave-$(date +%F).dump
# cifrar antes de sacar del servidor
gpg --symmetric --cipher-algo AES256 kanimasave-$(date +%F).dump
```

Restauración en entorno aislado:

```bash
docker exec -i <postgres-restore> pg_restore -U kanimasave -d kanimasave --clean --if-exists < kanimasave-AAAA-MM-DD.dump
docker run --rm -e DATABASE_URL=... kanimasave-api:<tag> npx prisma migrate status   # debe indicar "up to date"
curl -fsS https://<api-restore>/api/v1/health/ready
```

## MinIO (fotos)

```bash
mc mirror --preserve kanimasave/kanimasave-private backup/kanimasave-private-$(date +%F)
# restaurar
mc mirror --preserve backup/kanimasave-private-AAAA-MM-DD kanimasave/kanimasave-private
```

Verificar: abrir la ficha de 3 perros con foto y comprobar que la URL firmada carga.

## Recuperación tras pérdida total del servidor

1. Instalar Dokploy en el nuevo servidor y restaurar su configuración (no contiene datos de KanimaSave).
2. Crear volúmenes y desplegar el compose con el `TAG` de la última release.
3. Restaurar PostgreSQL y MinIO desde los destinos externos.
4. `prisma migrate status`, `health/ready`, login de prueba, lista diaria con datos esperados.
5. Avisar a los centros: las tablets con operaciones pendientes deben sincronizar; revisar alertas `SYNC_CONFLICT`.
