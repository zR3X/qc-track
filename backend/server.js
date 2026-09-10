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

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: "*" },
});
app.set("io", io);

app.use(cors());
app.use(express.json());

app.use((req, res, next) => {
  console.log(`${req.method} ${req.url}`);
  next();
});

// Crear tabla chat_messages si no existe
db.execute(`
  CREATE TABLE IF NOT EXISTS chat_messages (
    id INT AUTO_INCREMENT PRIMARY KEY,
    muestra_id INT NOT NULL,
    sender_name VARCHAR(255) NOT NULL,
    sender_role ENUM('operator','analyst','jefe_turno') NOT NULL,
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
db.execute("ALTER TABLE chat_messages MODIFY COLUMN sender_role ENUM('operator','analyst','jefe_turno') NOT NULL")
  .catch(() => {});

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

// Columna ticket: número de ticket compartido entre todas las fases de una misma orden
db.execute("ALTER TABLE muestras ADD COLUMN ticket INT NULL")
  .then(async () => {
    // Reparar tickets huérfanos (apuntan a un id que no existe) → usar el id de la muestra
    try {
      const [orphans] = await db.execute(
        "SELECT id, ticket FROM muestras WHERE ticket IS NOT NULL AND ticket != 0 AND ticket != id"
      );
      for (const row of orphans) {
        const [[exists]] = await db.execute("SELECT id FROM muestras WHERE id = ? LIMIT 1", [row.ticket]);
        if (!exists) {
          await db.execute("UPDATE muestras SET ticket = id WHERE id = ?", [row.id]);
          console.log(`Ticket huérfano reparado: muestra ${row.id} (era ${row.ticket})`);
        }
      }
    } catch (e) {
      console.error("Reparación ticket:", e.message);
    }
  })
  .catch(e => {
    const msg = String(e.message || "");
    const dup = e.errno === 1060 || e.code === "ER_DUP_FIELDNAME" || msg.includes("Duplicate column name") || msg.includes("already exists");
    if (!dup) console.error("Migración ticket:", e.code || e.errno, msg);
    // Si la columna ya existe, igual intentar la reparación
    else {
      db.execute("SELECT id, ticket FROM muestras WHERE ticket IS NOT NULL AND ticket != 0 AND ticket != id")
        .then(async ([orphans]) => {
          for (const row of orphans) {
            const [[exists]] = await db.execute("SELECT id FROM muestras WHERE id = ? LIMIT 1", [row.ticket]);
            if (!exists) {
              await db.execute("UPDATE muestras SET ticket = id WHERE id = ?", [row.id]);
              console.log(`Ticket huérfano reparado: muestra ${row.id} (era ${row.ticket})`);
            }
          }
        })
        .catch(err => console.error("Reparación ticket:", err.message));
    }
  });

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

// Socket.io — rooms por muestra
io.on("connection", (socket) => {
  socket.on("join-room", (sampleId) => {
    socket.join(`muestra-${sampleId}`);
  });

  socket.on("leave-room", (sampleId) => {
    socket.leave(`muestra-${sampleId}`);
  });

  socket.on("send-message", async ({ sampleId, senderName, senderRole, body }) => {
    if (!sampleId || !body?.trim()) return;
    try {
      const [result] = await db.execute(
        "INSERT INTO chat_messages (muestra_id, sender_name, sender_role, body, created_at) VALUES (?,?,?,?,?)",
        [sampleId, senderName, senderRole, body.trim(), nowUTC()]
      );
      const [[msg]] = await db.execute(
        "SELECT id, muestra_id, sender_name, sender_role, body, leido, created_at FROM chat_messages WHERE id=?",
        [result.insertId]
      );
      io.to(`muestra-${sampleId}`).emit("new-message", msg);
      // Tablero TV y otras vistas globales: solo señal de cambio (sin saturar)
      io.emit("display-changed", {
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

// Endpoint público: crear muestra (sin auth)
app.post("/api/new-sample", async (req, res) => {
  console.log("POST /api/new-sample reached");
  const {
    product_name, batch, description,
    grupo_turno, numero_empleado, nombre_empleado, apellido_empleado,
    planta, codigo_reactor, nombre_reactor, codigo_material, nombre_material,
    codigo_orden, fases, comentarios,
  } = req.body;
  if (!product_name) return res.status(400).json({ error: "Nombre de producto requerido" });

  try {
    const year = new Date().getFullYear();

    // Bloquear si la orden ya fue terminada (sellada o confirmado_operador)
    if (codigo_orden) {
      const codigo = String(codigo_orden).trim();
      let sellada = null;
      try {
        const { findOrdenSellada } = require("./routes/ordenes");
        sellada = await findOrdenSellada(codigo);
      } catch (e) {
        const [[row]] = await db.execute(
          "SELECT id, planta, sellada_en FROM ordenes_selladas WHERE codigo_orden = ? LIMIT 1",
          [codigo]
        );
        if (row) sellada = row;
      }
      if (sellada) {
        return res.status(409).json({
          error: `La orden ${codigo_orden} ya fue terminada y no se puede volver a registrar.`,
          sellada: true,
        });
      }
    }

    // Bloquear si ya existe una fase activa (no confirmada) para este numero de orden
    if (codigo_orden) {
      const [[activeRow]] = await db.execute(
        `SELECT m.id, m.estado, m.fase
         FROM muestras m
         JOIN Registo_ccr rc ON rc.muestra_id = m.id
         WHERE rc.codigo_orden = ?
           AND m.estado NOT IN ('cancelada', 'completada', 'rechazada')
         LIMIT 1`,
        [codigo_orden]
      );
      if (activeRow) {
        return res.status(409).json({
          error: `La orden ${codigo_orden} tiene la fase ${activeRow.fase || 1} activa. Debe completarse antes de registrar una nueva fase.`,
        });
      }
    }

    // Calcular número de fase si viene codigo_orden (independiente de reintentos)
    let fase = 1;
    if (codigo_orden) {
      const [[maxRow]] = await db.execute(
        `SELECT MAX(m.fase) as max_fase
         FROM muestras m
         JOIN Registo_ccr rc ON rc.muestra_id = m.id
         WHERE rc.codigo_orden = ?`,
        [codigo_orden]
      );
      if (maxRow?.max_fase) fase = Number(maxRow.max_fase) + 1;
    }

    const [result] = await db.execute(
      "INSERT INTO muestras (codigo, nombre_producto, lote, descripcion, asignado_a, creado_por, creado_en, fase, ticket) VALUES (?,?,?,?,?,?,?,?,0)",
      [`OP-0`, product_name, batch || null, description || null, null, null, nowUTC(), fase]
    );
    const sampleId = result.insertId;
    const code = `OP-${sampleId}`;
    await db.execute("UPDATE muestras SET codigo=? WHERE id=?", [code, sampleId]);

    // Ticket compartido solo al crear fase 2+: hereda el ticket de la primera fase.
    // Fase 1 siempre usa su propio id (evita heredar valores basura).
    let ticket = sampleId;
    if (codigo_orden && fase > 1) {
      const [[firstRow]] = await db.execute(
        `SELECT COALESCE(NULLIF(m.ticket, 0), m.id) AS ticket
         FROM muestras m
         JOIN Registo_ccr rc ON rc.muestra_id = m.id
         WHERE rc.codigo_orden = ?
         ORDER BY m.id ASC
         LIMIT 1`,
        [codigo_orden]
      );
      if (firstRow?.ticket) {
        ticket = Number(firstRow.ticket);
      }
    }
    await db.execute("UPDATE muestras SET ticket=? WHERE id=?", [ticket, sampleId]);

    const [stepTypes] = await db.execute(
      "SELECT id, nombre FROM tipos_paso WHERE activo=1 ORDER BY orden"
    );
    if (stepTypes.length) {
      const values = stepTypes.map(st => [sampleId, st.id]);
      await db.query("INSERT INTO pasos_muestra (muestra_id, tipo_paso_id) VALUES ?", [values]);
      // Marcar "Entrega" como aprobado automáticamente
      const entrega = stepTypes.find(st => st.nombre === "Ingreso");
      if (entrega) {
        await db.execute(
          "UPDATE pasos_muestra SET estado='aprobado', completado_en=? WHERE muestra_id=? AND tipo_paso_id=?",
          [nowUTC(), sampleId, entrega.id]
        );
      }
    }

    await db.execute(
      "INSERT INTO historial_muestras (muestra_id, accion, estado_nuevo, realizado_por, realizado_en) VALUES (?,?,?,?,?)",
      [sampleId, "muestra_creada", "pendiente", null, nowUTC()]
    );

    const [[sample]] = await db.execute("SELECT * FROM muestras WHERE id=?", [sampleId]);

    const STATUS_PASO = { pendiente: "pending", en_proceso: "in_progress", aprobado: "passed", fallido: "failed", omitido: "skipped" };
    const [stepsRaw] = await db.execute(`
      SELECT pm.id, pm.muestra_id, pm.estado, pm.notas,
             tp.nombre as step_name, tp.orden as order_index, tp.color
      FROM pasos_muestra pm
      JOIN tipos_paso tp ON pm.tipo_paso_id = tp.id
      WHERE pm.muestra_id = ?
      ORDER BY tp.orden
    `, [sampleId]);

    const steps = stepsRaw.map(r => ({
      id:          r.id,
      sample_id:   r.muestra_id,
      status:      STATUS_PASO[r.estado] || r.estado,
      step_name:   r.step_name,
      order_index: r.order_index,
      color:       r.color,
      notes:       r.notas || null,
    }));

    const fullSample = {
      id: sample.id, code: sample.codigo, product_name: sample.nombre_producto,
      batch: sample.lote, description: sample.descripcion, status: "pending",
      attempt: sample.intento, fase: sample.fase || 1, assigned_to: sample.asignado_a,
      created_by: sample.creado_por, created_at: sample.creado_en, updated_at: sample.actualizado_en,
      ticket: ticket,
      codigo_orden: codigo_orden || null, grupo_turno: grupo_turno || null,
      numero_empleado: numero_empleado || null, nombre_empleado: nombre_empleado || null,
      apellido_empleado: apellido_empleado || null, planta: planta || null,
      codigo_reactor: codigo_reactor || null, nombre_reactor: nombre_reactor || null,
      codigo_material: codigo_material || null, nombre_material: nombre_material || null,
      fases: fases || null, comentarios: comentarios || null, steps,
    };

    if (grupo_turno && numero_empleado) {
      await db.execute(
        `INSERT INTO Registo_ccr
          (muestra_id, grupo_turno, codigo_orden, numero_empleado, nombre_empleado, apellido_empleado,
           planta, codigo_reactor, nombre_reactor, codigo_material, nombre_material, fases, comentarios, noti)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,1)`,
        [
          sampleId, grupo_turno, codigo_orden || null, numero_empleado,
          nombre_empleado || null, apellido_empleado || null, planta || null,
          codigo_reactor || null, nombre_reactor || null, codigo_material || null,
          nombre_material || null, fases || null, comentarios || null,
        ]
      );
    }

    broadcast("new-sample", { id: fullSample.id, code: fullSample.code, product_name: fullSample.product_name, created_at: fullSample.created_at });
    io.emit("new-sample", { id: fullSample.id, code: fullSample.code, product_name: fullSample.product_name, created_at: fullSample.created_at });

    res.status(201).json(fullSample);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Error al crear muestra" });
  }
});

// Confirmar/descartar muestra desde la vista pública del operador (antes del router de samples)
app.post("/api/samples/:id/dismiss", async (req, res) => {
  const { id } = req.params;
  try {
    await db.execute(
      "UPDATE muestras SET confirmado_operador=1, confirmado_en=? WHERE id=?",
      [nowUTC(), id]
    );

    // Al Terminar: sellar el codigo_orden para que no se vuelva a ingresar
    const [[ccr]] = await db.execute(
      "SELECT codigo_orden, planta, codigo_reactor, nombre_reactor FROM Registo_ccr WHERE muestra_id = ? LIMIT 1",
      [id]
    );
    if (ccr?.codigo_orden) {
      const codigo = String(ccr.codigo_orden).trim();
      const [[existing]] = await db.execute(
        "SELECT id FROM ordenes_selladas WHERE codigo_orden = ? LIMIT 1",
        [codigo]
      );
      if (!existing) {
        await db.execute(
          "INSERT INTO ordenes_selladas (codigo_orden, planta, reactor, sellada_en) VALUES (?,?,?,?)",
          [codigo, ccr.planta || "", ccr.nombre_reactor || ccr.codigo_reactor || null, nowUTC()]
        );
      }
    }

    io.emit("sample-dismissed", { id: Number(id), codigo_orden: ccr?.codigo_orden || null });
    res.json({ ok: true, codigo_orden: ccr?.codigo_orden || null, sellada: !!ccr?.codigo_orden });
  } catch (e) {
    console.error("Error en dismiss:", e.message);
    res.status(500).json({ error: "Error al confirmar muestra" });
  }
});

// Restaurar muestra: deshacer la confirmación del operador
app.post("/api/samples/:id/restore", async (req, res) => {
  const { id } = req.params;
  try {
    await db.execute(
      "UPDATE muestras SET confirmado_operador=0, confirmado_en=NULL WHERE id=?",
      [id]
    );
    io.emit("sample-restored", { id: Number(id) });
    res.json({ ok: true });
  } catch (e) {
    console.error("Error en restore:", e.message);
    res.status(500).json({ error: "Error al restaurar muestra" });
  }
});

// Obtener lista de IDs ya confirmados por el operador
app.get("/api/samples/dismissed", async (req, res) => {
  try {
    const [rows] = await db.execute(
      "SELECT id FROM muestras WHERE confirmado_operador=1"
    );
    res.json(rows.map(r => r.id));
  } catch (e) {
    res.status(500).json({ error: "Error al obtener confirmados" });
  }
});

app.get("/api/health", (req, res) => res.json({ status: "ok" }));

app.use("/api/auth",      require("./routes/auth"));
app.use("/api/samples",   require("./routes/samples"));
app.use("/api/users",     require("./routes/users"));
app.use("/api/steps",     require("./routes/steps"));
app.use("/api/ccr",       require("./routes/ccr"));
app.use("/api/chat",      require("./routes/chat"));
app.use("/api/analytics", require("./routes/analytics"));
app.use("/api/audit",     require("./routes/audit"));
app.use("/api/display",   require("./routes/display"));
app.use("/api/presence",  require("./routes/presence"));
app.use("/api/tanques",         require("./routes/tanques"));
app.use("/api/materias-primas", require("./routes/materias-primas"));
app.use("/api/analisis-varios", require("./routes/analisis-varios"));
app.use("/api/lookup",          require("./routes/lookup"));
app.use("/api/ordenes",         require("./routes/ordenes"));

// Servir frontend compilado en producción
const distPath = path.join(__dirname, "..", "frontend", "dist");
app.use(express.static(distPath));

// Catch-all: servir index.html para rutas que no sean /api/*
app.get("*", (req, res, next) => {
  if (req.path.startsWith("/api/")) return next();
  res.sendFile(path.join(distPath, "index.html"));
});

const PORT = process.env.PORT || 3100;
server.listen(PORT, () => console.log(`QC Backend corriendo en http://localhost:${PORT}`));
