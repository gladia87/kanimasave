import { RestrictionKind, Role } from './enums.js';

export interface PolicyRestriction {
  kind: RestrictionKind;
  requiredRole?: Role | null;
  specificUserId?: string | null;
  startsAt?: Date | null;
  endsAt?: Date | null;
}

export interface PolicyDog {
  id: string;
  isGpp: boolean;
  status: string;
  restrictions: readonly PolicyRestriction[];
}

export interface PolicyAuthorization {
  dogId: string;
  grantedAt: Date;
  expiresAt?: Date | null;
  revokedAt?: Date | null;
}

export interface PolicyLicense {
  validFrom: Date;
  expiresAt: Date;
}

export interface PolicyActor {
  userId: string;
  roles: readonly Role[];
  gppLicenses: readonly PolicyLicense[];
  authorizations: readonly PolicyAuthorization[];
}

export type PolicyReasonCode =
  | 'GPP_LICENSE_MISSING'
  | 'GPP_AUTHORIZATION_MISSING'
  | 'ROLE_REQUIRED'
  | 'SPECIFIC_USER_ONLY'
  | 'AUTHORIZATION_REQUIRED'
  | 'DOG_NOT_PRESENT'
  | 'NO_GROUP_WALK'
  | 'NO_AUTHORIZATION_WARNING'
  | 'OFFLINE_SNAPSHOT_EXPIRED';

export interface PolicyReason {
  code: PolicyReasonCode;
  message: string;
  /** `block` impide el inicio; `confirm` exige confirmación auditada. */
  level: 'block' | 'confirm';
  /** Parámetros para traducir el motivo en el cliente (p. ej. `role`). */
  params?: Record<string, string>;
}

export interface PolicyDecision {
  dogId: string;
  allowed: boolean;
  requiresConfirmation: boolean;
  reasons: PolicyReason[];
}

export interface PolicyOptions {
  /** Nº de perros de la salida (para restricciones de grupo). */
  groupSize?: number;
  /**
   * Evaluación con instantánea offline caducada: bloquea GPP y restringidos (§5.2, §13.5).
   */
  offlineSnapshotExpired?: boolean;
  /**
   * Política para perros sin restricciones y sin autorización individual.
   * `confirm` (por defecto) = aviso con confirmación auditada. Pendiente de definir por el promotor.
   */
  unrestrictedWithoutAuthorization?: 'allow' | 'confirm';
}

const isActiveWindow = (now: Date, from?: Date | null, to?: Date | null) =>
  (!from || from.getTime() <= now.getTime()) && (!to || to.getTime() > now.getTime());

export function hasValidGppLicense(actor: PolicyActor, now: Date): boolean {
  return actor.gppLicenses.some((l) => isActiveWindow(now, l.validFrom, l.expiresAt));
}

export function hasValidAuthorization(actor: PolicyActor, dogId: string, now: Date): boolean {
  return actor.authorizations.some(
    (a) => a.dogId === dogId && !a.revokedAt && isActiveWindow(now, a.grantedAt, a.expiresAt ?? null),
  );
}

/**
 * Motor de políticas de inicio de paseo (§1.1 regla 4). Se ejecuta SIEMPRE en servidor;
 * la PWA lo reutiliza con su instantánea para dar feedback offline (nunca como fuente de verdad).
 */
export function evaluateWalkStart(
  dog: PolicyDog,
  actor: PolicyActor,
  now: Date,
  opts: PolicyOptions = {},
): PolicyDecision {
  const reasons: PolicyReason[] = [];
  const activeRestrictions = dog.restrictions.filter((r) => isActiveWindow(now, r.startsAt, r.endsAt));
  const restricted = dog.isGpp || activeRestrictions.length > 0;

  if (dog.status !== 'PRESENT') {
    reasons.push({
      code: 'DOG_NOT_PRESENT',
      level: 'block',
      message: 'El perro no está disponible en el centro.',
    });
  }

  if (opts.offlineSnapshotExpired && restricted) {
    reasons.push({
      code: 'OFFLINE_SNAPSHOT_EXPIRED',
      level: 'block',
      message: 'Permisos sin verificar: conecte el dispositivo o siga el procedimiento manual aprobado.',
    });
  }

  if (dog.isGpp) {
    if (!hasValidGppLicense(actor, now)) {
      reasons.push({
        code: 'GPP_LICENSE_MISSING',
        level: 'block',
        message: 'Perro GPP: se requiere licencia GPP vigente.',
      });
    }
    if (!hasValidAuthorization(actor, dog.id, now)) {
      reasons.push({
        code: 'GPP_AUTHORIZATION_MISSING',
        level: 'block',
        message: 'Perro GPP: se requiere autorización específica vigente para este perro.',
      });
    }
  }

  for (const r of activeRestrictions) {
    switch (r.kind) {
      case 'ROLE_REQUIRED':
        if (r.requiredRole && !actor.roles.includes(r.requiredRole)) {
          reasons.push({
            code: 'ROLE_REQUIRED',
            level: 'block',
            message: `Requiere rol ${r.requiredRole}.`,
            params: { role: r.requiredRole },
          });
        }
        break;
      case 'SPECIFIC_USER':
        if (r.specificUserId && r.specificUserId !== actor.userId) {
          reasons.push({
            code: 'SPECIFIC_USER_ONLY',
            level: 'block',
            message: 'Solo la persona asignada puede sacar a este perro.',
          });
        }
        break;
      case 'AUTHORIZATION_REQUIRED':
        if (!hasValidAuthorization(actor, dog.id, now)) {
          reasons.push({
            code: 'AUTHORIZATION_REQUIRED',
            level: 'block',
            message: 'Requiere autorización individual vigente.',
          });
        }
        break;
      case 'NO_GROUP_WALK':
        if ((opts.groupSize ?? 1) > 1) {
          reasons.push({ code: 'NO_GROUP_WALK', level: 'block', message: 'No puede salir en grupo.' });
        }
        break;
    }
  }

  const blocked = reasons.some((r) => r.level === 'block');
  if (!blocked && !restricted && (opts.unrestrictedWithoutAuthorization ?? 'confirm') === 'confirm') {
    if (!hasValidAuthorization(actor, dog.id, now)) {
      reasons.push({
        code: 'NO_AUTHORIZATION_WARNING',
        level: 'confirm',
        message: 'No consta autorización individual. Confirme para continuar (quedará auditado).',
      });
    }
  }

  return {
    dogId: dog.id,
    allowed: !blocked,
    requiresConfirmation: !blocked && reasons.some((r) => r.level === 'confirm'),
    reasons,
  };
}
