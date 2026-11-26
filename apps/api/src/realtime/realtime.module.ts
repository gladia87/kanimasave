import { Global, Injectable, Logger, Module } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  type OnGatewayConnection,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { RealtimeEvent, RealtimeEventType } from '@kanimasave/shared';
import { randomUUID } from 'node:crypto';
import type { Server, Socket } from 'socket.io';
import { config, sessionCookieName } from '../config.js';
import type { AuthContext } from '../common/context.js';
import { SessionGuard } from '../auth/session.guard.js';
import { AuthModule } from '../auth/auth.module.js';

function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of (header ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

/**
 * Canal autenticado por centro (§4.2). El WebSocket NUNCA es fuente de verdad: solo notifica
 * `{eventId, type, centerId, entityId, version, occurredAt}` y el cliente vuelve a pedir por HTTP.
 */
@WebSocketGateway({
  namespace: '/realtime',
  cors: { origin: config.corsOrigins, credentials: true },
})
export class RealtimeGateway implements OnGatewayConnection {
  private readonly logger = new Logger('Realtime');
  @WebSocketServer() server!: Server;

  constructor(private readonly sessions: SessionGuard) {}

  async handleConnection(socket: Socket): Promise<void> {
    const app = (socket.handshake.auth as { app?: string } | undefined)?.app;
    const token = parseCookies(socket.handshake.headers.cookie)[sessionCookieName(app)];
    const origin = socket.handshake.headers.origin;
    if (origin && !config.corsOrigins.includes(origin)) return void socket.disconnect(true);
    const auth = token
      ? await this.sessions.resolve(token, {
          ip: socket.handshake.address,
          header: (n: string) => socket.handshake.headers[n.toLowerCase()] as string | undefined,
        })
      : null;
    if (!auth) {
      socket.emit('error', { code: 'UNAUTHENTICATED' });
      socket.disconnect(true);
      return;
    }
    (socket.data as { auth: AuthContext }).auth = auth;
  }

  @SubscribeMessage('subscribe')
  async subscribe(@ConnectedSocket() socket: Socket, @MessageBody() body: { centerId?: string }) {
    const auth = (socket.data as { auth?: AuthContext }).auth;
    if (!auth || !body?.centerId || !auth.centers.has(body.centerId)) {
      return { ok: false, code: 'FORBIDDEN' }; // prohibido suscribirse a centros no autorizados
    }
    for (const room of socket.rooms) if (room.startsWith('center:')) await socket.leave(room);
    await socket.join(`center:${body.centerId}`);
    return { ok: true };
  }

  publish(evt: RealtimeEvent): void {
    this.server?.to(`center:${evt.centerId}`).emit('event', evt);
  }

  countConnections(): number {
    return (this.server as unknown as { sockets?: Map<string, unknown> })?.sockets?.size ?? 0;
  }

  logInfo(msg: string): void {
    this.logger.log(msg);
  }
}

@Injectable()
export class RealtimeService {
  constructor(private readonly gateway: RealtimeGateway) {}

  emit(centerId: string, type: RealtimeEventType, entityId: string, version = 0): void {
    this.gateway.publish({
      eventId: randomUUID(),
      type,
      centerId,
      entityId,
      version,
      occurredAt: new Date().toISOString(),
    });
  }
}

@Global()
@Module({ imports: [AuthModule], providers: [RealtimeGateway, RealtimeService], exports: [RealtimeService] })
export class RealtimeModule {}
