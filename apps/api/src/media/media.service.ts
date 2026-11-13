import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import * as Minio from 'minio';
import sharp from 'sharp';
import { config } from '../config.js';
import type { AuthContext } from '../common/context.js';
import { Errors } from '../common/errors.js';
import { AccessService } from '../access/access.service.js';
import { AuditService } from '../audit/audit.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);
const ALLOWED_FORMATS = new Set(['jpeg', 'png', 'webp']);
const SIGNED_TTL_SECONDS = 15 * 60;

export type OwnerType = 'DOG' | 'USER';

/**
 * Fotos en bucket PRIVADO (§8). Nunca URLs públicas permanentes: lectura por URL firmada corta.
 * Flujo: prepare (valida permiso/tipo/tamaño → URL de subida temporal) → el cliente sube →
 * complete (verifica contenido real, re-codifica sin EXIF/GPS, miniatura WebP, vincula).
 */
@Injectable()
export class MediaService implements OnModuleInit {
  private readonly logger = new Logger('Media');
  /** Cliente interno (red del backend). */
  readonly client: Minio.Client;
  /** Cliente solo para firmar URLs con el host público (no hace peticiones). */
  private readonly signer: Minio.Client;
  readonly bucket = config.s3.bucket;
  private ready = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly audit: AuditService,
  ) {
    this.client = new Minio.Client({
      endPoint: config.s3.endPoint,
      port: config.s3.port,
      useSSL: config.s3.useSSL,
      accessKey: config.s3.accessKey,
      secretKey: config.s3.secretKey,
      region: config.s3.region,
    });
    const pub = new URL(config.s3.publicUrl);
    this.signer = new Minio.Client({
      endPoint: pub.hostname,
      port: pub.port ? Number(pub.port) : pub.protocol === 'https:' ? 443 : 80,
      useSSL: pub.protocol === 'https:',
      accessKey: config.s3.accessKey,
      secretKey: config.s3.secretKey,
      region: config.s3.region,
    });
  }

  async onModuleInit(): Promise<void> {
    try {
      if (!(await this.client.bucketExists(this.bucket))) {
        await this.client.makeBucket(this.bucket, config.s3.region);
        this.logger.log(`Bucket privado ${this.bucket} creado`);
      }
      this.ready = true;
    } catch (e) {
      this.logger.warn(`MinIO no disponible: ${(e as Error).message}. Las fotos no se servirán.`);
    }
  }

  async isReady(): Promise<boolean> {
    try {
      return await this.client.bucketExists(this.bucket);
    } catch {
      return false;
    }
  }

  /** URL firmada de la miniatura (o del original) para incluir en DTOs. */
  async signedUrl(
    assetId: string | null | undefined,
    variant: 'thumb' | 'full' = 'thumb',
  ): Promise<string | null> {
    if (!assetId || !this.ready) return null;
    const a = await this.prisma.mediaAsset.findUnique({ where: { id: assetId } });
    if (!a || a.deletedAt || a.status !== 'READY') return null;
    return this.sign(variant === 'thumb' ? (a.thumbKey ?? a.objectKey) : a.objectKey);
  }

  /** Firma muchas a la vez (listados). */
  async signedUrls(assetIds: (string | null)[]): Promise<Map<string, string>> {
    const ids = [...new Set(assetIds.filter((x): x is string => !!x))];
    const out = new Map<string, string>();
    if (!ids.length || !this.ready) return out;
    const assets = await this.prisma.mediaAsset.findMany({
      where: { id: { in: ids }, status: 'READY', deletedAt: null },
    });
    await Promise.all(assets.map(async (a) => out.set(a.id, await this.sign(a.thumbKey ?? a.objectKey))));
    return out;
  }

  private sign(key: string): Promise<string> {
    return this.signer.presignedGetObject(this.bucket, key, SIGNED_TTL_SECONDS);
  }

  private async ownerCenter(ownerType: OwnerType, ownerId: string): Promise<string | null> {
    if (ownerType === 'DOG') {
      const dog = await this.prisma.dog.findFirst({
        where: { id: ownerId, deletedAt: null },
        select: { centerId: true },
      });
      if (!dog) throw Errors.notFound('Perro');
      return dog.centerId;
    }
    return null;
  }

  private async assertCanUpload(
    ctx: AuthContext,
    ownerType: OwnerType,
    ownerId: string,
  ): Promise<string | null> {
    const centerId = await this.ownerCenter(ownerType, ownerId);
    if (ownerType === 'DOG') {
      this.access.require(ctx, centerId!, 'media.upload');
      return centerId;
    }
    if (ownerId === ctx.user.id) return null;
    // Fotos de personas: solo gestión de usuarios en un centro compartido.
    const shared = await this.prisma.membership.findMany({ where: { userId: ownerId, active: true } });
    const ok = shared.some((m) => this.access.has(ctx, m.centerId, 'user.manage'));
    if (!ok) throw Errors.forbidden();
    return shared[0]?.centerId ?? null;
  }

  async prepare(
    ctx: AuthContext,
    dto: { ownerType: OwnerType; ownerId: string; mimeType: string; size: number },
  ) {
    if (!ALLOWED_MIME.has(dto.mimeType))
      throw Errors.invalid('MEDIA_TYPE_NOT_ALLOWED', 'Formato no permitido (JPEG, PNG o WebP).');
    if (dto.size <= 0 || dto.size > config.media.maxBytes)
      throw Errors.invalid(
        'MEDIA_TOO_LARGE',
        `Tamaño máximo ${Math.round(config.media.maxBytes / 1048576)} MB.`,
      );
    const centerId = await this.assertCanUpload(ctx, dto.ownerType, dto.ownerId);
    const key =
      dto.ownerType === 'DOG'
        ? `centers/${centerId}/dogs/${dto.ownerId}/${randomUUID()}`
        : `users/${dto.ownerId}/${randomUUID()}`;
    const asset = await this.prisma.mediaAsset.create({
      data: {
        centerId,
        ownerType: dto.ownerType,
        ownerId: dto.ownerId,
        bucket: this.bucket,
        objectKey: key,
        mimeType: dto.mimeType,
        size: dto.size,
        uploadedById: ctx.user.id,
        status: 'PENDING',
      },
    });
    const uploadUrl = await this.signer.presignedPutObject(this.bucket, `${key}.upload`, 600);
    return {
      assetId: asset.id,
      uploadUrl,
      method: 'PUT',
      headers: { 'Content-Type': dto.mimeType },
      expiresInSeconds: 600,
    };
  }

  async complete(ctx: AuthContext, assetId: string) {
    const asset = await this.prisma.mediaAsset.findUnique({ where: { id: assetId } });
    if (!asset || asset.uploadedById !== ctx.user.id) throw Errors.notFound('Subida');
    if (asset.status === 'READY') return { assetId: asset.id };
    const raw = `${asset.objectKey}.upload`;
    let buf: Buffer;
    try {
      const stat = await this.client.statObject(this.bucket, raw);
      if (stat.size > config.media.maxBytes)
        throw Errors.invalid('MEDIA_TOO_LARGE', 'Archivo demasiado grande.');
      buf = await this.read(raw);
    } catch (e) {
      if ((e as { code?: string }).code === 'NotFound')
        throw Errors.invalid('MEDIA_NOT_UPLOADED', 'No se encontró el archivo subido.');
      throw e;
    }
    const stored = await this.storeImage(asset.objectKey, buf).catch(async (e: unknown) => {
      await this.client.removeObject(this.bucket, raw).catch(() => undefined);
      await this.prisma.mediaAsset.update({ where: { id: asset.id }, data: { status: 'REJECTED' } });
      throw e;
    });
    await this.client.removeObject(this.bucket, raw).catch(() => undefined);
    await this.prisma.$transaction(async (tx) => {
      await tx.mediaAsset.update({
        where: { id: asset.id },
        data: { status: 'READY', ...stored },
      });
      if (asset.ownerType === 'DOG') {
        const dog = await tx.dog.update({
          where: { id: asset.ownerId },
          data: { photoAssetId: asset.id, version: { increment: 1 } },
        });
        await this.audit.log(
          ctx,
          {
            action: 'media.dog_photo.set',
            entity: 'Dog',
            entityId: dog.id,
            centerId: dog.centerId,
            after: { assetId: asset.id },
          },
          tx,
        );
      } else {
        await tx.user.update({ where: { id: asset.ownerId }, data: { photoAssetId: asset.id } });
        await this.audit.log(
          ctx,
          {
            action: 'media.user_photo.set',
            entity: 'User',
            entityId: asset.ownerId,
            after: { assetId: asset.id },
          },
          tx,
        );
      }
    });
    return { assetId: asset.id };
  }

  /** Valida el contenido REAL (no la extensión), re-codifica a WebP sin metadatos y crea miniatura. */
  async storeImage(objectKey: string, buf: Buffer) {
    let meta: Awaited<ReturnType<ReturnType<typeof sharp>['metadata']>>;
    try {
      meta = await sharp(buf).metadata();
    } catch {
      throw Errors.invalid('MEDIA_INVALID_IMAGE', 'El archivo no es una imagen válida.');
    }
    if (
      !meta.format ||
      !ALLOWED_FORMATS.has(meta.format) ||
      !meta.width ||
      !meta.height ||
      meta.width * meta.height > 60e6
    )
      throw Errors.invalid('MEDIA_INVALID_IMAGE', 'Imagen no permitida.');
    // sharp NO copia metadatos (EXIF/GPS) salvo que se pida explícitamente.
    const main = await sharp(buf)
      .rotate()
      .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 84 })
      .toBuffer({ resolveWithObject: true });
    const thumb = await sharp(buf)
      .rotate()
      .resize({ width: 320, height: 320, fit: 'cover' })
      .webp({ quality: 78 })
      .toBuffer();
    const thumbKey = `${objectKey}_thumb`;
    await this.client.putObject(this.bucket, objectKey, main.data, main.data.length, {
      'Content-Type': 'image/webp',
    });
    await this.client.putObject(this.bucket, thumbKey, thumb, thumb.length, { 'Content-Type': 'image/webp' });
    return {
      thumbKey,
      mimeType: 'image/webp',
      size: main.data.length,
      width: main.info.width,
      height: main.info.height,
      checksum: createHash('sha256').update(main.data).digest('hex'),
    };
  }

  private async read(key: string): Promise<Buffer> {
    const stream = await this.client.getObject(this.bucket, key);
    const chunks: Buffer[] = [];
    let total = 0;
    for await (const c of stream) {
      total += (c as Buffer).length;
      if (total > config.media.maxBytes) throw Errors.invalid('MEDIA_TOO_LARGE', 'Archivo demasiado grande.');
      chunks.push(c as Buffer);
    }
    return Buffer.concat(chunks);
  }

  /** URL de lectura firmada con control de permisos (GET /media/:id/access). */
  async accessUrl(ctx: AuthContext, assetId: string, variant: 'thumb' | 'full') {
    const a = await this.prisma.mediaAsset.findUnique({ where: { id: assetId } });
    if (!a || a.deletedAt || a.status !== 'READY') throw Errors.notFound('Archivo');
    if (a.ownerType === 'DOG') {
      if (!a.centerId) throw Errors.notFound('Archivo');
      this.access.require(ctx, a.centerId, 'dog.read.basic');
    } else if (a.ownerId !== ctx.user.id) {
      const shared = await this.prisma.membership.findMany({ where: { userId: a.ownerId, active: true } });
      if (!shared.some((m) => ctx.centers.has(m.centerId))) throw Errors.notFound('Archivo');
    }
    const url = await this.sign(variant === 'thumb' ? (a.thumbKey ?? a.objectKey) : a.objectKey);
    return { url, expiresAt: new Date(Date.now() + SIGNED_TTL_SECONDS * 1000).toISOString() };
  }
}
