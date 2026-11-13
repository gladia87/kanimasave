import { Role } from './enums.js';

/**
 * Permisos de capacidad (§5.1). La matriz rol→permiso es una PROPUESTA de mínimo privilegio:
 * las celdas «según política» quedan desactivadas por defecto hasta decisión del promotor.
 */
export const Permission = {
  DOG_READ_BASIC: 'dog.read.basic',
  DOG_READ_HANDLING: 'dog.read.handling',
  DOG_READ_HEALTH: 'dog.read.health',
  DOG_WRITE: 'dog.write',
  DOG_IMPORT: 'dog.import',
  LOCATION_WRITE: 'location.write',
  WALK_WRITE: 'walk.write',
  WALK_READ_ALL: 'walk.read.all',
  WALK_CORRECT: 'walk.correct',
  STATS_READ: 'stats.read',
  AUTHORIZATION_GRANT: 'authorization.grant',
  LICENSE_MANAGE: 'license.manage',
  VET_NOTICE_CREATE: 'vet.notice.create',
  VET_NOTICE_FULFILL: 'vet.notice.fulfill',
  INCIDENT_CREATE: 'incident.create',
  INCIDENT_RESOLVE: 'incident.resolve',
  ALERT_MANAGE: 'alert.manage',
  USER_MANAGE: 'user.manage',
  CENTER_SETTINGS: 'center.settings',
  MEDIA_UPLOAD: 'media.upload',
  AUDIT_READ: 'audit.read',
  REPORTS_READ: 'reports.read',
  FEEDING_WRITE: 'feeding.write',
  /** Plan de alimentación (pienso, ración, turnos, dieta especial). */
  FEEDING_PLAN: 'feeding.plan',
  /** Pautas de medicación, seguimientos y revisión de incidencias. */
  VET_CARE_MANAGE: 'vet.care.manage',
  MEDICATION_ADMINISTER: 'medication.administer',
  INVENTORY_MANAGE: 'inventory.manage',
} as const;
export type Permission = (typeof Permission)[keyof typeof Permission];

const P = Permission;

export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  ADMIN: Object.values(P),
  COORDINATOR: [
    P.DOG_READ_BASIC,
    P.DOG_READ_HANDLING,
    P.DOG_WRITE,
    P.DOG_IMPORT,
    P.LOCATION_WRITE,
    P.WALK_WRITE,
    P.WALK_READ_ALL,
    P.WALK_CORRECT,
    P.STATS_READ,
    P.AUTHORIZATION_GRANT,
    P.LICENSE_MANAGE,
    P.INCIDENT_CREATE,
    P.INCIDENT_RESOLVE,
    P.ALERT_MANAGE,
    P.USER_MANAGE,
    P.CENTER_SETTINGS,
    P.MEDIA_UPLOAD,
    P.REPORTS_READ,
    P.FEEDING_WRITE,
    P.FEEDING_PLAN,
    P.INVENTORY_MANAGE,
  ],
  WALKER_CMS: [
    P.DOG_READ_BASIC,
    P.DOG_READ_HANDLING,
    P.LOCATION_WRITE,
    P.WALK_WRITE,
    P.WALK_READ_ALL,
    P.INCIDENT_CREATE,
    P.FEEDING_WRITE,
    P.INVENTORY_MANAGE,
  ],
  VOLUNTEER: [P.DOG_READ_BASIC, P.WALK_WRITE, P.INCIDENT_CREATE],
  ETHOLOGY: [P.DOG_READ_BASIC, P.DOG_READ_HANDLING, P.AUTHORIZATION_GRANT, P.INCIDENT_CREATE],
  VET: [
    P.DOG_READ_BASIC,
    P.DOG_READ_HANDLING,
    P.DOG_READ_HEALTH,
    P.VET_NOTICE_CREATE,
    P.VET_NOTICE_FULFILL,
    P.INCIDENT_CREATE,
    P.VET_CARE_MANAGE,
    P.MEDICATION_ADMINISTER,
    P.INVENTORY_MANAGE,
    P.FEEDING_PLAN,
  ],
};

export function permissionsForRoles(roles: readonly Role[]): Set<Permission> {
  const out = new Set<Permission>();
  for (const r of roles) for (const p of ROLE_PERMISSIONS[r] ?? []) out.add(p);
  return out;
}
