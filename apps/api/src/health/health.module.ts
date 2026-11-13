import { Controller, Get, HttpException, Module } from '@nestjs/common';
import { Public } from '../common/context.js';
import { MediaService } from '../media/media.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly media: MediaService,
  ) {}

  @Public()
  @Get('live')
  live() {
    return { status: 'ok', uptimeSeconds: Math.round(process.uptime()) };
  }

  @Public()
  @Get('ready')
  async ready() {
    const checks: Record<string, 'ok' | 'fail'> = {};
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      checks['database'] = 'ok';
    } catch {
      checks['database'] = 'fail';
    }
    checks['storage'] = (await this.media.isReady()) ? 'ok' : 'fail';
    const ok = Object.values(checks).every((v) => v === 'ok');
    if (!ok)
      throw new HttpException(
        { code: 'NOT_READY', message: 'Dependencias no disponibles', details: checks },
        503,
      );
    return { status: 'ready', checks };
  }
}

@Module({ controllers: [HealthController] })
export class HealthModule {}
