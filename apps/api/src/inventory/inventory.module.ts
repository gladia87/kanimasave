import {
  Body,
  Controller,
  Delete,
  Get,
  Injectable,
  Module,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  addDays,
  localDate,
  type InventoryArea,
  type InventoryItemDto,
  type InventoryMovementDto,
} from '@kanimasave/shared';
import { IsDateString, IsIn, IsNumber, IsOptional, IsString, Length, MaxLength, Min } from 'class-validator';
import { Ctx, type AuthContext } from '../common/context.js';
import { Errors } from '../common/errors.js';
import { AccessService } from '../access/access.service.js';
import { AuditService } from '../audit/audit.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RealtimeService } from '../realtime/realtime.module.js';
import type { Prisma } from '../generated/prisma/client.js';

const AREAS = ['VET', 'DINING'] as const;
const MANUAL_REASONS = ['IN', 'USE', 'ADJUST', 'EXPIRED'] as const;

class ItemCreateDto {
  @IsIn(AREAS) area!: InventoryArea;
  @IsString() @Length(1, 120) name!: string;
  @IsOptional() @IsString() @MaxLength(60) category?: string | null;
  @IsString() @Length(1, 12) unit!: string;
  @IsOptional() @IsNumber() @Min(0) quantity?: number;
  @IsOptional() @IsNumber() @Min(0) minQuantity?: number | null;
  @IsOptional() @IsDateString() expiresAt?: string | null;
  @IsOptional() @IsString() @MaxLength(80) place?: string | null;
  @IsOptional() @IsString() @MaxLength(500) notes?: string | null;
}

class ItemPatchDto {
  @IsOptional() @IsString() @Length(1, 120) name?: string;
  @IsOptional() @IsString() @MaxLength(60) category?: string | null;
  @IsOptional() @IsString() @Length(1, 12) unit?: string;
  @IsOptional() @IsNumber() @Min(0) minQuantity?: number | null;
  @IsOptional() @IsDateString() expiresAt?: string | null;
  @IsOptional() @IsString() @MaxLength(80) place?: string | null;
  @IsOptional() @IsString() @MaxLength(500) notes?: string | null;
}

class MovementDto {
  /** Cantidad positiva; el signo lo da el motivo (IN suma; USE/EXPIRED restan; ADJUST usa `delta`). */
  @IsNumber() delta!: number;
  @IsIn(MANUAL_REASONS) reason!: (typeof MANUAL_REASONS)[number];
  @IsOptional() @IsString() @MaxLength(300) note?: string;
}

const fullName = (u: { firstName: string; lastName: string }) => `${u.firstName} ${u.lastName}`;
const num = (d: Prisma.Decimal | number | null | undefined) =>
  d === null || d === undefined ? null : Number(d);

/** Gramos → unidad del artículo (solo masa). `null` si la unidad no es de masa. */
export function gramsToUnit(grams: number, unit: string): number | null {
  const u = unit.trim().toLowerCase();
  if (u === 'kg') return grams / 1000;
  if (u === 'g') return grams;
  return null;
}

type Tx = Prisma.TransactionClient;

/**
 * Inventario por zona: botiquín/material (VET) y comida (DINING). Cada cambio de stock es un
 * movimiento inmutable; las raciones servidas y las tomas administradas descuentan automáticamente.
 */
@Injectable()
export class InventoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly audit: AuditService,
    private readonly realtime: RealtimeService,
  ) {}

  async list(ctx: AuthContext, centerId: string, area?: string): Promise<InventoryItemDto[]> {
    this.access.require(ctx, centerId, 'dog.read.basic');
    if (area && !AREAS.includes(area as InventoryArea))
      throw Errors.invalid('INVALID_AREA', 'Zona no válida.');
    const center = await this.prisma.center.findUniqueOrThrow({ where: { id: centerId } });
    const today = localDate(new Date(), center.timezone);
    const soon = addDays(today, 30);
    const items = await this.prisma.inventoryItem.findMany({
      where: { centerId, active: true, ...(area ? { area: area as InventoryArea } : {}) },
      orderBy: [{ area: 'asc' }, { category: 'asc' }, { name: 'asc' }],
    });
    // Consumo diario previsto de cada comida según los planes de los perros presentes.
    const plans = await this.prisma.dog.findMany({
      where: { centerId, deletedAt: null, status: 'PRESENT', foodItemId: { not: null } },
      select: { foodItemId: true, rationGrams: true, mealShifts: true },
    });
    const gramsPerDay = new Map<string, { grams: number; dogs: number }>();
    for (const p of plans) {
      const cur = gramsPerDay.get(p.foodItemId!) ?? { grams: 0, dogs: 0 };
      cur.grams += (p.rationGrams ?? 0) * p.mealShifts.length;
      cur.dogs += 1;
      gramsPerDay.set(p.foodItemId!, cur);
    }
    return items.map((i) => {
      const quantity = Number(i.quantity);
      const min = num(i.minQuantity);
      const exp = i.expiresAt?.toISOString().slice(0, 10) ?? null;
      const use = gramsPerDay.get(i.id);
      const dailyUse = use && use.grams > 0 ? gramsToUnit(use.grams, i.unit) : null;
      return {
        id: i.id,
        area: i.area,
        name: i.name,
        category: i.category,
        unit: i.unit,
        quantity,
        minQuantity: min,
        expiresAt: exp,
        place: i.place,
        notes: i.notes,
        low: min !== null && quantity <= min,
        expired: !!exp && exp < today,
        expiringSoon: !!exp && exp >= today && exp <= soon,
        dailyUse: dailyUse !== null ? Math.round(dailyUse * 1000) / 1000 : null,
        daysLeft: dailyUse ? Math.floor(quantity / dailyUse) : null,
        dogsUsing: use?.dogs ?? 0,
      };
    });
  }

  async lowStockCount(centerId: string, area: InventoryArea): Promise<number> {
    const rows = await this.prisma.$queryRaw<{ n: bigint }[]>`
      SELECT count(*)::bigint AS n FROM "InventoryItem"
      WHERE "centerId" = ${centerId}::uuid AND "area" = ${area}::"InventoryArea" AND "active"
        AND "minQuantity" IS NOT NULL AND "quantity" <= "minQuantity"`;
    return Number(rows[0]?.n ?? 0);
  }

  async create(ctx: AuthContext, centerId: string, dto: ItemCreateDto): Promise<{ id: string }> {
    this.access.require(ctx, centerId, 'inventory.manage');
    const item = await this.prisma.$transaction(async (tx) => {
      const i = await tx.inventoryItem.create({
        data: {
          centerId,
          area: dto.area,
          name: dto.name.trim(),
          category: dto.category?.trim() || null,
          unit: dto.unit.trim(),
          quantity: dto.quantity ?? 0,
          minQuantity: dto.minQuantity ?? null,
          expiresAt: dto.expiresAt ? new Date(`${dto.expiresAt.slice(0, 10)}T00:00:00Z`) : null,
          place: dto.place?.trim() || null,
          notes: dto.notes?.trim() || null,
        },
      });
      if (dto.quantity)
        await tx.inventoryMovement.create({
          data: {
            itemId: i.id,
            centerId,
            delta: dto.quantity,
            reason: 'IN',
            note: 'Alta',
            createdById: ctx.user.id,
          },
        });
      return i;
    });
    await this.audit.log(ctx, {
      action: 'inventory.create',
      entity: 'InventoryItem',
      entityId: item.id,
      centerId,
      after: { area: dto.area, name: dto.name, quantity: dto.quantity ?? 0 },
    });
    this.realtime.emit(centerId, 'inventory.updated', item.id);
    return { id: item.id };
  }

  private async own(ctx: AuthContext, id: string) {
    const i = await this.prisma.inventoryItem.findUnique({ where: { id } });
    if (!i || !ctx.centers.has(i.centerId)) throw Errors.notFound('Artículo');
    return i;
  }

  async patch(ctx: AuthContext, id: string, dto: ItemPatchDto): Promise<{ ok: true }> {
    const i = await this.own(ctx, id);
    this.access.require(ctx, i.centerId, 'inventory.manage');
    const data: Prisma.InventoryItemUpdateInput = {};
    if (dto.name !== undefined) data.name = dto.name.trim();
    if (dto.category !== undefined) data.category = dto.category?.trim() || null;
    if (dto.unit !== undefined) data.unit = dto.unit.trim();
    if (dto.minQuantity !== undefined) data.minQuantity = dto.minQuantity;
    if (dto.expiresAt !== undefined)
      data.expiresAt = dto.expiresAt ? new Date(`${dto.expiresAt.slice(0, 10)}T00:00:00Z`) : null;
    if (dto.place !== undefined) data.place = dto.place?.trim() || null;
    if (dto.notes !== undefined) data.notes = dto.notes?.trim() || null;
    await this.prisma.inventoryItem.update({ where: { id }, data });
    await this.audit.log(ctx, {
      action: 'inventory.update',
      entity: 'InventoryItem',
      entityId: id,
      centerId: i.centerId,
      after: dto,
    });
    this.realtime.emit(i.centerId, 'inventory.updated', id);
    return { ok: true };
  }

  async remove(ctx: AuthContext, id: string): Promise<{ ok: true }> {
    const i = await this.own(ctx, id);
    this.access.require(ctx, i.centerId, 'inventory.manage');
    await this.prisma.$transaction([
      this.prisma.inventoryItem.update({ where: { id }, data: { active: false } }),
      this.prisma.dog.updateMany({ where: { foodItemId: id }, data: { foodItemId: null } }),
    ]);
    await this.audit.log(ctx, {
      action: 'inventory.remove',
      entity: 'InventoryItem',
      entityId: id,
      centerId: i.centerId,
    });
    this.realtime.emit(i.centerId, 'inventory.updated', id);
    return { ok: true };
  }

  async move(ctx: AuthContext, id: string, dto: MovementDto): Promise<{ quantity: number }> {
    const i = await this.own(ctx, id);
    this.access.require(ctx, i.centerId, 'inventory.manage');
    const amount = Math.abs(dto.delta);
    if (!amount && dto.reason !== 'ADJUST') throw Errors.invalid('INVALID_QUANTITY', 'Cantidad no válida.');
    const delta = dto.reason === 'IN' ? amount : dto.reason === 'ADJUST' ? dto.delta : -amount;
    const q = await this.prisma.$transaction(async (tx) => {
      const updated = await this.apply(tx, i.id, i.centerId, delta, dto.reason, ctx.user.id, null, dto.note);
      return updated;
    });
    await this.audit.log(ctx, {
      action: 'inventory.move',
      entity: 'InventoryItem',
      entityId: id,
      centerId: i.centerId,
      after: { delta, reason: dto.reason },
    });
    this.realtime.emit(i.centerId, 'inventory.updated', id);
    return { quantity: q };
  }

  async movements(ctx: AuthContext, id: string): Promise<InventoryMovementDto[]> {
    const i = await this.own(ctx, id);
    this.access.require(ctx, i.centerId, 'dog.read.basic');
    const rows = await this.prisma.inventoryMovement.findMany({
      where: { itemId: id },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    const users = await this.prisma.user.findMany({
      where: { id: { in: [...new Set(rows.map((r) => r.createdById))] } },
    });
    const um = new Map(users.map((u) => [u.id, { id: u.id, displayName: fullName(u) }]));
    return rows.map((r) => ({
      id: r.id,
      delta: Number(r.delta),
      reason: r.reason,
      note: r.note,
      createdBy: um.get(r.createdById) ?? { id: r.createdById, displayName: '—' },
      createdAt: r.createdAt.toISOString(),
    }));
  }

  /** Aplica un movimiento dentro de una transacción. El stock nunca baja de 0. */
  async apply(
    tx: Tx,
    itemId: string,
    centerId: string,
    delta: number,
    reason: string,
    actorId: string,
    refId: string | null,
    note?: string | null,
  ): Promise<number> {
    const rows = await tx.$queryRaw<{ quantity: Prisma.Decimal }[]>`
      UPDATE "InventoryItem" SET "quantity" = GREATEST(0, "quantity" + ${delta}::numeric), "updatedAt" = now()
      WHERE "id" = ${itemId}::uuid RETURNING "quantity"`;
    await tx.inventoryMovement.create({
      data: { itemId, centerId, delta, reason, note: note ?? null, refId, createdById: actorId },
    });
    return Number(rows[0]?.quantity ?? 0);
  }

  /** Revierte los movimientos automáticos asociados a `refId` (deshacer ración / toma). */
  async revert(tx: Tx, refId: string, actorId: string): Promise<void> {
    const moves = await tx.inventoryMovement.findMany({ where: { refId } });
    for (const m of moves)
      await this.apply(
        tx,
        m.itemId,
        m.centerId,
        -Number(m.delta),
        'ADJUST',
        actorId,
        null,
        `Deshecho: ${m.reason}`,
      );
    await tx.inventoryMovement.updateMany({ where: { refId }, data: { refId: null } });
  }
}

@Controller()
export class InventoryController {
  constructor(private readonly inventory: InventoryService) {}

  @Get('centers/:centerId/inventory')
  list(
    @Ctx() ctx: AuthContext,
    @Param('centerId', ParseUUIDPipe) centerId: string,
    @Query('area') area?: string,
  ) {
    return this.inventory.list(ctx, centerId, area);
  }

  @Post('centers/:centerId/inventory')
  create(
    @Ctx() ctx: AuthContext,
    @Param('centerId', ParseUUIDPipe) centerId: string,
    @Body() dto: ItemCreateDto,
  ) {
    return this.inventory.create(ctx, centerId, dto);
  }

  @Patch('inventory/:id')
  patch(@Ctx() ctx: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ItemPatchDto) {
    return this.inventory.patch(ctx, id, dto);
  }

  @Delete('inventory/:id')
  remove(@Ctx() ctx: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.inventory.remove(ctx, id);
  }

  @Post('inventory/:id/movements')
  move(@Ctx() ctx: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: MovementDto) {
    return this.inventory.move(ctx, id, dto);
  }

  @Get('inventory/:id/movements')
  movements(@Ctx() ctx: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.inventory.movements(ctx, id);
  }
}

@Module({
  providers: [InventoryService],
  controllers: [InventoryController],
  exports: [InventoryService],
})
export class InventoryModule {}
