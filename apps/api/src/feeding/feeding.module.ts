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
  isIsoDate,
  localDate,
  MEAL_AUTO_RESOLVE_NOTE,
  mealAlertKey,
  mealShiftAt,
  type FeedingBoardDto,
  type FeedingIntake,
  type FeedingRecordDto,
  type MealShift,
} from '@kanimasave/shared';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { Ctx, type AuthContext } from '../common/context.js';
import { Errors } from '../common/errors.js';
import { AccessService } from '../access/access.service.js';
import { AlertsService } from '../alerts/alerts.service.js';
import { AuditService } from '../audit/audit.service.js';
import { DogStateService } from '../dogs/dog-state.service.js';
import { DogsModule } from '../dogs/dogs.module.js';
import { gramsToUnit, InventoryModule, InventoryService } from '../inventory/inventory.module.js';
import { isUniqueViolation, PrismaService } from '../prisma/prisma.service.js';
import { RealtimeService } from '../realtime/realtime.module.js';

const SHIFTS = ['MORNING', 'MIDDAY', 'EVENING'] as const;
const INTAKES = ['ALL', 'PARTIAL', 'NONE'] as const;

class FeedingCreateDto {
  @IsUUID() dogId!: string;
  @IsIn(SHIFTS) shift!: MealShift;
  /** Fecha local del centro; por defecto, hoy. */
  @IsOptional() @IsString() date?: string;
  @IsOptional() @IsString() @MaxLength(300) note?: string;
}

class IntakeDto {
  @IsIn([...INTAKES, null]) intake!: FeedingIntake | null;
  @IsOptional() @IsString() @MaxLength(300) note?: string;
}

class FeedingPlanDto {
  @IsOptional() @IsUUID() foodItemId?: string | null;
  @IsOptional() @IsInt() @Min(0) @Max(5000) rationGrams?: number | null;
  @IsOptional() @IsArray() @ArrayMaxSize(3) @IsIn(SHIFTS, { each: true }) mealShifts?: MealShift[];
  @IsOptional() @IsString() @MaxLength(300) dietNote?: string | null;
}

const fullName = (u: { firstName: string; lastName: string }) => `${u.firstName} ${u.lastName}`;
const dayOf = (iso: string) => new Date(`${iso}T00:00:00Z`);

/**
 * Comedor: registro OPERATIVO de raciones por turno según el plan de cada perro (pienso del
 * inventario, gramos y turnos). Servir descuenta stock; deshacer lo repone. No es gestión nutricional.
 */
@Injectable()
export class FeedingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly audit: AuditService,
    private readonly dogState: DogStateService,
    private readonly realtime: RealtimeService,
    private readonly inventory: InventoryService,
    private readonly alerts: AlertsService,
  ) {}

  /** La ración ya consta (y no como «no ha comido»): cierra la alerta automática de ese turno. */
  private resolveMealAlert(ctx: AuthContext, centerId: string, dogId: string, shift: MealShift, day: string) {
    return this.alerts.resolveByKey(
      centerId,
      mealAlertKey(dogId, shift, day),
      ctx,
      undefined,
      MEAL_AUTO_RESOLVE_NOTE,
    );
  }

  private resolveDate(date: string | undefined, timezone: string): string {
    if (date === undefined || date === '') return localDate(new Date(), timezone);
    if (!isIsoDate(date)) throw Errors.invalid('INVALID_DATE', 'Fecha no válida (AAAA-MM-DD).');
    return date;
  }

  async board(
    ctx: AuthContext,
    centerId: string,
    date?: string,
    shift?: string,
    all = false,
  ): Promise<FeedingBoardDto> {
    this.access.require(ctx, centerId, 'dog.read.basic');
    if (shift && !SHIFTS.includes(shift as MealShift))
      throw Errors.invalid('INVALID_SHIFT', 'Turno no válido.');
    const s = await this.dogState.load(centerId, { status: 'PRESENT' });
    const tz = s.center.timezone;
    const day = this.resolveDate(date, tz);
    const currentShift = mealShiftAt(new Date(), tz);
    const sh = (shift as MealShift | undefined) ?? currentShift;
    const records = await this.records(centerId, day, sh);
    const byDog = new Map(records.map((r) => [r.dogId, r]));
    const foods = await this.prisma.inventoryItem.findMany({
      where: { id: { in: s.dogs.map((d) => d.foodItemId).filter((x): x is string => !!x) } },
      select: { id: true, name: true, unit: true },
    });
    const fm = new Map(foods.map((f) => [f.id, f]));
    const collator = new Intl.Collator('es', { numeric: true });
    const dogs = s.dogs
      // Solo los perros que comen en este turno (o ya tienen ración registrada en él).
      .filter((d) => all || d.mealShifts.includes(sh) || byDog.has(d.id))
      .map((d) => {
        const item = this.dogState.toListItem(d, s);
        return {
          dogId: d.id,
          name: d.name,
          boxCode: item.boxCode,
          locationSceneKey: d.locations[0]?.location.sceneKey ?? null,
          photoUrl: item.photoUrl,
          sceneState: item.sceneState,
          dietNote: d.dietNote?.trim() || null,
          food: d.foodItemId ? (fm.get(d.foodItemId) ?? null) : null,
          rationGrams: d.rationGrams,
          mealShifts: d.mealShifts,
          record: byDog.get(d.id) ?? null,
        };
      })
      .sort(
        (a, b) => collator.compare(a.boxCode ?? '~', b.boxCode ?? '~') || collator.compare(a.name, b.name),
      );
    return { date: day, shift: sh, currentShift, timezone: tz, dogs };
  }

  async records(centerId: string, day: string, shift?: MealShift): Promise<FeedingRecordDto[]> {
    const rows = await this.prisma.feedingRecord.findMany({
      where: { centerId, day: dayOf(day), ...(shift ? { shift } : {}) },
      include: {
        dog: { include: { locations: { where: { validTo: null }, include: { location: true } } } },
      },
      orderBy: { servedAt: 'desc' },
    });
    const users = await this.prisma.user.findMany({
      where: { id: { in: [...new Set(rows.map((r) => r.servedById))] } },
    });
    const um = new Map(users.map((u) => [u.id, { id: u.id, displayName: fullName(u) }]));
    return rows.map((r) => ({
      id: r.id,
      dogId: r.dogId,
      dogName: r.dog.name,
      boxCode: r.dog.locations[0]?.location.code ?? null,
      day: r.day.toISOString().slice(0, 10),
      shift: r.shift,
      servedAt: r.servedAt.toISOString(),
      servedBy: um.get(r.servedById) ?? { id: r.servedById, displayName: '—' },
      specialDiet: r.specialDiet,
      note: r.note,
      grams: r.grams,
      intake: r.intake,
      intakeAt: r.intakeAt?.toISOString() ?? null,
    }));
  }

  async history(ctx: AuthContext, centerId: string, date?: string): Promise<FeedingRecordDto[]> {
    this.access.require(ctx, centerId, 'dog.read.basic');
    const { center } = await this.dogState.centerSettings(centerId);
    return this.records(centerId, this.resolveDate(date, center.timezone));
  }

  async serve(ctx: AuthContext, centerId: string, dto: FeedingCreateDto): Promise<{ id: string }> {
    this.access.require(ctx, centerId, 'feeding.write');
    const { center } = await this.dogState.centerSettings(centerId);
    const day = this.resolveDate(dto.date, center.timezone);
    if (day > localDate(new Date(), center.timezone))
      throw Errors.invalid('FEEDING_FUTURE', 'No se puede registrar una ración de un día futuro.');
    const dog = await this.prisma.dog.findFirst({
      where: { id: dto.dogId, centerId, deletedAt: null },
      include: { foodItem: true },
    });
    if (!dog) throw Errors.notFound('Perro');
    try {
      const r = await this.prisma.$transaction(async (tx) => {
        const rec = await tx.feedingRecord.create({
          data: {
            centerId,
            dogId: dog.id,
            day: dayOf(day),
            shift: dto.shift,
            servedById: ctx.user.id,
            specialDiet: !!dog.dietNote?.trim(),
            grams: dog.rationGrams,
            note: dto.note?.trim() || null,
          },
        });
        // Descuenta la ración del pienso asignado (si su unidad es de masa).
        const food = dog.foodItem;
        const amount = food && dog.rationGrams ? gramsToUnit(dog.rationGrams, food.unit) : null;
        if (food?.active && amount)
          await this.inventory.apply(
            tx,
            food.id,
            centerId,
            -amount,
            'FEEDING',
            ctx.user.id,
            rec.id,
            dog.name,
          );
        return rec;
      });
      await this.audit.log(ctx, {
        action: 'feeding.serve',
        entity: 'FeedingRecord',
        entityId: r.id,
        centerId,
        after: { dogId: dog.id, day, shift: dto.shift, grams: dog.rationGrams },
      });
      await this.resolveMealAlert(ctx, centerId, dog.id, dto.shift, day);
      this.realtime.emit(centerId, 'feeding.updated', r.id);
      if (dog.foodItemId) this.realtime.emit(centerId, 'inventory.updated', dog.foodItemId);
      return { id: r.id };
    } catch (e) {
      if (isUniqueViolation(e))
        throw Errors.conflict('FEEDING_ALREADY_SERVED', 'La ración de este turno ya está registrada.');
      throw e;
    }
  }

  async setIntake(ctx: AuthContext, id: string, dto: IntakeDto): Promise<{ ok: true }> {
    const r = await this.prisma.feedingRecord.findUnique({ where: { id } });
    if (!r || !ctx.centers.has(r.centerId)) throw Errors.notFound('Registro');
    this.access.require(ctx, r.centerId, 'feeding.write');
    await this.prisma.feedingRecord.update({
      where: { id },
      data: {
        intake: dto.intake,
        intakeAt: dto.intake ? new Date() : null,
        intakeById: dto.intake ? ctx.user.id : null,
        ...(dto.note !== undefined ? { note: dto.note.trim() || null } : {}),
      },
    });
    await this.audit.log(ctx, {
      action: 'feeding.intake',
      entity: 'FeedingRecord',
      entityId: id,
      centerId: r.centerId,
      before: { intake: r.intake },
      after: { intake: dto.intake },
    });
    if (dto.intake !== 'NONE')
      await this.resolveMealAlert(ctx, r.centerId, r.dogId, r.shift, r.day.toISOString().slice(0, 10));
    this.realtime.emit(r.centerId, 'feeding.updated', id);
    return { ok: true };
  }

  async undo(ctx: AuthContext, id: string): Promise<{ ok: true }> {
    const r = await this.prisma.feedingRecord.findUnique({ where: { id } });
    if (!r || !ctx.centers.has(r.centerId)) throw Errors.notFound('Registro');
    this.access.require(ctx, r.centerId, 'feeding.write');
    await this.prisma.$transaction(async (tx) => {
      await this.inventory.revert(tx, id, ctx.user.id);
      await tx.feedingRecord.delete({ where: { id } });
    });
    await this.audit.log(ctx, {
      action: 'feeding.undo',
      entity: 'FeedingRecord',
      entityId: id,
      centerId: r.centerId,
      before: { dogId: r.dogId, day: r.day.toISOString().slice(0, 10), shift: r.shift },
    });
    this.realtime.emit(r.centerId, 'feeding.updated', id);
    this.realtime.emit(r.centerId, 'inventory.updated', id);
    return { ok: true };
  }

  async setPlan(ctx: AuthContext, dogId: string, dto: FeedingPlanDto): Promise<{ ok: true }> {
    const dog = await this.prisma.dog.findUnique({ where: { id: dogId } });
    if (!dog || dog.deletedAt || !ctx.centers.has(dog.centerId)) throw Errors.notFound('Perro');
    if (!this.access.has(ctx, dog.centerId, 'feeding.plan'))
      this.access.require(ctx, dog.centerId, 'dog.write');
    if (dto.foodItemId) {
      const item = await this.prisma.inventoryItem.findFirst({
        where: { id: dto.foodItemId, centerId: dog.centerId, area: 'DINING', active: true },
      });
      if (!item)
        throw Errors.invalid('INVALID_FOOD_ITEM', 'La comida debe ser un artículo activo del comedor.');
    }
    const data = {
      ...(dto.foodItemId !== undefined ? { foodItemId: dto.foodItemId } : {}),
      ...(dto.rationGrams !== undefined ? { rationGrams: dto.rationGrams } : {}),
      ...(dto.mealShifts !== undefined ? { mealShifts: [...new Set(dto.mealShifts)] } : {}),
      ...(dto.dietNote !== undefined ? { dietNote: dto.dietNote?.trim() || null } : {}),
    };
    await this.prisma.dog.update({ where: { id: dogId }, data: { ...data, version: { increment: 1 } } });
    await this.audit.log(ctx, {
      action: 'feeding.plan',
      entity: 'Dog',
      entityId: dogId,
      centerId: dog.centerId,
      before: {
        foodItemId: dog.foodItemId,
        rationGrams: dog.rationGrams,
        mealShifts: dog.mealShifts,
        dietNote: dog.dietNote,
      },
      after: data,
    });
    this.realtime.emit(dog.centerId, 'dog.updated', dogId);
    this.realtime.emit(dog.centerId, 'inventory.updated', dogId);
    return { ok: true };
  }
}

@Controller()
export class FeedingController {
  constructor(private readonly feeding: FeedingService) {}

  @Get('centers/:centerId/feeding')
  board(
    @Ctx() ctx: AuthContext,
    @Param('centerId', ParseUUIDPipe) centerId: string,
    @Query('date') date?: string,
    @Query('shift') shift?: string,
    @Query('all') all?: string,
  ) {
    return this.feeding.board(ctx, centerId, date, shift, all === 'true');
  }

  @Get('centers/:centerId/feeding/records')
  history(
    @Ctx() ctx: AuthContext,
    @Param('centerId', ParseUUIDPipe) centerId: string,
    @Query('date') date?: string,
  ) {
    return this.feeding.history(ctx, centerId, date);
  }

  @Post('centers/:centerId/feeding')
  serve(
    @Ctx() ctx: AuthContext,
    @Param('centerId', ParseUUIDPipe) centerId: string,
    @Body() dto: FeedingCreateDto,
  ) {
    return this.feeding.serve(ctx, centerId, dto);
  }

  @Patch('feeding/:id/intake')
  intake(@Ctx() ctx: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: IntakeDto) {
    return this.feeding.setIntake(ctx, id, dto);
  }

  @Delete('feeding/:id')
  undo(@Ctx() ctx: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.feeding.undo(ctx, id);
  }

  @Patch('dogs/:id/feeding-plan')
  plan(@Ctx() ctx: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: FeedingPlanDto) {
    return this.feeding.setPlan(ctx, id, dto);
  }
}

@Module({
  imports: [DogsModule, InventoryModule],
  providers: [FeedingService],
  controllers: [FeedingController],
})
export class FeedingModule {}
