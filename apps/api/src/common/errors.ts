import { HttpException } from '@nestjs/common';

/**
 * Error de dominio con código estable. Se serializa como
 * `{ error: { code, message, details, requestId } }` (§4).
 */
export class DomainError extends HttpException {
  constructor(
    readonly code: string,
    message: string,
    status: number,
    readonly details?: unknown,
  ) {
    super({ code, message, details }, status);
  }
}

export const Errors = {
  unauthenticated: () => new DomainError('UNAUTHENTICATED', 'Sesión no válida o caducada.', 401),
  forbidden: (msg = 'No tiene permiso para esta acción.', details?: unknown) =>
    new DomainError('FORBIDDEN', msg, 403, details),
  /** 404 también oculta recursos de otros centros (no revela su existencia). */
  notFound: (what = 'Recurso') => new DomainError('NOT_FOUND', `${what} no encontrado.`, 404),
  conflict: (code: string, msg: string, details?: unknown) => new DomainError(code, msg, 409, details),
  invalid: (code: string, msg: string, details?: unknown) => new DomainError(code, msg, 422, details),
  csrf: () => new DomainError('CSRF_INVALID', 'Token CSRF ausente o no válido.', 403),
};
