import { Controller, Get, Module, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import {
  createTranslator,
  daysSinceLastWalk,
  domainCa,
  domainEs,
  isLocale,
  localDate,
  localDayRangeUtc,
  mealShiftAt,
  minutesBetween,
  toCsv,
  VET_INCIDENT_TYPES,
  type DashboardSummaryDto,
  type MealShift,
  type SceneSnapshotDto,
  type WalkReportDto,
} from '@kanimasave/shared';
import { Ctx, RawResponse, type AuthContext } from '../common/context.js';

/** Solo los términos de dominio: el CSV se genera en el idioma pedido (`lang`). */
const translate = createTranslator({ es: domainEs, ca: domainCa });
const MEAL_SHIFTS: MealShift[] = ['MORNING', 'MIDDAY', 'EVENING'];
import { Errors } from '../common/errors.js';
import { AccessService } from '../access/access.service.js';
import { AlertsService } from '../alerts/alerts.service.js';
import { DogStateService } from '../dogs/dog-state.service.js';
import { DogsModule } from '../dogs/dogs.module.js';
import { CleaningModule, CleaningService } from '../locations/cleaning.module.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Controller()
export class DashboardController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly dogState: DogStateService,
    private readonly alerts: AlertsService,
    private readonly cleaning: CleaningService,
  ) {}

  @Get('centers/:centerId/dashboard')
  async summary(
    @Ctx() ctx: AuthContext,
    @Param('centerId', ParseUUIDPipe) centerId: string,
  ): Promise<DashboardSummaryDto> {
    this.access.require(ctx, centerId, 'dog.read.basic');
    const s = await this.dogState.load(centerId);
    const items = s.dogs.map((d) => this.dogState.toListItem(d, s));
    const present = items.filter((i) => i.status === 'PRESENT');
    const { start, end } = localDayRangeUtc(localDate(new Date(), s.center.timezone), s.center.timezone);
    const [alerts, vet, incidents, activeWalks, todayWalks] = await Promise.all([
      this.prisma.alert.findMany({
        where: { centerId, state: { not: 'RESOLVED' } },
        select: { severity: true },
      }),
      this.prisma.vetNotice.count({ where: { centerId, status: { in: ['PENDING', 'ACKNOWLEDGED'] } } }),
      this.prisma.incident.count({ where: { centerId, status: { not: 'RESOLVED' } } }),
      this.prisma.walkGroup.findMany({ where: { centerId, status: 'ACTIVE' }, select: { walkerId: true } }),
      this.prisma.walkGroup.findMany({
        where: { centerId, status: 'COMPLETED', endedAt: { gte: start, lt: end } },
        select: { startedAt: true, endedAt: true },
      }),
    ]);
    const mins = todayWalks.map((w) => minutesBetween(w.startedAt, w.endedAt!));
    return {
      dogsPresent: present.length,
      dogsWalkedToday: present.filter((i) => i.walkAge.days === 0).length,
      dogsOnWalk: present.filter((i) => !!i.activeWalkId).length,
      activeWalkers: new Set(activeWalks.map((w) => w.walkerId)).size,
      dogsOverdue: present.filter((i) => (i.walkAge.days ?? 99) >= s.settings.alertDaysWithoutWalk).length,
      openAlerts: alerts.length,
      criticalAlerts: alerts.filter((a) => a.severity === 'CRITICAL' || a.severity === 'HIGH').length,
      pendingVetNotices: vet,
      openIncidents: incidents,
      avgWalkMinutesToday: mins.length ? Math.round(mins.reduce((a, b) => a + b, 0) / mins.length) : null,
    };
  }

  /** Instantánea para la escena 3D: estados derivados del backend, sin coordenadas de negocio. */
  @Get('centers/:centerId/scene')
  async scene(
    @Ctx() ctx: AuthContext,
    @Param('centerId', ParseUUIDPipe) centerId: string,
  ): Promise<SceneSnapshotDto> {
    this.access.require(ctx, centerId, 'dog.read.basic');
    const seeAllWalks = this.access.has(ctx, centerId, 'walk.read.all');
    const s = await this.dogState.load(centerId);
    const tz = s.center.timezone;
    const now = new Date();
    const today = localDate(now, tz);
    const ids = s.dogs.map((d) => d.id);
    // Turnos de comida ya cerrados hoy (el turno en curso aún no cuenta como olvidado).
    const shiftIdx = MEAL_SHIFTS.indexOf(mealShiftAt(now, tz));
    const pastShifts = MEAL_SHIFTS.slice(0, shiftIdx);
    const todayDate = new Date(`${today}T00:00:00Z`);
    const [locations, walks, alerts, healthIncidents, fed, overdue, medication] = await Promise.all([
      this.prisma.location.findMany({ where: { centerId, active: true } }),
      this.prisma.walkGroup.findMany({
        where: { centerId, status: 'ACTIVE' },
        include: { walker: true, dogs: true },
      }),
      this.prisma.alert.findMany({
        where: { centerId, state: { not: 'RESOLVED' } },
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
      // Avisos de lesión o salud: incidencias abiertas que requieren veterinario.
      this.prisma.incident.findMany({
        where: {
          centerId,
          dogId: { in: ids },
          status: { not: 'RESOLVED' },
          OR: [{ needsVet: true }, { type: { in: [...VET_INCIDENT_TYPES] } }],
        },
        select: { dogId: true },
      }),
      pastShifts.length
        ? this.prisma.feedingRecord.findMany({
            where: { centerId, day: todayDate, shift: { in: pastShifts } },
            select: { dogId: true, shift: true },
          })
        : Promise.resolve([]),
      // Perros con «Días sin paseo» abierta (alerta pública: visible para todos los roles).
      this.prisma.alert.findMany({
        where: { centerId, kind: 'DAYS_WITHOUT_WALK', state: { not: 'RESOLVED' }, dogId: { in: ids } },
        select: { dogId: true },
      }),
      // Medicación en curso hoy (pauta activa dentro de sus fechas).
      this.prisma.medicationPlan.findMany({
        where: {
          centerId,
          dogId: { in: ids },
          active: true,
          startDate: { lte: todayDate },
          OR: [{ endDate: null }, { endDate: { gte: todayDate } }],
        },
        select: { dogId: true },
      }),
    ]);
    const settings = s.settings;
    const walkOverdue = new Set(overdue.map((a) => a.dogId!));
    const health = new Set([
      ...s.pendingVet,
      ...healthIncidents.map((i) => i.dogId!),
      ...medication.map((m) => m.dogId),
    ]);
    const fedKeys = new Set(fed.map((r) => `${r.dogId}:${r.shift}`));
    const cleaning = await this.cleaning.summaries(centerId, locations);
    return {
      centerId,
      generatedAt: now.toISOString(),
      locations: locations.map((l) => ({
        id: l.id,
        code: l.code,
        name: l.name,
        type: l.type,
        sceneKey: l.sceneKey,
        needsCleaning: cleaning.get(l.id)?.status === 'OVERDUE',
      })),
      dogs: s.dogs.map((d) => {
        const item = this.dogState.toListItem(d, s);
        const loc = d.locations[0]?.location;
        return {
          id: d.id,
          name: d.name,
          boxCode: item.boxCode,
          locationId: loc?.id ?? null,
          locationSceneKey: loc?.sceneKey ?? null,
          sceneState: item.sceneState,
          photoUrl: item.photoUrl,
          isGpp: d.isGpp,
          healthWarning: health.has(d.id),
          missedMeals:
            d.status === 'PRESENT'
              ? pastShifts.filter((sh) => d.mealShifts.includes(sh) && !fedKeys.has(`${d.id}:${sh}`))
              : [],
          walkOverdue: d.status === 'PRESENT' && walkOverdue.has(d.id),
        };
      }),
      walks: walks.map((w) => ({
        id: w.id,
        // Sin permiso global, la identidad de otras personas se muestra anonimizada.
        walker:
          seeAllWalks || w.walkerId === ctx.user.id
            ? { id: w.walkerId, displayName: `${w.walker.firstName} ${w.walker.lastName}` }
            : { id: w.walkerId, displayName: 'Paseador/a' },
        dogIds: w.dogs.map((d) => d.dogId),
        startedAt: w.startedAt.toISOString(),
        tooLong: minutesBetween(w.startedAt, now) > settings.longWalkMinutes,
      })),
      alerts: await this.alerts.toDto(alerts),
    };
  }

  /** Actividad reciente operativa (inicios/cierres de paseo, incidencias). */
  @Get('centers/:centerId/activity')
  async activity(@Ctx() ctx: AuthContext, @Param('centerId', ParseUUIDPipe) centerId: string) {
    this.access.require(ctx, centerId, 'dog.read.basic');
    const all = this.access.has(ctx, centerId, 'walk.read.all');
    const rows = await this.prisma.auditLog.findMany({
      where: {
        centerId,
        result: 'OK',
        action: {
          in: [
            'walk.start',
            'walk.complete',
            'walk.correct',
            'incident.create',
            'vet.notice.create',
            'dog.move',
          ],
        },
        ...(all ? {} : { actorId: ctx.user.id }),
      },
      orderBy: { timestamp: 'desc' },
      take: 25,
    });
    const users = await this.prisma.user.findMany({
      where: { id: { in: rows.map((r) => r.actorId).filter((x): x is string => !!x) } },
    });
    const um = new Map(users.map((u) => [u.id, `${u.firstName} ${u.lastName}`]));
    return rows.map((r) => ({
      id: r.id,
      action: r.action,
      entity: r.entity,
      entityId: r.entityId,
      actorName: r.actorId ? (um.get(r.actorId) ?? '—') : 'Sistema',
      timestamp: r.timestamp.toISOString(),
      after: r.after,
    }));
  }

  /** Informe agregado sobre paseos CERRADOS (cancelados y corregidos-cancelados excluidos). */
  @Get('reports/walks')
  async report(
    @Ctx() ctx: AuthContext,
    @Query('centerId', ParseUUIDPipe) centerId: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('format') format?: string,
    @Query('lang') lang?: string,
  ): Promise<WalkReportDto | RawResponse> {
    this.access.require(ctx, centerId, 'reports.read');
    const center = await this.prisma.center.findUniqueOrThrow({ where: { id: centerId } });
    const tz = center.timezone;
    const today = localDate(new Date(), tz);
    const fromD = from ?? localDate(new Date(Date.now() - 29 * 86_400_000), tz);
    const toD = to ?? today;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fromD) || !/^\d{4}-\d{2}-\d{2}$/.test(toD))
      throw Errors.invalid('INVALID_DATE', 'Fechas YYYY-MM-DD.');
    const start = localDayRangeUtc(fromD, tz).start;
    const end = localDayRangeUtc(toD, tz).end;
    const walks = await this.prisma.walkGroup.findMany({
      where: { centerId, status: 'COMPLETED', endedAt: { gte: start, lt: end } },
      include: {
        walker: true,
        dogs: {
          include: {
            dog: { include: { locations: { where: { validTo: null }, include: { location: true } } } },
          },
        },
      },
    });
    const incidents = await this.prisma.incident.count({
      where: { centerId, occurredAt: { gte: start, lt: end } },
    });
    const minutesOf = (w: (typeof walks)[number]) => minutesBetween(w.startedAt, w.endedAt!);
    const all = walks.map(minutesOf).sort((a, b) => a - b);
    const byDog = new Map<
      string,
      {
        dogId: string;
        dogName: string;
        boxCode: string | null;
        walks: number;
        totalMinutes: number;
        last: Date | null;
      }
    >();
    const byWalker = new Map<
      string,
      { userId: string; displayName: string; walks: number; minutes: number }
    >();
    const byDay = new Map<string, { date: string; walks: number; minutes: number }>();
    for (const w of walks) {
      const m = minutesOf(w);
      const wk = byWalker.get(w.walkerId) ?? {
        userId: w.walkerId,
        displayName: `${w.walker.firstName} ${w.walker.lastName}`,
        walks: 0,
        minutes: 0,
      };
      wk.walks++;
      wk.minutes += m;
      byWalker.set(w.walkerId, wk);
      const day = localDate(w.endedAt!, tz);
      const dd = byDay.get(day) ?? { date: day, walks: 0, minutes: 0 };
      dd.walks++;
      dd.minutes += m;
      byDay.set(day, dd);
      for (const d of w.dogs) {
        const cur = byDog.get(d.dogId) ?? {
          dogId: d.dogId,
          dogName: d.dog.name,
          boxCode: d.dog.locations[0]?.location.code ?? null,
          walks: 0,
          totalMinutes: 0,
          last: null,
        };
        cur.walks++;
        cur.totalMinutes += m;
        if (!cur.last || w.endedAt! > cur.last) cur.last = w.endedAt!;
        byDog.set(d.dogId, cur);
      }
    }
    const now = new Date();
    const report: WalkReportDto = {
      from: fromD,
      to: toD,
      totals: {
        walks: walks.length,
        dogsWalked: byDog.size,
        avgMinutes: all.length ? Math.round(all.reduce((a, b) => a + b, 0) / all.length) : null,
        medianMinutes: all.length ? all[Math.floor(all.length / 2)]! : null,
        volunteerHours: Math.round((all.reduce((a, b) => a + b, 0) / 60) * 10) / 10,
        incidents,
      },
      byDog: [...byDog.values()]
        .map((d) => ({
          dogId: d.dogId,
          dogName: d.dogName,
          boxCode: d.boxCode,
          walks: d.walks,
          totalMinutes: d.totalMinutes,
          avgMinutes: d.walks ? Math.round(d.totalMinutes / d.walks) : null,
          lastWalkEndedAt: d.last?.toISOString() ?? null,
          daysSinceLastWalk: daysSinceLastWalk(d.last, now, tz),
        }))
        .sort((a, b) => a.walks - b.walks),
      byWalker: [...byWalker.values()].sort((a, b) => b.walks - a.walks),
      byDay: [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date)),
    };
    if (format === 'csv') {
      const locale = isLocale(lang) ? lang : 'es';
      const h = (k: string) => translate(locale, `report.${k}`);
      const csv = toCsv(
        ['box', 'dog', 'walks', 'totalMinutes', 'avgMinutes', 'lastWalkUtc', 'daysWithoutWalk'].map(h),
        report.byDog.map((d) => [
          d.boxCode,
          d.dogName,
          d.walks,
          d.totalMinutes,
          d.avgMinutes,
          d.lastWalkEndedAt,
          d.daysSinceLastWalk,
        ]),
      );
      return new RawResponse(csv, 'text/csv; charset=utf-8', `${h('file')}-${fromD}_${toD}.csv`);
    }
    return report;
  }
}

@Module({ imports: [DogsModule, CleaningModule], controllers: [DashboardController] })
export class DashboardModule {}
