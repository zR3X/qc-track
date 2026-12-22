require("dotenv").config();
const express = require("express");
const http = require("http");
const path = require("path");
const { Server } = require("socket.io");
const cors = require("cors");
const db = require("./db");
const jwt = require("jsonwebtoken");
const JWT_SECRET = process.env.JWT_SECRET || "qc-track-secret-key-change-in-production-2026";
const nowUTC = () => new Date().toISOString().slice(0, 19).replace("T", " ");
const fs = require("fs");
const { gzipJson, gzipAssets } = require("./lib/gzip");
const { requestLog } = require("./lib/request-log");
const distPath = path.join(__dirname, "..", "frontend", "dist");

function readAppVersion() {
  try {
    const raw = fs.readFileSync(path.join(distPath, "version.json"), "utf8");
    return JSON.parse(raw)?.version || null;
  } catch {
    return null;
  }
}

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: "*" },
});
app.set("io", io);

app.use(cors());
app.use(express.json());
app.use(gzipJson());

app.use(requestLog({ all: process.env.LOG_REQUESTS === "all" }));

// Crear tabla chat_messages si no existe
db.execute(`
  CREATE TABLE IF NOT EXISTS chat_messages (
    id INT AUTO_INCREMENT PRIMARY KEY,
    muestra_id INT NOT NULL,
    sender_name VARCHAR(255) NOT NULL,
    sender_role ENUM('operator','analyst','jefe_turno','gerente') NOT NULL,
    body TEXT NOT NULL,
    leido TINYINT(1) NOT NULL DEFAULT 0,
    leido_operador TINYINT(1) NOT NULL DEFAULT 0,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_muestra (muestra_id),
    INDEX idx_unread (muestra_id, leido, sender_role)
  )
`).catch(e => console.error("Error creando chat_messages:", e.message));

// Agregar columna leido_operador si no existe (por si la tabla ya fue creada antes)
db.execute("ALTER TABLE chat_messages ADD COLUMN leido_operador TINYINT(1) NOT NULL DEFAULT 0")
  .catch(() => {});

// Alinear roles de chat permitidos con los roles reales del sistema
const CHAT_ROLE_DDL = "sender_role ENUM('operator','analyst','jefe_turno','gerente') NOT NULL";
db.execute(`ALTER TABLE chat_messages MODIFY COLUMN ${CHAT_ROLE_DDL}`)
  .catch(e => console.error("chat_messages.sender_role:", e.message));

// Columnas de aprobación del jefe de turno: un ADD COLUMN por ALTER (compatible MySQL 5.7 / 8 / MariaDB)
async function ensureMuestrasApprovalColumns() {
  const statements = [
    "ALTER TABLE muestras ADD COLUMN aprobacion_pendiente TINYINT(1) NOT NULL DEFAULT 0",
    "ALTER TABLE muestras ADD COLUMN aprobacion_resultado ENUM('aprobado','rechazado') NULL DEFAULT NULL",
    "ALTER TABLE muestras ADD COLUMN aprobado_por INT NULL DEFAULT NULL",
    "ALTER TABLE muestras ADD COLUMN aprobado_en DATETIME NULL DEFAULT NULL",
  ];
  for (const sql of statements) {
    try {
      await db.execute(sql);
    } catch (e) {
      const msg = String(e.message || "");
      const dup =
        e.errno === 1060
        || e.code === "ER_DUP_FIELDNAME"
        || msg.includes("Duplicate column name")
        || msg.includes("already exists");
      if (!dup) console.error("Migración muestras (revisar BD):", e.code || e.errno, msg);
    }
  }
}
ensureMuestrasApprovalColumns().catch(e => console.error("ensureMuestrasApprovalColumns:", e.message));

// Columna fase: número de fase de QC para la misma orden (distinto de intento/retry)
db.execute("ALTER TABLE muestras ADD COLUMN fase INT NOT NULL DEFAULT 1")
  .catch(e => {
    const msg = String(e.message || "");
    const dup = e.errno === 1060 || e.code === "ER_DUP_FIELDNAME" || msg.includes("Duplicate column name") || msg.includes("already exists");
    if (!dup) console.error("Migración muestras fase:", e.code || e.errno, msg);
  });

// Migrar grupo_turno a valores T1/T2/T3/Mixto
db.execute("ALTER TABLE Registo_ccr MODIFY COLUMN grupo_turno VARCHAR(20) NOT NULL")
  .catch(() => {});

// Columnas de confirmación del operador (botón "Confirmar" en vista pública)
db.execute("ALTER TABLE muestras ADD COLUMN confirmado_operador TINYINT(1) NOT NULL DEFAULT 0")
  .catch(e => {
    const msg = String(e.message || "");
    const dup = e.errno === 1060 || e.code === "ER_DUP_FIELDNAME" || msg.includes("Duplicate column name") || msg.includes("already exists");
    if (!dup) console.error("Migración confirmado_operador:", e.code || e.errno, msg);
  });
db.execute("ALTER TABLE muestras ADD COLUMN confirmado_en DATETIME NULL DEFAULT NULL")
  .catch(e => {
    const msg = String(e.message || "");
    const dup = e.errno === 1060 || e.code === "ER_DUP_FIELDNAME" || msg.includes("Duplicate column name") || msg.includes("already exists");
    if (!dup) console.error("Migración confirmado_en:", e.code || e.errno, msg);
  });

// Columna ticket: número de ticket compartido entre todas las fases de una misma orden.
// Ya no equivale al id (sale de contador_tickets), así que no se "repara" contra el id.
db.execute("ALTER TABLE muestras ADD COLUMN ticket INT NULL")
  .catch(e => {
    const msg = String(e.message || "");
    const dup = e.errno === 1060 || e.code === "ER_DUP_FIELDNAME" || msg.includes("Duplicate column name") || msg.includes("already exists");
    if (!dup) console.error("Migración ticket:", e.code || e.errno, msg);
  });

// Último ticket emitido por categoría (op, pt): numeración consecutiva de órdenes nuevas
db.execute(`CREATE TABLE IF NOT EXISTS contador_tickets (
  categoria VARCHAR(20) PRIMARY KEY,
  ultimo INT NOT NULL DEFAULT 0
)`).catch(e => console.error("Tabla contador_tickets:", e.message));

// Columna resultado_porcentaje en pasos_muestra
db.execute("ALTER TABLE pasos_muestra ADD COLUMN resultado_porcentaje DECIMAL(5,2) NULL")
  .catch(e => {
    const msg = String(e.message || "");
    const dup = e.errno === 1060 || e.code === "ER_DUP_FIELDNAME" || msg.includes("Duplicate column name") || msg.includes("already exists");
    if (!dup) console.error("Migración pasos_muestra resultado_porcentaje:", e.code || e.errno, msg);
  });

// Nuevas tablas por categoría
db.execute(`CREATE TABLE IF NOT EXISTS tanques (
  id INT AUTO_INCREMENT PRIMARY KEY,
  codigo VARCHAR(20) NOT NULL,
  planta VARCHAR(100) NOT NULL DEFAULT '',
  tanque VARCHAR(100) NOT NULL DEFAULT '',
  codigo_material VARCHAR(100) NULL,
  numero_empleado VARCHAR(50) NOT NULL,
  nombre_empleado VARCHAR(255),
  apellido_empleado VARCHAR(255),
  grupo_turno VARCHAR(20) NOT NULL,
  estado VARCHAR(20) NOT NULL DEFAULT 'pendiente',
  creado_en DATETIME NOT NULL,
  actualizado_en DATETIME NULL
)`).catch(e => console.error("Tabla tanques:", e.message));

// Migrar tabla tanques: agregar planta y tanque si la tabla ya existe sin ellas
db.execute("ALTER TABLE tanques ADD COLUMN planta VARCHAR(100) NOT NULL DEFAULT ''")
  .catch(() => {});
db.execute("ALTER TABLE tanques ADD COLUMN tanque VARCHAR(100) NOT NULL DEFAULT ''")
  .catch(() => {});
db.execute("ALTER TABLE tanques MODIFY COLUMN codigo_material VARCHAR(100) NULL")
  .catch(() => {});

db.execute(`CREATE TABLE IF NOT EXISTS materias_primas (
  id INT AUTO_INCREMENT PRIMARY KEY,
  codigo VARCHAR(20) NOT NULL,
  tipo VARCHAR(20) NOT NULL,
  lote VARCHAR(100) NOT NULL,
  codigo_material VARCHAR(100) NOT NULL,
  nombre_material VARCHAR(255) NULL,
  numero_empleado VARCHAR(50) NOT NULL,
  nombre_empleado VARCHAR(255),
  apellido_empleado VARCHAR(255),
  grupo_turno VARCHAR(20) NOT NULL,
  estado VARCHAR(20) NOT NULL DEFAULT 'pendiente',
  creado_en DATETIME NOT NULL,
  actualizado_en DATETIME NULL
)`).catch(e => console.error("Tabla materias_primas:", e.message));
db.execute("ALTER TABLE materias_primas ADD COLUMN nombre_material VARCHAR(255) NULL")
  .catch(() => {});

db.execute(`CREATE TABLE IF NOT EXISTS analisis_varios (
  id INT AUTO_INCREMENT PRIMARY KEY,
  codigo VARCHAR(20) NOT NULL,
  material VARCHAR(255) NOT NULL,
  numero_empleado VARCHAR(50) NOT NULL,
  nombre_empleado VARCHAR(255),
  apellido_empleado VARCHAR(255),
  grupo_turno VARCHAR(20) NOT NULL,
  parametros TEXT,
  estado VARCHAR(20) NOT NULL DEFAULT 'pendiente',
  creado_en DATETIME NOT NULL,
  actualizado_en DATETIME NULL
)`).catch(e => console.error("Tabla analisis_varios:", e.message));

db.execute(`CREATE TABLE IF NOT EXISTS ordenes_selladas (
  id INT AUTO_INCREMENT PRIMARY KEY,
  codigo_orden VARCHAR(20) NOT NULL,
  planta VARCHAR(100) NOT NULL DEFAULT '',
  reactor VARCHAR(100) NULL,
  sellada_en DATETIME NOT NULL,
  UNIQUE KEY uk_codigo_orden (codigo_orden)
)`).catch(e => console.error("Tabla ordenes_selladas:", e.message));

db.execute("ALTER TABLE ordenes_selladas ADD UNIQUE KEY uk_codigo_orden (codigo_orden)")
  .catch(() => {}); // ya existe o tabla recién creada

// Tablas de Producto Terminado: misma estructura que las de Orden de Producción
const { CATEGORIES, getCategory } = require("./lib/categories");

function isDuplicateColumnError(e) {
  const msg = String(e?.message || "");
  return e?.errno === 1060 || e?.code === "ER_DUP_FIELDNAME"
    || msg.includes("Duplicate column name") || msg.includes("already exists");
}

async function addColumnIfMissing(table, ddl) {
  try {
    await db.execute(`ALTER TABLE \`${table}\` ADD COLUMN ${ddl}`);
  } catch (e) {
    if (!isDuplicateColumnError(e)) console.error(`Migración ${table}:`, e.code || e.errno, e.message);
  }
}

async function ensureCategoryTables(T, base) {
  const keys = ["muestras", "pasos", "historial", "registro", "chat", "selladas"];
  for (const key of keys) {
    try {
      await db.execute(`CREATE TABLE IF NOT EXISTS \`${T[key]}\` LIKE \`${base[key]}\``);
    } catch (e) {
      console.error(`Tabla ${T[key]}:`, e.message);
    }
  }
  const columns = [
    [T.muestras, "aprobacion_pendiente TINYINT(1) NOT NULL DEFAULT 0"],
    [T.muestras, "aprobacion_resultado ENUM('aprobado','rechazado') NULL DEFAULT NULL"],
    [T.muestras, "aprobado_por INT NULL DEFAULT NULL"],
    [T.muestras, "aprobado_en DATETIME NULL DEFAULT NULL"],
    [T.muestras, "fase INT NOT NULL DEFAULT 1"],
    [T.muestras, "confirmado_operador TINYINT(1) NOT NULL DEFAULT 0"],
    [T.muestras, "confirmado_en DATETIME NULL DEFAULT NULL"],
    [T.muestras, "ticket INT NULL"],
    [T.muestras, "turno_analista VARCHAR(20) NULL"],
    [T.muestras, "grupo_analista VARCHAR(20) NULL"],
    [T.pasos, "resultado_porcentaje DECIMAL(5,2) NULL"],
    [T.chat, "leido_operador TINYINT(1) NOT NULL DEFAULT 0"],
  ];
  for (const [table, ddl] of columns) await addColumnIfMissing(table, ddl);
  try {
    await db.execute(`ALTER TABLE \`${T.muestras}\` MODIFY COLUMN grupo_analista VARCHAR(20) NULL`);
  } catch (e) {
    console.error(`${T.muestras}.grupo_analista widen:`, e.message);
  }
  try {
    await db.execute(`ALTER TABLE \`${T.chat}\` MODIFY COLUMN ${CHAT_ROLE_DDL}`);
  } catch (e) {
    console.error(`${T.chat}.sender_role:`, e.message);
  }
}
const categoryTablesReady = (async () => {
  await ensureCategoryTables(CATEGORIES.pt, CATEGORIES.op);
  await ensureCategoryTables(CATEGORIES.micro, CATEGORIES.op);
})().catch(e => console.error("ensureCategoryTables:", e.message));

// Índices de búsqueda en el registro (orden y planta se filtran en casi todas las vistas).
// Idempotente: solo los crea la primera vez.
const { ensureIndex } = require("./lib/db-indexes");
const REGISTRO_INDEXES = [["idx_codigo_orden", ["codigo_orden"]], ["idx_planta", ["planta"]]];
categoryTablesReady.then(async () => {
  for (const T of Object.values(CATEGORIES)) {
    for (const [name, cols] of REGISTRO_INDEXES) {
      try {
        if (await ensureIndex(db, T.registro, name, cols)) console.log(`Índice creado: ${T.registro}.${name}`);
      } catch (e) {
        console.error(`Índice ${T.registro}.${name}:`, e.message);
      }
    }
  }
});

// Vistas de planta (Hidrogenación separada, T413 en Quaternarios, D-3 en Hidrogenación)
const { migratePlantViews } = require("./lib/plant-views");
categoryTablesReady
  .then(() => migratePlantViews(db, CATEGORIES.op))
  .then(() => migratePlantViews(db, CATEGORIES.pt))
  .catch(e => console.error("Vistas de planta:", e.message));

// Rol gerente de producción (corrige tickets con su PIN, igual que el jefe de turno)
db.execute("ALTER TABLE usuarios MODIFY COLUMN rol ENUM('admin','analista','jefe_turno','gerente') NOT NULL")
  .catch(e => console.error("usuarios.rol:", e.message));

// Turno (auto por hora) y grupo (A/B/C/D/Mixto, manual) del laboratorio; independientes del turno de planta
addColumnIfMissing("usuarios", "turno_analista VARCHAR(20) NULL")
  .catch(e => console.error("usuarios.turno_analista:", e.message));
addColumnIfMissing("usuarios", "grupo_analista VARCHAR(20) NULL")
  .catch(e => console.error("usuarios.grupo_analista:", e.message));
addColumnIfMissing("muestras", "turno_analista VARCHAR(20) NULL")
  .catch(e => console.error("muestras.turno_analista:", e.message));
addColumnIfMissing("muestras", "grupo_analista VARCHAR(20) NULL")
  .catch(e => console.error("muestras.grupo_analista:", e.message));
// Ampliar si quedó en VARCHAR(5) (antes solo A–D)
db.execute("ALTER TABLE usuarios MODIFY COLUMN grupo_analista VARCHAR(20) NULL")
  .catch(e => console.error("usuarios.grupo_analista widen:", e.message));
db.execute("ALTER TABLE muestras MODIFY COLUMN grupo_analista VARCHAR(20) NULL")
  .catch(e => console.error("muestras.grupo_analista widen:", e.message));

// Migración: contraseñas → PIN (admin 1122, resto 002, 003, …)
const { migrateUserPins } = require("./middleware/pins");
migrateUserPins(db)
  .then((r) => {
    if (r?.skipped) console.log("PINs de usuarios: ya migrados");
    else console.log(`PINs de usuarios: actualizados (${r?.updated ?? 0})`);
  })
  .catch((e) => console.error("Migración de PINs:", e.message));

// Socket.io — rooms por muestra
const { resolveGerenteSender } = require("./lib/gerente-chat");
const CHAT_SENDER_ROLES = ["operator", "analyst", "gerente"];

io.on("connection", (socket) => {
  const appVersion = readAppVersion();
  if (appVersion) socket.emit("app-version", { version: appVersion });

  // Acepta `sampleId` (Orden de Producción) o `{ sampleId, category }`
  const roomOf = (arg) => {
    const { sampleId, category } = arg && typeof arg === "object" ? arg : { sampleId: arg };
    return `${getCategory(category).roomPrefix}muestra-${sampleId}`;
  };

  socket.on("join-room", (arg) => {
    socket.join(roomOf(arg));
  });

  socket.on("leave-room", (arg) => {
    socket.leave(roomOf(arg));
  });

  socket.on("send-message", async ({ sampleId, senderName, senderRole, body, category, token } = {}) => {
    if (!sampleId || !body?.trim() || !CHAT_SENDER_ROLES.includes(senderRole)) return;
    const T = getCategory(category);
    if (!T.enabled) return;
    try {
      let name = String(senderName || "").trim().slice(0, 255) || (senderRole === "operator" ? "Operador" : "Analista");
      if (senderRole === "gerente") {
        name = await resolveGerenteSender(token, T.id);
        if (!name) {
          socket.emit("chat-error", {
            code: "gerente-expired",
            error: "El permiso de gerente venció, vuelve a ingresar el PIN",
          });
          return;
        }
      }
      const [result] = await db.execute(
        `INSERT INTO \`${T.chat}\` (muestra_id, sender_name, sender_role, body, created_at) VALUES (?,?,?,?,?)`,
        [sampleId, name, senderRole, body.trim(), nowUTC()]
      );
      const [[msg]] = await db.execute(
        `SELECT id, muestra_id, sender_name, sender_role, body, leido, created_at FROM \`${T.chat}\` WHERE id=?`,
        [result.insertId]
      );
      io.to(roomOf({ sampleId, category: T.id })).emit("new-message", msg);
      // Tablero TV y otras vistas globales: solo señal de cambio (sin saturar)
      io.emit(`${T.eventPrefix}display-changed`, {
        type: "chat",
        sampleId: Number(sampleId),
        sender_role: msg.sender_role,
      });
    } catch (e) {
      console.error("Error guardando mensaje:", e);
    }
  });
});

// SSE clients registry
const sseClients = new Set();
const acknowledgedIds = new Set();

app.get("/api/events", (req, res) => {
  const token = req.query.token;
  if (token) {
    try { jwt.verify(token, JWT_SECRET); }
    catch { return res.status(401).end(); }
  }
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders();
  res.write(":\n\n");
  if (typeof res.flush === "function") res.flush();
  sseClients.add(res);
  req.on("close", () => sseClients.delete(res));
});

app.get("/api/acknowledged", (req, res) => {
  res.json([...acknowledgedIds]);
});

app.post("/api/acknowledged", (req, res) => {
  const { ids } = req.body;
  if (!Array.isArray(ids)) return res.status(400).json({ error: "ids debe ser un arreglo" });
  ids.forEach(id => acknowledgedIds.add(id));
  broadcast("sample-read", { ids });
  res.json({ ok: true });
});

function broadcast(event, data) {
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const client of sseClients) {
    client.write(payload);
    if (typeof client.flush === "function") client.flush();
  }
}

app.get("/api/health", (req, res) => res.json({ status: "ok" }));

const { createLifecycleRouter } = require("./routes/lifecycle");
const { createSamplesRouter } = require("./routes/samples");
const { createCcrRouter } = require("./routes/ccr");
const { createChatRouter } = require("./routes/chat");
const { createOrdenesRouter } = require("./routes/ordenes");
const { createTicketEditRouter } = require("./routes/ticket-edit");

// Orden de Producción en /api/*, Tanques de Producto en /api/pt/* y Microbiología en /api/micro/*
// (mismas rutas, tablas propias)
const CATEGORY_MOUNTS = [["/api", CATEGORIES.op], ["/api/pt", CATEGORIES.pt], ["/api/micro", CATEGORIES.micro]];
for (const [base, T] of CATEGORY_MOUNTS.slice(1)) {
  app.use(base, (req, res, next) => {
    if (!T.enabled) {
      return res.status(503).json({ error: `${T.label} está desactivado por el momento` });
    }
    categoryTablesReady.then(() => next());
  });
}
for (const [base, T] of CATEGORY_MOUNTS) {
  app.use(base,              createLifecycleRouter(T, { broadcast }));
  app.use(`${base}/samples/public`, createTicketEditRouter(T, { broadcast }));
  app.use(`${base}/samples`, createSamplesRouter(T));
  app.use(`${base}/ccr`,     createCcrRouter(T));
  app.use(`${base}/chat`,    createChatRouter(T));
  app.use(`${base}/ordenes`, createOrdenesRouter(T));
}

app.use("/api/auth",      require("./routes/auth"));
app.use("/api/users",     require("./routes/users"));
app.use("/api/steps",     require("./routes/steps"));
app.use("/api/analytics", require("./routes/analytics"));
app.use("/api/audit",     require("./routes/audit"));
app.use("/api/display",   require("./routes/display"));
const presenceRoutes = require("./routes/presence");
app.use("/api/presence",  presenceRoutes);
if (typeof presenceRoutes.startSweeper === "function") presenceRoutes.startSweeper(io);
app.use("/api/tanques",         require("./routes/tanques"));
app.use("/api/materias-primas", require("./routes/materias-primas"));
app.use("/api/analisis-varios", require("./routes/analisis-varios"));
app.use("/api/lookup",          require("./routes/lookup"));

app.get("/api/app-version", (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.json({ version: readAppVersion() });
});

app.get("/api/app-env", (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.json({
    env: process.env.APP_ENV === "pruebas" ? "pruebas" : "produccion",
    features: { analysisParams: process.env.ANALYSIS_PARAMS_ENABLED !== "0" },
  });
});

// Servir frontend compilado en producción (JS/CSS de /assets comprimidos)
app.use(gzipAssets(distPath));
app.use(express.static(distPath, {
  setHeaders(res, filePath) {
    const name = path.basename(filePath);
    if (name === "index.html" || name === "version.json") {
      res.setHeader("Cache-Control", "no-store");
    } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
      res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    }
  },
}));

// Catch-all: servir index.html para rutas que no sean /api/*
app.get("*", (req, res, next) => {
  if (req.path.startsWith("/api/")) return next();
  res.setHeader("Cache-Control", "no-store");
  res.sendFile(path.join(distPath, "index.html"));
});

const PORT = process.env.PORT || 3100;
server.listen(PORT, () => console.log(`QC Backend corriendo en http://localhost:${PORT}`));
