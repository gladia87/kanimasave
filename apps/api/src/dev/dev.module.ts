/**
 * Herramientas SOLO DE DESARROLLO. `AppModule` no registra este módulo en producción, así que sus
 * rutas ni siquiera existen allí; además el seed se niega a ejecutarse con NODE_ENV=production.
 */
import { spawn } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Body, Controller, HttpCode, Logger, Module, Post, Req, Res } from '@nestjs/common';
import { IsOptional, IsUUID } from 'class-validator';
import type { Response } from 'express';
import { AuthModule, setSessionCookie } from '../auth/auth.module.js';
import { AuthService } from '../auth/auth.service.js';
import { Ctx, type AuthContext, type KanimaSaveRequest } from '../common/context.js';
import { DomainError, Errors } from '../common/errors.js';
import { PrismaService } from '../prisma/prisma.service.js';

/** Raíz de apps/api (este archivo vive en src/dev o dist/dev). */
const API_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

class DevResetDto {
  /** Centro activo en el navegador: tras el reinicio se devuelve su nuevo id (mismo slug). */
  @IsOptional() @IsUUID() centerId?: string;
}

/** Ejecuta `prisma/seed.ts` en un proceso aparte y resuelve al terminar. */
function runSeed(log: Logger): Promise<void> {
  return new Promise((ok, fail) => {
    const child = spawn(process.execPath, ['--import', 'tsx', 'prisma/seed.ts'], {
      cwd: API_ROOT,
      env: { ...process.env, NODE_ENV: 'development' },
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
  private readonly log = new Logger('DevReset');
  private running = false;

  constructor(
    private readonly auth: AuthService,
    private readonly prisma: PrismaService,
  ) {}

  /**
   * Borra TODOS los datos y vuelve a cargar la demo (día normal con alguna incidencia). La
   * petición espera a que termine el seed (≈1 min) y responde con una sesión nueva del mismo
   * usuario, porque el reinicio elimina usuarios y sesiones.
   */
  @Post('reset')
  @HttpCode(200)
  async reset(
    @Ctx() ctx: AuthContext,
    @Req() req: KanimaSaveRequest,
    @Res({ passthrough: true }) res: Response,
    @Body() dto: DevResetDto,
  ) {
    if (![...ctx.centers.values()].some((c) => c.roles.includes('ADMIN')))
      throw Errors.forbidden('Solo administración puede reiniciar los datos de prueba.');
    if (this.running) throw new DomainError('DEV_RESET_RUNNING', 'Ya hay un reinicio en curso.', 409);
    const slug = dto.centerId ? (ctx.centers.get(dto.centerId)?.centerSlug ?? null) : null;
    this.running = true;
    const started = Date.now();
    this.log.warn(`Reinicio de datos demo solicitado por ${ctx.user.username}`);
    try {
      await runSeed(this.log);
    } catch (e) {
      this.log.error((e as Error).message);
      throw new DomainError('DEV_RESET_FAILED', 'No se pudo reiniciar los datos de prueba.', 500);
    } finally {
      this.running = false;
    }
    const { token, expiresAt } = await this.auth.devSessionFor(ctx.user.username, {
      ip: req.ip ?? null,
      userAgent: req.header('user-agent') ?? null,
      deviceId: null,
      requestId: req.requestId,
    });
    setSessionCookie(res, token, expiresAt);
    const center = slug ? await this.prisma.center.findFirst({ where: { slug } }) : null;
    return { ok: true, centerId: center?.id ?? null, seconds: Math.round((Date.now() - started) / 1000) };
  }
}

@Module({ imports: [AuthModule], controllers: [DevController] })
export class DevModule {}
