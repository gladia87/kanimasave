/**
 * Catálogo de la PWA de campo · castellano (referencia).
 * Los términos compartidos con la web (roles, estados, sincronización, errores…) están en
 * `@kanimasave/shared` (`domainEs`). Sintaxis: `{nombre}` y plural `{count|singular|plural}`.
 */
export const es = {
  'app.language': 'Idioma',
  'common.cancel': 'Cancelar',

  // Acceso
  'login.online': 'Conectado',
  'login.offline': 'Sin conexión: el inicio de sesión requiere red',
  'login.deviceRegistered': 'Tablet registrada: {label}',
  'login.deviceNotRegistered':
    'Dispositivo no registrado. Coordinación debe iniciar sesión para registrarlo.',
  'login.username': 'Usuario',
  'login.password': 'Contraseña',
  'login.submit': 'Entrar',
  'login.failed': 'No se pudo iniciar sesión.',
  'login.hint': 'Cada persona usa su propio usuario. No se guardan contraseñas en la tablet.',
  'login.center': 'Centro',
  'login.continue': 'Continuar',
  'login.enrollTitle': 'Registrar esta tablet',
  'login.enrollHint':
    'Solo coordinación. Tras registrarla, cierre sesión para que el personal entre con su usuario.',
  'login.deviceName': 'Nombre de la tablet',
  'login.defaultDevice': 'Tablet 1',
  'login.enroll': 'Registrar tablet',
  'login.blocked':
    'Esta tablet no está registrada. Pida a coordinación que la registre antes de registrar paseos.',
  'login.back': 'Volver',
  'login.pickUser': '¿Quién eres?',
  'login.deviceUnknown':
    'El servidor ya no reconoce esta tablet (registro antiguo o revocado). Coordinación debe iniciar sesión para volver a registrarla.',
  'login.pickUserAs': 'Entrar como {name}',
  'login.otherUser': 'Otro usuario',
  'login.showUsers': 'Elegir de la lista',

  // Cabecera y pestañas
  'header.status': 'Estado: {label}',
  'header.logout': 'Cerrar sesión',
  'tabs.list': 'Lista del día',
  'tabs.active': 'Mis paseos',
  'tabs.activeBadge': '{n} paseo(s) en marcha',
  'tabs.map': 'Recinto',
  'tabs.sync': 'Sincronización',
  'tabs.incidents': 'Incidencias',

  // Lista del día
  'list.searchPlaceholder': 'Nombre, código o box',
  'list.search': 'Buscar perro',
  'list.pending': 'Pendientes',
  'list.all': 'Todos',
  'list.group': 'Salida en grupo',
  'list.offlineExpired':
    'Permisos offline caducados: no se pueden iniciar paseos de perros GPP o con restricciones hasta conectar.',
  'list.select': 'Seleccionar {name}',
  'list.daysOut': '{days} d sin salir',
  'list.walkedToday': 'Paseado hoy',
  'list.gpp': 'GPP',
  'list.gppDetail': 'GPP: requiere licencia y autorización',
  'list.restriction': 'Restricción',
  'list.vet': 'Vet',
  'list.earlyWalk': 'Aguanta el pipí',
  'list.vetNotice': 'Aviso veterinario: pasar por consulta tras el paseo.',
  'list.start': 'Iniciar',
  'list.startWalk': 'Iniciar paseo',
  'list.openWalkWarning':
    'Ya tienes abierto un paseo con {names}, deberías cerrarlo antes de iniciar un nuevo paseo. ¿Seguro que quieres iniciar un nuevo paseo de todas formas?',
  'list.startAnyway': 'Iniciar de todas formas',
  'list.startGroup': 'Iniciar salida con {count} {count|perro|perros}',
  'list.noResults': 'Sin resultados.',
  'list.noCatalog': 'Sin catálogo local. Conecte para descargarlo.',
  'list.photoOf': 'Foto de {name}',
  'list.confirm': 'Confirmo que puedo sacarlo (queda registrado)',
  'list.offlineSave': 'Sin conexión: se guardará en la tablet y se enviará al reconectar.',
  'list.started': 'Paseo iniciado · {names}',

  // Paseos activos
  'active.startedAt': 'Inicio {time}',
  'active.registered': 'Registrado',
  'active.longWarn': 'Duración larga: revise si debe finalizar.',
  'active.incident': 'Incidencia',
  'active.finish': 'Finalizar',
  'active.empty': 'No tiene paseos activos.',
  'active.finishTitle': 'Finalizar paseo · {mins} min',
  'active.shortWarn': 'Duración corta ({mins} min). Puede finalizar igualmente.',
  'active.relievedQ': '¿Ha hecho sus necesidades?',
  'active.notePlaceholder': 'Observación (opcional)',
  'active.vetPending': 'Aviso veterinario pendiente: lleve a {name} a consulta.',
  'active.finishWalk': 'Finalizar paseo',
  'active.finished': 'Paseo finalizado',

  // Recinto
  'map.plan': 'Plano 2D',
  'map.view3d': 'Vista 3D',
  'map.noWebgl': 'WebGL no disponible en este dispositivo.',
  'map.region': 'Plano 2D de boxes',
  'map.free': 'Libre',
  'map.yard': 'Patio',

  // Alta de incidencia (formulario compartido)
  'incident.newTitle': 'Nueva incidencia',
  'incident.walk': 'Paseo en curso',
  'incident.noWalk': 'Sin paseo asociado',
  'incident.dog': 'Perro',
  'incident.aboutDog': 'Incidencia de un perro',
  'incident.chooseDog': 'Seleccione el perro',
  'incident.general': 'Incidencia general: instalaciones, material u otros.',
  'incident.type': 'Tipo',
  'incident.severity': 'Gravedad',
  'incident.describe': 'Describa lo observado',
  'incident.evidence': 'Evidencias ({count}/{max})',
  'incident.takePhoto': 'Hacer foto',
  'incident.gallery': 'Galería',
  'incident.caption': 'Pie de foto',
  'incident.captionPlaceholder': 'Qué se ve (opcional)',
  'incident.recordVideo': 'Grabar vídeo',
  'incident.videoAlt': 'Vídeo de evidencia {n}',
  'incident.videoTooLarge': 'El vídeo supera {mb} MB: grabe un clip más corto.',
  'incident.videoLimit': 'Máximo {videos} vídeos por incidencia.',
  'incident.photoAlt': 'Evidencia {n}',
  'incident.removePhoto': 'Quitar evidencia {n}',
  'incident.evidenceHint':
    'Fotos y vídeos se guardan en la tablet y se envían al sincronizar. Las fotos se guardan sin ubicación.',
  'incident.evidenceLimit': 'Máximo {max} evidencias por incidencia.',
  'incident.evidenceInvalid':
    'Formato no admitido: fotos JPEG, PNG o WebP; vídeos MP4, MOV o WebM.',
  'incident.register': 'Registrar incidencia',
  'incident.saved': 'Incidencia registrada',

  // Incidencias
  'incidents.new': 'Nueva incidencia',
  'incidents.walkInProgress': 'Paseo en curso',
  'incidents.attachToWalk': 'Incidencia en este paseo',
  'incidents.pendingTitle': 'Pendientes de enviar ({count})',
  'incidents.listTitle': 'Incidencias registradas ({count})',
  'incidents.refresh': 'Actualizar',
  'incidents.offlineCopy': 'Sin conexión: copia descargada el {date}.',
  'incidents.linkedWalk': 'en paseo',
  'incidents.photos': '{count} {count|evidencia|evidencias}',
  'incidents.photosPending': '{count} {count|pendiente|pendientes} de subir',
  'incidents.empty': 'No hay incidencias registradas.',
  'incidents.reportedBy': 'Notificada por {name}',
  'incidents.evidenceTitle': 'Evidencias',
  'incidents.evidenceOffline': 'Conecte para ver las fotos y vídeos ya subidos.',
  'incidents.noEvidence': 'Sin evidencias adjuntas.',
  'incidents.close': 'Cerrar',
  'incidents.saveEvidence': 'Guardar {count} {count|evidencia|evidencias}',
  'incidents.evidenceSaved': 'Evidencias guardadas: se subirán al sincronizar.',

  // Sincronización
  'sync.online': 'Conectado al servidor',
  'sync.offlineHint': 'Sin conexión: las operaciones se guardan en la tablet',
  'sync.last': 'Última sincronización: {date}',
  'sync.catalog': 'Catálogo del centro: {date}',
  'sync.offlineUntil': 'Permisos offline válidos hasta: {date}',
  'sync.now': 'Sincronizar ahora',
  'sync.download': 'Actualizar catálogo',
  'sync.mine': 'Mis operaciones pendientes ({count})',
  'sync.dismiss': 'Descartar',
  'sync.pendingShort': 'Pendiente',
  'sync.empty': 'No hay operaciones pendientes.',
  'sync.conflictsHint':
    'Los conflictos ya constan en el servidor como alerta para supervisión. Descarte aquí solo tras revisarlos con coordinación.',
  'sync.others': 'Pendientes de otras personas ({count})',
  'sync.othersHint':
    'Se enviarán cuando esas personas vuelvan a iniciar sesión con conexión. Permanecen atribuidas a quien las registró.',
  'sync.device': 'Dispositivo',
  'sync.tablet': 'Tablet',
  'sync.notRegistered': 'No registrada',
  'sync.storage': 'Almacenamiento persistente',
  'sync.granted': 'Concedido',
  'sync.notGranted': 'No garantizado',
  'sync.evidenceTitle': 'Evidencias de incidencias pendientes ({count})',
  'sync.evidence': 'Evidencia de incidencia (foto o vídeo)',
  'sync.evidenceReady': 'lista para subir',
  'sync.evidenceWaiting': 'espera a que se envíe la incidencia',
  'sync.clearWarning':
    'Aviso: si se borran los datos del navegador, se perderían las operaciones pendientes. Sincronice antes de limpiar la tablet.',

  // Errores propios de la tablet (los del servidor están en el catálogo de dominio)
  'error.NO_SESSION': 'Dispositivo o sesión no válidos.',
  'error.LOGIN_REQUIRES_NETWORK': 'El inicio de sesión requiere conexión.',
  'error.SYNC_SESSION_EXPIRED': 'Sesión caducada: inicie sesión con conexión para enviar.',
  'error.SYNC_DEVICE_REVOKED':
    'Tablet revocada: avise a coordinación. Las operaciones siguen guardadas.',
  'error.DEPENDENCY_FAILED': 'Depende de una operación descartada.',
} as const;

export type AppKey = keyof typeof es;
