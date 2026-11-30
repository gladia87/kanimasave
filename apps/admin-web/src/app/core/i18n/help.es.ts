/**
 * Textos del tutorial guiado y del centro de ayuda · castellano (referencia).
 *
 * Van aparte del catálogo principal porque son largos y solo se necesitan al abrir el centro de
 * ayuda o iniciar el tutorial: `I18n.loadHelp()` los descarga bajo demanda y los incorpora al
 * catálogo. `pnpm check:i18n` los verifica junto con `es.ts`/`ca.ts`.
 */
export const helpEs = {
  // Centro de ayuda
  'help.title': 'Centro de ayuda',
  'help.subtitle': 'Tutorial guiado, guías por área y preguntas frecuentes',
  'help.heroTitle': 'Aprenda a usar KanimaSave',
  'help.heroText':
    'El recorrido guiado le lleva por las pantallas principales y le explica para qué sirve cada parte. Dura unos 3 minutos y puede salir cuando quiera con Esc.',
  'help.heroDone': 'Ya completó el recorrido. Puede repetirlo cuando quiera.',
  'help.restartTour': 'Repetir el recorrido',
  'help.stepsCount': '{count} {count|paso|pasos}',
  'help.guidesTitle': 'Guías por área',
  'help.guidesHint': 'Recorridos cortos sobre una sola parte de la plataforma.',
  'help.showMe': 'Mostrar',
  'help.goTo': 'Ir a {name}',
  'help.faqTitle': 'Preguntas frecuentes',
  'help.faqSearch': 'Buscar en las preguntas frecuentes',
  'help.faqSearchPlaceholder': 'Escriba una palabra: paseo, GPP, tablet…',
  'help.faqFilters': 'Categorías de preguntas',
  'help.faqAll': 'Todas ({count})',
  'help.faqEmpty': 'Ninguna pregunta coincide con la búsqueda.',
  'help.faqEmptyHint': 'Pruebe con otra palabra o elija «Todas».',
  'help.contactTitle': '¿No encuentra la respuesta?',
  'help.contactText':
    'Consulte con coordinación de su centro. Si detecta un error en la plataforma, indique la pantalla, la hora y qué estaba haciendo.',
  // Tutorial guiado (Shepherd.js): botones y pasos `tour.<id>.title|text`
  'tour.close': 'Cerrar el tutorial',
  'tour.skip': 'Ahora no',
  'tour.begin': 'Empezar',
  'tour.back': 'Anterior',
  'tour.next': 'Siguiente',
  'tour.finish': 'Terminar',
  'tour.openHelp': 'Preguntas frecuentes',
  'tour.progress': 'Paso {n} de {total}',
  'tour.module.basics.title': 'Primeros pasos',
  'tour.module.basics.text': 'Menú, centro activo, indicadores y su cuenta.',
  'tour.module.overview.title': 'Vista general',
  'tour.module.overview.text': 'Resumen del día, recinto 3D y actividad en directo.',
  'tour.module.walks.title': 'Paseos',
  'tour.module.walks.text': 'Lista diaria priorizada, iniciar y finalizar paseos.',
  'tour.module.dogs.title': 'Perros',
  'tour.module.dogs.text': 'Buscar fichas, altas e importación.',
  'tour.module.alerts.title': 'Alertas y seguimientos',
  'tour.module.alerts.text': 'Atender, asignar y resolver avisos e incidencias.',
  'tour.module.facility.title': 'Zonas del recinto',
  'tour.module.facility.text': 'Boxes, veterinaria, comedor y limpieza.',
  'tour.module.management.title': 'Gestión',
  'tour.module.management.text': 'Equipo, informes, configuración y auditoría.',
  'tour.welcome.title': 'Le damos la bienvenida a KanimaSave',
  'tour.welcome.text':
    '<p>KanimaSave reúne la operativa diaria del centro: paseos, perros, alertas, veterinaria, comedor y limpieza.</p><p>En unos 3 minutos le mostramos lo esencial. Puede avanzar con las flechas del teclado y salir en cualquier momento con <b>Esc</b>.</p>',
  'tour.nav.title': 'Menú principal',
  'tour.nav.text':
    'Desde aquí se accede a cada área: arriba, el día a día (vista general, paseos en directo y lista diaria); en <b>Recinto</b>, las zonas del centro; en <b>Gestión</b>, equipo, informes y ajustes. Solo verá las opciones que permite su rol. El punto verde de abajo indica que los datos llegan en vivo.',
  'tour.center.title': 'Centro activo',
  'tour.center.text':
    'Todo lo que ve corresponde al centro seleccionado. Si trabaja en varios centros, cámbielo desde aquí.',
  'tour.chips.title': 'Indicadores de un vistazo',
  'tour.chips.text':
    'Perros presentes, personas paseando ahora y alertas abiertas. El indicador de alertas se vuelve rojo si hay alguna grave; púlselo para ir directamente a ellas.',
  'tour.user.title': 'Su cuenta',
  'tour.user.text':
    'Abra su ficha, cambie entre tema claro y oscuro, elija idioma (castellano o catalán) o cierre sesión. En equipos compartidos, cierre sesión al terminar el turno.',
  'tour.dashKpis.title': 'Resumen del día',
  'tour.dashKpis.text':
    'Perros presentes, paseados hoy, en paseo ahora, los que superan el umbral de días sin pasear, avisos veterinarios pendientes y duración media de los paseos de hoy.',
  'tour.dashScene.title': 'Recinto en 3D',
  'tour.dashScene.text':
    '<p>Cada perro aparece con su estado: en box, en paseo, revisión pendiente o alerta. Pulse un perro o un box para ver su tarjeta; arrastre para girar y use la rueda para acercar.</p><p>La escena <b>representa el estado registrado</b>: no es una localización GPS. Si el equipo no admite 3D, se muestra un plano 2D accesible.</p>',
  'tour.dashLive.title': 'Actividad en directo',
  'tour.dashLive.text':
    'Las alertas más recientes y los paseos en curso con su duración. Pulse una alerta para localizar al perro en la escena; «Ver todo» abre la pantalla de alertas.',
  'tour.dashFilters.title': 'Filtros y leyenda',
  'tour.dashFilters.text':
    'Filtre la escena para ver solo los perros en paseo, en box o los que necesitan atención. La leyenda explica qué significa cada color. Con permiso de paseo, «Iniciar paseo» le lleva a la lista diaria.',
  'tour.boardList.title': 'Lista diaria priorizada',
  'tour.boardList.text':
    '<p>Es el punto de partida de cada turno. Los perros se ordenan por prioridad: primero los que <b>«aguantan el pipí»</b> (AP) y después los que llevan más días sin salir.</p><p>El chip de color indica los días sin paseo (los colores los configura cada centro). Pulse un nombre para abrir su ficha.</p>',
  'tour.boardTools.title': 'Buscar y filtrar',
  'tour.boardTools.text':
    'Busque por nombre, código o box y active «Solo pendientes» o «AP» para centrarse en lo urgente. Arriba a la derecha puede cambiar de fecha, imprimir la lista o exportarla a CSV.',
  'tour.boardStart.title': 'Iniciar y finalizar paseos',
  'tour.boardStart.text':
    '<p>Pulse <b>Iniciar</b> en la fila de un perro, o marque hasta <b>4 perros</b> con su casilla y pulse «Iniciar salida».</p><p>Antes de empezar se comprueban las autorizaciones (licencia GPP, restricciones, permisos individuales). Al volver, pulse <b>Finalizar</b> e indique si ha hecho sus necesidades.</p>',
  'tour.live.title': 'Paseos en directo',
  'tour.live.text':
    'Todos los paseos en curso con su duración; se marcan en ámbar si se alargan más de lo previsto. Desde aquí puede finalizarlos, registrar una incidencia o, con rol de coordinación, corregir horas y resultado (queda en auditoría).',
  'tour.dogsList.title': 'Fichas de los perros',
  'tour.dogsList.text':
    'Busque por nombre, código o box y filtre por box o estado. Cada ficha reúne resumen, manejo y autorizaciones, paseos, alimentación e historial. La información veterinaria y de manejo solo la ven los roles autorizados.',
  'tour.dogsAdd.title': 'Altas e importación',
  'tour.dogsAdd.text':
    'Dé de alta un perro con su foto o importe un listado CSV/XLSX. En la importación, las abreviaturas libres no se convierten en reglas: se señalan para revisión humana.',
  'tour.alertsList.title': 'Alertas e incidencias',
  'tour.alertsList.text':
    '<p>Las alertas las genera el sistema (días sin paseo, paseo sin cerrar, comida o medicación sin registrar…); las incidencias las registran personas.</p><p>En cada una puede <b>verla en la escena</b>, asignar responsable, <b>hacer seguimiento</b> o <b>resolverla</b> con una nota. Marque varias para resolverlas a la vez.</p>',
  'tour.alertsFilters.title': 'Filtrar alertas',
  'tour.alertsFilters.text':
    'Cambie entre abiertas, críticas, pendientes y resueltas. El mapa muestra solo los perros que necesitan atención.',
  'tour.tracking.title': 'Seguimientos',
  'tour.tracking.text':
    'Las alertas a las que se da «Hacer seguimiento» pasan a este tablero: Por hacer, En curso, En espera y Resuelta. Arrastre las tarjetas entre columnas y añada notas; al cerrar un seguimiento, la alerta queda resuelta.',
  'tour.facility.title': 'Zonas del recinto',
  'tour.facility.text':
    '<ul><li><b>Boxes</b>: ocupación y perros de cada box.</li><li><b>Veterinaria</b>: avisos, medicación del día, incidencias de salud e inventario del botiquín.</li><li><b>Comedor</b>: raciones por turno, dietas especiales y plan de alimentación.</li><li><b>Limpieza</b>: última y próxima limpieza de boxes y dependencias.</li></ul>',
  'tour.management.title': 'Gestión del centro',
  'tour.management.text':
    '<ul><li><b>Equipo</b>: personas, roles, licencias GPP, perros autorizados e invitaciones.</li><li><b>Informes</b>: paseos por día, horas de voluntariado y perros menos paseados.</li><li><b>Configuración</b>: colores por días sin salir, duraciones, alertas, solicitudes de alta y tablets.</li><li><b>Auditoría</b>: registro inmutable de acciones sensibles.</li></ul><p>Solo verá los apartados que permite su rol.</p>',
  'tour.help.title': 'Ayuda siempre a mano',
  'tour.help.text':
    'Desde este botón puede repetir el tutorial cuando quiera o abrir el centro de ayuda, con guías por área y preguntas frecuentes. ¡Buen turno!',
  // Preguntas frecuentes: categorías `faqCat.*` y preguntas `faq.<id>.q|a`
  'faqCat.start': 'Primeros pasos',
  'faqCat.walks': 'Paseos',
  'faqCat.dogs': 'Perros y autorizaciones',
  'faqCat.alerts': 'Alertas e incidencias',
  'faqCat.facility': 'Veterinaria, comedor y limpieza',
  'faqCat.tablet': 'App de tablet',
  'faqCat.data': 'Datos y privacidad',
  'faq.access.q': '¿Cómo entro en la plataforma?',
  'faq.access.a':
    'Con su usuario (o correo) y su contraseña personales; no comparta sus credenciales. Si es voluntario/a y aún no tiene cuenta, pulse «Solicitar alta como voluntario/a» en la pantalla de acceso o use el enlace de invitación que le haya dado coordinación. Hasta que coordinación verifique su identidad y le asigne un rol, no tendrá permisos operativos.',
  'faq.password.q': 'He olvidado la contraseña, ¿qué hago?',
  'faq.password.a':
    'Contacte con coordinación o administración de su centro. Al elegir una contraseña nueva, use al menos 10 caracteres con letras y números y no reutilice la de otros servicios.',
  'faq.roles.q': '¿Por qué no veo algunas secciones o botones?',
  'faq.roles.a':
    'Lo que muestra la plataforma depende de su rol en el centro: Administración, Coordinación, Paseador CMS, Voluntariado, Etología o Veterinaria / ATV. Por ejemplo, el manejo y la información veterinaria solo los ven los roles autorizados. Si necesita un permiso, pídalo a coordinación.',
  'faq.center.q': '¿Cómo cambio de centro?',
  'faq.center.a':
    'Con el selector de centro, arriba a la izquierda. Solo aparecen los centros en los que tiene un rol. Al cambiar, todos los datos pasan a ser los del centro elegido.',
  'faq.prefs.q': '¿Puedo cambiar el idioma o el tema de colores?',
  'faq.prefs.a':
    'Sí, desde su avatar (arriba a la derecha): «Cambiar tema» alterna entre claro y oscuro, y en «Idioma» puede elegir castellano o catalán. La preferencia se guarda en este navegador.',
  'faq.live.q': '¿Qué significa «Reconectando…» debajo del menú?',
  'faq.live.a':
    'Los cambios llegan en tiempo real. Si se pierde la conexión con el servidor, el indicador pasa a ámbar y la plataforma se reconecta sola; mientras tanto, los datos pueden no estar al día. Si persiste, recargue la página.',
  'faq.startWalk.q': '¿Cómo inicio un paseo?',
  'faq.startWalk.a':
    'En «Lista diaria», pulse «Iniciar» en la fila del perro. Para una salida con varios perros, marque sus casillas (máximo 4) y pulse «Iniciar salida». La plataforma comprueba las autorizaciones y le indica si algo lo impide o requiere su confirmación.',
  'faq.blocked.q': '¿Por qué no puedo sacar a un perro?',
  'faq.blocked.a':
    'El inicio se bloquea si el perro no está disponible, si es GPP y usted no tiene licencia GPP vigente y autorización individual, si solo puede sacarlo una persona concreta, si requiere un rol que no tiene o si no puede salir en grupo. Los avisos (que no son bloqueos) le dejan continuar confirmando que puede sacarlo; esa confirmación queda registrada en auditoría.',
  'faq.finishWalk.q': '¿Cómo finalizo un paseo?',
  'faq.finishWalk.a':
    'Desde «Paseos en directo» o desde la propia lista diaria, pulse «Finalizar», indique si cada perro ha hecho sus necesidades y añada una observación si hace falta. Si la duración es muy corta o muy larga verá un aviso, pero puede finalizar igualmente.',
  'faq.fixWalk.q': 'Olvidé finalizar un paseo o la hora es incorrecta',
  'faq.fixWalk.a':
    'Coordinación puede corregirlo en «Paseos en directo» con el botón «Corregir»: hora de inicio y fin, resultado (o cancelarlo para que no cuente) y un motivo obligatorio. Los valores originales se conservan en auditoría. Además, los paseos que siguen abiertos demasiado tiempo generan una alerta.',
  'faq.priority.q': '¿Qué significan «AP» y los colores de días sin salir?',
  'faq.priority.a':
    '«AP» («aguanta el pipí») marca a los perros que deben salir primero. El chip de color indica cuántos días lleva cada perro sin pasear; las franjas y sus colores las define cada centro en Configuración y siempre van acompañadas de texto.',
  'faq.gps.q': '¿La escena 3D muestra dónde está cada perro?',
  'faq.gps.a':
    'No. El recinto 3D representa el estado registrado (en box, en paseo, pendiente de revisión…) y las rutas de paseo son ilustrativas: la plataforma no usa GPS.',
  'faq.findDog.q': '¿Cómo encuentro la ficha de un perro?',
  'faq.findDog.a':
    'En «Perros», busque por nombre, código o box, o pulse sobre el perro en la lista diaria o en la escena. La ficha tiene pestañas de resumen, manejo y autorizaciones, paseos, alimentación e historial.',
  'faq.addDog.q': '¿Cómo doy de alta o importo perros?',
  'faq.addDog.a':
    'Con permiso de edición, en «Perros» pulse «Alta de perro» para crear una ficha (la foto se añade después de guardarla) o «Importar CSV/XLSX» para cargar un listado. Revise las filas con errores antes de confirmar; los registros sin código quedan pendientes de corrección.',
  'faq.authorize.q': '¿Cómo autorizo a una persona a pasear un perro?',
  'faq.authorize.a':
    'En la ficha del perro, pestaña «Manejo y autorizaciones», pulse «Conceder» y elija la persona (la caducidad es opcional). También puede hacerse desde la ficha de la persona con «Añadir perro». Para perros GPP, la persona necesita además una licencia GPP verificada registrada en su ficha.',
  'faq.moveDog.q': '¿Cómo cambio a un perro de box?',
  'faq.moveDog.a':
    'En la ficha del perro, en «Ubicación en el recinto», pulse «Mover» y elija el nuevo box. El cambio queda en el historial de movimientos.',
  'faq.incident.q': '¿Cómo registro una incidencia?',
  'faq.incident.a':
    'Durante un paseo, con el botón «Incidencia»; en «Alertas e incidencias», con «+ Incidencia»; o desde la tablet, en la pestaña «Incidencias», donde además puede adjuntar fotos y vídeos. Describa los hechos observados y elija la gravedad.',
  'faq.alertVsIncident.q': '¿Qué diferencia hay entre una alerta y una incidencia?',
  'faq.alertVsIncident.a':
    'Las alertas las crea el sistema automáticamente (perros que superan los días sin paseo, paseos sin cerrar, comidas sin registrar…). Las incidencias las registra una persona cuando observa algo. Ambas aparecen en «Alertas e incidencias» ordenadas por gravedad.',
  'faq.resolveAlert.q': '¿Cómo asigno y resuelvo una alerta?',
  'faq.resolveAlert.a':
    'En cada alerta, use «Asignar…» para elegir responsable y «Alerta Resuelta» para cerrarla con una nota de lo que se hizo. Si requiere más tiempo, pulse «Hacer seguimiento» para pasarla al tablero de Seguimientos. También puede marcar varias y resolverlas a la vez.',
  'faq.tracking.q': '¿Cómo funciona el tablero de Seguimientos?',
  'faq.tracking.a':
    'Es un tablero con cuatro columnas: Por hacer, En curso, En espera y Resuelta. Arrastre cada tarea según avance y añada notas para el equipo. Al cerrar el seguimiento, la alerta queda resuelta y ya no se puede reabrir.',
  'faq.vetNotice.q': '¿Cómo aviso a veterinaria de que un perro debe pasar consulta?',
  'faq.vetNotice.a':
    'En «Veterinaria», pulse «Nuevo aviso». Puede indicar que pase «tras el paseo»: quien lo pasee verá el aviso al finalizar. Veterinaria registra después la atención; cerrar el paseo no completa la consulta.',
  'faq.meds.q': '¿Dónde se ve la medicación del día?',
  'faq.meds.a':
    'En «Veterinaria», pestaña «Medicación»: las tomas pendientes o atrasadas de cada pauta, que se marcan como administradas u omitidas. El detalle clínico solo lo ve veterinaria.',
  'faq.meal.q': '¿Cómo registro una comida?',
  'faq.meal.a':
    'En «Comedor», elija el turno y pulse «Registrar comida» en cada perro, indicando cuánto ha comido. Si una ración no se registra a tiempo, se crea una alerta (y, pasado más tiempo, una incidencia) según el horario configurado.',
  'faq.cleaning.q': '¿Cómo registro una limpieza?',
  'faq.cleaning.a':
    'En «Limpieza», seleccione el box o la dependencia y pulse «Limpiado ahora», o regístrela con fecha y nota. La plataforma calcula la próxima limpieza según el intervalo del centro y señala las vencidas.',
  'faq.tabletApp.q': '¿Qué es la app de tablet?',
  'faq.tabletApp.a':
    'Es la aplicación de campo para quien pasea: lista del día, mis paseos, recinto, incidencias y sincronización. Está pensada para las tablets compartidas del centro y también funciona sin conexión.',
  'faq.tabletSetup.q': '¿Cómo se prepara una tablet nueva?',
  'faq.tabletSetup.a':
    'La primera vez, una persona de coordinación inicia sesión en la app de tablet para registrarla en el centro. Después cierra sesión y cada persona entra con su propio usuario. Las tablets registradas se pueden revocar desde Configuración.',
  'faq.offline.q': '¿Qué pasa si se va la conexión en la tablet?',
  'faq.offline.a':
    'La tablet guarda los paseos y las incidencias y los envía al reconectar. Los permisos descargados son válidos durante las horas que fija el centro; pasado ese tiempo hay que conectarse para seguir. En la pestaña «Sincronización» puede ver lo pendiente y forzar el envío.',
  'faq.audit.q': '¿Queda registro de lo que hago?',
  'faq.audit.a':
    'Sí. Las acciones sensibles (paseos, correcciones, autorizaciones, cambios de rol, alertas…) se guardan en un registro de auditoría inmutable, con quién, cuándo y el motivo cuando corresponde.',
  'faq.photos.q': '¿Qué pasa con las fotos que subo?',
  'faq.photos.a':
    'Se guardan en un almacenamiento privado y se les eliminan los metadatos EXIF/GPS. No se suben documentos personales salvo aprobación legal.',
} as const;

export type HelpKey = keyof typeof helpEs;
