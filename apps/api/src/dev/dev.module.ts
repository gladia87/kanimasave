/**
 * Reinicio de datos DEMO para administración. Disponible también en producción (entornos de
 * demostración); se desactiva con `DEMO_RESET_ENABLED=false`. Borra TODOS los datos.
 *
 * El seed tarda ≈1 min, más que el timeout habitual de un proxy (60 s), así que corre en segundo
 * plano: `POST /dev/reset` devuelve un `ticket` aleatorio de un solo uso y el navegador consulta
 * `POST /dev/reset/claim` hasta que termina. Ese endpoint es público porque el seed elimina usuarios
 * y sesiones (la del admin incluida); al terminar entrega una sesión nueva del mismo usuario.
 */
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Body, Controller, Get, HttpCode, Logger, Module, Post, Req, Res } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { IsOptional, IsString, IsUUID, Length } from 'class-validator';
import type { Response } from 'express';
import { AuthModule, setSessionCookie } from '../auth/auth.module.js';
import { AuthService } from '../auth/auth.service.js';
import { BootstrapAdminService } from '../auth/bootstrap-admin.service.js';
import { safeEqual } from '../auth/session.guard.js';
import { Ctx, Public, type AuthContext, type KanimaSaveRequest } from '../common/context.js';
import { DomainError, Errors } from '../common/errors.js';
import { config } from '../config.js';
import { PrismaService } from '../prisma/prisma.service.js';

/** Raíz de apps/api (este archivo vive en src/dev o dist/dev). */
const API_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
/** Tiempo que se guarda un resultado sin reclamar. */
const RESULT_TTL_MS = 10 * 60_000;

class DevResetDto {
  /** Centro activo en el navegador: tras el reinicio se devuelve su nuevo id (mismo slug). */
  @IsOptional() @IsUUID() centerId?: string;
}

class DevResetClaimDto {
  @IsString() @Length(43, 43) ticket!: string;
}

interface ResetJob {
  ticket: string;
  username: string;
  slug: string | null;
  status: 'running' | 'done' | 'failed';
  startedAt: number;
  finishedAt: number | null;
}

/** Ejecuta `prisma/seed.ts` en un proceso aparte y resuelve al terminar. */
function runSeed(log: Logger): Promise<void> {
  return new Promise((ok, fail) => {
    const child = spawn(process.execPath, ['--import', 'tsx', 'prisma/seed.ts'], {
      cwd: API_ROOT,
      // El seed se niega a correr con NODE_ENV=production (protege `pnpm db:seed` por error); este
      // reinicio es explícito, lo pide un ADMIN y está habilitado por configuración.
      env: { ...process.env, NODE_ENV: 'demo-reset', SEED_ONLY_IF_EMPTY: 'false' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let tail = '';
    const keep = (chunk: Buffer) => {
      const text = chunk.toString();
      tail = (tail + text).slice(-4000);
      for (const line of text.split(/\r?\n/)) if (line.trim()) log.log(line.trim());
    };
    child.stdout.on('data', keep);
    child.stderr.on('data', keep);
    child.on('error', fail);
    child.on('close', (code) =>
      code === 0 ? ok() : fail(new Error(`El seed terminó con código ${code}.\n${tail}`)),
    );
  });
}

@Controller('dev')
export class DevController {
  private readonly log = new Logger('DemoReset');
  private job: ResetJob | null = null;

  constructor(
    private readonly auth: AuthService,
    private readonly prisma: PrismaService,
    private readonly bootstrapAdmin: BootstrapAdminService,
  ) {}

  /** ¿Está disponible el reinicio en este despliegue? (el menú solo muestra el botón si lo está). */
  @Get('reset')
  status() {
    return { enabled: config.demoResetEnabled };
  }

  /** Arranca el reinicio (día normal con alguna incidencia) y devuelve el ticket para reclamarlo. */
  @Post('reset')
  @HttpCode(202)
  reset(@Ctx() ctx: AuthContext, @Body() dto: DevResetDto) {
    if (!config.demoResetEnabled)
      throw Errors.forbidden('El reinicio de datos demo está desactivado en este entorno.');
    if (![...ctx.centers.values()].some((c) => c.roles.includes('ADMIN')))
      throw Errors.forbidden('Solo administración puede reiniciar los datos de prueba.');
    if (this.job?.status === 'running')
      throw new DomainError('DEV_RESET_RUNNING', 'Ya hay un reinicio en curso.', 409);

    const job: ResetJob = {
      ticket: randomBytes(32).toString('base64url'),
      username: ctx.user.username,
      slug: dto.centerId ? (ctx.centers.get(dto.centerId)?.centerSlug ?? null) : null,
      status: 'running',
      startedAt: Date.now(),
      finishedAt: null,
    };
    this.job = job;
    this.log.warn(`Reinicio de datos demo solicitado por ${ctx.user.username}`);
    // El seed vacía la tabla de usuarios: se recrea el administrador de despliegue (si lo hay) antes
    // de dar el reinicio por terminado, para que el claim le devuelva su propia sesión.
    runSeed(this.log)
      .then(() => this.bootstrapAdmin.onApplicationBootstrap())
      .then(
        () => {
          job.status = 'done';
          job.finishedAt = Date.now();
          this.log.warn(`Reinicio de datos demo completado en ${this.seconds(job)} s`);
        },
        (e: Error) => {
          job.status = 'failed';
          job.finishedAt = Date.now();
          this.log.error(e.message);
        },
      );
    return { ticket: job.ticket };
  }

  /**
   * Estado del reinicio. Al terminar bien entrega (una sola vez) una sesión nueva del usuario que lo
   * pidió y el id nuevo de su centro activo.
   */
  @Public()
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Post('reset/claim')
  @HttpCode(200)
  async claim(
    @Req() req: KanimaSaveRequest,
    @Res({ passthrough: true }) res: Response,
    @Body() dto: DevResetClaimDto,
  ) {
    const job = this.job;
    const expired = job?.finishedAt != null && Date.now() - job.finishedAt > RESULT_TTL_MS;
    if (!job || expired || !safeEqual(dto.ticket, job.ticket))
      throw new DomainError('DEV_RESET_UNKNOWN', 'Reinicio no encontrado o ya reclamado.', 404);
    if (job.status === 'running') return { status: 'running' as const, seconds: this.seconds(job) };
    this.job = null; // un solo uso
    if (job.status === 'failed')
      throw new DomainError('DEV_RESET_FAILED', 'No se pudo reiniciar los datos de prueba.', 500);

    const { token, expiresAt } = await this.auth.devSessionFor(job.username, {
      ip: req.ip ?? null,
      userAgent: req.header('user-agent') ?? null,
      deviceId: null,
      requestId: req.requestId,
    });
    setSessionCookie(req, res, token, expiresAt);
    const center = job.slug ? await this.prisma.center.findFirst({ where: { slug: job.slug } }) : null;
    return { status: 'done' as const, centerId: center?.id ?? null, seconds: this.seconds(job) };
  }

  private seconds(job: ResetJob): number {
    return Math.round(((job.finishedAt ?? Date.now()) - job.startedAt) / 1000);
  }
}

@Module({ imports: [AuthModule], controllers: [DevController] })
export class DevModule {}
