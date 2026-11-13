import type { AppKey } from './es';

/** Catàleg de la PWA de camp · català. Tipat contra el castellà: si hi falta una clau, no compila. */
export const ca: Record<AppKey, string> = {
  'app.language': 'Idioma',
  'common.cancel': 'Cancel·la',

  // Accés
  'login.online': 'Connectat',
  'login.offline': 'Sense connexió: l’inici de sessió requereix xarxa',
  'login.deviceRegistered': 'Tauleta registrada: {label}',
  'login.deviceNotRegistered':
    'Dispositiu no registrat. Coordinació ha d’iniciar la sessió per registrar-lo.',
  'login.username': 'Usuari',
  'login.password': 'Contrasenya',
  'login.submit': 'Entra',
  'login.failed': 'No s’ha pogut iniciar la sessió.',
  'login.hint': 'Cada persona fa servir el seu usuari. No es desen contrasenyes a la tauleta.',
  'login.center': 'Centre',
  'login.continue': 'Continua',
  'login.enrollTitle': 'Registrar aquesta tauleta',
  'login.enrollHint':
    'Només coordinació. Després de registrar-la, tanqueu la sessió perquè el personal entri amb el seu usuari.',
  'login.deviceName': 'Nom de la tauleta',
  'login.defaultDevice': 'Tauleta 1',
  'login.enroll': 'Registra la tauleta',
  'login.blocked':
    'Aquesta tauleta no està registrada. Demaneu a coordinació que la registri abans de registrar passejos.',
  'login.back': 'Torna',
  'login.pickUser': 'Qui ets?',
  'login.deviceUnknown':
    'El servidor ja no reconeix aquesta tauleta (registre antic o revocat). Coordinació ha d’iniciar sessió per tornar-la a registrar.',
  'login.pickUserAs': 'Entra com a {name}',
  'login.otherUser': 'Un altre usuari',
  'login.showUsers': 'Tria de la llista',

  // Capçalera i pestanyes
  'header.status': 'Estat: {label}',
  'header.logout': 'Tanca la sessió',
  'tabs.list': 'Llista del dia',
  'tabs.active': 'Els meus passejos',
  'tabs.map': 'Recinte',
  'tabs.sync': 'Sincronització',

  // Llista del dia
  'list.searchPlaceholder': 'Nom, codi o box',
  'list.search': 'Cerca gos',
  'list.pending': 'Pendents',
  'list.all': 'Tots',
  'list.group': 'Sortida en grup',
  'list.offlineExpired':
    'Permisos fora de línia caducats: no es poden iniciar passejos de gossos PPP o amb restriccions fins que us connecteu.',
  'list.select': 'Selecciona {name}',
  'list.daysOut': '{days} d sense sortir',
  'list.walkedToday': 'Passejat avui',
  'list.gpp': 'PPP',
  'list.gppDetail': 'PPP: requereix llicència i autorització',
  'list.restriction': 'Restricció',
  'list.vet': 'Vet',
  'list.earlyWalk': 'Aguanta el pipí',
  'list.vetNotice': 'Avís veterinari: passar per la consulta després del passeig.',
  'list.start': 'Inicia',
  'list.startWalk': 'Inicia el passeig',
  'list.startGroup': 'Inicia la sortida amb {count} {count|gos|gossos}',
  'list.noResults': 'Sense resultats.',
  'list.noCatalog': 'Sense catàleg local. Connecteu-vos per descarregar-lo.',
  'list.photoOf': 'Foto de {name}',
  'list.confirm': 'Confirmo que el puc treure (queda registrat)',
  'list.offlineSave': 'Sense connexió: es desarà a la tauleta i s’enviarà en reconnectar.',
  'list.started': 'Passeig iniciat · {names}',

  // Passejos actius
  'active.startedAt': 'Inici {time}',
  'active.registered': 'Registrat',
  'active.longWarn': 'Durada llarga: reviseu si l’heu de finalitzar.',
  'active.incident': 'Incidència',
  'active.finish': 'Finalitza',
  'active.empty': 'No teniu passejos actius.',
  'active.finishTitle': 'Finalitzar el passeig · {mins} min',
  'active.shortWarn': 'Durada curta ({mins} min). Podeu finalitzar igualment.',
  'active.relievedQ': 'Ha fet les seves necessitats?',
  'active.notePlaceholder': 'Observació (opcional)',
  'active.vetPending': 'Avís veterinari pendent: porteu {name} a la consulta.',
  'active.finishWalk': 'Finalitza el passeig',
  'active.finished': 'Passeig finalitzat',
  'active.incidentTitle': 'Registrar incidència',
  'active.dog': 'Gos',
  'active.general': 'General',
  'active.type': 'Tipus',
  'active.severity': 'Gravetat',
  'active.describe': 'Descriviu el que heu observat',
  'active.register': 'Registra',
  'active.incidentSaved': 'Incidència registrada',

  // Recinte
  'map.plan': 'Plànol 2D',
  'map.view3d': 'Vista 3D',
  'map.noWebgl': 'WebGL no disponible en aquest dispositiu.',
  'map.region': 'Plànol 2D de boxes',
  'map.free': 'Lliure',
  'map.yard': 'Pati',

  // Sincronització
  'sync.online': 'Connectat al servidor',
  'sync.offlineHint': 'Sense connexió: les operacions es desen a la tauleta',
  'sync.last': 'Última sincronització: {date}',
  'sync.catalog': 'Catàleg del centre: {date}',
  'sync.offlineUntil': 'Permisos fora de línia vàlids fins a: {date}',
  'sync.now': 'Sincronitza ara',
  'sync.download': 'Actualitza el catàleg',
  'sync.mine': 'Les meves operacions pendents ({count})',
  'sync.dismiss': 'Descarta',
  'sync.pendingShort': 'Pendent',
  'sync.empty': 'No hi ha operacions pendents.',
  'sync.conflictsHint':
    'Els conflictes ja consten al servidor com a alerta per a supervisió. Descarteu-los aquí només després de revisar-los amb coordinació.',
  'sync.others': 'Pendents d’altres persones ({count})',
  'sync.othersHint':
    'S’enviaran quan aquestes persones tornin a iniciar la sessió amb connexió. Continuen atribuïdes a qui les va registrar.',
  'sync.device': 'Dispositiu',
  'sync.tablet': 'Tauleta',
  'sync.notRegistered': 'No registrada',
  'sync.storage': 'Emmagatzematge persistent',
  'sync.granted': 'Concedit',
  'sync.notGranted': 'No garantit',
  'sync.clearWarning':
    'Avís: si s’esborren les dades del navegador, es perdrien les operacions pendents. Sincronitzeu abans de netejar la tauleta.',

  // Errors propis de la tauleta
  'error.NO_SESSION': 'Dispositiu o sessió no vàlids.',
  'error.LOGIN_REQUIRES_NETWORK': 'L’inici de sessió requereix connexió.',
  'error.SYNC_SESSION_EXPIRED': 'Sessió caducada: inicieu la sessió amb connexió per enviar.',
  'error.SYNC_DEVICE_REVOKED':
    'Tauleta revocada: aviseu coordinació. Les operacions continuen desades.',
  'error.DEPENDENCY_FAILED': 'Depèn d’una operació descartada.',
};
