import {
  type ArgumentsHost,
  Catch,
  type CallHandler,
  type ExceptionFilter,
  type ExecutionContext,
  HttpException,
  Injectable,
  Logger,
  type NestInterceptor,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { NextFunction, Response } from 'express';
import { map, type Observable } from 'rxjs';
import { Prisma } from '../generated/prisma/client.js';
import { RawResponse, type KanimaSaveRequest } from './context.js';
import { DomainError } from './errors.js';

/** Asigna `requestId` (o respeta `X-Request-Id` saneado) y lo devuelve en cabecera. */
export function requestIdMiddleware(req: KanimaSaveRequest, res: Response, next: NextFunction): void {
  const incoming = req.header('x-request-id');
  req.requestId = incoming && /^[\w-]{8,64}$/.test(incoming) ? incoming : randomUUID();
  res.setHeader('X-Request-Id', req.requestId);
  next();
}

/** Sobre estándar `{ data, meta: { requestId, serverTime } }`. */
@Injectable()
export class EnvelopeInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const http = context.switchToHttp();
    const req = http.getRequest<KanimaSaveRequest>();
    const res = http.getResponse<Response>();
    return next.handle().pipe(
      map((data: unknown) => {
        if (data instanceof RawResponse) {
          res.setHeader('Content-Type', data.contentType);
          if (data.filename) res.setHeader('Content-Disposition', `attachment; filename="${data.filename}"`);
          return data.body;
        }
        const meta: Record<string, unknown> = {
          requestId: req.requestId,
          serverTime: new Date().toISOString(),
        };
        if (data && typeof data === 'object' && 'nextCursor' in data && 'items' in data) {
          const d = data as { items: unknown; nextCursor: unknown };
          return { data: d.items, meta: { ...meta, nextCursor: d.nextCursor } };
        }
        return { data: data ?? null, meta };
      }),
    );
  }
}

/** Errores con formato `{ error: { code, message, details, requestId } }` y sin filtrar detalles internos. */
@Catch()
export class ErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger('HTTP');

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const req = ctx.getRequest<KanimaSaveRequest>();
    const res = ctx.getResponse<Response>();
    const requestId = req?.requestId ?? 'n/a';
    let status = 500;
    let code = 'INTERNAL_ERROR';
    let message = 'Error interno. Consulte con soporte indicando el requestId.';
    let details: unknown;

    if (exception instanceof DomainError) {
      status = exception.getStatus();
      code = exception.code;
      message = exception.message;
      details = exception.details;
    } else if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse() as string | { message?: string | string[]; error?: string };
      code =
        status === 400
          ? 'VALIDATION_ERROR'
          : status === 404
            ? 'NOT_FOUND'
            : status === 429
              ? 'RATE_LIMITED'
              : status === 413
                ? 'PAYLOAD_TOO_LARGE'
                : `HTTP_${status}`;
      if (typeof body === 'string') message = body;
      else if (Array.isArray(body.message)) {
        message = 'Datos no válidos.';
        details = body.message;
      } else message = body.message ?? message;
      if (status === 400) status = 422;
    } else if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      if (exception.code === 'P2002') {
        status = 409;
        code = 'UNIQUE_CONFLICT';
        message = 'Ya existe un registro con esos datos.';
      } else if (exception.code === 'P2025') {
        status = 404;
        code = 'NOT_FOUND';
        message = 'Recurso no encontrado.';
      }
    }
    if (status >= 500) {
      this.logger.error(
        JSON.stringify({ requestId, path: req?.url, err: (exception as Error)?.message }),
        (exception as Error)?.stack,
      );
    }
    res.status(status).json({ error: { code, message, details, requestId } });
  }
}
