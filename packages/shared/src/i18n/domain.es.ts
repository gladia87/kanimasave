/** Términos de dominio compartidos por web y PWA (castellano: catálogo de referencia). */
export const domainEs = {
  // Roles
  'role.ADMIN': 'Administración',
  'role.COORDINATOR': 'Coordinación',
  'role.WALKER_CMS': 'Paseador CMS',
  'role.VOLUNTEER': 'Voluntariado',
  'role.ETHOLOGY': 'Etología',
  'role.VET': 'Veterinaria / ATV',

  // Severidad
  'severity.INFO': 'Información',
  'severity.LOW': 'Baja',
  'severity.MEDIUM': 'Media',
  'severity.HIGH': 'Alta',
  'severity.CRITICAL': 'Crítica',

  // Estado visual del perro
  'sceneState.IN_BOX': 'En box',
  'sceneState.ON_WALK': 'En paseo',
  'sceneState.UNAVAILABLE': 'No disponible',
  'sceneState.NEEDS_ATTENTION': 'Necesita atención',
  'sceneState.VET_PENDING': 'Revisión pendiente',

  // Estado administrativo del perro
  'dogStatus.PRESENT': 'Presente',
  'dogStatus.UNAVAILABLE': 'No disponible',
  'dogStatus.LEFT': 'Baja',
  'dogStatus.ADOPTED': 'Adoptado',

  // Paseos
  'walkStatus.ACTIVE': 'En curso',
  'walkStatus.COMPLETED': 'Completado',
  'walkStatus.CANCELLED': 'Cancelado',
  'walkStatus.CORRECTION_REQUIRED': 'Requiere corrección',
  'relieved.YES': 'Sí',
  'relieved.NO': 'No',
  'relieved.UNKNOWN': 'No informado',
  'duration.SHORT': 'Corto',
  'duration.LONG': 'Largo',

  // Alertas
  'alertKind.DAYS_WITHOUT_WALK': 'Días sin paseo',
  'alertKind.WALK_TOO_LONG': 'Paseo largo',
  'alertKind.VET_PENDING': 'Veterinaria',
  'alertKind.INCIDENT': 'Incidencia',
  'alertKind.MANUAL': 'Manual',
  'alertKind.SYNC_CONFLICT': 'Sincronización',
  'alertKind.MEAL_MISSED': 'Comida no registrada',
  'alertState.OPEN': 'Abierta',
  'alertState.ACKNOWLEDGED': 'En curso',
  'alertState.RESOLVED': 'Resuelta',
  'trackingStage.TODO': 'Por hacer',
  'trackingStage.IN_PROGRESS': 'En curso',
  'trackingStage.WAITING': 'En espera',
  'trackingStage.DONE': 'Resuelta',

  // Veterinaria e incidencias
  'vetStatus.PENDING': 'Pendiente',
  'vetStatus.ACKNOWLEDGED': 'En curso',
  'vetStatus.COMPLETED': 'Atendido',
  'vetStatus.CANCELLED': 'Cancelado',
  'mealShift.MORNING': 'Mañana',
  'mealShift.MIDDAY': 'Mediodía',
  'mealShift.EVENING': 'Tarde',
  'intake.ALL': 'Comió todo',
  'intake.PARTIAL': 'Comió parte',
  'intake.NONE': 'No comió',
  'doseState.GIVEN': 'Administrada',
  'doseState.SKIPPED': 'Omitida',
  'doseState.OVERDUE': 'Atrasada',
  'doseState.DUE': 'Toca ahora',
  'doseState.UPCOMING': 'Programada',
  'followUpStatus.OPEN': 'Abierto',
  'followUpStatus.DONE': 'Hecho',
  'followUpStatus.CANCELLED': 'Cancelado',
  'invArea.VET': 'Botiquín y material',
  'invArea.DINING': 'Comida',
  'invReason.IN': 'Entrada',
  'invReason.USE': 'Consumo',
  'invReason.ADJUST': 'Ajuste',
  'invReason.EXPIRED': 'Caducado',
  'invReason.FEEDING': 'Ración servida',
  'invReason.DOSE': 'Toma administrada',
  'incidentStatus.OPEN': 'Abierta',
  'incidentStatus.IN_PROGRESS': 'En curso',
  'incidentStatus.RESOLVED': 'Resuelta',
  'incidentType.Conducta': 'Conducta',
  'incidentType.Lesión o salud observada': 'Lesión o salud observada',
  'incidentType.Fuga o escape': 'Fuga o escape',
  'incidentType.Pelea': 'Pelea',
  'incidentType.Mordedura': 'Mordedura',
  'incidentType.Material': 'Material',
  'incidentType.Otro': 'Otro',

  // Restricciones
  'restriction.ROLE_REQUIRED': 'Requiere rol',
  'restriction.SPECIFIC_USER': 'Solo persona asignada',
  'restriction.AUTHORIZATION_REQUIRED': 'Requiere autorización individual',
  'restriction.NO_GROUP_WALK': 'No sale en grupo',

  // Motivos de la política de paseo (códigos estables del motor de políticas)
  'policy.GPP_LICENSE_MISSING': 'Perro GPP: se requiere licencia GPP vigente.',
  'policy.GPP_AUTHORIZATION_MISSING':
    'Perro GPP: se requiere autorización específica vigente para este perro.',
  'policy.ROLE_REQUIRED': 'Requiere el rol {role}.',
  'policy.SPECIFIC_USER_ONLY': 'Solo la persona asignada puede sacar a este perro.',
  'policy.AUTHORIZATION_REQUIRED': 'Requiere autorización individual vigente.',
  'policy.DOG_NOT_PRESENT': 'El perro no está disponible en el centro.',
  'policy.NO_GROUP_WALK': 'No puede salir en grupo.',
  'policy.NO_AUTHORIZATION_WARNING':
    'No consta autorización individual. Confirme para continuar (quedará auditado).',
  'policy.OFFLINE_SNAPSHOT_EXPIRED':
    'Permisos sin verificar: conecte el dispositivo o siga el procedimiento manual aprobado.',

  // Sincronización (PWA)
  'sync.offline': 'Sin conexión',
  'sync.pending': 'Pendiente de enviar',
  'sync.syncing': 'Sincronizando',
  'sync.synced': 'Sincronizado',
  'sync.attention': 'Requiere intervención',
  'op.WALK_START': 'Inicio de paseo',
  'op.WALK_COMPLETE': 'Cierre de paseo',
  'op.INCIDENT_CREATE': 'Incidencia',

  // Antigüedad de paseo
  'age.today': 'Hoy',
  'age.none': 'Sin registro',
  'age.days': '{days} d',

  // Errores de la API (por código estable; si falta, se muestra el mensaje del servidor)
  'error.NETWORK': 'Sin conexión con el servidor.',
  'error.UNAUTHENTICATED': 'Sesión no válida o caducada.',
  'error.FORBIDDEN': 'No tiene permiso para esta acción.',
  'error.NOT_FOUND': 'No encontrado.',
  'error.TRACKING_CLOSED': 'El seguimiento está cerrado: la alerta ya se resolvió.',
  'error.ALERT_UNASSIGNED': 'Asigne la alerta a una persona antes de hacer seguimiento.',
  'error.ALERT_ALREADY_RESOLVED': 'La alerta ya está resuelta.',
  'error.CSRF_INVALID': 'La sesión ha cambiado. Recargue la página.',
  'error.INVALID_CREDENTIALS': 'Usuario o contraseña incorrectos.',
  'error.ACCOUNT_LOCKED': 'Cuenta bloqueada temporalmente por intentos fallidos. Inténtelo más tarde.',
  'error.RATE_LIMITED': 'Demasiados intentos. Espere un minuto.',
  'error.WEAK_PASSWORD':
    'La contraseña no cumple la política (10+ caracteres, letras y números, sin el usuario).',
  'error.USERNAME_TAKEN': 'El nombre de usuario no está disponible.',
  'error.EMAIL_TAKEN': 'Ese correo ya está registrado.',
  'error.INVITATION_INVALID': 'La invitación no es válida o ha caducado.',
  'error.WALK_NOT_ALLOWED': 'Paseo no permitido.',
  'error.WALK_CONFIRMATION_REQUIRED': 'Hay avisos que requieren confirmación explícita.',
  'error.DOG_ALREADY_ON_WALK': 'Uno o más perros ya están en un paseo activo.',
  'error.WALK_ALREADY_CLOSED': 'Este paseo ya está cerrado.',
  'error.VERSION_CONFLICT': 'Los datos han cambiado desde que los abrió. Recargue.',
  'error.IDEMPOTENCY_KEY_REUSED': 'Operación duplicada con contenido distinto.',
  'error.DEVICE_NOT_AUTHORIZED': 'Dispositivo no autorizado o revocado.',
  'error.VALIDATION_ERROR': 'Datos no válidos.',
  'error.INTERNAL_ERROR': 'Error interno. Consulte con soporte.',

  // Estados y tipos auxiliares
  'regState.PENDING': 'Pendiente',
  'regState.APPROVED': 'Aprobada',
  'regState.REJECTED': 'Rechazada',
  'deviceStatus.ACTIVE': 'Activo',
  'deviceStatus.REVOKED': 'Revocado',
  'locationType.BOX': 'Box',
  'locationType.VET': 'Veterinaria',
  'locationType.DINING': 'Comedor',
  'locationType.YARD': 'Patio',
  'locationType.OTHER': 'Otra',
  'error.UNKNOWN': 'Error desconocido.',

  // Informe de paseos (CSV generado por la API)
  'report.box': 'Box',
  'report.dog': 'Perro',
  'report.walks': 'Paseos',
  'report.totalMinutes': 'Minutos totales',
  'report.avgMinutes': 'Media (min)',
  'report.lastWalkUtc': 'Último paseo (UTC)',
  'report.daysWithoutWalk': 'Días sin paseo',
  'report.file': 'kanimasave-paseos',

  // Escena 3D (textos que el motor recibe ya traducidos)
  'scene.canvasLabel':
    'Recinto 3D del centro. Use la lista o el plano 2D como alternativa accesible. Flechas para desplazar, + y - para zoom.',
  'scene.labelsLabel': 'Marcadores del recinto',
  'scene.noteIllustrative':
    'Recinto ilustrativo · Representación del estado del paseo (no es localización GPS)',
  'scene.note': 'Representación del estado del paseo (no es localización GPS)',
  'scene.alert': 'Alerta',
  'scene.notice': 'Aviso',
  'scene.walking': 'Paseando',
  'scene.longWalk': 'Paseo largo',
  'scene.vetPending': 'Revisión pendiente',
  'scene.walkAria': 'Paseo de {names} con {walker}, {mins} minutos',
  'scene.boxWithDogs': 'Box {code} · {count} {count|perro|perros}',
  'scene.boxDemo': 'Box demo (sin asignar)',
  'scene.vet': 'Veterinaria',
  'scene.dining': 'Comedor',
  'scene.entrance': 'Acceso',
  'scene.signVet': 'VETERINARIO',
  'scene.signDining': 'COMEDOR',
  'scene.signCenter': 'CENTRO CANINO',
  'scene.contextLost': 'Se perdió el contexto WebGL',
  'scene.interiorVetLabel':
    'Interior 3D de la zona veterinaria. Use el panel lateral como alternativa accesible. Flechas para desplazar, + y - para zoom.',
  'scene.interiorDiningLabel':
    'Interior 3D del comedor. Use el panel lateral como alternativa accesible. Flechas para desplazar, + y - para zoom.',
  'scene.interiorNote': 'Interior ilustrativo · Los puestos representan el estado registrado',
  'scene.signPrep': 'PREPARACIÓN',
  'scene.signWaiting': 'ESPERA',
} as const;

export type DomainKey = keyof typeof domainEs;
