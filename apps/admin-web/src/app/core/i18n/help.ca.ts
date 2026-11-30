import type { HelpKey } from './help.es';

/**
 * Textos del tutorial guiat i del centre d’ajuda · català. Tipat contra el castellà: si hi falta
 * una clau, la compilació falla.
 */
export const helpCa: Record<HelpKey, string> = {
  // Centre d’ajuda
  'help.title': 'Centre d’ajuda',
  'help.subtitle': 'Tutorial guiat, guies per àrea i preguntes freqüents',
  'help.heroTitle': 'Apreneu a fer servir KanimaSave',
  'help.heroText':
    'El recorregut guiat us porta per les pantalles principals i us explica per a què serveix cada part. Dura uns 3 minuts i en podeu sortir quan vulgueu amb Esc.',
  'help.heroDone': 'Ja heu completat el recorregut. El podeu repetir quan vulgueu.',
  'help.restartTour': 'Repeteix el recorregut',
  'help.stepsCount': '{count} {count|pas|passos}',
  'help.guidesTitle': 'Guies per àrea',
  'help.guidesHint': 'Recorreguts curts sobre una sola part de la plataforma.',
  'help.showMe': 'Mostra',
  'help.goTo': 'Ves a {name}',
  'help.faqTitle': 'Preguntes freqüents',
  'help.faqSearch': 'Cerca a les preguntes freqüents',
  'help.faqSearchPlaceholder': 'Escriviu una paraula: passeig, PPP, tauleta…',
  'help.faqFilters': 'Categories de preguntes',
  'help.faqAll': 'Totes ({count})',
  'help.faqEmpty': 'Cap pregunta no coincideix amb la cerca.',
  'help.faqEmptyHint': 'Proveu amb una altra paraula o trieu «Totes».',
  'help.contactTitle': 'No trobeu la resposta?',
  'help.contactText':
    'Consulteu-ho amb la coordinació del vostre centre. Si detecteu un error a la plataforma, indiqueu la pantalla, l’hora i què estàveu fent.',
  // Tutorial guiat (Shepherd.js): botons i passos `tour.<id>.title|text`
  'tour.close': 'Tanca el tutorial',
  'tour.skip': 'Ara no',
  'tour.begin': 'Comença',
  'tour.back': 'Anterior',
  'tour.next': 'Següent',
  'tour.finish': 'Acaba',
  'tour.openHelp': 'Preguntes freqüents',
  'tour.progress': 'Pas {n} de {total}',
  'tour.module.basics.title': 'Primers passos',
  'tour.module.basics.text': 'Menú, centre actiu, indicadors i el vostre compte.',
  'tour.module.overview.title': 'Visió general',
  'tour.module.overview.text': 'Resum del dia, recinte 3D i activitat en directe.',
  'tour.module.walks.title': 'Passejos',
  'tour.module.walks.text': 'Llista diària prioritzada, iniciar i finalitzar passejos.',
  'tour.module.dogs.title': 'Gossos',
  'tour.module.dogs.text': 'Cercar fitxes, altes i importació.',
  'tour.module.alerts.title': 'Alertes i seguiments',
  'tour.module.alerts.text': 'Atendre, assignar i resoldre avisos i incidències.',
  'tour.module.facility.title': 'Zones del recinte',
  'tour.module.facility.text': 'Boxes, veterinària, menjador i neteja.',
  'tour.module.management.title': 'Gestió',
  'tour.module.management.text': 'Equip, informes, configuració i auditoria.',
  'tour.welcome.title': 'Us donem la benvinguda a KanimaSave',
  'tour.welcome.text':
    '<p>KanimaSave reuneix l’operativa diària del centre: passejos, gossos, alertes, veterinària, menjador i neteja.</p><p>En uns 3 minuts us mostrem l’essencial. Podeu avançar amb les fletxes del teclat i sortir en qualsevol moment amb <b>Esc</b>.</p>',
  'tour.nav.title': 'Menú principal',
  'tour.nav.text':
    'Des d’aquí s’accedeix a cada àrea: a dalt, el dia a dia (visió general, passejos en directe i llista diària); a <b>Recinte</b>, les zones del centre; a <b>Gestió</b>, equip, informes i ajustos. Només veureu les opcions que permet el vostre rol. El punt verd de baix indica que les dades arriben en directe.',
  'tour.center.title': 'Centre actiu',
  'tour.center.text':
    'Tot el que veieu correspon al centre seleccionat. Si treballeu en diversos centres, canvieu-lo des d’aquí.',
  'tour.chips.title': 'Indicadors d’un cop d’ull',
  'tour.chips.text':
    'Gossos presents, persones passejant ara i alertes obertes. L’indicador d’alertes es torna vermell si n’hi ha alguna de greu; premeu-lo per anar-hi directament.',
  'tour.user.title': 'El vostre compte',
  'tour.user.text':
    'Obriu la vostra fitxa, canvieu entre tema clar i fosc, trieu l’idioma (castellà o català) o tanqueu la sessió. En equips compartits, tanqueu la sessió en acabar el torn.',
  'tour.dashKpis.title': 'Resum del dia',
  'tour.dashKpis.text':
    'Gossos presents, passejats avui, de passeig ara, els que superen el llindar de dies sense passejar, avisos veterinaris pendents i durada mitjana dels passejos d’avui.',
  'tour.dashScene.title': 'Recinte en 3D',
  'tour.dashScene.text':
    '<p>Cada gos apareix amb el seu estat: al box, de passeig, revisió pendent o alerta. Premeu un gos o un box per veure’n la targeta; arrossegueu per girar i feu servir la roda per apropar.</p><p>L’escena <b>representa l’estat registrat</b>: no és una localització GPS. Si l’equip no admet 3D, es mostra un plànol 2D accessible.</p>',
  'tour.dashLive.title': 'Activitat en directe',
  'tour.dashLive.text':
    'Les alertes més recents i els passejos en curs amb la seva durada. Premeu una alerta per localitzar el gos a l’escena; «Mostra-ho tot» obre la pantalla d’alertes.',
  'tour.dashFilters.title': 'Filtres i llegenda',
  'tour.dashFilters.text':
    'Filtreu l’escena per veure només els gossos de passeig, al box o els que necessiten atenció. La llegenda explica què vol dir cada color. Amb permís de passeig, «Inicia el passeig» us porta a la llista diària.',
  'tour.boardList.title': 'Llista diària prioritzada',
  'tour.boardList.text':
    '<p>És el punt de partida de cada torn. Els gossos s’ordenen per prioritat: primer els que <b>«aguanten el pipí»</b> (AP) i després els que fa més dies que no surten.</p><p>El xip de color indica els dies sense passeig (els colors els configura cada centre). Premeu un nom per obrir-ne la fitxa.</p>',
  'tour.boardTools.title': 'Cercar i filtrar',
  'tour.boardTools.text':
    'Cerqueu per nom, codi o box i activeu «Només pendents» o «AP» per centrar-vos en el que és urgent. A dalt a la dreta podeu canviar la data, imprimir la llista o exportar-la a CSV.',
  'tour.boardStart.title': 'Iniciar i finalitzar passejos',
  'tour.boardStart.text':
    '<p>Premeu <b>Inicia</b> a la fila d’un gos, o marqueu fins a <b>4 gossos</b> amb la casella i premeu «Inicia la sortida».</p><p>Abans de començar es comproven les autoritzacions (llicència PPP, restriccions, permisos individuals). En tornar, premeu <b>Finalitza</b> i indiqueu si ha fet les seves necessitats.</p>',
  'tour.live.title': 'Passejos en directe',
  'tour.live.text':
    'Tots els passejos en curs amb la seva durada; es marquen en ambre si s’allarguen més del previst. Des d’aquí els podeu finalitzar, registrar una incidència o, amb rol de coordinació, corregir hores i resultat (queda a l’auditoria).',
  'tour.dogsList.title': 'Fitxes dels gossos',
  'tour.dogsList.text':
    'Cerqueu per nom, codi o box i filtreu per box o estat. Cada fitxa reuneix resum, maneig i autoritzacions, passejos, alimentació i historial. La informació veterinària i de maneig només la veuen els rols autoritzats.',
  'tour.dogsAdd.title': 'Altes i importació',
  'tour.dogsAdd.text':
    'Doneu d’alta un gos amb la seva foto o importeu un llistat CSV/XLSX. A la importació, les abreviatures lliures no es converteixen en regles: s’assenyalen per a revisió humana.',
  'tour.alertsList.title': 'Alertes i incidències',
  'tour.alertsList.text':
    '<p>Les alertes les genera el sistema (dies sense passeig, passeig sense tancar, menjar o medicació sense registrar…); les incidències les registren persones.</p><p>En cadascuna podeu <b>veure-la a l’escena</b>, assignar-ne la persona responsable, <b>fer-ne seguiment</b> o <b>resoldre-la</b> amb una nota. Marqueu-ne diverses per resoldre-les alhora.</p>',
  'tour.alertsFilters.title': 'Filtrar alertes',
  'tour.alertsFilters.text':
    'Canvieu entre obertes, crítiques, pendents i resoltes. El mapa mostra només els gossos que necessiten atenció.',
  'tour.tracking.title': 'Seguiments',
  'tour.tracking.text':
    'Les alertes a les quals es fa «Fes seguiment» passen a aquest tauler: Per fer, En curs, En espera i Resolta. Arrossegueu les targetes entre columnes i afegiu-hi notes; en tancar un seguiment, l’alerta queda resolta.',
  'tour.facility.title': 'Zones del recinte',
  'tour.facility.text':
    '<ul><li><b>Boxes</b>: ocupació i gossos de cada box.</li><li><b>Veterinària</b>: avisos, medicació del dia, incidències de salut i inventari de la farmaciola.</li><li><b>Menjador</b>: racions per torn, dietes especials i pla d’alimentació.</li><li><b>Neteja</b>: última i propera neteja de boxes i dependències.</li></ul>',
  'tour.management.title': 'Gestió del centre',
  'tour.management.text':
    '<ul><li><b>Equip</b>: persones, rols, llicències PPP, gossos autoritzats i invitacions.</li><li><b>Informes</b>: passejos per dia, hores de voluntariat i gossos menys passejats.</li><li><b>Configuració</b>: colors per dies sense sortir, durades, alertes, sol·licituds d’alta i tauletes.</li><li><b>Auditoria</b>: registre immutable d’accions sensibles.</li></ul><p>Només veureu els apartats que permet el vostre rol.</p>',
  'tour.help.title': 'Ajuda sempre a mà',
  'tour.help.text':
    'Des d’aquest botó podeu repetir el tutorial quan vulgueu o obrir el centre d’ajuda, amb guies per àrea i preguntes freqüents. Bon torn!',
  // Preguntes freqüents: categories `faqCat.*` i preguntes `faq.<id>.q|a`
  'faqCat.start': 'Primers passos',
  'faqCat.walks': 'Passejos',
  'faqCat.dogs': 'Gossos i autoritzacions',
  'faqCat.alerts': 'Alertes i incidències',
  'faqCat.facility': 'Veterinària, menjador i neteja',
  'faqCat.tablet': 'App de tauleta',
  'faqCat.data': 'Dades i privadesa',
  'faq.access.q': 'Com entro a la plataforma?',
  'faq.access.a':
    'Amb el vostre usuari (o correu) i la vostra contrasenya personals; no compartiu les credencials. Si sou voluntari/ària i encara no teniu compte, premeu «Sol·licitar l’alta com a voluntari/ària» a la pantalla d’accés o feu servir l’enllaç d’invitació que us hagi donat la coordinació. Fins que la coordinació no verifiqui la vostra identitat i us assigni un rol, no tindreu permisos operatius.',
  'faq.password.q': 'He oblidat la contrasenya, què faig?',
  'faq.password.a':
    'Contacteu amb la coordinació o l’administració del vostre centre. En triar una contrasenya nova, feu servir almenys 10 caràcters amb lletres i números i no reutilitzeu la d’altres serveis.',
  'faq.roles.q': 'Per què no veig algunes seccions o botons?',
  'faq.roles.a':
    'El que mostra la plataforma depèn del vostre rol al centre: Administració, Coordinació, Passejador CMS, Voluntariat, Etologia o Veterinària / ATV. Per exemple, el maneig i la informació veterinària només els veuen els rols autoritzats. Si necessiteu un permís, demaneu-lo a la coordinació.',
  'faq.center.q': 'Com canvio de centre?',
  'faq.center.a':
    'Amb el selector de centre, a dalt a l’esquerra. Només hi apareixen els centres on teniu un rol. En canviar, totes les dades passen a ser les del centre triat.',
  'faq.prefs.q': 'Puc canviar l’idioma o el tema de colors?',
  'faq.prefs.a':
    'Sí, des del vostre avatar (a dalt a la dreta): «Canvia el tema» alterna entre clar i fosc, i a «Idioma» podeu triar castellà o català. La preferència es desa en aquest navegador.',
  'faq.live.q': 'Què vol dir «Reconnectant…» a sota del menú?',
  'faq.live.a':
    'Els canvis arriben en temps real. Si es perd la connexió amb el servidor, l’indicador passa a ambre i la plataforma es reconnecta sola; mentrestant, les dades poden no estar al dia. Si persisteix, recarregueu la pàgina.',
  'faq.startWalk.q': 'Com inicio un passeig?',
  'faq.startWalk.a':
    'A «Llista diària», premeu «Inicia» a la fila del gos. Per a una sortida amb diversos gossos, marqueu-ne les caselles (màxim 4) i premeu «Inicia la sortida». La plataforma comprova les autoritzacions i us indica si alguna cosa ho impedeix o requereix la vostra confirmació.',
  'faq.blocked.q': 'Per què no puc treure un gos?',
  'faq.blocked.a':
    'L’inici es bloqueja si el gos no està disponible, si és PPP i no teniu llicència PPP vigent i autorització individual, si només el pot treure una persona concreta, si requereix un rol que no teniu o si no pot sortir en grup. Els avisos (que no són bloquejos) us deixen continuar confirmant que el podeu treure; aquesta confirmació queda registrada a l’auditoria.',
  'faq.finishWalk.q': 'Com finalitzo un passeig?',
  'faq.finishWalk.a':
    'Des de «Passejos en directe» o des de la mateixa llista diària, premeu «Finalitza», indiqueu si cada gos ha fet les seves necessitats i afegiu-hi una observació si cal. Si la durada és molt curta o molt llarga veureu un avís, però podeu finalitzar igualment.',
  'faq.fixWalk.q': 'He oblidat finalitzar un passeig o l’hora és incorrecta',
  'faq.fixWalk.a':
    'La coordinació el pot corregir a «Passejos en directe» amb el botó «Corregeix»: hora d’inici i de fi, resultat (o cancel·lar-lo perquè no compti) i un motiu obligatori. Els valors originals es conserven a l’auditoria. A més, els passejos que continuen oberts massa temps generen una alerta.',
  'faq.priority.q': 'Què volen dir «AP» i els colors de dies sense sortir?',
  'faq.priority.a':
    '«AP» («aguanta el pipí») marca els gossos que han de sortir primer. El xip de color indica quants dies fa que cada gos no passeja; les franges i els seus colors les defineix cada centre a Configuració i sempre van acompanyades de text.',
  'faq.gps.q': 'L’escena 3D mostra on és cada gos?',
  'faq.gps.a':
    'No. El recinte 3D representa l’estat registrat (al box, de passeig, pendent de revisió…) i les rutes de passeig són il·lustratives: la plataforma no fa servir GPS.',
  'faq.findDog.q': 'Com trobo la fitxa d’un gos?',
  'faq.findDog.a':
    'A «Gossos», cerqueu per nom, codi o box, o premeu el gos a la llista diària o a l’escena. La fitxa té pestanyes de resum, maneig i autoritzacions, passejos, alimentació i historial.',
  'faq.addDog.q': 'Com dono d’alta o importo gossos?',
  'faq.addDog.a':
    'Amb permís d’edició, a «Gossos» premeu «Alta de gos» per crear una fitxa (la foto s’afegeix després de desar-la) o «Importa CSV/XLSX» per carregar un llistat. Reviseu les files amb errors abans de confirmar; els registres sense codi queden pendents de correcció.',
  'faq.authorize.q': 'Com autoritzo una persona a passejar un gos?',
  'faq.authorize.a':
    'A la fitxa del gos, pestanya «Maneig i autoritzacions», premeu «Concedeix» i trieu la persona (la caducitat és opcional). També es pot fer des de la fitxa de la persona amb «Afegeix gos». Per als gossos PPP, la persona necessita a més una llicència PPP verificada registrada a la seva fitxa.',
  'faq.moveDog.q': 'Com canvio un gos de box?',
  'faq.moveDog.a':
    'A la fitxa del gos, a «Ubicació al recinte», premeu «Mou» i trieu el box nou. El canvi queda a l’historial de moviments.',
  'faq.incident.q': 'Com registro una incidència?',
  'faq.incident.a':
    'Durant un passeig, amb el botó «Incidència»; a «Alertes i incidències», amb «+ Incidència»; o des de la tauleta, a la pestanya «Incidències», on a més podeu adjuntar fotos i vídeos. Descriviu els fets observats i trieu-ne la gravetat.',
  'faq.alertVsIncident.q': 'Quina diferència hi ha entre una alerta i una incidència?',
  'faq.alertVsIncident.a':
    'Les alertes les crea el sistema automàticament (gossos que superen els dies sense passeig, passejos sense tancar, menjars sense registrar…). Les incidències les registra una persona quan observa alguna cosa. Totes dues apareixen a «Alertes i incidències» ordenades per gravetat.',
  'faq.resolveAlert.q': 'Com assigno i resolc una alerta?',
  'faq.resolveAlert.a':
    'A cada alerta, feu servir «Assigna…» per triar-ne la persona responsable i «Alerta Resolta» per tancar-la amb una nota del que s’ha fet. Si requereix més temps, premeu «Fes seguiment» per passar-la al tauler de Seguiments. També en podeu marcar diverses i resoldre-les alhora.',
  'faq.tracking.q': 'Com funciona el tauler de Seguiments?',
  'faq.tracking.a':
    'És un tauler amb quatre columnes: Per fer, En curs, En espera i Resolta. Arrossegueu cada tasca a mesura que avança i afegiu-hi notes per a l’equip. En tancar el seguiment, l’alerta queda resolta i ja no es pot reobrir.',
  'faq.vetNotice.q': 'Com aviso la veterinària que un gos ha de passar per la consulta?',
  'faq.vetNotice.a':
    'A «Veterinària», premeu «Avís nou». Podeu indicar que hi passi «després del passeig»: qui el passegi veurà l’avís en finalitzar. Després, la veterinària registra l’atenció; tancar el passeig no completa la consulta.',
  'faq.meds.q': 'On es veu la medicació del dia?',
  'faq.meds.a':
    'A «Veterinària», pestanya «Medicació»: les preses pendents o endarrerides de cada pauta, que es marquen com a administrades o omeses. El detall clínic només el veu la veterinària.',
  'faq.meal.q': 'Com registro un àpat?',
  'faq.meal.a':
    'A «Menjador», trieu el torn i premeu «Registra el menjar» a cada gos, indicant quant n’ha menjat. Si una ració no es registra a temps, es crea una alerta (i, passat més temps, una incidència) segons l’horari configurat.',
  'faq.cleaning.q': 'Com registro una neteja?',
  'faq.cleaning.a':
    'A «Neteja», seleccioneu el box o la dependència i premeu «Netejat ara», o registreu-la amb data i nota. La plataforma calcula la propera neteja segons l’interval del centre i assenyala les vençudes.',
  'faq.tabletApp.q': 'Què és l’app de tauleta?',
  'faq.tabletApp.a':
    'És l’aplicació de camp per a qui passeja: llista del dia, els meus passejos, recinte, incidències i sincronització. Està pensada per a les tauletes compartides del centre i també funciona sense connexió.',
  'faq.tabletSetup.q': 'Com es prepara una tauleta nova?',
  'faq.tabletSetup.a':
    'La primera vegada, una persona de coordinació inicia la sessió a l’app de tauleta per registrar-la al centre. Després tanca la sessió i cada persona hi entra amb el seu propi usuari. Les tauletes registrades es poden revocar des de Configuració.',
  'faq.offline.q': 'Què passa si es perd la connexió a la tauleta?',
  'faq.offline.a':
    'La tauleta desa els passejos i les incidències i els envia en reconnectar-se. Els permisos descarregats són vàlids durant les hores que fixa el centre; passat aquest temps cal connectar-se per continuar. A la pestanya «Sincronització» podeu veure el que queda pendent i forçar-ne l’enviament.',
  'faq.audit.q': 'Queda registre del que faig?',
  'faq.audit.a':
    'Sí. Les accions sensibles (passejos, correccions, autoritzacions, canvis de rol, alertes…) es desen en un registre d’auditoria immutable, amb qui, quan i el motiu quan escau.',
  'faq.photos.q': 'Què passa amb les fotos que pujo?',
  'faq.photos.a':
    'Es desen en un emmagatzematge privat i se n’eliminen les metadades EXIF/GPS. No es pugen documents personals llevat que hi hagi aprovació legal.',
};
