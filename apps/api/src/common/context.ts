import { createParamDecorator, SetMetadata, type ExecutionContext } from '@nestjs/common';
import type { Permission, Role } from '@kanimasave/shared';
import type { Request } from 'express';

export interface CenterAccess {
  centerId: string;
  centerName: string;
  centerSlug: string;
  timezone: string;
  roles: Role[];
  permissions: Set<Permission>;
}

/** Identidad autenticada de la petición (nunca se toma del cuerpo). */
export interface AuthContext {
  requestId: string;
  sessionId: string;
  csrfToken: string;
  user: {
    id: string;
    username: string;
    firstName: string;
    lastName: string;
    email: string | null;
    photoAssetId: string | null;
  };
  centers: Map<string, CenterAccess>;
  deviceId: string | null;
  ip: string | null;
}

export interface KanimaSaveRequest extends Request {
  requestId: string;
  auth?: AuthContext;
}

export const IS_PUBLIC = 'kanimasave:public';
/** Marca un endpoint como accesible sin sesión. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** Inyecta el `AuthContext` de la petición. */
export const Ctx = createParamDecorator((_data: unknown, ctx: ExecutionContext): AuthContext => {
  const req = ctx.switchToHttp().getRequest<KanimaSaveRequest>();
  if (!req.auth) throw new Error('AuthContext ausente: ¿endpoint público?');
  return req.auth;
});

export const ReqId = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): string =>
    ctx.switchToHttp().getRequest<KanimaSaveRequest>().requestId,
);

/** Respuesta sin sobre (CSV, binarios). */
export class RawResponse {
  constructor(
    readonly body: string | Buffer,
    readonly contentType: string,
    readonly filename?: string,
  ) {}
}
