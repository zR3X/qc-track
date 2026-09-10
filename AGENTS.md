# AGENTS.md — QC Track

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

Tablas principales:
- `muestras` — muestras / órdenes de QC (id, codigo, nombre_producto, lote, descripcion, asignado_a, creado_por, creado_en, actualizado_en, intento, fase, **ticket**, aprobacion_pendiente, aprobacion_resultado, aprobado_por, aprobado_en, **confirmado_operador**, **confirmado_en**)
- `pasos_muestra` — pasos individuales de cada muestra (muestra_id, tipo_paso_id, estado, notas, completado_en, resultado_porcentaje)
- `tipos_paso` — tipos de pasos configurables para el flujo (id, nombre, orden, color, activo)
- `historial_muestras` — log de auditoría de cambios de estado (muestra_id, accion, estado_nuevo, realizado_por, realizado_en)
- `Registo_ccr` — registro CCR con datos de orden, turno, empleado, reactor, material (muestra_id, grupo_turno, codigo_orden, numero_empleado, nombre_empleado, apellido_empleado, planta, codigo_reactor, nombre_reactor, codigo_material, nombre_material, fases, comentarios, noti)
- `chat_messages` — mensajes del chat por muestra (muestra_id, sender_name, sender_role, body, leido, leido_operador, created_at)
- `tanques` — muestras de tanques (codigo, planta, tanque, codigo_material, numero_empleado, nombre_empleado, apellido_empleado, grupo_turno, estado)
- `materias_primas` — muestras de materias primas (codigo, tipo, lote, codigo_material, nombre_material, numero_empleado, nombre_empleado, apellido_empleado, grupo_turno, estado)
- `analisis_varios` — análisis varios (codigo, material, numero_empleado, nombre_empleado, apellido_empleado, grupo_turno, parametros, estado)
- `usuarios` — usuarios del sistema (roles: admin, analyst, operator, jefe_turno)
- `ordenes_selladas` — órdenes cerradas por el operador al pulsar "Terminar" (codigo_orden, planta, reactor, sellada_en)

#### Campo `ticket` (importante)

`muestras.ticket` es el **número de ticket visible** al operador/analista. Se comparte entre todas las fases de la misma `codigo_orden`:

| Situación | Valor de `ticket` |
|---|---|
| Fase 1 (orden nueva) | `ticket = id` de esa muestra |
| Fase 2+ (misma orden) | hereda el `ticket` de la primera fase |

**Cómo se muestra en UI:**
- Vista pública (`PublicStatus`, `DisplayBoard`): `#{sample.ticket \|\| sample.id}`
- Dashboard analista: hoy usa `#{s.id}` — si difiere de `ticket`, hay discrepancia visual

**Regla al crear (`POST /api/new-sample`):** solo hereda ticket si `fase > 1`. Fase 1 siempre usa su propio `id`. Al arrancar, el backend repara tickets huérfanos (ticket que apunta a un `id` inexistente).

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
2. **Código de Orden** — 8 dígitos, debe empezar con "3" (formato `3XXXXXXX`). El frontend revisa si ya existe una orden con ese código:
   - Si existe y está **completada** → se considera **nueva fase** (auto-rellena datos de la orden anterior, pide comentario obligatorio describiendo qué se revisa en esta fase)
   - Si existe y está **activa** (no completada) → **bloquea** el formulario (aviso rojo: "Pendiente de confirmación — Fase N")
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
4. **INSERT en `muestras`** — inserta con `codigo='OP-0'`, `nombre_producto`, `lote`, `descripcion`, `fase`, `ticket=0`. Luego actualiza `codigo` a `OP-{id}`
5. **Asigna `ticket`** — fase 1 → `ticket = id`; fase 2+ → hereda el ticket de la primera fase de esa `codigo_orden`
6. **Crea `pasos_muestra`** — obtiene todos los `tipos_paso` activos (`activo=1`, ordenados por `orden`) e inserta un paso por cada tipo
7. **Auto-aprueba "Ingreso"** — el paso llamado "Ingreso" se marca como `estado='aprobado'` automáticamente al crear la muestra
8. **INSERT en `historial_muestras`** — log: `accion='muestra_creada'`, `estado_nuevo='pendiente'`
9. **INSERT en `Registo_ccr`** (si hay `grupo_turno` y `numero_empleado`) — guarda datos de turno, empleado, planta, reactor, material, codigo_orden, fases, comentarios. `noti=1` (notificación al analista)
10. **Broadcast** — emite `new-sample` por SSE y Socket.IO
11. **Respuesta** — devuelve la muestra completa con todos sus pasos (incluye `ticket`)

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
3. **Fallo** → si cualquier paso falla, la muestra pasa a `rechazada` inmediatamente (no requiere jefe de turno)
4. **Reintento** (analista) → `POST /api/samples/:id/retry`, incrementa `intento`, reinicia pasos a `pendiente` (excepto "Ingreso"), estado vuelve a `pendiente`
5. **Completada** → cuando todos los pasos están aprobados/omitidos, estado pasa a `completada`
6. **Cancelación** (analista/admin) → `POST /api/samples/:id/cancel`
7. **Confirmación del jefe de turno** → `POST /api/samples/:id/confirmar-resultado-turno` (marca `aprobacion_resultado` como aprobado/rechazado según el resultado del analista)

## Roles

- `admin` — acceso total (dashboard, admin, analytics, samples, history)
- `analyst` — dashboard, detalle de muestras
- `operator` — creación de muestras, chat
- `jefe_turno` — aprobaciones de resultados de QC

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
├── backend/
│   ├── .env
│   ├── db.js                 # Pool de conexiones MySQL
│   ├── server.js             # Servidor Express + Socket.IO
│   └── routes/
│       ├── auth.js
│       ├── samples.js
│       ├── users.js
│       ├── steps.js
│       ├── ccr.js
│       ├── chat.js
│       ├── analytics.js
│       ├── audit.js
│       ├── display.js
│       ├── presence.js
│       ├── ordenes.js        # sellar / verificar órdenes (pendiente montar en server.js si se usa)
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
│       ├── context/         # AuthContext, ThemeContext, NavActionsContext
│       ├── hooks/           # useApi.js
│       ├── lib/             # socket.js
│       ├── config/          # featureFlags.js
│       ├── utils/           # date.js
│       └── pages/           # CategoryHome, Dashboard, Login, AdminPanel, etc.
└── ui-screenshots/
```

## Producción

### Servidor de producción
- **IP**: `10.55.1.3`
- **Ruta del proyecto**: `C:\apps\QK-MUESTRAS\`
- **Puerto**: `4005`
- **URL pública**: `http://10.55.1.3:4005`
- **Gestor de procesos**: PM2 (nombre del proceso: `qk-track`)
- **PM2_HOME**: `C:\Users\aplicativos\.pm2`
- **Ruta de PM2**: `C:\Users\aplicativos\AppData\Roaming\npm\pm2.cmd`
- **Usuario servidor**: `aplicativos`

### Comandos útiles en producción (CMD como Administrador)

```bat
REM Detener servidor
set PM2_HOME=C:\Users\aplicativos\.pm2
C:\Users\aplicativos\AppData\Roaming\npm\pm2.cmd stop qk-track

REM Reiniciar servidor
set PM2_HOME=C:\Users\aplicativos\.pm2
C:\Users\aplicativos\AppData\Roaming\npm\pm2.cmd restart qk-track

REM Ver logs
set PM2_HOME=C:\Users\aplicativos\.pm2
C:\Users\aplicativos\AppData\Roaming\npm\pm2.cmd logs qk-track --lines 30

REM Ver estado de procesos
set PM2_HOME=C:\Users\aplicativos\.pm2
C:\Users\aplicativos\AppData\Roaming\npm\pm2.cmd list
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