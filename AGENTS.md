# AGENTS.md — QC Track

## ⚠ Regla de trabajo: directo a producción, con verificación completa

**Los cambios van directo a producción** (`deploy.bat` → `ACTUALIZAR.bat`, `http://10.55.1.160:4005`). El ambiente de pruebas (`deploy-pruebas.bat`, puerto 4055) sigue existiendo, pero solo se usa si el usuario lo pide.
- Como no hay paso intermedio, **antes de entregar cualquier cambio siempre**: `node --check` de los archivos del backend tocados, `npm run build` del frontend, prueba local de punta a punta de lo nuevo (API y, si hay UI, en el navegador) y revisión de que no se rompa lo existente (imports, rutas, migraciones al arrancar, datos viejos).
- Revisar en especial las migraciones que corren al arrancar contra la base real (`ALTER`, reetiquetados): deben ser idempotentes y no perder datos.
- Las pruebas locales nunca escriben en la base real `qk-cc-muestras`: usar `qk-cc-muestras-pruebas` (`APP_ENV=pruebas`, `DB_NAME=qk-cc-muestras-pruebas`) y borrar los datos y scripts temporales al terminar.
- Al terminar, indicar al usuario: `deploy.bat` y luego `ACTUALIZAR.bat` en el servidor.

## ⚠ Prioridad de pantallas: PC y TV

El sistema se usa principalmente en **PC y TV**. Diseñar y verificar para escritorio y pantallas grandes; **no** priorizar ni probar la vista de celular (360 px) salvo que el usuario lo pida.

## Resumen del proyecto

**QC Track** es un sistema de control de calidad para planta industrial. Permite registrar y seguir muestras QC, gestionar fases de control, aprobaciones por jefe de turno, chat entre operadores/analistas, tablero de exhibición, analíticas, y gestión de tanques, materias primas y análisis varios.

## Stack

- **Frontend**: React 18 + Vite 5 + Tailwind CSS 3, con React Router, Axios, Lucide React, Recharts y Socket.IO Client
- **Backend**: Express + MySQL (mysql2) + Socket.IO, autenticación JWT
- **Tiempo real**: Socket.IO (chat por muestra, rooms) y SSE (eventos de nuevas muestras)

## Bases de datos

Servidor: `10.55.1.20` (MySQL)

### BD principal: `qk-cc-muestras`

Base de datos donde vive toda la lógica de QC Track.

Credenciales:
- DB_HOST: `10.55.1.20`
- DB_USER: `root`
- DB_PASSWORD: `123456`
- DB_NAME: `qk-cc-muestras`
- JWT_SECRET: `qc-secret-2026`
- PORT: `3100`

**Fechas en UTC:** todas las fechas se guardan en UTC (`nowUTC()` en el código). El servidor MySQL está en hora de México, por eso `db.js` fija `SET time_zone = '+00:00'` en cada conexión del pool; así `CURRENT_TIMESTAMP`, `NOW()` y el `ON UPDATE CURRENT_TIMESTAMP` de `muestras.actualizado_en` también quedan en UTC. Los `actualizado_en` escritos antes de este cambio quedaron en hora local (6 h atrás) hasta su siguiente modificación.

Tablas principales:
- `muestras` — muestras / órdenes de QC (id, codigo, nombre_producto, lote, descripcion, asignado_a, creado_por, creado_en, actualizado_en, intento, fase, **ticket**, aprobacion_pendiente, aprobacion_resultado, aprobado_por, aprobado_en, **confirmado_operador**, **confirmado_en**)
- `pasos_muestra` — pasos individuales de cada muestra (muestra_id, tipo_paso_id, estado, notas, completado_en, resultado_porcentaje)
- `tipos_paso` — tipos de pasos configurables para el flujo (id, nombre, orden, color, activo)
- `historial_muestras` — log de auditoría de cambios de estado (muestra_id, accion, estado_nuevo, realizado_por, realizado_en)
- `Registo_ccr` — registro CCR con datos de orden, turno, empleado, reactor, material (muestra_id, grupo_turno, codigo_orden, numero_empleado, nombre_empleado, apellido_empleado, planta, codigo_reactor, nombre_reactor, codigo_material, nombre_material, fases, comentarios, noti)
- `chat_messages` — mensajes del chat por muestra (muestra_id, sender_name, sender_role, body, leido, leido_operador, created_at). `sender_role` ENUM: `operator`, `analyst`, `jefe_turno` (solo mensajes viejos), `gerente` (se agrega al arrancar, también en `pt_chat_messages`)
- `tanques` — muestras de tanques (codigo, planta, tanque, codigo_material, numero_empleado, nombre_empleado, apellido_empleado, grupo_turno, estado)
- `materias_primas` — muestras de materias primas (codigo, tipo, lote, codigo_material, nombre_material, numero_empleado, nombre_empleado, apellido_empleado, grupo_turno, estado)
- `analisis_varios` — análisis varios (codigo, material, numero_empleado, nombre_empleado, apellido_empleado, grupo_turno, parametros, estado)
- `usuarios` — usuarios del sistema (`rol` ENUM: `admin`, `analista`, `jefe_turno`, `gerente`; `gerente` se agrega al arrancar). Lab (independiente del `grupo_turno` T1/T2/T3/Mixto de planta):
  - `grupo_analista` (`A`/`B`/`C`/`D`/`Mixto`): lo elige el analista en el login **antes del PIN** (`POST /auth/login` con `analyst_group`). Independiente del `grupo_turno` Mixto de planta.
  - `turno_analista` (`Matutino`/`Vespertino`/`Nocturno`): **automático** según la hora de México al entrar (7:00–14:30 / 14:30–22:00 / 22:00–7:00). Si el reloj cruza a otro turno, `AnalystShiftGuard` pide continuar (`PUT /auth/shift` con `accept_clock_shift`) o cerrar sesión.
  - Al trabajar un ticket se sellan `muestras.turno_analista` y `muestras.grupo_analista` para `GET /api/analytics/analyst-shift-performance`. API: `analyst_group` / `analyst_shift`.
- `ordenes_selladas` — órdenes cerradas por el operador al pulsar "Terminar" (codigo_orden, planta, reactor, sellada_en)
- `contador_tickets` — último ticket emitido (fila `global`, compartida por OP y Tanques; las filas viejas `op`/`pt` solo se leen para sembrar)

#### Campo `ticket` (importante)

`muestras.ticket` es el **número de ticket visible** al operador/analista. Se comparte entre todas las fases de la misma `codigo_orden`:

| Situación | Valor de `ticket` |
|---|---|
| Fase 1 (orden nueva) | siguiente consecutivo de `contador_tickets` |
| Fase 2+ (misma orden) | hereda el `ticket` de la primera fase |

**Numeración consecutiva:** `ticket` ya **no** equivale al `id` (las etapas consumen `id` pero no ticket, así que no hay huecos). La tabla `contador_tickets (categoria, ultimo)` se crea al arrancar. **Un solo consecutivo para OP y Tanques** (fila `global`): cada ticket nuevo es único en la planta, así que un número nunca se repite entre categorías (dentro de cada categoría la numeración salta, p. ej. OP #16, TQ #17, OP #18). `nextTicket()` en `backend/lib/tickets.js` siembra la fila `global` con el mayor de `MAX(ticket)` de `muestras` y `pt_muestras` y de los contadores viejos `op`/`pt` (para no reutilizar números de tickets borrados), la corrige si quedó atrás y la incrementa de forma atómica con `LAST_INSERT_ID(ultimo + 1)`. Los tickets emitidos antes del cambio conservan su número (los duplicados viejos entre categorías se quedan como están).

**Cómo se muestra en UI:** en todas las vistas `#{sample.ticket || sample.id}`.

**Búsquedas:** `GET {base}/samples/public/lookup` y los filtros del frontend (`TicketSearch`, `?focus=` de `PublicStatus`, buscador del Dashboard) comparan contra el ticket visible `COALESCE(NULLIF(ticket,0), id)`, nunca contra el `id` interno. El lookup ordena: ticket exacto, orden exacta, tickets que empiezan con lo escrito del menor al mayor (2, 20, 21…) y el resto por fecha. `TicketSearch` (inicio y selector de plantas) consulta OP y Tanques a la vez (con `PT_ENABLED`), junta ambos con ese mismo orden; cada resultado lleva su ícono (fábrica índigo = Orden de Producción, tanque violeta = Tanques). El lookup devuelve una fila por orden con su etapa más reciente y `historial: true` si está confirmada por el operador y cerrada (completada / rechazada / cancelada): el buscador muestra el chip ámbar "Historial" en lugar del chip de estado y al elegirla abre `{planta}/historial?focus=<ticket>`, donde `PublicHistory` centra y resalta la orden 3 s y luego quita `?focus=`. Si no, abre la vista de la planta con `?focus=`.

**Regla al crear (`POST /api/new-sample`):** el ticket se calcula **antes** del INSERT y se guarda en él. Solo hereda si `fase > 1`. Ya no existe la "reparación de tickets huérfanos" al arrancar (reescribía el ticket con el `id`).

### Tablas de consulta (solo lectura)

Estas tablas viven en **otras bases de datos** del mismo servidor MySQL (`10.55.1.20`). Se usan para consultas (lookup) pero NO se modifican desde QC Track.

| Tabla | Query | Para qué sirve |
|---|---|---|
| `mfg.materiales` | `SELECT * FROM mfg.materiales;` | Catálogo de materiales |
| `mfg.tanques` | `SELECT * FROM mfg.tanques;` | Catálogo de tanques |
| `mfg.plantas` | `SELECT * FROM mfg.plantas;` | Catálogo de plantas (la columna `PLANTA` en otras tablas referencia esta) |
| `descripciones_1.master` | `SELECT * FROM descripciones_1.master WHERE \`FECHA DE BAJA\` IS NULL;` | Empleados: número, nombre, apellido. **Filtrar `FECHA DE BAJA`**: si la columna tiene una fecha, el empleado está dado de baja y NO se debe mostrar. Solo incluir filas donde `FECHA DE BAJA` sea NULL. |

## Flujo de creación de nueva muestra (Orden de Producción)

### Frontend — `NewSampleModal` (`PublicStatus.jsx`)

El operador llena un formulario en 2 pasos (wizard):

**Paso 1 — Turno y Empleado:**
1. **Turno** (T1, T2, T3, Mixto) — obligatorio
2. **Código de Orden** — 8 dígitos, debe empezar con "3" (formato `3XXXXXXX`). Excepción: en **Envasados** (`PLANTAS_ORDEN_LIBRE` en `PublicStatus.jsx`, `EditTicketModal.jsx` y `backend/routes/ticket-edit.js`) el operador marca la casilla "La orden no empieza con 3" bajo el campo y acepta cualquier dígito inicial (siguen siendo 8; al desmarcarla se borra un código que no empiece con 3). La edición con PIN de un ticket de Envasados también acepta cualquier inicio. `POST /new-sample` no valida el primer dígito. El frontend revisa si ya existe una orden con ese código:
   - Si existe y está **completada** → se considera **nueva fase** (auto-rellena datos de la orden anterior, pide comentario obligatorio describiendo qué se revisa en esta fase)
   - Si existe y está **activa** (no completada) → **bloquea** el formulario (aviso rojo: "Pendiente de confirmación — Fase N")
 - **Una orden pertenece a la planta de su última etapa no cancelada** y no se puede registrar en otra (la lista local solo trae la planta actual, así que el formulario consulta `GET {base}/samples/public?orden=<codigo>`; no aplica al abrir desde Continuar). `OrdenOtraPlantaAviso` muestra planta, ticket, etapa, estado, reactor y material con botón "Ver →":
   - Última etapa no cancelada en otra planta → aviso **rojo que bloquea** ("Orden en curso en {planta}" si está activa, "Orden ya registrada en {planta}" si está cerrada). El backend lo refuerza: `POST /new-sample` responde **409** `{ otra_planta: true }`.
   - Allá solo hay etapas canceladas (p. ej. capturada por error en otra planta) → aviso **ámbar** que deja continuar: se registrará como Etapa N+1 con el mismo ticket, y desde entonces la orden pertenece a la planta nueva.
   - "Siguiente" espera a que termine la consulta.
3. **Número de Empleado** — hasta 4 dígitos, búsqueda contra `descripciones_1.master` (filtra `FECHA DE BAJA`), autocompleta nombre y apellido

**Paso 2 — Material:**
- Si es **nueva fase**: los datos (planta, reactor, material) se heredan de la orden anterior (solo lectura). Solo se llena un comentario obligatorio describiendo la fase a revisar.
- Si es **orden nueva**:
  1. **Planta** — dropdown desde `mfg.materiales` (columna `PLANTA`) + `Registo_ccr.planta` (unión DISTINCT)
  2. **Reactor** — dropdown filtrado por planta (`mfg.materiales`, columnas `CODIGO RECURSO` y `DESCRIPCION REACTOR`)
  3. **Código Material** — input numérico de 8 dígitos, autocompleta nombre desde `mfg.materiales` (columnas `CODIGO`, `DESCRIPCION`) filtrado por reactor
  4. **Comentarios** — opcional

**Al enviar (`POST /api/new-sample`)**: el frontend deriva `product_name` del `nombre_material` y `batch` del `codigo_material`.

### Backend — `POST /api/new-sample` (`server.js`)

1. **Valida** que `product_name` no esté vacío
2. **Bloque de orden duplicada** — si hay `codigo_orden`, revisa si ya existe una fase activa (no completada/cancelada/rechazada) para esa orden. Si la hay, devuelve HTTP 409 con error
3. **Calcula fase** — si hay `codigo_orden`, busca `MAX(fase)` de esa orden y le suma 1
4. **Calcula `ticket`** — fase 2+ → hereda el ticket de la primera fase de esa `codigo_orden`; fase 1 → `nextTicket(T)` (consecutivo)
5. **INSERT en `muestras`** — inserta con `codigo='OP-0'`, `nombre_producto`, `lote`, `descripcion`, `fase`, `ticket`. Luego actualiza `codigo` a `OP-{id}`
6. **Crea `pasos_muestra`** — obtiene todos los `tipos_paso` activos (`activo=1`, ordenados por `orden`) e inserta un paso por cada tipo
7. **Auto-aprueba "Ingreso"** — el paso llamado "Ingreso" se marca como `estado='aprobado'` automáticamente al crear la muestra
8. **INSERT en `historial_muestras`** — log: `accion='muestra_creada'`, `estado_nuevo='pendiente'`
9. **INSERT en `Registo_ccr`** (si hay `grupo_turno` y `numero_empleado`) — guarda datos de turno, empleado, planta, reactor, material, codigo_orden, fases, comentarios. `noti=1` (notificación al analista)
10. **Broadcast** — emite `new-sample` por SSE y Socket.IO
11. **Respuesta** — devuelve la muestra completa con todos sus pasos (incluye `ticket`)

### Vistas de planta (`backend/lib/plant-views.js`)

La vista pública `/ordenes/:planta` no siempre coincide con `mfg.materiales.PLANTA` (solo lectura). `plant-views.js` reagrupa:

| Vista | Reactores |
|---|---|
| `HIDROGENACION (H-1, H-2, H-3)` | resto de HIDROGENACION del catálogo |
| `HIDROGENACION (H-4, H-5, D-3)` | `C10204R1` (H-4), `C10205R1` (H-5), `C10402D1` (D-3, en el catálogo es DESTILACION) |
| `QUATERNARIOS` | además `C20403M1` (T413, en el catálogo es MEZCLADORES) |
| `ENVASADOS` | además `C20402M1` (V-270, **compartido**: sigue también en MEZCLADORES) |

- **Reactores compartidos** (`SHARED_REACTORS` en `plant-views.js`): aparecen en su vista y en las vistas adicionales indicadas. `/ccr/reactores?planta=` los agrega a la lista; cada ticket se queda en la vista donde se registró (`resolveView(planta, reactor, preferida)` respeta la vista elegida) y `migratePlantViews` no los reetiqueta. La edición con PIN manda `planta` cuando cambia (solo OP), así un ticket del V-270 puede pasar entre Mezcladores y Envasados sin que se mueva solo al cambiar el material.

- `Registo_ccr.planta` guarda la **vista**. `viewSql()` la calcula en `/ccr/plantas`, `/ccr/reactores?planta=` y `/ccr/materiales`; `resolveView()` la fija en `POST /new-sample` aunque llegue la PLANTA del catálogo.
- Al arrancar, `migratePlantViews` reetiqueta `Registo_ccr` / `pt_registro_ccr` y la `planta` de las órdenes selladas (idempotente).
- Para mover otro reactor: agregar su `CODIGO RECURSO` a `REACTOR_VIEWS` (o una planta completa a `PLANT_RENAMES`) y reiniciar. Frontend: orden en `PlantSelector` (`PRIORITY`) y lista/colores del tablero (`DisplayBoard`, `PLANTAS` / `PLANT_DOT`). `/ordenes/HIDROGENACION/*` redirige al selector.

### Cascada de lookups (endpoints en `ccr.js`)

| Endpoint | Query | Tabla |
|---|---|---|
| `GET /api/ccr/plantas` | `SELECT DISTINCT planta FROM Registo_ccr UNION SELECT DISTINCT PLANTA FROM mfg.materiales` | Unión de ambas |
| `GET /api/ccr/reactores?planta=X` | `SELECT DISTINCT CODIGO RECURSO, DESCRIPCION REACTOR FROM mfg.materiales WHERE PLANTA=X` | `mfg.materiales` |
| `GET /api/ccr/materiales?reactor=X` | `SELECT CODIGO, DESCRIPCION FROM mfg.materiales WHERE CODIGO RECURSO=X AND LENGTH(CODIGO)=8` | `mfg.materiales` |
| `GET /api/ccr/empleados?q=N` | `SELECT NUMERO DE EMPLEADO, NOMBRE, APELLIDO FROM descripciones_1.master WHERE FECHA DE BAJA IS NULL` | `descripciones_1.master` |

### Estados de muestra y pasos

Mapeo frontend ↔ BD:

| Frontend (EN) | BD (ES) |
|---|---|
| `pending` | `pendiente` |
| `in_progress` | `en_proceso` |
| `completed` | `completada` |
| `rejected` | `rechazada` |
| `cancelled` | `cancelada` |

Pasos: `pending`→`pendiente`, `in_progress`→`en_proceso`, `passed`→`aprobado`, `failed`→`fallido`, `skipped`→`omitido`

### Ciclo de vida de una muestra

1. **Creación** (operador, público) → estado `pendiente`, paso "Ingreso" auto-aprobado
2. **Análisis** (analista) → actualiza pasos uno por uno (`PUT /api/samples/:id/steps/:stepId`), el estado general se recalcula automáticamente
2a. **Resultado por parámetro** (paso Análisis) → el analista captura un dato por renglón (`PARÁMETRO=VALOR`) y marca los que no cumplen. Se guarda en `notas` como texto con marca: `✓ H2O=0.25` / `✗ ReAmV=2.04` (renglones sin "=" son comentarios), así historial, trazabilidad y registros viejos siguen legibles sin migración.
 - **Interruptor por ambiente (activo en pruebas y producción):** encendido por defecto; se apaga con `ANALYSIS_PARAMS_ENABLED=0` en el `.env` (y reiniciar el proceso). `GET /api/app-env` lo publica en `features.analysisParams`; el frontend lo carga antes de montar la app (`lib/app-config.js`) y todas las vistas preguntan con `usesParamResults(nombrePaso)`. Apagado, Análisis usa el flujo anterior (Aprobar / Marcar fallo con nota libre, `StepNotesModal` / `CorrectResultModal`) y las notas se muestran como texto. Incluye: captura por parámetro, sugerencias por material, modal en dos columnas y vista con Cumple / No cumple.
 - Vista: debajo del paso Análisis se ve la caja de notas con todos los datos tal cual (sin marcas, aprobado o fallido); la vista completa lista los datos con Cumple / No cumple, sin barra de conteo ni aviso de "sin marcar".
 - Los modales de los analistas (`SampleDetail`, `AnalysisResultModal`, `UnlockEditModal`, `ReassignModal`) no se cierran con clic afuera (solo con la X o Cancelar).
 - Veredicto derivado: un `✗` ⇒ Fallido; todos `✓` ⇒ Aprobado; sin parámetros el analista elige. El backend lo valida en `PUT …/steps/:stepId` y `…/correct` (`analysisVerdictError` en `backend/lib/analysis-results.js`).
 - Frontend: `lib/analysis-results.js` (parseo / serialización), `hooks/useAnalysisResult.js`, `AnalysisResultEditor` (captura + sugerencias), `AnalysisResultModal` (botón único "Registrar resultado" en `StepTracker`), `CorrectAnalysisModal` en `SampleDetail` y `AnalysisResultView` (vista completa con los que no cumplen primero, o compacta) en `StepTracker`, `PublicStatus`, `SampleRowModal`, `ChatPanel` y `OrderTrace`.
 - Sugerencias: `GET {base}/samples/result-params?material=<codigo>` → `{ material, others }`, leídos del historial del paso Análisis (no hay tabla aparte: cada resultado guardado alimenta la lista). `material` = parámetros de muestras con ese `lote`, en el orden del último análisis y luego por frecuencia; `others` = los más usados en otros materiales. El editor (dos columnas: "Datos del análisis" con renglones numerados y "Parámetros rápidos" a la izquierda; tarjeta "Validación de requisitos" con veredicto a la derecha) muestra como chips los del material y los demás detrás del botón "Agregar más".
 - Tarjeta de intentos (`AttemptsCard`, usada en el modal público `SampleRowModal` y en `SampleDetail` debajo de Control de Calidad (cerrada hasta que se le da clic), para la etapa seleccionada): en un Análisis fallido con marcas solo se listan los datos que no cumplieron (más comentarios), como texto normal.
 - Registros viejos sin marcas: aprobados ⇒ todos "Cumple"; fallidos ⇒ "Sin marcar" (no se sabe cuál falló).
 - Pendiente (fase 2): rangos mín/máx por material para el veredicto automático.
3. **Fallo** → si cualquier paso falla, la muestra pasa a `rechazada` inmediatamente (no requiere jefe de turno)
4. **Reintento** (analista) → `POST /api/samples/:id/retry`, incrementa `intento`, reinicia pasos a `pendiente` (excepto "Ingreso"), estado vuelve a `pendiente`. Como el reintento borra las notas de los pasos, el historial de intentos se reconstruye desde `historial_muestras` (`reintento_iniciado` separa intentos; el último `paso_actualizado` fallido de cada paso es el motivo) en `GET {base}/samples/public/:id/attempts`, que usa la tarjeta "Intentos de la Etapa N" del modal público (`SampleRowModal`). La misma reconstrucción (`buildAttempts` en `samples.js`) alimenta `GET {base}/samples/public/:id/trace`: trazabilidad de toda la `codigo_orden` (todas las etapas, cada intento con sus pasos y notas, eventos del historial, chat anónimo y fecha de sellado). La usa la página de trazabilidad (`OrderTrace`, ruta `/ordenes/:planta/historial/:id`, etapa elegida en `?etapa=<id>`) que abre el botón "Ver" del historial.
4-bis. **Etapas de una orden en varias plantas** → una misma `codigo_orden` puede tener etapas registradas en plantas distintas (p. ej. etapa 1 cancelada por "orden equivocada" en Destilación y etapa 2 en Mezcladores: el formulario solo revisa las muestras de la planta actual y el backend calcula `fase = MAX + 1` sobre toda la orden). Como la vista de planta solo pide `?planta=`, el modal público (`SampleRowModal`) pide además `GET {base}/samples/public?orden=<codigo>` y une las etapas que faltan (las locales tienen prioridad; las de otra planta no mueven la etapa seleccionada). En la línea de etapas, las de otra planta llevan el nombre de su planta debajo de la fecha. Una etapa `cancelada` se muestra como "Cancelada" (nodo gris, chip y franja gris), no como "Rechazada", aunque su Análisis haya fallado.
4a. **Asignación dinámica** → no hay modo de lectura: **cualquier analista** puede avanzar, corregir, reintentar, enviar resultado o cancelar cualquier ticket (`assertAnalystCanEdit` ya no responde 403; devuelve `unclaimed` / `takeover`). Al actualizar el paso Análisis o enviar resultado, `takeTicket` asigna el ticket a quien actúa; si era de otro analista registra `accion='reasignado'` y emite `sample-assigned`. `POST /samples/reassign` permite reasignar cualquier ticket activo (también a uno mismo) o **liberarlo al dashboard** (`unassign: true` / `to_analyst_id: null` → `asignado_a=NULL`, historial `accion='liberado'`) para que cualquier analista lo tome; omite los que ya están en el destino.
4b. **Corregir paso** (cualquier analista / admin, error de dedo) → `PUT {base}/samples/:id/steps/:stepId/correct` `{ status: "passed"|"failed", notes }`. Aplica a pasos **aprobados o fallidos** (todos menos Ingreso, que es automático; Entrega incluida). Puede cambiar el texto y/o **voltear Aprobado ↔ Fallido**:
   - Voltear solo se permite en el último paso decidido de la etapa vigente (pasos posteriores pendientes y sin etapa posterior de la orden). No incrementa `intento`.
   - Al voltear se recalcula `muestras.estado` (fallido → `rechazada`; aprobado → `en_proceso` o `completada` si era el último paso), se limpian `aprobacion_*` y se reinicia `confirmado_operador` (emite `sample-restored` si estaba confirmada) para que el operador vea el nuevo veredicto.
   - Rechaza si la muestra está cancelada o la orden ya fue terminada (`ordenes_selladas`; `GET /samples/:id` devuelve `orden_sellada`).
   - Registra `accion='resultado_corregido'` (`estado_anterior` solo si volteó). `buildAttempts` aplica la corrección al intento (texto, estado y fecha) y marca el paso con `corrected: true` (chip "Corregido" en `OrderTrace`; los eventos llevan `prev_status`).
   - UI: lápiz en `StepTracker` → `CorrectResultModal` (selector Aprobado/Fallido + texto) en `SampleDetail`.
5. **Completada** → cuando todos los pasos están aprobados/omitidos, estado pasa a `completada`
5a. **Bloqueo de tickets completados (candado)** → un ticket `completada` se puede consultar pero no editar. `PUT {base}/samples/:id/steps/:stepId` y `…/correct` responden **423** (`{ locked: true }`) salvo que lleguen con el header `X-Unlock-Token` válido.
   - Desbloqueo: `POST {base}/samples/:id/unlock` `{ pin }` (admin/analyst). Acepta el PIN de **cualquier** usuario activo con rol `analista` o `admin`; devuelve `{ token, expires_at, unlocked_by }`. El token es un JWT (`purpose: "unlock"`, categoría, `sampleId`) que dura 15 min y solo sirve para ese ticket.
   - Antiabuso: 5 PIN incorrectos bloquean 60 s al usuario de la sesión (429).
   - Auditoría: `accion='edicion_desbloqueada'` con `realizado_por` = dueño del PIN (sin notas, para no exponer nombres en la trazabilidad pública).
   - UI (`SampleDetail`): aviso "Ticket completado" con botón Desbloquear → `UnlockEditModal`; los lápices de `StepTracker` se vuelven candados (`editLocked`). Desbloqueado muestra quién y hasta qué hora, con botón Bloquear. El desbloqueo vive solo en memoria (recargar la página vuelve a bloquear).
5b. **Terminar / historial / Restaurar** → "Terminar" sella la orden (`POST {base}/ordenes/sellar`) y confirma la última etapa (`dismiss`). El historial público (`PublicHistory`) agrupa por `codigo_orden` y lista las etapas ya cerradas (completadas, o rechazadas/canceladas confirmadas). Si la orden tiene una etapa en curso, se muestra con la etiqueta "Etapa N en curso" (sigue también en la vista de la planta) y sin Restaurar. "Restaurar" (`POST {base}/samples/:id/restore`) quita la confirmación y, si es la última etapa de la orden, borra el sello (`ordenes_selladas`), así la orden vuelve a la planta con Confirmar (Continuar / Terminar).
6. **Cancelación** (analista/admin) → `POST /api/samples/:id/cancel`
7. **Corrección / eliminación por jefe de turno / gerente** (error de dedo del operador) → desde la pantalla pública: menú de tres puntos de la fila → "Editar ticket" (`EditTicketModal`) o "Eliminar ticket" (`DeleteTicketModal`), y botón "Editar" (ámbar) en cada orden y etapa del historial público (`PublicHistory`, recarga con `sample-edited`).
 - **Editar: cualquier etapa y cualquier estado** (también completados, rechazados, cancelados, confirmados y órdenes terminadas). Mismos campos de siempre. **Orden, planta, reactor y material son de la orden**: se cambian en todas sus etapas (`Registo_ccr` + `muestras.nombre_producto/lote`) y en `ordenes_selladas` (codigo_orden, planta, reactor) si estaba terminada. **Turno, empleado y comentarios** solo en la etapa editada. La orden nueva no puede pertenecer a otra orden ni estar sellada.
 - **Eliminar** sigue limitado: etapa 1, no cancelado/completado/rechazado, todos los pasos salvo Ingreso `pendiente` y orden sin terminar (`isTicketEditable` en `frontend/src/lib/ticket-edit.js`, `loadDeletable` en el backend). `POST {base}/samples/public/:id/delete` `{ pin }`; borra pasos, historial, chat, registro y la muestra; emite `sample-deleted`.
 - **Evidencia** (`components/TicketEditEvidence.jsx`): cada edición se guarda en el historial (`ticket_editado`, una línea `Campo: antes → ahora` por cambio; saltos de línea de comentarios como " / "; línea extra "Aplicado a las N etapas de la orden"). Se muestra como tarjeta con borde ámbar, ícono de lápiz, "Ticket editado por {nombre} · {rol}" y tabla Campo / Antes (tachado) / Ahora en: trazabilidad (`OrderTrace`, línea de tiempo + chip "Editado ×N" en el encabezado), modal público del ticket (`SampleRowModal`, `TicketEditsCard`), detalle del analista (`SampleDetail`), historial del panel (`SampleHistory`) y Auditoría (`AdminPanel`). La trazabilidad pública expone `by: { name, role }` solo en los eventos `ticket_editado` (`getHistoryRows` une `usuarios`).
 - `POST {base}/samples/public/:id/edit-auth` `{ pin }` (público) → PIN de un usuario activo con rol `jefe_turno` o `gerente`; devuelve `{ token, expires_at, editor }`. Token JWT `purpose: "edit-ticket"` (categoría + `sampleId`), 10 min. 5 PIN incorrectos bloquean 60 s por IP (429).
 - `PUT {base}/samples/public/:id/edit` (header `X-Edit-Token`) con los campos cambiados: `grupo_turno`, `numero_empleado`, `codigo_orden`, `codigo_reactor`, `codigo_material`, `comentarios`. Bloquea en transacción (`FOR UPDATE`) el ticket y las etapas de su orden; responde `{ changes, ids }` (ids = etapas tocadas). Nombres de empleado, reactor y material salen de los catálogos (solo lectura); la planta con `resolveView`. Cambiar material actualiza `muestras.nombre_producto` / `lote`.
 - `POST {base}/samples/public/:id/delete` `{ pin }` → misma validación de editabilidad y mismos roles; borra pasos, historial, chat, registro y la muestra. Emite `sample-deleted`. El número de ticket no se reutiliza.
 - Etapa 2+: se puede editar, no eliminar (409). La orden nueva debe ser `3XXXXXXX` (en Envasados, cualquier número de 8 dígitos), no usada por otra orden ni sellada; el ticket no cambia.
 - Historial `accion='ticket_editado'`, `realizado_por` = dueño del PIN, `notas` = lista de cambios (`Turno: T1 → T2`). Emite `sample-edited` y `display-changed`. Router: `backend/routes/ticket-edit.js`.
 - Los tokens con `purpose` (desbloqueo, edición, chat del gerente) no sirven como sesión en `authMiddleware`.
8. **Chat del gerente de producción** → el gerente escribe en el chat de cualquier ticket desde las pantallas de planta (no tiene login).
 - En `ChatPanel` con `senderRole="operator"` (`PublicStatus`, `SampleRowModal`) aparece "Escribir como gerente" → `GerenteChatPinModal` → `POST {base}/chat/gerente-auth` `{ pin }` (público; usuario activo con `rol='gerente'`) → `{ token, expires_at, name }`. Token JWT `purpose: "chat-gerente"` (categoría + `by`), 30 min, válido para cualquier ticket de esa categoría. 5 PIN incorrectos bloquean 60 s por IP (contador propio, `backend/lib/pin-guard.js`).
 - El permiso se guarda en `sessionStorage` (`frontend/src/lib/gerente-chat.js`); mientras dura, el pie del chat muestra el aviso ámbar "Escribiendo como Gerente · {nombre}" con la hora de vencimiento y botón Salir.
 - Socket `send-message` solo acepta `senderRole` `operator`, `analyst` o `gerente`. Con `gerente` exige `token` (`resolveGerenteSender` en `backend/lib/gerente-chat.js`: purpose, categoría y usuario activo); `sender_name` sale de `usuarios.nombre`. Si no es válido emite `chat-error` `{ code: "gerente-expired" }` solo a ese socket y no guarda.
 - Pantalla: el chat sigue anónimo salvo el gerente: burbuja ámbar con `ShieldCheck` + su nombre y etiqueta "Gerente de producción", en `ChatPanel` (operador y analista) y `OrderTrace` (la trazabilidad solo devuelve `sender_name` de los mensajes del gerente).
 - No leídos: los mensajes del gerente cuentan para ambos lados (`leido` del analista y `leido_operador` del operador) en `read`, `read-operator`, `unread/counts` y `unread-operator/counts`. La alarma del tablero de TV sigue siendo solo para mensajes del operador.
8a. **Aviso de pasos que cambiaron (vista de planta)** → en `PublicStatus`, cuando un paso pasa a En proceso / Aprobado / Fallido / Omitido, su círculo pulsa (halo del color del estado y etiqueta "Nuevo"; sin recuadro, para no cortar la línea) hasta que el operador toca ese paso o abre el ticket con "Ver" (con el ticket abierto se marca solo). Hook `hooks/useStepAlerts.js`: lo visto se guarda **por PC** en `localStorage` (`storageKey("qc_step_seen:{planta}")`); la primera vez que una PC ve un ticket toma su estado como visto (sin aviso), volver a Pendiente por reintento no avisa y se olvidan los tickets que ya no están en la lista. Estilos `.step-alert*` en `index.css` (respetan `prefers-reduced-motion`). Solo en la tabla (no en las tarjetas fijadas).
9. **Tablero `/display`** (`backend/routes/display.js`, `DisplayBoard`) → muestra tickets pendientes / en proceso y los completados durante 1 min. Un ticket completado o rechazado con mensajes del operador sin leer (`leido=0`) se queda en el tablero con la alerta naranja de Msg hasta que el analista abre el chat. **Los cancelados nunca salen**, aunque tengan mensajes sin leer: ni el ticket cancelado ni las etapas anteriores de una orden cuya etapa posterior se canceló (p. ej. etapa 4 completada con mensajes y etapa 5 cancelada).

## Categorías: Orden de Producción y Tanques de Producto

> **Estado actual: Tanques de Producto activo.** La categoría interna sigue llamándose `pt` (antes "Producto Terminado"; tablas `pt_*`, API `/api/pt`, eventos `pt:`), pero ahora es **Tanques de Producto**. Backend encendido por defecto (`PT_ENABLED=0` en el `.env` la apaga: `/api/pt/*` responde 503 y el chat se ignora); frontend `PT_ENABLED = true` en `frontend/src/config/featureFlags.js` (tarjeta de inicio, rutas y pestaña del Dashboard).

Tanques de Producto usa los mismos pasos (`tipos_paso` compartida), chat, edición con PIN, desbloqueo y corrección que OP, con estas diferencias (`kind: "tank"` en `backend/lib/categories.js`; `hasOrders: false`, `equipoLabel: "Tanque"` en `frontend/src/lib/categories.js`):
- **Sin código de orden ni etapas:** cada muestra es un ticket suelto (`codigo_orden = NULL`, `fase = 1`). El formulario pide turno + empleado y luego planta, tanque, material (8 dígitos) y "¿Qué se va a analizar?". Confirmar en la pantalla pública archiva el ticket directo (sin Continuar / Terminar ni sellado).
- **Catálogos (solo lectura, `backend/lib/tank-catalog.js`):** plantas de `mfg.plantas` (HS, QS, NS, MS); tanques de `mfg.tanques` (`PLANTA` = `idplantas`, `DESCRIPCION` "T-xxx"); material: cualquier `CODIGO` de 8 dígitos de `mfg.materiales`. `/ccr/reactores?planta=` devuelve los tanques y `/ccr/materiales` todo el catálogo. `POST /new-sample` y la edición validan tanque (en su planta) y material contra el catálogo (400 si no existen) y toman los nombres de ahí.
- **Dónde se guarda el tanque:** en `pt_registro_ccr.codigo_reactor` / `nombre_reactor` (sin cambio de esquema). La planta se guarda tal cual (sin `resolveView`). Las búsquedas (pública y del panel) también buscan por `codigo_reactor`.
- UI: columnas Orden y Etapa ocultas en el Dashboard; "Reactor" se muestra como "Tanque"; sin chip de etapa. La vista pública de tanques se identifica con borde violeta arriba de la barra, ícono de tanque y la miga "Tanques XX" (el historial dice "Historial · Tanques de Producto").
- **Barra de la vista de planta (`PublicStatus`, OP y tanques):** barra blanca pegada arriba (de borde a borde, con línea inferior y franja superior de 4 px: índigo en OP, violeta en tanques, como la ámbar del historial) con logo (→ `/inicio`), miga de pan `PlantBreadcrumb` (raíz "Plantas" → selector, o la planta de OP de origen si llegó con `backTo`; la planta actual abre un menú para cambiar de planta con sus muestras activas, de `/ccr/plantas?counts=1`), buscador, grupo de botones (actualizar · columnas · historial), grupo de zoom, interruptor `PlantTankSwitch` ("Multipropósitos | Tanques MS": planta de OP en azul índigo, tanques en violeta; aparece en ambas vistas) y "Nueva Muestra". Desde tanques, el lado de OP lleva a la vista de origen si llegó con `backTo`, si no a la vista por defecto (`opPlantFor` en `tank-plants.js`: HS → Hidrogenación H-1/H-2/H-3, QS → Quaternarios, NS → Nitrilos, MS → Multipropósitos). A menos de 1536 px se ocultan la palabra "Plantas" de la miga y "Muestra" del botón para que todo quepa en una fila. Nombres con acento y orden de plantas en `frontend/src/lib/plant-names.js` (`plantLabel`, `sortPlants`, también usado por `PlantSelector`). `PublicStatus` se remonta por planta (`key={planta}`) para que al cambiar de planta no se arrastre estado. Entrada de la vista: si la primera carga tarda más de 250 ms se muestra `TableSkeleton` (misma forma que la tabla, brillo `skeleton-shimmer`); al llegar los datos la tabla aparece con `enter-fade` y las filas con `row-enter` escalonadas (45 ms, solo durante 1.2 s tras abrir; las que llegan después entran sin retraso). Recargas por filtro conservan la tabla atenuada (`opacity-60`) en lugar de volver al esqueleto. Animaciones en `index.css` (respetan `prefers-reduced-motion`). `PublicHistory` conserva su barra anterior.
- **Lado "Tanques XX" del interruptor en las vistas de planta de OP** (`PublicStatus`, junto a "Nueva Muestra"): lleva a `/tanques-producto/XX`. Relación en `frontend/src/lib/tank-plants.js` (`tankPlantFor`): Hidrogenación (ambas vistas) → HS, Quaternarios → QS, Nitrilos → NS, Multipropósitos → MS; Destilación, Envasados y Mezcladores no muestran botón. El botón pasa la vista de origen en `location.state.backTo` (`backPathFrom` en `tank-plants.js`), así la miga raíz de la vista de tanques (y "Regresar" en su historial, que reenvía el dato) vuelve a esa planta de OP; si se entra directo, va a `/tanques-producto`.
- Sección "Tanques de Producto" debajo del selector de plantas de OP (`/ordenes`): tarjetas de HS, QS, NS y MS con sus muestras activas, que llevan a `/tanques-producto/XX` (con `backTo` = `/ordenes`, así Regresar vuelve al selector). Se apaga con `SHOW_TANKS_IN_PLANT_SELECTOR = false` en `featureFlags.js`.

### Microbiología (`micro`)

Tercera categoría: solicitudes de análisis microbiológico. **Solo el jefe de turno (o gerente) entra, con su PIN**, y es quien las sube. No es planta ni tanque: una sola vista pública `/microbiologia` (sin plantas). Backend encendido por defecto (`MICRO_ENABLED=0` en el `.env` la apaga: `/api/micro/*` responde 503); frontend `MICRO_ENABLED` en `featureFlags.js`. `kind: "micro"`, `fixedPlant: "MICROBIOLOGIA"`, prefijo `MB-`, eventos y salas `micro:`, API `/api/micro`.
- **Sin orden ni etapas:** una sola etapa (`codigo_orden = NULL`, `fase = 1`); mismos pasos que OP (Ingreso, Entrega, Análisis, Resultado), reintentos (`intento`), chat, desbloqueo y corrección iguales. Confirmar archiva directo, como Tanques.
- **Acceso restringido con PIN:** las rutas públicas `/microbiologia`, `/microbiologia/historial` y `/microbiologia/historial/:id` se envuelven en `MicroAccessGate` (`App.jsx`), que muestra la pantalla "Área restringida" hasta recibir el PIN → `POST /api/micro/new-sample/auth` `{ pin }` (público, solo micro; 404 en otras categorías; roles `jefe_turno` / `gerente`) → `{ token, expires_at, editor }`. Token JWT `purpose: "sample-request"` (`cat`, `by`), **2 h**; 5 PIN incorrectos bloquean 60 s por IP. El acceso vive en `sessionStorage` (`lib/micro-access.js`, hook `useMicroAccess`): se pierde al cerrar la pestaña, se cierra solo al vencer y con el botón "Bloquear" de la barra (su `title` dice quién entró y hasta qué hora). Las tarjetas de Inicio y del selector de plantas llevan candado ("Solo jefe de turno · con PIN" / "Entrar con PIN"). Los endpoints de lectura (`/api/micro/samples/public…`) siguen públicos; la restricción del servidor está en la creación.
- **Analistas en solo vista:** el mismo `POST /api/micro/new-sample/auth` acepta el PIN de un `analista` (si un PIN se repite, gana el jefe de turno / gerente). Responde `read_only: true` y el token lleva `view: true`; `POST /api/micro/new-sample` lo rechaza con **403** `{ read_only: true }`. En el frontend (`microAccess.read_only`) la barra muestra el chip "Solo vista" y se ocultan "Nueva solicitud", Confirmar / Archivar, Editar / Eliminar ticket y Restaurar del historial; el chat (`ChatPanel readOnly`) solo se lee y no marca mensajes como leídos.
- **Solicitud:** "Nueva solicitud" (`MicroRequestModal`) ya no pide PIN: usa el token del acceso. `POST /api/micro/new-sample` exige el header `X-Request-Token` (401 `{ pin_required: true }` si falta o venció; el frontend cierra el acceso y vuelve a la pantalla de PIN). El historial `muestra_creada` guarda `realizado_por` = dueño del PIN.
- **Formulario:** turno, número de empleado (autocompleta de `descripciones_1.master`), material (código de 8 dígitos de `mfg.materiales`, autocompleta el nombre), **lote** `3XXXXXXX` y comentarios opcionales. El backend valida todo (400) y toma los nombres de los catálogos.
- **Dónde se guarda:** el lote en `micro_registro_ccr.codigo_reactor` / `nombre_reactor` (sin cambio de esquema, como el tanque en PT); `planta = 'MICROBIOLOGIA'`; `muestras.lote` = código de material. `/ccr/plantas` devuelve solo `MICROBIOLOGIA`, `/ccr/reactores` lista vacía, `/ccr/materiales` todo el catálogo. El lookup público también busca por lote.
- **Edición con PIN** (`EditTicketModal`): turno, empleado, material, lote (`3XXXXXXX`) y comentarios; sin código de orden ni planta (cambio `Lote: a → b`).
- **UI:** acento verde azulado (`#14b8a6`) e ícono `Microscope`. Entradas: tarjeta en `/inicio` (después de OP), sección "Microbiología" al final del selector de plantas (`/ordenes`, con `backTo`), pestaña del Dashboard (`/dashboard?cat=micro`, la columna de equipo se llama "Lote") y resultados del buscador global (`TicketSearch`, "Microbiología · Lote X"). La miga de pan (`PlantBreadcrumb` → `FixedCrumb`) es "Inicio / Microbiología" (sin menú de plantas) y no hay interruptor de tanques. Las filas, el modal del ticket, el historial (`/microbiologia/historial`) y la trazabilidad (`/microbiologia/historial/:id`, "Área: Microbiología") muestran "Lote X". Panel: `/micro/samples/:id`.

### Tablas por categoría

| Concepto | OP (`qk-cc-muestras`) | PT (`qk-cc-muestras`) | Microbiología (`qk-cc-muestras`) |
|---|---|---|---|
| Muestras | `muestras` | `pt_muestras` | `micro_muestras` |
| Pasos | `pasos_muestra` | `pt_pasos_muestra` | `micro_pasos_muestra` |
| Historial | `historial_muestras` | `pt_historial_muestras` | `micro_historial_muestras` |
| Registro CCR | `Registo_ccr` | `pt_registro_ccr` | `micro_registro_ccr` |
| Chat | `chat_messages` | `pt_chat_messages` | `micro_chat_messages` |
| Órdenes selladas | `ordenes_selladas` | `pt_ordenes_selladas` | `micro_ordenes_selladas` |

- Las tablas `pt_*` y `micro_*` se crean solas al arrancar (`CREATE TABLE IF NOT EXISTS x LIKE y` + columnas idempotentes con `addColumnIfMissing`) en `ensureCategoryTables` de `server.js`. Las peticiones a `/api/pt` y `/api/micro` esperan a que termine esa migración (`categoryTablesReady`).
- Los **IDs internos se repiten** entre categorías (cada tabla tiene su autoincremento); los tickets nuevos ya no (contador `global`, que recorre todas las categorías), pero los viejos sí pueden repetirse. Por eso todo lo que identifica una muestra debe llevar la categoría: eventos, salas de chat, claves de `localStorage` y rutas.
- Código visible: `OP-{id}` en OP, `TQ-{id}` en tanques, `MB-{id}` en Microbiología.
- Se comparten: `tipos_paso`, `usuarios`, `mfg.*`, `descripciones_1.master`. `users /analysts` suma los tickets activos de todas las categorías.
- La tabla vieja `analisis_varios` no se toca; las rutas públicas `/analisis-varios` y `/producto-terminado/*` redirigen a `/tanques-producto`.

### Backend (fábricas)

`backend/lib/categories.js` define los mapas `op`, `pt` y `micro` (nombres de tabla, `kind`, `codePrefix`, `eventPrefix`, `roomPrefix`). Los routers `lifecycle`, `ticket-edit`, `samples`, `ccr`, `chat` y `ordenes` son fábricas `create…Router(T)` montadas una vez por categoría (`CATEGORY_MOUNTS` en `server.js`):

| Categoría | Base de API | Ejemplos |
|---|---|---|
| OP | `/api` | `POST /api/new-sample`, `GET /api/samples/public`, `GET /api/ccr/plantas` |
| PT | `/api/pt` | `POST /api/pt/new-sample`, `GET /api/pt/samples/public`, `GET /api/pt/ccr/plantas` |
| Microbiología | `/api/micro` | `POST /api/micro/new-sample/auth`, `POST /api/micro/new-sample`, `GET /api/micro/samples/public` |

- `GET {base}/samples/active-count` — `{ count, pending, in_progress, unassigned, unassigned_open }` de los tickets activos (pendiente / en proceso), para las tarjetas de categoría del Dashboard.
- Los nombres de tabla solo salen de esa lista fija; nunca de datos del usuario.
- Fuera de alcance por ahora (solo OP): `DisplayBoard`, Analíticas, Auditoría, contadores del menú lateral y `ConfirmacionesJT`.

### Tiempo real

- Eventos de PT con prefijo `pt:` (`pt:new-sample`, `pt:sample-status-changed`, `pt:sample-dismissed`, `pt:display-changed`, …) y de Microbiología con `micro:`. OP sin prefijo.
- Salas de chat: OP `muestra-{id}`, PT `pt:muestra-{id}`, Microbiología `micro:muestra-{id}`. `join-room` / `leave-room` aceptan `sampleId` o `{ sampleId, category }`; `send-message` acepta `category`.

### Frontend

- `frontend/src/lib/categories.js` + `context/CategoryContext.jsx` → `useCategory()` devuelve `api(path)`, `evt(name)`, `storageKey(key)`, `samplePath(id, suffix)`, `plantPath(planta, suffix)`, `basePath`, `dashboardPath`.
- Rutas de tanques: `/tanques-producto`, `/tanques-producto/:planta`, `/tanques-producto/:planta/historial`, `/pt/samples/:id`, `/pt/samples/:id/history`. Cada ruta se envuelve en `CategoryProvider` con `key` para que al cambiar de categoría se remonte y no se mezcle estado.
- Rutas de Microbiología: `/microbiologia`, `/microbiologia/historial`, `/microbiologia/historial/:id`, `/micro/samples/:id`, `/micro/samples/:id/history` (`plantPath` ignora la planta cuando la categoría tiene `fixedPlant`).
- Dashboard de analistas: pestañas "Orden de Producción | Tanques de Producto | Microbiología" con contador (`DASHBOARD_CATEGORY_IDS`); la categoría activa vive en la URL (`/dashboard?cat=pt`, `?cat=micro`).
- Para añadir otra categoría: agregarla en ambos `categories.js`, montar sus routers en `server.js` y sus rutas en `App.jsx`.

## Roles

- `admin` — acceso total (dashboard, admin, analytics, samples, history). En Analíticas: “Rendimiento por analista”, “Muestras por turno” (planta) y “Rendimiento por analista × grupo × turno” (lab).
- `analyst` — dashboard, detalle de muestras; puede trabajar y tomar tickets de cualquier analista. Al entrar elige **Grupo A/B/C/D/Mixto**; el turno Matutino/Vespertino/Nocturno se asigna solo por horario. La barra muestra grupo y turno.
- `operator` — creación de muestras, chat
- `jefe_turno` y `gerente` (gerente de producción) — **solo** corrigen datos de tickets con su PIN desde la pantalla pública (ver ciclo de vida, punto 7) y entran con su PIN a Microbiología (área restringida) para subir solicitudes. El `gerente` además puede escribir con su PIN en el chat de cualquier ticket (punto 8). No entran al panel: `POST /auth/login` les responde 403. Se dan de alta en el panel de administración. Las aprobaciones antiguas del jefe de turno (`pending-approval`, `confirmar-resultado-turno`, `approve`, `reject`) se eliminaron; las columnas `aprobacion_*` y los mensajes de chat viejos con `sender_role='jefe_turno'` solo se muestran.

## Cómo levantar el proyecto

### Backend
```bash
cd backend
npm install
npm run dev   # nodemon server.js, puerto 3100
```

### Frontend
```bash
cd frontend
npm install
npm run dev   # vite dev server
```

### Pruebas automatizadas (TDD)
Los cambios nuevos se hacen con TDD: primero la prueba que falla, luego el código. Runner nativo de Node (`node:test`), **sin dependencias nuevas**:
```bash
cd backend && npm test    # test/*.test.js (gzip, vista de planta)
cd frontend && npm test   # test/*.test.js (lógica pura de src/lib)
cd backend && npm run test:db   # test/db/*.test.js: endpoints e índices contra la base de PRUEBAS
```
`test:db` fija `APP_ENV=pruebas` y `DB_NAME=qk-cc-muestras-pruebas` antes de cargar `db.js` (cuyo candado impide la base real), crea sus propios datos (`codigo_orden` 3999xxxx) y los borra al terminar.
Conviene poner la lógica en funciones puras (`backend/lib`, `frontend/src/lib`) para poder probarla sin base de datos. Las carpetas `test/` no se despliegan.

**Ojo con dependencias del backend:** `ACTUALIZAR.bat` **no corre `npm install`** en el servidor. Un `require` de un paquete nuevo tumba producción al reiniciar; usar módulos de Node o instalarlo a mano en el servidor antes de desplegar.

### Scripts de inicio rápido (Windows)
- `install.bat` — instala dependencias
- `start.bat` — levanta backend y frontend

## Estructura de carpetas

```
QK-1-master/
├── AGENTS.md
├── QCTrack-Resumen.html      # Resumen visual del sistema
├── install.bat
├── start.bat
├── deploy.bat               # Deploy a producción (deploy.bat pruebas → ambiente de pruebas)
├── deploy-pruebas.bat       # Deploy al ambiente de pruebas (usar primero)
├── INICIAR-PRUEBAS.bat      # En el servidor: arranca qk-track-pruebas
├── backend/
│   ├── .env
│   ├── db.js                 # Pool de conexiones MySQL
│   ├── server.js             # Servidor Express + Socket.IO
│   ├── ecosystem.pruebas.config.js # PM2 qk-track-pruebas (puerto 4055)
│   ├── scripts/
│   │   └── crear-bd-pruebas.js # Crea / sincroniza la base de pruebas
│   ├── lib/
│   │   ├── categories.js     # Mapas de tablas por categoría (op / pt)
│   │   ├── gerente-chat.js   # Token del gerente para escribir en chats
│   │   ├── pin-guard.js      # Bloqueo por IP de PINs públicos
│   │   ├── tank-catalog.js   # Plantas, tanques y materiales de Tanques de Producto (mfg.*)
│   │   └── tickets.js        # nextTicket(): ticket consecutivo por categoría
│   └── routes/
│       ├── auth.js
│       ├── lifecycle.js      # new-sample, dismiss, restore, dismissed (fábrica por categoría)
│       ├── samples.js
│       ├── users.js
│       ├── steps.js
│       ├── ccr.js
│       ├── chat.js
│       ├── analytics.js
│       ├── audit.js
│       ├── display.js
│       ├── presence.js
│       ├── ordenes.js        # sellar / reabrir / verificar órdenes (fábrica por categoría)
│       ├── ticket-edit.js    # corrección de ticket con PIN de jefe de turno / gerente (fábrica por categoría)
│       ├── tanques.js
│       ├── materias-primas.js
│       ├── analisis-varios.js
│       └── lookup.js
├── frontend/
│   ├── index.html
│   ├── package.json
│   └── src/
│       ├── main.jsx
│       ├── App.jsx           # Rutas (públicas y privadas)
│       ├── components/       # Layout, ChatPanel, SearchBar, SampleGridCard, etc.
│       ├── context/         # AuthContext, ThemeContext, NavActionsContext, CategoryContext
│       ├── hooks/           # useApi.js
│       ├── lib/             # socket.js, categories.js
│       ├── config/          # featureFlags.js
│       ├── utils/           # date.js
│       └── pages/           # CategoryHome, Dashboard, Login, AdminPanel, etc.
└── ui-screenshots/
```

## Producción

### Deploy
El usuario despliega **solo con los `.bat`** de la raíz del repo; no listar archivos sueltos para copiar a mano. Ninguno reinicia PM2.

| Script | Destino | Después, en el servidor |
|---|---|---|
| `deploy-pruebas.bat` (= `deploy.bat pruebas`) | `C:\apps\QK-MUESTRAS-CC-PRUEBAS` (puerto 4055) | `INICIAR-PRUEBAS.bat` de esa carpeta |
| `deploy.bat` | `C:\apps\QK-MUESTRAS-CC` (puerto 4005, producción) | `ACTUALIZAR.bat` (reinicia `qk-track`) |

Ambos compilan el frontend y copian `frontend\dist`, `backend\routes`, `backend\middleware`, `backend\lib`, `server.js`, `db.js` y `package*.json` (no tocan el `.env`). El de pruebas copia además `backend\scripts`, `ecosystem.pruebas.config.js` e `INICIAR-PRUEBAS.bat`, y la primera vez copia el `.env` de producción (mismas credenciales de MySQL). Cada ambiente tiene su carpeta: desplegar a pruebas no cambia nada de producción (ni el frontend que sirve).

### Ambiente de pruebas (puerto 4055)
Para hacer tickets de prueba sin tocar la numeración, estadísticas ni auditoría reales.
- **Base propia**: `qk-cc-muestras-pruebas` (mismo servidor MySQL). La crea / sincroniza `backend/scripts/crear-bd-pruebas.js`: copia la estructura de todas las tablas de `qk-cc-muestras` (`CREATE TABLE … LIKE`, sin datos) y los datos de `usuarios` y `tipos_paso` (`REPLACE`, se puede volver a correr para traer usuarios nuevos). En la base real solo lee.
- **Proceso PM2**: `qk-track-pruebas`, corre desde su propia carpeta `C:\apps\QK-MUESTRAS-CC-PRUEBAS`. Variables en `backend/ecosystem.pruebas.config.js` (`APP_ENV=pruebas`, `PORT=4055`, `DB_NAME=qk-cc-muestras-pruebas`); tienen prioridad sobre el `.env` (dotenv no pisa variables ya definidas).
- **Arranque**: `INICIAR-PRUEBAS.bat` en esa carpeta (se niega a correr desde otra; instala dependencias si faltan, sincroniza la base y hace `pm2 delete` + `pm2 start` para que el proceso apunte a esa carpeta). URL: `http://10.55.1.160:4055`.
- **Candado**: `db.js` lanza error si `APP_ENV=pruebas` y `DB_NAME` no contiene "prueba".
- **Aviso visual**: `GET /api/app-env` → `{ env: "pruebas" | "produccion", features: { analysisParams } }` (lo carga `lib/app-config.js` al arrancar); `TestEnvBanner` dibuja un marco ámbar y la etiqueta "Ambiente de pruebas".
- Los catálogos (`mfg.*`, `descripciones_1.master`) se leen con nombre de base completo, así que son los mismos en ambos ambientes. El `localStorage` no se mezcla (otro puerto = otro origen).
- Firewall: `netsh advfirewall firewall add rule name="QC Track Pruebas 4055" dir=in action=allow protocol=TCP localport=4055`

### Servidor de producción
- **IP**: `10.55.1.160` (destino actual de `deploy.bat`; antes `10.55.1.3`)
- **Ruta del proyecto**: `C:\apps\QK-MUESTRAS-CC\` (antes `C:\apps\QK-MUESTRAS\`)
- **Puerto**: `4005`
- **URL pública**: `http://10.55.1.160:4005`
- **Gestor de procesos**: PM2 (nombre del proceso: `qk-track`)
- **Usuario servidor (admin Windows)**: `aemea_opsd280` (antes `aplicativos`; los `.bat` detectan cuál tiene `pm2.cmd`)
- **PM2_HOME / pm2.cmd**: `C:\Users\<ese-usuario>\.pm2` y `...\AppData\Roaming\npm\pm2.cmd`

### Comandos útiles en producción (CMD como Administrador)

Preferir `ACTUALIZAR.bat` / `INICIAR-SERVIDOR.bat` / `DETENER-SERVIDOR.bat` en `C:\apps\QK-MUESTRAS-CC\`.

```bat
REM Si hace falta a mano (ajusta el usuario si PM2 vive en otro perfil):
set PM2_HOME=C:\Users\aemea_opsd280\.pm2
C:\Users\aemea_opsd280\AppData\Roaming\npm\pm2.cmd list
C:\Users\aemea_opsd280\AppData\Roaming\npm\pm2.cmd restart qk-track
C:\Users\aemea_opsd280\AppData\Roaming\npm\pm2.cmd logs qk-track --lines 30
```

### .env de producción (`C:\apps\QK-MUESTRAS\backend\.env`)
```
DB_HOST=10.55.1.20
DB_USER=root
DB_PASSWORD=123456
DB_NAME=qk-cc-muestras
PORT=4005
JWT_SECRET=qc-track-secret-key-cambiar-en-produccion
NODE_ENV=production
```

### Rendimiento: compresión y vista de planta
- **Gzip sin dependencias** (`backend/lib/gzip.js`, solo `zlib`): `gzipJson()` comprime toda respuesta `res.json` de más de 1 KB si el navegador acepta gzip (JSON ~10× más chico); `gzipAssets(distPath)` sirve JS/CSS/SVG de `/assets` comprimidos una vez y en memoria (el bundle baja de 1.26 MB a ~340 KB), con caché `immutable`. `index.html` y `version.json` siguen sin comprimir y con `no-store`.
- **Vista de planta solo con lo visible:** `PublicStatus` pide `GET {base}/samples/public?planta=X&vista=activas[&focus=<ticket>]`. Con `vista=activas` el servidor aplica `selectPlantView` (`backend/lib/plant-view.js`), la misma regla del navegador: agrupa por `codigo_orden || code || id`, toma la etapa más reciente (etapa → intento → actividad → id) y devuelve **todas las etapas** de los grupos cuya etapa más reciente no está confirmada, más el grupo de `?focus=`; los pasos solo se consultan para esas muestras. Antes cada pantalla bajaba todo el historial de su planta (hasta 2.5 MB cada 20 s y con cada evento). Sin `vista` el endpoint responde igual que antes (historial, `?orden=`, Dashboard).
- **Historial público por planta y sin pasos:** `PublicHistory` pide `GET {base}/samples/public?vista=historial&planta=X`. Antes bajaba todas las plantas (~9 MB) y descartaba las demás en el navegador; ahora el servidor filtra la planta y con `vista=historial` no consulta ni manda los pasos (el historial no los usa; la trazabilidad trae los suyos). Multipropósitos: de ~9 MB a 954 KB (57 KB con gzip). La búsqueda del historial sigue siendo local sobre toda la planta (sin paginar).
- **Índices de búsqueda:** al arrancar se crean, si faltan, `idx_codigo_orden` e `idx_planta` en `Registo_ccr`, `pt_registro_ccr` y `micro_registro_ccr` (`ensureIndex` en `backend/lib/db-indexes.js`, idempotente; compara el nombre de tabla sin mayúsculas porque MySQL en Windows lo guarda en minúsculas). La consulta de la vista de planta usa `UPPER(TRIM(rc.planta))`, que no aprovecha el índice de planta; el de orden sí se usa (búsquedas por orden, etapas, duplicados).
- Por eso `NewSampleModal` ya no depende solo de la lista local para detectar "nueva etapa": junta las etapas locales con la consulta `?orden=` filtrada a esta planta (`orderStagesInPlant` en `frontend/src/lib/order-stages.js`); con Continuar también la hace (sin aviso de otra planta ni espera).

### Tiempo real sin polling (vista de planta y Dashboard)
- **Regla:** lo rápido es el socket; el polling es solo respaldo. No agregar `setInterval` con peticiones: usar `createLiveSync` (`frontend/src/lib/live-sync.js`), que vuelve a pedir los datos al (re)conectar el socket, al volver a la pestaña, cada 20 s si el socket está caído (o si falló la última consulta, `retrySoon()`) y cada 5 min con el socket conectado.
- `PublicStatus` lo usa para lista, confirmados y mensajes sin leer (antes 10–20 s cada uno: de 16 a 3 peticiones por minuto por pantalla); `useDataEpochSync` también. `createLatest()` descarta respuestas viejas que llegan tarde.
- Como ya no hay polling que lo tape, **toda ruta que cambie algo visible en planta debe emitir su evento**. Se agregaron `chat-read-operator` `{ sampleId }` (el operador leyó el chat; no usa `display-changed / chat-read` porque ese apaga la alarma del tablero, que es del analista) y `sample-deleted` + `display-changed` al eliminar un ticket desde el panel de admin.
- `display-changed` de tipo `chat` / `chat-read` solo actualiza los contadores de sin leer, no recarga la lista.
- `ChatPanel` vuelve a entrar a su sala y pide los mensajes perdidos al reconectar.
- **Dashboard** (lista, campana, sin leer y contadores de las pestañas; antes 26 peticiones por minuto, ahora 1): usa `createLiveSync` con `focusEveryMs: 60_000`, para no recargar en cada cambio de ventana (con "Completadas" abierta la lista es pesada). `shouldRetry` evita reintentar cada 20 s con la sesión vencida (401).
- **Campana:** se recarga con `new-sample`, `sample-edited`, `sample-deleted` y `notifications-read` `{ ids }` (evento nuevo de `PUT /ccr/notificaciones/leer`, para que se quite en todas las PCs). `createNotificationTracker` (`frontend/src/lib/notifications.js`) garantiza un solo aviso por muestra: el socket avisa al instante y la recarga solo avisa de las que llegaron durante un corte.
- **Pendiente:** historial público, tablero `/display` (y su SSE), presencia (30 s) y `app-version` (60 s) siguen con polling.

### Dashboard: activas aparte de completadas
Antes el menú y la tabla bajaban cada uno todas las muestras (9.1 MB) con cada evento; casi todas son completadas.
- `GET {base}/samples?vista=activas` → `{ samples, completed: { total, mine } }`: todo menos completadas, más cuántas completadas hay con los mismos filtros (`mine` = del usuario de la sesión, para la pestaña "Completadas" del analista). 64 KB en producción.
- `GET {base}/samples?vista=completadas` → arreglo. El Dashboard la pide solo con esa pestaña abierta. Sin `vista` responde la lista completa, como antes.
- `parseActiveList` (`frontend/src/lib/dashboard-list.js`) acepta también el arreglo completo: entre `deploy.bat` y `ACTUALIZAR.bat` el frontend nuevo habla con el servidor viejo.
- Menú (`Layout`): "tickets sin tomar" sale de `unassigned_open` en `GET /samples/active-count` (abiertos sin analista, con rechazados); los conteos por analista, de `/users/analysts`.

### Logs de peticiones (PM2)
`backend/lib/request-log.js` registra solo cambios (POST / PUT / DELETE, sin la presencia), errores (400 o más) y peticiones de más de 1 s, con estado y duración: `POST /api/new-sample 201 151 ms`. Tokens y `sid` salen como `***`. Para ver todas las peticiones: `LOG_REQUESTS=all` en el `.env` y reiniciar.

### Auto-refresh tras deploy (versión por build)
- Cada `npm run build` genera una versión nueva (`__APP_VERSION__` en el bundle + `frontend/dist/version.json`, ver `frontend/vite.config.js`).
- Tras copiar `dist` y reiniciar PM2, todas las PCs se actualizan solas: el servidor emite `app-version` por Socket.IO al conectar y expone `GET /api/app-version` (el cliente consulta cada 60 s y al volver a la pestaña).
- `UpdateBanner` muestra un aviso con cuenta regresiva de 10 s; se pausa si el usuario escribe en un campo o hay un modal de formulario abierto (`useUpdateHold()` en `hooks/useAppUpdate.js`).
- `index.html` y `version.json` se sirven con `Cache-Control: no-store`; `/assets/*` (con hash) con caché `immutable`. Ya no hace falta Ctrl+F5.
- En `npm run dev` la versión es `"dev"` y el mecanismo queda desactivado.

### Firewall — abrir puerto 4005
```bat
netsh advfirewall firewall add rule name="QC Track 4005" dir=in action=allow protocol=TCP localport=4005
```

### MySQL flush-hosts (desbloquear host .3 si se bloquea)
```bat
C:\xampp\mysql\bin\mysql.exe -h 10.55.1.20 -u root -p123456 -e "FLUSH HOSTS;"
```

### Otra app en el mismo servidor (.3)
- `qkt-wwt` — corre en puerto 4004, BD `qkt_reportes`, usuario `prueba`

---

## Sesión 2026-07-10 — Migración a producción

### Problemas resueltos

1. **MySQL bloqueó el host `10.55.1.3`** — el `.env` de producción tenía `DB_PASSWORD=` (vacío). El backend fallaba al conectar, PM2 lo reiniciaba en loop (821 veces), y MySQL bloqueó el host por `max_connect_errors`. Esto afectó también a otras apps en el servidor (.3). Solución: corregir contraseña a `123456` + `FLUSH HOSTS` desde un PC con mysql cliente.

2. **Frontend no se servía** — `server.js` no tenía configurado servir los archivos estáticos de `frontend/dist`. Se agregó `express.static` + catch-all para `index.html`.

3. **Firewall bloqueaba el puerto 4005** — se abrió con `netsh advfirewall`.

### Cambios de código realizados

#### `backend/db.js`
- Reemplazado `process.exit(1)` por retry con espera progresiva (5s, 10s... max 30s)
- Evita que PM2 reinicie en loop y MySQL bloquee el host

#### `backend/server.js`
- Agregado `const path = require("path")`
- Agregado servir frontend estático: `express.static(distPath)` + catch-all `app.get("*")`
- Migración automática: `confirmado_operador TINYINT(1)` y `confirmado_en DATETIME` en tabla `muestras`
- `io.emit("new-sample", ...)` además del `broadcast` SSE (para que la vista pública reciba nuevas muestras en tiempo real)
- Nuevo endpoint `POST /api/samples/:id/dismiss` — marca `confirmado_operador=1` en BD + emite `io.emit("sample-dismissed", { id })`
- Nuevo endpoint `GET /api/samples/dismissed` — lista IDs confirmados (para sincronizar entre PCs al recargar)

#### `backend/routes/samples.js`
- `toApiSample` ahora incluye `confirmado_operador` y `confirmado_en`

#### `frontend/src/pages/PublicStatus.jsx`
- `dismissSample` ahora hace `POST /api/samples/:id/dismiss` al backend (además de localStorage)
- Al montar: `GET /api/samples/dismissed` para sincronizar IDs confirmados entre PCs
- Listener Socket.IO `new-sample` → recarga lista (`loadSamplesRef`)
- Listener Socket.IO `sample-dismissed` → actualiza `dismissedIds` en todas las PCs
- Agregado `loadSamplesRef` (ref a `loadSamples`) para uso en listeners de Socket.IO

### Estado final
- ✅ Servidor arriba en `http://10.55.1.3:4005`
- ✅ MySQL conectado correctamente
- ✅ Nuevas muestras aparecen en tiempo real en vista pública (vía Socket.IO)
- ✅ Botón "Confirmar" se propaga a todas las PCs (vía Socket.IO + BD)
- ✅ db.js mejorado para evitar bloqueo futuro de MySQL
- ✅ Firewall abierto en puerto 4005