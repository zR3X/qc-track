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

Creedenciales:
- DB_HOST: `10.55.1.20`
- DB_USER: `root`
- DB_PASSWORD: `123456`
- DB_NAME: `qk-cc-muestras`
- JWT_SECRET: `qc-secret-2026`
- PORT: `3100`

Tablas principales:
- `muestras` — muestras / órdenes de QC (id, codigo, nombre_producto, lote, descripcion, asignado_a, creado_por, creado_en, actualizado_en, intento, fase, aprobacion_pendiente, aprobacion_resultado, aprobado_por, aprobado_en)
- `pasos_muestra` — pasos individuales de cada muestra (muestra_id, tipo_paso_id, estado, notas, completado_en, resultado_porcentaje)
- `tipos_paso` — tipos de pasos configurables para el flujo (id, nombre, orden, color, activo)
- `historial_muestras` — log de auditoría de cambios de estado (muestra_id, accion, estado_nuevo, realizado_por, realizado_en)
- `Registo_ccr` — registro CCR con datos de orden, turno, empleado, reactor, material (muestra_id, grupo_turno, codigo_orden, numero_empleado, nombre_empleado, apellido_empleado, planta, codigo_reactor, nombre_reactor, codigo_material, nombre_material, fases, comentarios, noti)
- `chat_messages` — mensajes del chat por muestra (muestra_id, sender_name, sender_role, body, leido, leido_operador, created_at)
- `tanques` — muestras de tanques (codigo, planta, tanque, codigo_material, numero_empleado, nombre_empleado, apellido_empleado, grupo_turno, estado)
- `materias_primas` — muestras de materias primas (codigo, tipo, lote, codigo_material, nombre_material, numero_empleado, nombre_empleado, apellido_empleado, grupo_turno, estado)
- `analisis_varios` — análisis varios (codigo, material, numero_empleado, nombre_empleado, apellido_empleado, grupo_turno, parametros, estado)
- `usuarios` — usuarios del sistema (roles: admin, analyst, operator, jefe_turno)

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
4. **INSERT en `muestras`** — inserta con `codigo='OP-0'`, `nombre_producto`, `lote`, `descripcion`, `fase`. Luego actualiza `codigo` a `OP-{id}`
5. **Crea `pasos_muestra`** — obtiene todos los `tipos_paso` activos (`activo=1`, ordenados por `orden`) e inserta un paso por cada tipo
6. **Auto-aprueba "Ingreso"** — el paso llamado "Ingreso" se marca como `estado='aprobado'` automáticamente al crear la muestra
7. **INSERT en `historial_muestras`** — log: `accion='muestra_creada'`, `estado_nuevo='pendiente'`
8. **INSERT en `Registo_ccr`** (si hay `grupo_turno` y `numero_empleado`) — guarda datos de turno, empleado, planta, reactor, material, codigo_orden, fases, comentarios. `noti=1` (notificación al analista)
9. **Broadcast SSE** — emite evento `new-sample` a todos los clientes SSE conectados (para refrescar el dashboard del analista en tiempo real)
10. **Respuesta** — devuelve la muestra completa con todos sus pasos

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
│   ├── server.js             # Servidor Express + Socket.IO (368 líneas)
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