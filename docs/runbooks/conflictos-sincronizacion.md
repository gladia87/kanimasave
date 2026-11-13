# Runbook · Conflictos de sincronización (supervisión)

Una operación offline queda en **CONFLICT** cuando, al llegar al servidor, el perro ya figuraba en otra salida activa (p. ej. dos tablets sin conexión), o cuando depende de una operación que no se aplicó. Nunca se sobrescribe nada.

1. En el panel: **Alertas e incidencias** → filtro _Críticas_ → alerta «Conflicto de sincronización · revisar paseo» (indica persona y operación).
2. Consultar **Auditoría** (entidad `WalkGroup`) y la ficha del perro (pestaña _Paseos_) para ver ambas acciones.
3. Si el paseo offline ocurrió realmente: registrar la salida con **Corregir** sobre el paseo existente (horas reales y motivo) o crear el registro manual acordado por coordinación.
4. Resolver la alerta.
5. En la tablet, pestaña **Sincronización**: «Descartar» la operación marcada «Requiere intervención» (ya consta en el servidor).

Operaciones **REJECTED** por permisos (`WALK_NOT_ALLOWED`) indican un paseo de perro GPP/restringido sin licencia o autorización vigente: tratar como incidencia de procedimiento.
