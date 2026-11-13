import { Module, ValidationPipe } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR, APP_PIPE } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AccessModule } from './access/access.service.js';
import { AlertsModule } from './alerts/alerts.module.js';
import { AuditModule } from './audit/audit.service.js';
import { AuthModule } from './auth/auth.module.js';
import { SessionGuard } from './auth/session.guard.js';
import { CentersModule } from './centers/centers.module.js';
import { CleaningModule } from './locations/cleaning.module.js';
import { EnvelopeInterceptor, ErrorFilter } from './common/http.js';
import { DashboardModule } from './dashboard/dashboard.module.js';
import { DevModule } from './dev/dev.module.js';
import { isProd } from './config.js';
import { DogsModule } from './dogs/dogs.module.js';
import { CareModule } from './care/care.module.js';
import { FeedingModule } from './feeding/feeding.module.js';
import { InventoryModule } from './inventory/inventory.module.js';
import { HealthModule } from './health/health.module.js';
import { MediaModule } from './media/media.module.js';
import { PrismaModule } from './prisma/prisma.service.js';
import { RealtimeModule } from './realtime/realtime.module.js';
import { SyncModule } from './sync/sync.module.js';
import { TrackingModule } from './tracking/tracking.module.js';
import { UsersModule } from './users/users.module.js';
import { WalksModule } from './walks/walks.module.js';

const schedulerEnabled = process.env['DISABLE_SCHEDULER'] !== 'true';

@Module({
  imports: [
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 600 }]),
    ...(schedulerEnabled ? [ScheduleModule.forRoot()] : []),
    PrismaModule,
    AccessModule,
    AuditModule,
    MediaModule,
    AuthModule,
    RealtimeModule,
    AlertsModule,
    TrackingModule,
    CentersModule,
    CleaningModule,
    DogsModule,
    WalksModule,
    FeedingModule,
    InventoryModule,
    CareModule,
    UsersModule,
    DashboardModule,
    SyncModule,
    HealthModule,
    // Herramientas de desarrollo (reinicio de datos demo): nunca se registran en producción.
    ...(isProd ? [] : [DevModule]),
  ],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: SessionGuard },
    { provide: APP_INTERCEPTOR, useClass: EnvelopeInterceptor },
    { provide: APP_FILTER, useClass: ErrorFilter },
    {
      provide: APP_PIPE,
      useValue: new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    },
  ],
})
export class AppModule {}
