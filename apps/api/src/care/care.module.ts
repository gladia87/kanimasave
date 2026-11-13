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
  isIsoDate,
  localDate,
  localTime,
  type DogCareDto,
  type DoseSlotDto,
  type DoseState,
  type IncidentDto,
  type MedicationPlanDto,
  type UserSummaryDto,
  type VetAgendaDto,
  type VetFollowUpDto,
} from '@kanimasave/shared';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Ctx, type AuthContext } from '../common/context.js';
import { Errors } from '../common/errors.js';
import { AccessService } from '../access/access.service.js';
import { OperationsService } from '../alerts/alerts.module.js';
import { AuditService } from '../audit/audit.service.js';
import { InventoryModule, InventoryService } from '../inventory/inventory.module.js';
import { isUniqueViolation, PrismaService } from '../prisma/prisma.service.js';
import { RealtimeService } from '../realtime/realtime.module.js';

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

class PlanCreateDto {
  @IsUUID() dogId!: string;
  @IsString() @Length(1, 120) medication!: string;
  @IsString() @Length(1, 120) dose!: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(8) @Matches(HHMM, { each: true }) times!: string[];
  @IsOptional() @IsBoolean() withFood?: boolean;
  @IsOptional() @IsString() @MaxLength(1000) instructions?: string;
  @IsOptional() @IsDateString() startDate?: string;
  @IsOptional() @IsDateString() endDate?: string | null;
  @IsOptional() @IsUUID() itemId?: string | null;
  @IsOptional() @IsNumber() @Min(0) doseAmount?: number | null;
}

class PlanPatchDto {
  @IsOptional() @IsBoolean() active?: boolean;
  @IsOptional() @IsString() @Length(1, 120) dose?: string;
  @IsOptional() @IsArray() @ArrayMinSize(1) @ArrayMaxSize(8) @Matches(HHMM, { each: true }) times?: string[];
  @IsOptional() @IsDateString() endDate?: string | null;
  @IsOptional() @IsString() @MaxLength(1000) instructions?: string | null;
}

class DoseDto {
  @IsUUID() planId!: string;
  @Matches(HHMM) slot!: string;
  @IsOptional() @IsDateString() date?: string;
  @IsIn(['GIVEN', 'SKIPPED']) status!: 'GIVEN' | 'SKIPPED';
  @IsOptional() @IsString() @MaxLength(300) note?: string;
}

class FollowUpCreateDto {
  @IsUUID() dogId!: string;
  @IsString() @Length(2, 160) title!: string;
  @IsOptional() @IsString() @MaxLength(1000) detail?: string;
  @IsDateString() dueDate!: string;
  @IsOptional() @IsUUID() incidentId?: string;
}

class FollowUpPatchDto {
  @IsOptional() @IsIn(['OPEN', 'DONE', 'CANCELLED']) status?: 'OPEN' | 'DONE' | 'CANCELLED';
  @IsOptional() @IsString() @MaxLength(1000) outcome?: string;
  @IsOptional() @IsDateString() dueDate?: string;
}

class FollowUpInlineDto {
  @IsString() @Length(2, 160) title!: string;
  @IsDateString() dueDate!: string;
}

class VetReviewDto {
  @IsString() @Length(2, 1000) outcome!: string;
  @IsOptional() @ValidateNested() @Type(() => FollowUpInlineDto) followUp?: FollowUpInlineDto;
}

class NeedsVetDto {
  @IsBoolean() needsVet!: boolean;
}

const fullName = (u: { firstName: string; lastName: string }) => `${u.firstName} ${u.lastName}`;
const dayOf = (iso: string) => new Date(`${iso.slice(0, 10)}T00:00:00Z`);
const iso = (d: Date | null | undefined) => d?.toISOString().slice(0, 10) ?? null;

/** Minutos desde medianoche de «HH:MM». */
const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
/** Margen para considerar que una toma «toca ahora» (±30 min). */
const DUE_WINDOW = 30;

export function doseState(day: string, today: string, now: string, slot: string): DoseState {
  if (day < today) return 'OVERDUE';
  if (day > today) return 'UPCOMING';
  const d = mins(slot) - mins(now);
  if (d < -DUE_WINDOW) return 'OVERDUE';
  if (d <= DUE_WINDOW) return 'DUE';
  return 'UPCOMING';
}

/**
 * Cuidados veterinarios OPERATIVOS: pautas de medicación y su registro de tomas, seguimientos e
 * incidencias que requieren veterinaria. No es historia clínica ni receta: los textos sanitarios solo
 * se devuelven con `dog.read.health`.
 */
@Injectable()
export class CareService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly audit: AuditService,
    private readonly realtime: RealtimeService,
    private readonly inventory: InventoryService,
    private readonly ops: OperationsService,
  ) {}

  private async tz(centerId: string): Promise<string> {
    return (await this.prisma.center.findUniqueOrThrow({ where: { id: centerId } })).timezone;
  }

  private resolveDate(date: string | undefined, tz: string): string {
    if (!date) return localDate(new Date(), tz);
    const d = date.slice(0, 10);
    if (!isIsoDate(d)) throw Errors.invalid('INVALID_DATE', 'Fecha no válida (AAAA-MM-DD).');
    return d;
  }

  private async users(ids: (string | null | undefined)[]): Promise<Map<string, UserSummaryDto>> {
    const list = [...new Set(ids.filter((x): x is string => !!x))];
    const rows = list.length ? await this.prisma.user.findMany({ where: { id: { in: list } } }) : [];
    return new Map(rows.map((u) => [u.id, { id: u.id, displayName: fullName(u) }]));
  }

  private async dogs(ids: string[]) {
    const rows = await this.prisma.dog.findMany({
      where: { id: { in: [...new Set(ids)] } },
      select: {
        id: true,
        name: true,
        locations: { where: { validTo: null }, select: { location: { select: { code: true } } } },
      },
    });
    return new Map(rows.map((d) => [d.id, { name: d.name, boxCode: d.locations[0]?.location.code ?? null }]));
  }

  /* ---------------------------------------------------------------- agenda */

  async agenda(ctx: AuthContext, centerId: string, date?: string): Promise<VetAgendaDto> {
    this.access.require(ctx, centerId, 'dog.read.basic');
    const health = this.access.has(ctx, centerId, 'dog.read.health');
    const tz = await this.tz(centerId);
    const today = localDate(new Date(), tz);
    const day = this.resolveDate(date, tz);
    const now = localTime(new Date(), tz);
    const [plans, doses, incidents, followUps, notices, lowStock] = await Promise.all([
      this.prisma.medicationPlan.findMany({
        where: {
          centerId,
          active: true,
          startDate: { lte: dayOf(day) },
          OR: [{ endDate: null }, { endDate: { gte: dayOf(day) } }],
          dog: { deletedAt: null, status: { in: ['PRESENT', 'UNAVAILABLE'] } },
        },
      }),
      this.prisma.medicationDose.findMany({ where: { centerId, day: dayOf(day) } }),
      this.prisma.incident.findMany({
        where: { centerId, needsVet: true, vetReviewedAt: null, status: { not: 'RESOLVED' } },
        include: { dog: { select: { name: true } }, reportedBy: true, assignedTo: true },
        orderBy: { occurredAt: 'desc' },
      }),
      this.prisma.vetFollowUp.findMany({
        where: { centerId, status: 'OPEN', dueDate: { lte: dayOf(addDays(day, 7)) } },
        orderBy: { dueDate: 'asc' },
      }),
      this.ops.vetNotices(ctx, centerId),
      this.inventory.lowStockCount(centerId, 'VET'),
    ]);
    const dm = await this.dogs([...plans.map((p) => p.dogId), ...followUps.map((f) => f.dogId)]);
    const um = await this.users([
      ...doses.map((d) => d.recordedById),
      ...followUps.flatMap((f) => [f.createdById, f.doneById]),
    ]);
    const recBy = new Map(doses.map((d) => [`${d.planId}|${d.slot}`, d]));
    const slots: DoseSlotDto[] = plans
      .flatMap((p) =>
        [...p.times].sort().map((slot) => {
          const rec = recBy.get(`${p.id}|${slot}`);
          const dog = dm.get(p.dogId);
          return {
            planId: p.id,
            dogId: p.dogId,
            dogName: dog?.name ?? '—',
            boxCode: dog?.boxCode ?? null,
            slot,
            medication: health ? p.medication : null,
            dose: health ? p.dose : null,
            withFood: p.withFood,
            state: rec ? rec.status : doseState(day, today, now, slot),
            record: rec
              ? {
                  id: rec.id,
                  status: rec.status,
                  recordedAt: rec.recordedAt.toISOString(),
                  recordedBy: um.get(rec.recordedById) ?? { id: rec.recordedById, displayName: '—' },
                  note: health ? rec.note : null,
                }
              : null,
          };
        }),
      )
      .sort((a, b) => a.slot.localeCompare(b.slot) || a.dogName.localeCompare(b.dogName, 'es'));
    return {
      date: day,
      now,
      canSeeHealth: health,
      doses: slots,
      incidents: await this.incidentDtos(incidents, health),
      followUps: followUps.map((f) => this.followUpDto(f, dm, um, health)),
      notices,
      lowStock,
    };
  }

  private async incidentDtos(
    rows: {
      id: string;
      type: string;
      severity: IncidentDto['severity'];
      description: string;
      status: string;
      dogId: string | null;
      walkGroupId: string | null;
      occurredAt: Date;
      resolvedAt: Date | null;
      needsVet: boolean;
      vetReviewedAt: Date | null;
      vetReviewedById: string | null;
      vetOutcome: string | null;
      dog: { name: string } | null;
      reportedBy: { id: string; firstName: string; lastName: string };
      assignedTo: { id: string; firstName: string; lastName: string } | null;
    }[],
    health: boolean,
  ): Promise<IncidentDto[]> {
    const um = await this.users(rows.map((r) => r.vetReviewedById));
    return rows.map((i) => ({
      id: i.id,
      type: i.type,
      severity: i.severity,
      description: i.description,
      status: i.status as IncidentDto['status'],
      dogId: i.dogId,
      dogName: i.dog?.name ?? null,
      walkGroupId: i.walkGroupId,
      reportedBy: { id: i.reportedBy.id, displayName: fullName(i.reportedBy) },
      assignedTo: i.assignedTo ? { id: i.assignedTo.id, displayName: fullName(i.assignedTo) } : null,
      occurredAt: i.occurredAt.toISOString(),
      resolvedAt: i.resolvedAt?.toISOString() ?? null,
      needsVet: i.needsVet,
      vetReviewedAt: i.vetReviewedAt?.toISOString() ?? null,
      vetReviewedBy: i.vetReviewedById ? (um.get(i.vetReviewedById) ?? null) : null,
      vetOutcome: health ? i.vetOutcome : null,
    }));
  }

  private followUpDto(
    f: {
      id: string;
      dogId: string;
      title: string;
      detail: string | null;
      dueDate: Date;
      status: VetFollowUpDto['status'];
      incidentId: string | null;
      createdById: string;
      doneById: string | null;
      doneAt: Date | null;
      outcome: string | null;
    },
    dm: Map<string, { name: string; boxCode: string | null }>,
    um: Map<string, UserSummaryDto>,
    health: boolean,
  ): VetFollowUpDto {
    const dog = dm.get(f.dogId);
    return {
      id: f.id,
      dogId: f.dogId,
      dogName: dog?.name ?? '—',
      boxCode: dog?.boxCode ?? null,
      title: health ? f.title : null,
      detail: health ? f.detail : null,
      dueDate: iso(f.dueDate)!,
      status: f.status,
      incidentId: f.incidentId,
      createdBy: um.get(f.createdById) ?? { id: f.createdById, displayName: '—' },
      doneBy: f.doneById ? (um.get(f.doneById) ?? null) : null,
      doneAt: f.doneAt?.toISOString() ?? null,
      outcome: health ? f.outcome : null,
    };
  }

  /* ------------------------------------------------------------- ficha */

  async dogCare(ctx: AuthContext, dogId: string): Promise<DogCareDto> {
    const dog = await this.prisma.dog.findUnique({ where: { id: dogId } });
    if (!dog || dog.deletedAt || !ctx.centers.has(dog.centerId)) throw Errors.notFound('Perro');
    const centerId = dog.centerId;
    const health = this.access.has(ctx, centerId, 'dog.read.health');
    const tz = await this.tz(centerId);
    const today = localDate(new Date(), tz);
    const [agenda, plans, fuRows, incRows, feedRows] = await Promise.all([
      this.agenda(ctx, centerId, today),
      this.plans(ctx, centerId, dogId, true),
      this.prisma.vetFollowUp.findMany({
        where: { dogId, status: { in: ['OPEN', 'DONE'] } },
        orderBy: [{ status: 'asc' }, { dueDate: 'desc' }],
        take: 20,
      }),
      this.prisma.incident.findMany({
        where: { dogId, needsVet: true },
        include: { dog: { select: { name: true } }, reportedBy: true, assignedTo: true },
        orderBy: { occurredAt: 'desc' },
        take: 20,
      }),
      this.prisma.feedingRecord.findMany({
        where: { dogId, day: { gte: dayOf(addDays(today, -13)) } },
        orderBy: [{ day: 'desc' }, { servedAt: 'desc' }],
      }),
    ]);
    const dm = await this.dogs([dogId]);
    const um = await this.users([
      ...fuRows.flatMap((f) => [f.createdById, f.doneById]),
      ...feedRows.map((r) => r.servedById),
    ]);
    const box = dm.get(dogId)?.boxCode ?? null;
    return {
      canSeeHealth: health,
      date: today,
      doses: agenda.doses.filter((d) => d.dogId === dogId),
      plans: plans.filter((p) => p.active).concat(plans.filter((p) => !p.active).slice(0, 5)),
      followUps: fuRows.map((f) => this.followUpDto(f, dm, um, health)),
      incidents: await this.incidentDtos(incRows, health),
      feeding: feedRows.map((r) => ({
        id: r.id,
        dogId,
        dogName: dog.name,
        boxCode: box,
        day: iso(r.day)!,
        shift: r.shift,
        servedAt: r.servedAt.toISOString(),
        servedBy: um.get(r.servedById) ?? { id: r.servedById, displayName: '—' },
        specialDiet: r.specialDiet,
        note: r.note,
        grams: r.grams,
        intake: r.intake,
        intakeAt: r.intakeAt?.toISOString() ?? null,
      })),
    };
  }

  /* ------------------------------------------------------------ medicación */

  async plans(
    ctx: AuthContext,
    centerId: string,
    dogId?: string,
    all?: boolean,
  ): Promise<MedicationPlanDto[]> {
    this.access.require(ctx, centerId, 'dog.read.basic');
    const health = this.access.has(ctx, centerId, 'dog.read.health');
    const rows = await this.prisma.medicationPlan.findMany({
      where: { centerId, ...(dogId ? { dogId } : {}), ...(all ? {} : { active: true }) },
      include: { item: { select: { id: true, name: true, unit: true } } },
      orderBy: [{ active: 'desc' }, { startDate: 'desc' }],
      take: 300,
    });
    const dm = await this.dogs(rows.map((r) => r.dogId));
    const um = await this.users(rows.map((r) => r.createdById));
    return rows.map((p) => ({
      id: p.id,
      dogId: p.dogId,
      dogName: dm.get(p.dogId)?.name ?? '—',
      boxCode: dm.get(p.dogId)?.boxCode ?? null,
      medication: health ? p.medication : null,
      dose: health ? p.dose : null,
      times: [...p.times].sort(),
      withFood: p.withFood,
      instructions: health ? p.instructions : null,
      startDate: iso(p.startDate)!,
      endDate: iso(p.endDate),
      active: p.active,
      item: health ? p.item : null,
      doseAmount: p.doseAmount === null ? null : Number(p.doseAmount),
      createdBy: um.get(p.createdById) ?? { id: p.createdById, displayName: '—' },
    }));
  }

  async createPlan(ctx: AuthContext, centerId: string, dto: PlanCreateDto): Promise<{ id: string }> {
    this.access.require(ctx, centerId, 'vet.care.manage');
    const dog = await this.prisma.dog.findFirst({ where: { id: dto.dogId, centerId, deletedAt: null } });
    if (!dog) throw Errors.notFound('Perro');
    if (dto.itemId) {
      const item = await this.prisma.inventoryItem.findFirst({
        where: { id: dto.itemId, centerId, active: true },
      });
      if (!item) throw Errors.invalid('INVALID_ITEM', 'Artículo de inventario no válido.');
    }
    const tz = await this.tz(centerId);
    const start = dto.startDate ? dto.startDate.slice(0, 10) : localDate(new Date(), tz);
    if (dto.endDate && dto.endDate.slice(0, 10) < start)
      throw Errors.invalid('INVALID_RANGE', 'La fecha de fin es anterior al inicio.');
    const p = await this.prisma.medicationPlan.create({
      data: {
        centerId,
        dogId: dog.id,
        medication: dto.medication.trim(),
        dose: dto.dose.trim(),
        times: [...new Set(dto.times)].sort(),
        withFood: dto.withFood ?? false,
        instructions: dto.instructions?.trim() || null,
        startDate: dayOf(start),
        endDate: dto.endDate ? dayOf(dto.endDate) : null,
        itemId: dto.itemId ?? null,
        doseAmount: dto.doseAmount ?? null,
        createdById: ctx.user.id,
      },
    });
    await this.audit.log(ctx, {
      action: 'medication.plan.create',
      entity: 'MedicationPlan',
      entityId: p.id,
      centerId,
      after: { dogId: dog.id, times: p.times, startDate: start },
    });
    this.realtime.emit(centerId, 'care.updated', p.id);
    return { id: p.id };
  }

  async patchPlan(ctx: AuthContext, id: string, dto: PlanPatchDto): Promise<{ ok: true }> {
    const p = await this.prisma.medicationPlan.findUnique({ where: { id } });
    if (!p || !ctx.centers.has(p.centerId)) throw Errors.notFound('Pauta');
    this.access.require(ctx, p.centerId, 'vet.care.manage');
    await this.prisma.medicationPlan.update({
      where: { id },
      data: {
        ...(dto.active === false ? { active: false, stoppedAt: new Date(), stoppedById: ctx.user.id } : {}),
        ...(dto.active === true ? { active: true, stoppedAt: null, stoppedById: null } : {}),
        ...(dto.dose !== undefined ? { dose: dto.dose.trim() } : {}),
        ...(dto.times !== undefined ? { times: [...new Set(dto.times)].sort() } : {}),
        ...(dto.endDate !== undefined ? { endDate: dto.endDate ? dayOf(dto.endDate) : null } : {}),
        ...(dto.instructions !== undefined ? { instructions: dto.instructions?.trim() || null } : {}),
      },
    });
    await this.audit.log(ctx, {
      action: 'medication.plan.update',
      entity: 'MedicationPlan',
      entityId: id,
      centerId: p.centerId,
      before: { active: p.active, times: p.times },
      after: { active: dto.active, times: dto.times },
    });
    this.realtime.emit(p.centerId, 'care.updated', id);
    return { ok: true };
  }

  async recordDose(ctx: AuthContext, centerId: string, dto: DoseDto): Promise<{ id: string }> {
    this.access.require(ctx, centerId, 'medication.administer');
    const p = await this.prisma.medicationPlan.findFirst({
      where: { id: dto.planId, centerId },
      include: { dog: { select: { name: true } } },
    });
    if (!p) throw Errors.notFound('Pauta');
    const tz = await this.tz(centerId);
    const day = this.resolveDate(dto.date, tz);
    if (day > localDate(new Date(), tz))
      throw Errors.invalid('DOSE_FUTURE', 'No se puede registrar una toma de un día futuro.');
    if (!p.times.includes(dto.slot)) throw Errors.invalid('INVALID_SLOT', 'Hora no prevista en la pauta.');
    if (!p.active || iso(p.startDate)! > day || (p.endDate && iso(p.endDate)! < day))
      throw Errors.invalid('PLAN_NOT_ACTIVE', 'La pauta no está activa en esa fecha.');
    try {
      const d = await this.prisma.$transaction(async (tx) => {
        const dose = await tx.medicationDose.create({
          data: {
            planId: p.id,
            centerId,
            dogId: p.dogId,
            day: dayOf(day),
            slot: dto.slot,
            status: dto.status,
            recordedById: ctx.user.id,
            note: dto.note?.trim() || null,
          },
        });
        if (dto.status === 'GIVEN' && p.itemId && p.doseAmount && Number(p.doseAmount) > 0)
          await this.inventory.apply(
            tx,
            p.itemId,
            centerId,
            -Number(p.doseAmount),
            'DOSE',
            ctx.user.id,
            dose.id,
            p.dog.name,
          );
        return dose;
      });
      await this.audit.log(ctx, {
        action: 'medication.dose',
        entity: 'MedicationDose',
        entityId: d.id,
        centerId,
        after: { planId: p.id, day, slot: dto.slot, status: dto.status },
      });
      this.realtime.emit(centerId, 'care.updated', d.id);
      if (p.itemId) this.realtime.emit(centerId, 'inventory.updated', p.itemId);
      return { id: d.id };
    } catch (e) {
      if (isUniqueViolation(e))
        throw Errors.conflict('DOSE_ALREADY_RECORDED', 'Esta toma ya está registrada.');
      throw e;
    }
  }

  async undoDose(ctx: AuthContext, id: string): Promise<{ ok: true }> {
    const d = await this.prisma.medicationDose.findUnique({ where: { id } });
    if (!d || !ctx.centers.has(d.centerId)) throw Errors.notFound('Toma');
    this.access.require(ctx, d.centerId, 'medication.administer');
    await this.prisma.$transaction(async (tx) => {
      await this.inventory.revert(tx, id, ctx.user.id);
      await tx.medicationDose.delete({ where: { id } });
    });
    await this.audit.log(ctx, {
      action: 'medication.dose.undo',
      entity: 'MedicationDose',
      entityId: id,
      centerId: d.centerId,
      before: { planId: d.planId, slot: d.slot, status: d.status },
    });
    this.realtime.emit(d.centerId, 'care.updated', id);
    return { ok: true };
  }

  /* ----------------------------------------------------------- seguimientos */

  async followUps(ctx: AuthContext, centerId: string, status?: string): Promise<VetFollowUpDto[]> {
    this.access.require(ctx, centerId, 'dog.read.basic');
    const health = this.access.has(ctx, centerId, 'dog.read.health');
    const rows = await this.prisma.vetFollowUp.findMany({
      where: { centerId, status: (status as never) ?? 'OPEN' },
      orderBy: status && status !== 'OPEN' ? { doneAt: 'desc' } : { dueDate: 'asc' },
      take: 200,
    });
    const dm = await this.dogs(rows.map((r) => r.dogId));
    const um = await this.users(rows.flatMap((r) => [r.createdById, r.doneById]));
    return rows.map((f) => this.followUpDto(f, dm, um, health));
  }

  async createFollowUp(ctx: AuthContext, centerId: string, dto: FollowUpCreateDto): Promise<{ id: string }> {
    this.access.require(ctx, centerId, 'vet.care.manage');
    const dog = await this.prisma.dog.findFirst({ where: { id: dto.dogId, centerId, deletedAt: null } });
    if (!dog) throw Errors.notFound('Perro');
    const f = await this.prisma.vetFollowUp.create({
      data: {
        centerId,
        dogId: dog.id,
        title: dto.title.trim(),
        detail: dto.detail?.trim() || null,
        dueDate: dayOf(dto.dueDate),
        incidentId: dto.incidentId ?? null,
        createdById: ctx.user.id,
      },
    });
    await this.audit.log(ctx, {
      action: 'vet.followup.create',
      entity: 'VetFollowUp',
      entityId: f.id,
      centerId,
      after: { dogId: dog.id, dueDate: dto.dueDate.slice(0, 10) },
    });
    this.realtime.emit(centerId, 'care.updated', f.id);
    return { id: f.id };
  }

  async patchFollowUp(ctx: AuthContext, id: string, dto: FollowUpPatchDto): Promise<{ ok: true }> {
    const f = await this.prisma.vetFollowUp.findUnique({ where: { id } });
    if (!f || !ctx.centers.has(f.centerId)) throw Errors.notFound('Seguimiento');
    this.access.require(ctx, f.centerId, 'vet.care.manage');
    const closing = dto.status === 'DONE' || dto.status === 'CANCELLED';
    await this.prisma.vetFollowUp.update({
      where: { id },
      data: {
        ...(dto.status ? { status: dto.status } : {}),
        ...(closing ? { doneAt: new Date(), doneById: ctx.user.id } : {}),
        ...(dto.status === 'OPEN' ? { doneAt: null, doneById: null } : {}),
        ...(dto.outcome !== undefined ? { outcome: dto.outcome.trim() || null } : {}),
        ...(dto.dueDate ? { dueDate: dayOf(dto.dueDate) } : {}),
      },
    });
    await this.audit.log(ctx, {
      action: 'vet.followup.update',
      entity: 'VetFollowUp',
      entityId: id,
      centerId: f.centerId,
      before: { status: f.status },
      after: { status: dto.status ?? f.status },
    });
    this.realtime.emit(f.centerId, 'care.updated', id);
    return { ok: true };
  }

  /* ----------------------------------------------------------- incidencias */

  async vetIncidents(ctx: AuthContext, centerId: string, reviewed: boolean): Promise<IncidentDto[]> {
    this.access.require(ctx, centerId, 'dog.read.basic');
    const health = this.access.has(ctx, centerId, 'dog.read.health');
    const rows = await this.prisma.incident.findMany({
      where: {
        centerId,
        needsVet: true,
        ...(reviewed ? { vetReviewedAt: { not: null } } : { vetReviewedAt: null }),
      },
      include: { dog: { select: { name: true } }, reportedBy: true, assignedTo: true },
      orderBy: reviewed ? { vetReviewedAt: 'desc' } : { occurredAt: 'desc' },
      take: 100,
    });
    return this.incidentDtos(rows, health);
  }

  async review(ctx: AuthContext, id: string, dto: VetReviewDto): Promise<{ ok: true; followUpId?: string }> {
    const i = await this.prisma.incident.findUnique({ where: { id } });
    if (!i || !ctx.centers.has(i.centerId)) throw Errors.notFound('Incidencia');
    this.access.require(ctx, i.centerId, 'vet.care.manage');
    let followUpId: string | undefined;
    await this.prisma.$transaction(async (tx) => {
      await tx.incident.update({
        where: { id },
        data: { vetReviewedAt: new Date(), vetReviewedById: ctx.user.id, vetOutcome: dto.outcome.trim() },
      });
      if (dto.followUp && i.dogId) {
        const f = await tx.vetFollowUp.create({
          data: {
            centerId: i.centerId,
            dogId: i.dogId,
            incidentId: i.id,
            title: dto.followUp.title.trim(),
            dueDate: dayOf(dto.followUp.dueDate),
            createdById: ctx.user.id,
          },
        });
        followUpId = f.id;
      }
    });
    await this.audit.log(ctx, {
      action: 'incident.vet.review',
      entity: 'Incident',
      entityId: id,
      centerId: i.centerId,
      after: { followUpId: followUpId ?? null },
    });
    this.realtime.emit(i.centerId, 'care.updated', id);
    return { ok: true, ...(followUpId ? { followUpId } : {}) };
  }

  async setNeedsVet(ctx: AuthContext, id: string, dto: NeedsVetDto): Promise<{ ok: true }> {
    const i = await this.prisma.incident.findUnique({ where: { id } });
    if (!i || !ctx.centers.has(i.centerId)) throw Errors.notFound('Incidencia');
    if (!this.access.has(ctx, i.centerId, 'vet.care.manage'))
      this.access.require(ctx, i.centerId, 'incident.resolve');
    await this.prisma.incident.update({
      where: { id },
      data: { needsVet: dto.needsVet, ...(dto.needsVet ? {} : { vetReviewedAt: null }) },
    });
    await this.audit.log(ctx, {
      action: 'incident.needsVet',
      entity: 'Incident',
      entityId: id,
      centerId: i.centerId,
      before: { needsVet: i.needsVet },
      after: { needsVet: dto.needsVet },
    });
    this.realtime.emit(i.centerId, 'care.updated', id);
    return { ok: true };
  }
}

@Controller()
export class CareController {
  constructor(private readonly care: CareService) {}

  @Get('centers/:centerId/vet/agenda')
  agenda(
    @Ctx() ctx: AuthContext,
    @Param('centerId', ParseUUIDPipe) centerId: string,
    @Query('date') date?: string,
  ) {
    return this.care.agenda(ctx, centerId, date);
  }

  @Get('dogs/:id/care')
  dogCare(@Ctx() ctx: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.care.dogCare(ctx, id);
  }

  @Get('centers/:centerId/medication-plans')
  plans(
    @Ctx() ctx: AuthContext,
    @Param('centerId', ParseUUIDPipe) centerId: string,
    @Query('dogId') dogId?: string,
    @Query('all') all?: string,
  ) {
    return this.care.plans(ctx, centerId, dogId, all === 'true');
  }

  @Post('centers/:centerId/medication-plans')
  createPlan(
    @Ctx() ctx: AuthContext,
    @Param('centerId', ParseUUIDPipe) centerId: string,
    @Body() dto: PlanCreateDto,
  ) {
    return this.care.createPlan(ctx, centerId, dto);
  }

  @Patch('medication-plans/:id')
  patchPlan(@Ctx() ctx: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: PlanPatchDto) {
    return this.care.patchPlan(ctx, id, dto);
  }

  @Post('centers/:centerId/medication-doses')
  dose(@Ctx() ctx: AuthContext, @Param('centerId', ParseUUIDPipe) centerId: string, @Body() dto: DoseDto) {
    return this.care.recordDose(ctx, centerId, dto);
  }

  @Delete('medication-doses/:id')
  undoDose(@Ctx() ctx: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.care.undoDose(ctx, id);
  }

  @Get('centers/:centerId/vet/follow-ups')
  followUps(
    @Ctx() ctx: AuthContext,
    @Param('centerId', ParseUUIDPipe) centerId: string,
    @Query('status') status?: string,
  ) {
    if (status && !['OPEN', 'DONE', 'CANCELLED'].includes(status))
      throw Errors.invalid('INVALID_STATUS', 'Estado no válido.');
    return this.care.followUps(ctx, centerId, status);
  }

  @Post('centers/:centerId/vet/follow-ups')
  createFollowUp(
    @Ctx() ctx: AuthContext,
    @Param('centerId', ParseUUIDPipe) centerId: string,
    @Body() dto: FollowUpCreateDto,
  ) {
    return this.care.createFollowUp(ctx, centerId, dto);
  }

  @Patch('vet/follow-ups/:id')
  patchFollowUp(
    @Ctx() ctx: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: FollowUpPatchDto,
  ) {
    return this.care.patchFollowUp(ctx, id, dto);
  }

  @Get('centers/:centerId/vet/incidents')
  incidents(
    @Ctx() ctx: AuthContext,
    @Param('centerId', ParseUUIDPipe) centerId: string,
    @Query('reviewed') reviewed?: string,
  ) {
    return this.care.vetIncidents(ctx, centerId, reviewed === 'true');
  }

  @Post('incidents/:id/vet-review')
  review(@Ctx() ctx: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: VetReviewDto) {
    return this.care.review(ctx, id, dto);
  }

  @Patch('incidents/:id/needs-vet')
  needsVet(@Ctx() ctx: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: NeedsVetDto) {
    return this.care.setNeedsVet(ctx, id, dto);
  }
}

@Module({
  imports: [InventoryModule],
  providers: [CareService],
  controllers: [CareController],
})
export class CareModule {}
