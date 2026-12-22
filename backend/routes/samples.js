const express = require("express");
const jwt = require("jsonwebtoken");
const db = require("../db");
const { authMiddleware, JWT_SECRET } = require("../middleware/auth");
const { CATEGORIES } = require("../lib/categories");
const { nextTicket } = require("../lib/tickets");
const { selectPlantView } = require("../lib/plant-view");
const { analysisVerdictError, rankParams } = require("../lib/analysis-results");

const nowUTC = () => new Date().toISOString().slice(0, 19).replace("T", " ");

function normalizePlantaQuery(planta) {
  if (planta == null) return "";
  const s = Array.isArray(planta) ? planta[0] : planta;
  return String(s).trim();
}

/** Acepta solo YYYY-MM-DD (query string). */
function normalizeDateQuery(d) {
  if (d == null) return "";
  const s = String(Array.isArray(d) ? d[0] : d).trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : "";
}

// ── Desbloqueo de tickets completados (PIN de analista) ─────────────────────
const UNLOCK_TTL_S = 15 * 60;
const UNLOCK_MAX_FAILS = 5;
const UNLOCK_BLOCK_MS = 60 * 1000;
const unlockFails = new Map(); // userId → { count, blockedUntil }

function unlockBlockedFor(userId) {
  const entry = unlockFails.get(userId);
  if (!entry?.blockedUntil) return 0;
  const left = entry.blockedUntil - Date.now();
  if (left > 0) return left;
  unlockFails.delete(userId);
  return 0;
}

function registerUnlockFail(userId) {
  const entry = unlockFails.get(userId) || { count: 0, blockedUntil: 0 };
  entry.count += 1;
  if (entry.count >= UNLOCK_MAX_FAILS) {
    entry.count = 0;
    entry.blockedUntil = Date.now() + UNLOCK_BLOCK_MS;
  }
  unlockFails.set(userId, entry);
}

// ── Mapeo de estados (frontend ↔ BD) ──────────────────────────────────────
const ESTADO_MUESTRA = {
  pending: "pendiente", in_progress: "en_proceso",
  completed: "completada", rejected: "rechazada", cancelled: "cancelada",
};
const STATUS_MUESTRA = {
  pendiente: "pending", en_proceso: "in_progress",
  completada: "completed", rechazada: "rejected", cancelada: "cancelled",
};
const ESTADO_PASO = {
  pending: "pendiente", in_progress: "en_proceso",
  passed: "aprobado", failed: "fallido", skipped: "omitido",
};
const STATUS_PASO = {
  pendiente: "pending", en_proceso: "in_progress",
  aprobado: "passed", fallido: "failed", omitido: "skipped",
};

function toApiSample(r) {
  return {
    id:              r.id,
    code:            r.codigo,
    product_name:    r.nombre_producto,
    batch:           r.lote,
    description:     r.descripcion,
    status:          STATUS_MUESTRA[r.estado] || r.estado,
    attempt:         r.intento,
    fase:            r.fase || 1,
    ticket:          r.ticket || r.id,
    assigned_to:     r.asignado_a,
    created_by:      r.creado_por,
    created_at:      r.creado_en,
    updated_at:      r.actualizado_en,
    assigned_name:   r.assigned_name   || null,
    created_by_name: r.created_by_name || null,
    approval_pending: r.aprobacion_pendiente ? true : false,
    approval_result: r.aprobacion_resultado || null,
    approved_by:    r.aprobado_por     || null,
    approved_at:     r.aprobado_en     || null,
    confirmado_operador: !!r.confirmado_operador,
    confirmado_en:   r.confirmado_en   || null,
    // Campos de Registo_ccr
    codigo_orden:    r.codigo_orden    || null,
    grupo_turno:     r.grupo_turno     || null,
    numero_empleado: r.numero_empleado || null,
    nombre_empleado: r.nombre_empleado || null,
    apellido_empleado: r.apellido_empleado || null,
    planta:          r.planta          || null,
    codigo_reactor:  r.codigo_reactor  || null,
    nombre_reactor:  r.nombre_reactor  || null,
    codigo_material: r.codigo_material || null,
    nombre_material: r.nombre_material || null,
    fases:           r.fases           || null,
    comentarios:     r.comentarios     || null,
  };
}

function createSamplesRouter(T = CATEGORIES.op) {
  const router = express.Router();
  const ev = (name) => T.eventPrefix + name;

  /**
   * Cualquier analista puede trabajar cualquier ticket (dinamismo entre turnos).
   * `unclaimed`: sin dueño; `takeover`: era de otro analista y lo toma quien actúa.
   * Admin no toma tickets.
   */
  async function assertAnalystCanEdit(req, sampleId) {
    const [[sample]] = await db.execute(
      `SELECT id, asignado_a, estado FROM ${T.muestras} WHERE id=?`,
      [sampleId]
    );
    if (!sample) return { ok: false, status: 404, error: "Muestra no encontrada" };
    if (req.user?.role === "admin") return { ok: true, sample };

    const isOther = sample.asignado_a != null && Number(sample.asignado_a) !== Number(req.user.id);
    return { ok: true, sample, unclaimed: sample.asignado_a == null, takeover: isOther };
  }

  /** Solo se asigna al llegar a Análisis (no en Ingreso/Entrega). */
  function isAnalisisStepName(name = "") {
    const n = String(name)
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .trim();
    return n.includes("analisis");
  }

  /** Copia turno y grupo de lab actuales del analista al ticket (analíticas). */
  async function stampAnalystShift(userId, sampleId) {
    const [[u]] = await db.execute(
      "SELECT turno_analista, grupo_analista FROM usuarios WHERE id=?",
      [userId]
    );
    if (!u?.turno_analista && !u?.grupo_analista) return;
    await db.execute(
      `UPDATE ${T.muestras} SET turno_analista=COALESCE(?, turno_analista), grupo_analista=COALESCE(?, grupo_analista) WHERE id=?`,
      [u.turno_analista || null, u.grupo_analista || null, sampleId]
    );
  }

  /** Asigna el ticket al analista que actúa (sin dueño o tomado de otro analista). */
  async function takeTicket(req, sampleId, gate) {
    if (gate.unclaimed || gate.takeover) {
      await db.execute(`UPDATE ${T.muestras} SET asignado_a=? WHERE id=?`, [req.user.id, sampleId]);
      if (gate.takeover) {
        await db.execute(
          `INSERT INTO ${T.historial} (muestra_id, accion, estado_anterior, estado_nuevo, realizado_por, realizado_en) VALUES (?,?,?,?,?,?)`,
          [sampleId, "reasignado", gate.sample.estado, gate.sample.estado, req.user.id, nowUTC()]
        );
      }
      req.app.get("io")?.emit(ev("sample-assigned"), {
        id: Number(sampleId),
        assigned_to: Number(req.user.id),
      });
    }
    // Siempre marca el turno de lab de la sesión actual (analíticas por turno)
    await stampAnalystShift(req.user.id, sampleId);
  }

  /** Pasos que se pueden corregir tras aprobar/fallar (Ingreso es automático). */
  function isCorrectableStepName(name = "") {
    const n = String(name).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
    return !["ingreso", "toma de muestra"].includes(n);
  }

  /**
   * Un ticket completado solo se edita con un permiso de desbloqueo vigente
   * (header X-Unlock-Token, emitido por POST /:id/unlock para esa muestra y categoría).
   */
  function completedLockError(req, sample) {
    if (sample?.estado !== "completada") return null;
    const token = req.get("x-unlock-token");
    if (token) {
      try {
        const p = jwt.verify(token, JWT_SECRET);
        if (p.purpose === "unlock" && p.cat === T.id && Number(p.sampleId) === Number(sample.id)) return null;
      } catch {
        // vencido o inválido: se responde como bloqueado
      }
    }
    return "El ticket está completado y bloqueado. Desbloquéalo con el PIN de un analista para editarlo.";
  }

  /** True si la orden de la muestra ya fue terminada por el operador. */
  async function isOrdenSellada(sampleId) {
    const [[row]] = await db.execute(
      `SELECT 1 AS sellada
       FROM ${T.registro} rc
       JOIN ${T.selladas} os ON os.codigo_orden = rc.codigo_orden
       WHERE rc.muestra_id = ?
       LIMIT 1`,
      [sampleId]
    );
    return !!row;
  }

  /** Emite los pasos actuales de la muestra a todas las vistas en tiempo real. */
  async function emitStepsUpdated(req, sampleId, status) {
    const io = req.app.get("io");
    if (!io) return;
    const [rows] = await db.execute(`
      SELECT pm.id, pm.estado, pm.notas, pm.resultado_porcentaje,
             tp.nombre as step_name, tp.orden as order_index, tp.color
      FROM ${T.pasos} pm
      JOIN tipos_paso tp ON pm.tipo_paso_id = tp.id
      WHERE pm.muestra_id = ?
      ORDER BY tp.orden
    `, [sampleId]);
    io.emit(ev("sample-steps-updated"), {
      sampleId: Number(sampleId),
      status,
      steps: rows.map(r => ({
        id: r.id,
        status: STATUS_PASO[r.estado] || r.estado,
        step_name: r.step_name,
        order_index: r.order_index,
        color: r.color,
        notes: r.notas || null,
        resultado_porcentaje: r.resultado_porcentaje ?? null,
      })),
    });
  }

  /** True si Análisis ya fue tocado (en proceso / aprobado / fallido). */
  async function analisisWasTouched(sampleId) {
    const [rows] = await db.execute(
      `SELECT pm.estado, tp.nombre
       FROM ${T.pasos} pm
       JOIN tipos_paso tp ON pm.tipo_paso_id = tp.id
       WHERE pm.muestra_id = ?`,
      [sampleId]
    );
    const step = rows.find((r) => isAnalisisStepName(r.nombre));
    if (!step) return false;
    return ["en_proceso", "aprobado", "fallido"].includes(step.estado);
  }

  function toApiStep(r) {
    return {
      id:               r.id,
      sample_id:        r.muestra_id,
      status:           STATUS_PASO[r.estado] || r.estado,
      step_name:        r.step_name,
      step_description: r.step_description || null,
      order_index:      r.order_index,
      color:            r.color,
      notes:            r.notas || null,
      resultado_porcentaje: r.resultado_porcentaje ?? null,
      updated_by:       r.actualizado_por || null,
      started_at:       r.iniciado_en     || null,
      completed_at:     r.completado_en   || null,
      created_at:       r.creado_en       || null,
      updated_by_name:  r.updated_by_name || null,
    };
  }

  async function getSteps(sampleId, full = false) {
    const [rows] = await db.execute(`
      SELECT pm.id, pm.muestra_id, pm.estado, pm.notas, pm.resultado_porcentaje, pm.actualizado_por,
             pm.iniciado_en, pm.completado_en, pm.creado_en,
             tp.nombre as step_name,
             ${full ? "tp.descripcion as step_description," : ""}
             tp.orden as order_index, tp.color
             ${full ? ", u.nombre as updated_by_name" : ""}
      FROM ${T.pasos} pm
      JOIN tipos_paso tp ON pm.tipo_paso_id = tp.id
      ${full ? "LEFT JOIN usuarios u ON pm.actualizado_por = u.id" : ""}
      WHERE pm.muestra_id = ?
      ORDER BY tp.orden
    `, [sampleId]);
    return rows.map(toApiStep);
  }

  async function getStepsForSamples(sampleIds) {
    if (!sampleIds.length) return {};
    const placeholders = sampleIds.map(() => "?").join(",");
    const [rows] = await db.execute(`
      SELECT pm.id, pm.muestra_id, pm.estado, pm.notas, pm.resultado_porcentaje, pm.actualizado_por,
             pm.iniciado_en, pm.completado_en, pm.creado_en,
             tp.nombre as step_name, tp.orden as order_index, tp.color
      FROM ${T.pasos} pm
      JOIN tipos_paso tp ON pm.tipo_paso_id = tp.id
      WHERE pm.muestra_id IN (${placeholders})
      ORDER BY pm.muestra_id, tp.orden
    `, sampleIds);
    const map = {};
    for (const row of rows) {
      if (!map[row.muestra_id]) map[row.muestra_id] = [];
      map[row.muestra_id].push(toApiStep(row));
    }
    return map;
  }

  // ── STATS por analista (solo admin) ───────────────────────────────────────
  router.get("/analyst-stats/:analystId", authMiddleware(["admin"]), async (req, res) => {
    try {
      const { analystId } = req.params;

      const [[counts]] = await db.execute(`
        SELECT
          COUNT(*)                                                          AS total,
          SUM(m.estado = 'completada')                                      AS completed,
          SUM(m.estado = 'rechazada')                                       AS rejected,
          SUM(m.estado = 'en_proceso')                                      AS in_progress,
          SUM(m.estado = 'pendiente')                                       AS pending,
          SUM(m.estado = 'cancelada')                                       AS cancelled,
          SUM(m.intento > 1)                                                AS retried,
          ROUND(AVG(CASE WHEN m.estado = 'completada'
            THEN TIMESTAMPDIFF(MINUTE, m.creado_en, m.actualizado_en) END)) AS avg_minutes
        FROM ${T.muestras} m
        WHERE m.asignado_a = ?
      `, [analystId]);

      const [byTurno] = await db.execute(`
        SELECT rc.grupo_turno AS turno, COUNT(*) AS count
        FROM ${T.muestras} m
        JOIN ${T.registro} rc ON rc.muestra_id = m.id
        WHERE m.asignado_a = ? AND rc.grupo_turno IS NOT NULL
        GROUP BY rc.grupo_turno
        ORDER BY count DESC
      `, [analystId]);

      const completed = Number(counts.completed) || 0;
      const rejected  = Number(counts.rejected)  || 0;
      const approval_rate = (completed + rejected) > 0
        ? Math.round((completed / (completed + rejected)) * 100)
        : null;

      res.json({
        total:       Number(counts.total)       || 0,
        completed,
        rejected,
        in_progress: Number(counts.in_progress) || 0,
        pending:     Number(counts.pending)     || 0,
        cancelled:   Number(counts.cancelled)   || 0,
        retried:     Number(counts.retried)     || 0,
        approval_rate,
        avg_minutes: counts.avg_minutes != null ? Number(counts.avg_minutes) : null,
        by_turno:    byTurno,
      });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: "Error del servidor" });
    }
  });

  // ── Conteo de tickets activos (pestañas de categoría del Dashboard) ─────────
  router.get("/active-count", authMiddleware(["admin", "analyst"]), async (req, res) => {
    try {
      const [[row]] = await db.execute(
        `SELECT SUM(estado <> 'rechazada') AS count,
                SUM(estado = 'pendiente') AS pending,
                SUM(estado = 'en_proceso') AS in_progress,
                SUM(estado <> 'rechazada' AND asignado_a IS NULL) AS unassigned,
                SUM(asignado_a IS NULL) AS unassigned_open
         FROM \`${T.muestras}\` WHERE estado IN ('pendiente', 'en_proceso', 'rechazada')`
      );
      res.json({
        count: Number(row?.count) || 0,
        pending: Number(row?.pending) || 0,
        in_progress: Number(row?.in_progress) || 0,
        unassigned: Number(row?.unassigned) || 0,
        // Con rechazados: tickets abiertos que nadie ha tomado (contador del menú)
        unassigned_open: Number(row?.unassigned_open) || 0,
      });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: "Error del servidor" });
    }
  });

  // ── Parámetros de análisis más usados (sugerencias al capturar) ─────────────
  router.get("/result-params", authMiddleware(["admin", "analyst"]), async (req, res) => {
    try {
      const material = typeof req.query.material === "string" ? req.query.material.trim().slice(0, 40) : "";
      const baseSql = `
        SELECT h.notas
        FROM ${T.historial} h
        JOIN ${T.muestras} m ON m.id = h.muestra_id
        WHERE h.accion IN ('paso_actualizado', 'resultado_corregido')
          AND h.nombre_paso LIKE '%lisis%' AND h.notas LIKE '%=%'`;
      const [materialRows] = material
        ? await db.execute(`${baseSql} AND m.lote = ? ORDER BY h.id DESC LIMIT 300`, [material])
        : [[]];
      const [generalRows] = await db.execute(`${baseSql} ORDER BY h.id DESC LIMIT 1500`);
      const materialParams = rankParams(materialRows, { limit: 40, latestFirst: true });
      const own = new Set(materialParams.map((p) => p.toUpperCase()));
      const others = rankParams(generalRows, { limit: 60 }).filter((p) => !own.has(p.toUpperCase())).slice(0, 20);
      res.json({ material: materialParams, others });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: "Error del servidor" });
    }
  });

  // ── CREAR muestra (público, sin auth) ──────────────────────────────────────
  router.post("/", async (req, res) => {
    try {
      const { product_name, batch, description, assigned_to } = req.body;
      if (!product_name) return res.status(400).json({ error: "Nombre de producto requerido" });

      const year = new Date().getFullYear();
      const ticket = await nextTicket(T);
      const [result] = await db.execute(
        `INSERT INTO ${T.muestras} (codigo, nombre_producto, lote, descripcion, asignado_a, creado_por, creado_en, ticket) VALUES (?,?,?,?,?,?,?,?)`,
        [`MCA-${year}-000`, product_name, batch || null, description || null, assigned_to || null, null, nowUTC(), ticket]
      );
      const sampleId = result.insertId;
      const code = `MCA-${year}-${String(sampleId).padStart(3, "0")}`;
      await db.execute(`UPDATE ${T.muestras} SET codigo=? WHERE id=?`, [code, sampleId]);

      const [stepTypes] = await db.execute("SELECT id, nombre FROM tipos_paso WHERE activo=1 ORDER BY orden");
      if (stepTypes.length) {
        const values = stepTypes.map(st => [sampleId, st.id]);
        await db.query(`INSERT INTO ${T.pasos} (muestra_id, tipo_paso_id) VALUES ?`, [values]);
        const ingreso = stepTypes.find(st => st.nombre === "Ingreso");
        if (ingreso) {
          await db.execute(
            `UPDATE ${T.pasos} SET estado='aprobado', completado_en=? WHERE muestra_id=? AND tipo_paso_id=?`,
            [nowUTC(), sampleId, ingreso.id]
          );
        }
      }

      await db.execute(
        `INSERT INTO ${T.historial} (muestra_id, accion, estado_nuevo, realizado_por, realizado_en) VALUES (?,?,?,?,?)`,
        [sampleId, "muestra_creada", "pendiente", null, nowUTC()]
      );

      const [[sample]] = await db.execute(`SELECT * FROM ${T.muestras} WHERE id=?`, [sampleId]);
      const steps = await getSteps(sampleId);

      res.status(201).json({ ...toApiSample(sample), steps });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: "Error al crear muestra" });
    }
  });

  // ── PÚBLICO: listar muestras ───────────────────────────────────────────────
  router.get("/public", async (req, res) => {
    try {
      const { search, status, planta: plantaRaw, date_from: dateFromRaw, date_to: dateToRaw } = req.query;
      const planta = normalizePlantaQuery(plantaRaw);
      const dateFrom = normalizeDateQuery(dateFromRaw);
      const dateTo = normalizeDateQuery(dateToRaw);
      const orden = String(req.query.orden || "").trim();
      if (orden.length > 40) return res.json([]);
      let query = `
        SELECT m.*, u.nombre as assigned_name,
               rc.codigo_orden, rc.grupo_turno, rc.numero_empleado,
               rc.nombre_empleado, rc.apellido_empleado,
               rc.planta, rc.codigo_reactor, rc.nombre_reactor,
               rc.codigo_material, rc.nombre_material, rc.fases, rc.comentarios
        FROM ${T.muestras} m
        LEFT JOIN usuarios u ON m.asignado_a = u.id
        LEFT JOIN ${T.registro} rc ON rc.muestra_id = m.id
        WHERE 1=1
      `;
  const params = [];
      if (status && status !== "all") {
        query += " AND m.estado = ?";
        params.push(ESTADO_MUESTRA[status] || status);
      }
      if (planta) {
        query += " AND UPPER(TRIM(rc.planta)) = UPPER(?)";
        params.push(planta);
      }
      if (orden) {
        query += " AND rc.codigo_orden = ?";
        params.push(orden);
      }
      if (dateFrom) {
        query += " AND DATE(m.creado_en) >= ?";
        params.push(dateFrom);
      }
      if (dateTo) {
        query += " AND DATE(m.creado_en) <= ?";
        params.push(dateTo);
      }
      if (search) {
        query += " AND (MATCH(m.nombre_producto, m.lote, m.codigo) AGAINST(? IN BOOLEAN MODE) OR rc.codigo_reactor LIKE ?)";
        params.push(`${search}*`, `%${search}%`);
      }
      query += " ORDER BY COALESCE(m.actualizado_en, m.creado_en) DESC, m.id DESC";

      const [samples] = await db.execute(query, params);
      let list = samples.map(toApiSample);
      // vista=activas (vista de planta): solo los grupos que el operador ve, sin el historial confirmado
      if (req.query.vista === "activas") list = selectPlantView(list, { focus: req.query.focus });
      // vista=historial (PublicHistory): no usa los pasos, que son lo más pesado de la respuesta
      if (req.query.vista === "historial") return res.json(list);
      const stepsMap = await getStepsForSamples(list.map(s => s.id));
      const result = list.map(s => ({ ...s, steps: stepsMap[s.id] || [] }));

      res.json(result);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: "Error del servidor" });
    }
  });

  // ── PÚBLICO: buscar ticket u orden (home del operador) ────────────────────
  router.get("/public/lookup", async (req, res) => {
    try {
      const q = String(req.query.q || "").replace(/[#\s]/g, "").trim();
      if (!q) return res.json([]);

      const like = `${q}%`;
      const n = /^\d+$/.test(q) ? Number(q) : null;
      // Se busca por el ticket visible, no por el id interno (ya no coinciden)
      const ticketExpr = "COALESCE(NULLIF(m.ticket, 0), m.id)";
      const where = [
        `CAST(${ticketExpr} AS CHAR) LIKE ?`,
        "rc.codigo_orden LIKE ?",
      ];
      const params = [like, like];
      if (T.kind === "micro") {
        // El lote va en codigo_reactor
        where.push("rc.codigo_reactor LIKE ?");
        params.push(like);
      }
      if (n != null && Number.isFinite(n)) {
        where.push(`${ticketExpr} = ?`);
        params.push(n);
      }

      const [rows] = await db.execute(`
        SELECT m.id, m.ticket, m.estado, m.fase, m.creado_en, m.actualizado_en, m.confirmado_operador,
               rc.codigo_orden, rc.planta, rc.nombre_material, rc.nombre_reactor,
               rc.codigo_reactor, rc.nombre_empleado, rc.apellido_empleado
        FROM ${T.muestras} m
        LEFT JOIN ${T.registro} rc ON rc.muestra_id = m.id
        WHERE ${where.join(" OR ")}
        ORDER BY
          CASE
            WHEN ${ticketExpr} = ? THEN 0
            WHEN rc.codigo_orden = ? THEN 1
            WHEN CAST(${ticketExpr} AS CHAR) LIKE ? THEN 2
            ELSE 3
          END,
          CASE WHEN CAST(${ticketExpr} AS CHAR) LIKE ? THEN ${ticketExpr} END ASC,
          COALESCE(m.actualizado_en, m.creado_en) DESC,
          m.id DESC
        LIMIT 80
      `, [...params, n ?? -1, q, like, like]);

      // Una fila por orden (o ticket suelto) en el lugar de su primera coincidencia,
      // con la etapa más reciente: decide si la orden sigue en la planta o ya está en el historial.
      const byKey = new Map();
      for (const r of rows) {
        const ticket = r.ticket || r.id;
        const key = `${String(r.planta || "").toUpperCase()}|${r.codigo_orden || ticket}`;
        const prev = byKey.get(key);
        if (prev && Number(prev.fase || 1) >= Number(r.fase || 1)) continue;
        byKey.set(key, r);
      }
      const out = [...byKey.values()].slice(0, 8).map((r) => ({
        id: r.id,
        ticket: r.ticket || r.id,
        codigo_orden: r.codigo_orden || null,
        planta: r.planta || null,
        material: r.nombre_material || null,
        reactor: r.nombre_reactor || r.codigo_reactor || null,
        status: STATUS_MUESTRA[r.estado] || r.estado,
        fase: r.fase || 1,
        operador: [r.nombre_empleado, r.apellido_empleado].filter(Boolean).join(" ") || null,
        historial: !!r.confirmado_operador && ["completada", "rechazada", "cancelada"].includes(r.estado),
      }));
      res.json(out);
    } catch (e) {
      console.error("lookup:", e);
      res.status(500).json({ error: "Error del servidor" });
    }
  });

  // ── AUTENTICADO: listar todas las muestras ────────────────────────────────
  // `vista=activas`: todo menos completadas + cuántas completadas hay (`{ samples, completed }`).
  // `vista=completadas`: solo completadas. Sin `vista`: la lista completa.
  router.get("/", authMiddleware(["admin", "analyst"]), async (req, res) => {
    try {
      const { status, search, assigned_to, vista, planta: plantaRaw, date_from: dateFromRaw, date_to: dateToRaw } = req.query;
      const planta = normalizePlantaQuery(plantaRaw);
      const dateFrom = normalizeDateQuery(dateFromRaw);
      const dateTo = normalizeDateQuery(dateToRaw);
      let where = "WHERE 1=1";
      const params = [];
      if (status && status !== "all") {
        where += " AND m.estado = ?";
        params.push(ESTADO_MUESTRA[status] || status);
      }
      if (assigned_to) {
        where += " AND m.asignado_a = ?";
        params.push(assigned_to);
      }
      if (planta) {
        where += " AND UPPER(TRIM(rc.planta)) = UPPER(?)";
        params.push(planta);
      }
      if (dateFrom) {
        where += " AND DATE(m.creado_en) >= ?";
        params.push(dateFrom);
      }
      if (dateTo) {
        where += " AND DATE(m.creado_en) <= ?";
        params.push(dateTo);
      }
      if (search) {
        const like = `%${search}%`;
        where += ` AND (m.nombre_producto LIKE ? OR m.codigo LIKE ? OR rc.codigo_orden LIKE ? OR rc.nombre_material LIKE ? OR rc.codigo_material LIKE ? OR rc.codigo_reactor LIKE ?)`;
        params.push(like, like, like, like, like, like);
      }
      const soloVista =
        vista === "activas" ? " AND NOT (m.estado <=> 'completada')" :
        vista === "completadas" ? " AND m.estado = 'completada'" : "";

      const [samples] = await db.execute(`
        SELECT m.*, u.nombre as assigned_name, c.nombre as created_by_name,
               jt.nombre as jt_name,
               rc.codigo_orden, rc.grupo_turno, rc.numero_empleado,
               rc.nombre_empleado, rc.apellido_empleado,
               rc.planta, rc.codigo_reactor, rc.nombre_reactor,
               rc.codigo_material, rc.nombre_material, rc.fases, rc.comentarios
        FROM ${T.muestras} m
        LEFT JOIN usuarios u ON m.asignado_a = u.id
        LEFT JOIN usuarios c ON m.creado_por = c.id
        LEFT JOIN usuarios jt ON m.aprobado_por = jt.id
        LEFT JOIN ${T.registro} rc ON rc.muestra_id = m.id
        ${where}${soloVista}
        ORDER BY m.creado_en DESC, m.id DESC
      `, params);
      const stepsMap = await getStepsForSamples(samples.map(s => s.id));
      const result = samples.map(s => ({ ...toApiSample(s), approved_by_name: s.jt_name || null, steps: stepsMap[s.id] || [] }));
      if (vista !== "activas") return res.json(result);

      const [[done]] = await db.execute(`
        SELECT COUNT(*) AS total, SUM(m.asignado_a = ?) AS mine
        FROM ${T.muestras} m
        LEFT JOIN ${T.registro} rc ON rc.muestra_id = m.id
        ${where} AND m.estado = 'completada'
      `, [req.user.id, ...params]);
      res.json({ samples: result, completed: { total: Number(done.total) || 0, mine: Number(done.mine) || 0 } });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: "Error del servidor" });
    }
  });

  /**
   * Reconstruye los intentos de una muestra desde su historial: el reintento
   * borra las notas de los pasos, así que el historial es la única fuente.
   * `currentSteps` (pasos actuales) completa el último intento.
   */
  function buildAttempts(sample, historyRows, currentSteps = []) {
    const newAttempt = (n, startedAt) => ({
      attempt: n, started_at: startedAt, ended_at: null, steps: new Map(), corrected: new Set(), events: [],
    });
    const attempts = [newAttempt(1, sample.creado_en || null)];
    for (const r of historyRows) {
      const cur = attempts[attempts.length - 1];
      const event = {
        action: r.accion,
        step_name: r.nombre_paso || null,
        status: STATUS_PASO[r.estado_nuevo] || STATUS_MUESTRA[r.estado_nuevo] || r.estado_nuevo || null,
        prev_status: STATUS_PASO[r.estado_anterior] || STATUS_MUESTRA[r.estado_anterior] || r.estado_anterior || null,
        notes: r.notas || null,
        at: r.realizado_en,
        // Edición de ticket (jefe de turno / gerente): quién la hizo queda a la vista como evidencia
        ...(r.accion === "ticket_editado" && { by: { name: r.por_nombre || null, role: r.por_rol || null } }),
      };
      if (r.accion === "reintento_iniciado") {
        cur.ended_at = r.realizado_en;
        cur.events.push(event);
        attempts.push(newAttempt(cur.attempt + 1, r.realizado_en));
        continue;
      }
      cur.events.push(event);
      if (r.accion === "paso_actualizado" && r.nombre_paso) {
        // Último estado de cada paso dentro del intento (un "Restablecer" anula el fallo previo)
        cur.steps.set(r.nombre_paso, { estado: r.estado_nuevo, notas: r.notas, at: r.realizado_en });
      }
      if (r.accion === "resultado_corregido" && r.nombre_paso) {
        // Reemplaza el texto; si además volteó el estado, también estado y fecha
        const prev = cur.steps.get(r.nombre_paso);
        const flipped = r.estado_nuevo && r.estado_nuevo !== prev?.estado;
        cur.steps.set(r.nombre_paso, {
          estado: r.estado_nuevo || prev?.estado,
          notas: r.notas,
          at: flipped || !prev ? r.realizado_en : prev.at,
        });
        cur.corrected.add(r.nombre_paso);
      }
    }
    const total = Math.max(attempts.length, Number(sample.intento) || 1);
    while (attempts.length < total) attempts.push(newAttempt(attempts.length + 1, null));

    const lastStatus = {
      completada: "passed", rechazada: "failed", cancelada: "cancelled",
    }[sample.estado] || "in_progress";
    const stepOrder = new Map(currentSteps.map((s, i) => [s.step_name, s.order_index ?? i]));

    return attempts.map((a, i) => {
      const isLast = i === attempts.length - 1;
      const historySteps = [...a.steps.entries()].map(([step_name, s]) => ({
        step_name,
        status: STATUS_PASO[s.estado] || s.estado,
        notes: s.notas || null,
        resultado_porcentaje: null,
        at: s.at,
        corrected: a.corrected.has(step_name),
      }));
      const steps = isLast && currentSteps.length
        ? currentSteps.map((s) => ({
            step_name: s.step_name,
            status: s.status,
            notes: s.notes || null,
            resultado_porcentaje: s.resultado_porcentaje ?? null,
            at: s.completed_at || s.started_at || null,
            corrected: a.corrected.has(s.step_name),
          }))
        : historySteps.sort((x, y) => (stepOrder.get(x.step_name) ?? 99) - (stepOrder.get(y.step_name) ?? 99));
      return {
        attempt: a.attempt,
        status: isLast ? lastStatus : "failed",
        started_at: a.started_at,
        ended_at: a.ended_at,
        failures: historySteps
          .filter((s) => s.status === "failed")
          .map((s) => ({ step_name: s.step_name, notes: s.notes, at: s.at })),
        steps,
        events: a.events,
      };
    });
  }

  async function getHistoryRows(sampleIds) {
    if (!sampleIds.length) return {};
    const [rows] = await db.execute(
      `SELECT h.muestra_id, h.accion, h.nombre_paso, h.estado_anterior, h.estado_nuevo, h.notas, h.realizado_en,
              u.nombre AS por_nombre, u.rol AS por_rol
       FROM ${T.historial} h
       LEFT JOIN usuarios u ON u.id = h.realizado_por
       WHERE h.muestra_id IN (${sampleIds.map(() => "?").join(",")})
       ORDER BY h.realizado_en, h.id`,
      sampleIds
    );
    const map = {};
    for (const r of rows) (map[r.muestra_id] ||= []).push(r);
    return map;
  }

  const parseId = (raw) => {
    const id = Number(raw);
    return Number.isInteger(id) && id > 0 ? id : null;
  };

  // ── PÚBLICO: intentos de una etapa (reconstruidos desde el historial) ─────
  router.get("/public/:id/attempts", async (req, res) => {
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: "ID inválido" });
    try {
      const [[sample]] = await db.execute(
        `SELECT id, intento, estado, creado_en FROM ${T.muestras} WHERE id=?`, [id]
      );
      if (!sample) return res.status(404).json({ error: "Muestra no encontrada" });
      const history = await getHistoryRows([id]);
      const steps = await getSteps(id);
      res.json(buildAttempts(sample, history[id] || [], steps));
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: "Error del servidor" });
    }
  });

  // ── PÚBLICO: trazabilidad completa de la orden de una muestra ─────────────
  router.get("/public/:id/trace", async (req, res) => {
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: "ID inválido" });
    try {
      const [[reg]] = await db.execute(
        `SELECT codigo_orden FROM ${T.registro} WHERE muestra_id=? LIMIT 1`, [id]
      );
      const codigoOrden = reg?.codigo_orden || null;

      const [samples] = await db.execute(
        `SELECT m.*, rc.codigo_orden, rc.grupo_turno, rc.numero_empleado,
                rc.nombre_empleado, rc.apellido_empleado,
                rc.planta, rc.codigo_reactor, rc.nombre_reactor,
                rc.codigo_material, rc.nombre_material, rc.fases, rc.comentarios
         FROM ${T.muestras} m
         LEFT JOIN ${T.registro} rc ON rc.muestra_id = m.id
         WHERE ${codigoOrden ? "rc.codigo_orden = ?" : "m.id = ?"}
         ORDER BY m.fase, m.creado_en, m.id`,
        [codigoOrden || id]
      );
      if (!samples.length) return res.status(404).json({ error: "Muestra no encontrada" });

      const ids = samples.map((s) => s.id);
      const [stepsMap, history, [chatRows], [selladaRows]] = await Promise.all([
        getStepsForSamples(ids),
        getHistoryRows(ids),
        db.execute(
          `SELECT muestra_id, sender_role, sender_name, body, created_at FROM ${T.chat}
           WHERE muestra_id IN (${ids.map(() => "?").join(",")}) ORDER BY created_at, id`,
          ids
        ),
        codigoOrden
          ? db.execute(`SELECT sellada_en FROM ${T.selladas} WHERE codigo_orden=? LIMIT 1`, [codigoOrden])
          : Promise.resolve([[]]),
      ]);

      const chatBySample = {};
      for (const m of chatRows) {
        (chatBySample[m.muestra_id] ||= []).push({
          sender_role: m.sender_role,
          ...(m.sender_role === "gerente" && { sender_name: m.sender_name }),
          body: m.body,
          created_at: m.created_at,
        });
      }

      const first = samples[0];
      res.json({
        codigo_orden: codigoOrden,
        planta: first.planta || null,
        codigo_reactor: first.codigo_reactor || null,
        nombre_reactor: first.nombre_reactor || null,
        codigo_material: first.codigo_material || null,
        nombre_material: first.nombre_material || first.nombre_producto || null,
        sellada_en: selladaRows[0]?.sellada_en || null,
        phases: samples.map((s) => {
          const steps = stepsMap[s.id] || [];
          return {
            ...toApiSample(s),
            steps,
            attempts: buildAttempts(s, history[s.id] || [], steps),
            chat: chatBySample[s.id] || [],
          };
        }),
      });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: "Error del servidor" });
    }
  });

  // ── PÚBLICO: obtener muestra por código ───────────────────────────────────
  router.get("/public/:code", async (req, res) => {
    try {
      const [rows] = await db.execute(`
        SELECT m.*, u.nombre as assigned_name
        FROM ${T.muestras} m
        LEFT JOIN usuarios u ON m.asignado_a = u.id
        WHERE m.codigo = ?
      `, [req.params.code.toUpperCase()]);

      if (!rows.length) return res.status(404).json({ error: "Muestra no encontrada" });
      const steps = await getSteps(rows[0].id, true);
      res.json({ ...toApiSample(rows[0]), steps });
    } catch (e) {
      res.status(500).json({ error: "Error del servidor" });
    }
  });

  // ── REASIGNAR tickets a otro analista o liberarlos al dashboard (sin dueño) ──
  // Liberar: body.unassign=true o to_analyst_id=null → asignado_a=NULL (pool del dashboard).
  // Debe ir antes de "/:id".
  router.post("/reassign", authMiddleware(["admin", "analyst"]), async (req, res) => {
    try {
      const { normalizePin } = require("../middleware/pins");
      const pin = normalizePin(req.body.pin);
      const unassign = !!req.body.unassign
        || req.body.to_analyst_id === null
        || req.body.to_analyst_id === ""
        || req.body.to_analyst_id === "unassigned";
      const toAnalystId = unassign ? null : Number(req.body.to_analyst_id);
      const allMine = !!req.body.all_mine;
      let sampleIds = Array.isArray(req.body.sample_ids)
        ? req.body.sample_ids.map(Number).filter((n) => Number.isFinite(n) && n > 0)
        : [];

      if (!pin) return res.status(400).json({ error: "Ingresa tu PIN para confirmar" });
      if (!unassign && (!Number.isFinite(toAnalystId) || toAnalystId <= 0)) {
        return res.status(400).json({ error: "Selecciona el analista destino o «Sin asignar»" });
      }

      const [[me]] = await db.execute(
        "SELECT id, contrasena, rol FROM usuarios WHERE id=? AND activo=1",
        [req.user.id]
      );
      if (!me || String(me.contrasena) !== pin) {
        return res.status(401).json({ error: "PIN incorrecto" });
      }

      let target = null;
      if (!unassign) {
        const [[row]] = await db.execute(
          "SELECT id, nombre FROM usuarios WHERE id=? AND rol='analista' AND activo=1",
          [toAnalystId]
        );
        if (!row) return res.status(400).json({ error: "Analista destino no válido" });
        target = row;
      }

      if (allMine || sampleIds.length === 0) {
        const [mine] = await db.execute(
          `SELECT id FROM ${T.muestras}
           WHERE asignado_a = ?
             AND estado IN ('pendiente','en_proceso','rechazada')`,
          [req.user.id]
        );
        sampleIds = mine.map((r) => r.id);
        if (allMine && sampleIds.length === 0) {
          return res.status(400).json({ error: "No tienes tickets activos para reasignar" });
        }
      }

      if (!sampleIds.length) {
        return res.status(400).json({ error: "Selecciona al menos un ticket" });
      }

      const placeholders = sampleIds.map(() => "?").join(",");
      const [rows] = await db.execute(
        `SELECT id, asignado_a, estado, ticket FROM ${T.muestras} WHERE id IN (${placeholders})`,
        sampleIds
      );

      if (!rows.length) return res.status(404).json({ error: "No se encontraron tickets" });

      const allowed = [];
      const skipped = [];
      for (const s of rows) {
        if (["completada", "cancelada"].includes(s.estado)) {
          skipped.push({ id: s.id, reason: "cerrado" });
          continue;
        }
        if (unassign) {
          if (s.asignado_a == null) {
            skipped.push({ id: s.id, reason: "ya_sin_asignar" });
            continue;
          }
        } else if (Number(s.asignado_a) === toAnalystId) {
          skipped.push({ id: s.id, reason: "ya_asignado" });
          continue;
        }
        allowed.push(s);
      }

      if (!allowed.length) {
        return res.status(400).json({
          error: unassign
            ? "Esos tickets ya están cerrados o ya estaban sin asignar"
            : "Esos tickets ya están cerrados o ya pertenecen a ese analista",
        });
      }

      const ids = allowed.map((s) => s.id);
      const ph = ids.map(() => "?").join(",");
      await db.execute(
        `UPDATE ${T.muestras} SET asignado_a=?, actualizado_en=CURRENT_TIMESTAMP WHERE id IN (${ph})`,
        [toAnalystId, ...ids]
      );
      if (!unassign) {
        for (const id of ids) await stampAnalystShift(toAnalystId, id);
      }

      const now = nowUTC();
      const accion = unassign ? "liberado" : "reasignado";
      for (const s of allowed) {
        await db.execute(
          `INSERT INTO ${T.historial} (muestra_id, accion, estado_anterior, estado_nuevo, realizado_por, realizado_en) VALUES (?,?,?,?,?,?)`,
          [s.id, accion, s.estado, s.estado, req.user.id, now]
        );
      }

      const io = req.app.get("io");
      if (io) {
        for (const id of ids) {
          io.emit(ev("sample-assigned"), { id: Number(id), assigned_to: toAnalystId });
        }
        io.emit(ev("display-changed"), { reason: unassign ? "unassign" : "reassign", count: ids.length });
      }

      res.json({
        success: true,
        reassigned: ids.length,
        unassigned: unassign,
        skipped: skipped.length,
        to_analyst_id: toAnalystId,
        to_analyst_name: unassign ? null : target.nombre,
        sample_ids: ids,
      });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: "Error del servidor" });
    }
  });

  // ── AUTENTICADO: fases de una muestra por codigo_orden ──────────────────────
  router.get("/:id/phases", authMiddleware(["admin", "analyst"]), async (req, res) => {
    try {
      const [[base]] = await db.execute(
        `SELECT rc.codigo_orden
         FROM ${T.registro} rc
         WHERE rc.muestra_id = ?`,
        [req.params.id]
      );

      if (!base || !base.codigo_orden) {
        return res.json([]);
      }

      const [rows] = await db.execute(
        `SELECT m.*, u.nombre as assigned_name, c.nombre as created_by_name,
                rc.codigo_orden, rc.grupo_turno, rc.numero_empleado,
                rc.nombre_empleado, rc.apellido_empleado,
                rc.planta, rc.codigo_reactor, rc.nombre_reactor,
                rc.codigo_material, rc.nombre_material, rc.fases, rc.comentarios
         FROM ${T.muestras} m
         JOIN ${T.registro} rc ON rc.muestra_id = m.id
         LEFT JOIN usuarios u ON m.asignado_a = u.id
         LEFT JOIN usuarios c ON m.creado_por = c.id
         WHERE rc.codigo_orden = ?
         ORDER BY COALESCE(m.fase, 1) ASC, COALESCE(m.intento, 1) ASC, m.creado_en ASC`,
        [base.codigo_orden]
      );

      const stepsMap = await getStepsForSamples(rows.map(r => r.id));
      const phases = rows.map(r => ({
        ...toApiSample(r),
        steps: stepsMap[r.id] || [],
      }));

      res.json(phases);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: "Error del servidor" });
    }
  });

  // ── AUTENTICADO: obtener muestra por ID ───────────────────────────────────
  router.get("/:id", authMiddleware(["admin", "analyst"]), async (req, res) => {
    try {
      const [rows] = await db.execute(`
        SELECT m.*, u.nombre as assigned_name, c.nombre as created_by_name,
               rc.codigo_orden, rc.grupo_turno, rc.numero_empleado,
               rc.nombre_empleado, rc.apellido_empleado,
               rc.planta, rc.codigo_reactor, rc.nombre_reactor,
               rc.codigo_material, rc.nombre_material, rc.fases, rc.comentarios
        FROM ${T.muestras} m
        LEFT JOIN usuarios u ON m.asignado_a = u.id
        LEFT JOIN usuarios c ON m.creado_por = c.id
        LEFT JOIN ${T.registro} rc ON rc.muestra_id = m.id
        WHERE m.id = ?
      `, [req.params.id]);

      if (!rows.length) return res.status(404).json({ error: "Muestra no encontrada" });
      const steps = await getSteps(rows[0].id, true);
      const orden_sellada = await isOrdenSellada(rows[0].id);
      res.json({ ...toApiSample(rows[0]), steps, orden_sellada });
    } catch (e) {
      res.status(500).json({ error: "Error del servidor" });
    }
  });

  // ── ACTUALIZAR datos de la muestra ────────────────────────────────────────
  router.put("/:id", authMiddleware(["admin", "analyst"]), async (req, res) => {
    try {
      const gate = await assertAnalystCanEdit(req, req.params.id);
      if (!gate.ok) return res.status(gate.status).json({ error: gate.error });

      const { product_name, batch, description, assigned_to, status } = req.body;

      let nextAssigned = assigned_to !== undefined ? assigned_to : null;
      if (req.user.role === "analyst" && assigned_to !== undefined && assigned_to !== null) {
        if (Number(assigned_to) !== Number(req.user.id)) {
          return res.status(403).json({ error: "No puedes asignar el ticket a otro analista" });
        }
        nextAssigned = req.user.id;
      }

      const estadoDB = status ? (ESTADO_MUESTRA[status] || status) : null;
      await db.execute(`
        UPDATE ${T.muestras}
        SET nombre_producto=COALESCE(?,nombre_producto), lote=COALESCE(?,lote),
            descripcion=COALESCE(?,descripcion), asignado_a=COALESCE(?,asignado_a),
            estado=COALESCE(?,estado), actualizado_en=CURRENT_TIMESTAMP
        WHERE id=?
      `, [product_name ?? null, batch ?? null, description ?? null, nextAssigned, estadoDB, req.params.id]);

      // No auto-claim aquí: la asignación ocurre al actualizar el paso Análisis
      const io = req.app.get("io");
      if (io) {
        if (status) {
          io.emit(ev("sample-status-changed"), { id: Number(req.params.id), status });
        }
        // Asignación explícita: refrescar contadores del sidebar
        if (assigned_to !== undefined) {
          const assignedId =
            nextAssigned != null
              ? Number(nextAssigned)
              : null;
          io.emit(ev("sample-assigned"), {
            id: Number(req.params.id),
            assigned_to: assignedId,
          });
        }
      }

      res.json({ success: true });
    } catch (e) {
      res.status(500).json({ error: "Error del servidor" });
    }
  });

  // ── ACTUALIZAR estado de un paso ──────────────────────────────────────────
  router.put("/:id/steps/:stepId", authMiddleware(["admin", "analyst"]), async (req, res) => {
    try {
      const gate = await assertAnalystCanEdit(req, req.params.id);
      if (!gate.ok) return res.status(gate.status).json({ error: gate.error });
      const lockError = completedLockError(req, gate.sample);
      if (lockError) return res.status(423).json({ error: lockError, locked: true });

      const { status, notes } = req.body;
      const resultado_porcentaje = (req.body.resultado_porcentaje !== null && req.body.resultado_porcentaje !== undefined && req.body.resultado_porcentaje !== "")
        ? req.body.resultado_porcentaje
        : null;
      const validStatuses = ["pending", "in_progress", "passed", "failed"];
      if (!validStatuses.includes(status)) return res.status(400).json({ error: "Estado inválido" });

      if (resultado_porcentaje !== null) {
        const pct = Number(resultado_porcentaje);
        if (isNaN(pct) || pct < 0 || pct > 500) {
          return res.status(400).json({ error: "El resultado debe ser un número entre 0 y 500" });
        }
      }

      const estadoDB = ESTADO_PASO[status];

      // Obtener paso actual con su orden
      const [stepRows] = await db.execute(`
        SELECT pm.id, tp.orden as order_index FROM ${T.pasos} pm
        JOIN tipos_paso tp ON pm.tipo_paso_id = tp.id
        WHERE pm.id = ? AND pm.muestra_id = ?
      `, [req.params.stepId, req.params.id]);
      if (!stepRows.length) return res.status(404).json({ error: "Paso no encontrado" });
      const currentStep = stepRows[0];

      // Obtener estado anterior para historial
      const [prevRows] = await db.execute(`
        SELECT pm.estado, pm.notas, tp.nombre as step_name FROM ${T.pasos} pm
        JOIN tipos_paso tp ON pm.tipo_paso_id = tp.id
        WHERE pm.id = ?
      `, [req.params.stepId]);
      const prevStepData = prevRows[0];

      if (typeof notes === "string" && notes.length > 2000) {
        return res.status(400).json({ error: "El resultado es demasiado largo (máx. 2000 caracteres)" });
      }
      if (isAnalisisStepName(prevStepData?.step_name)) {
        const verdictError = analysisVerdictError(notes, status);
        if (verdictError) return res.status(400).json({ error: verdictError });
      }

      // Validar que el paso anterior esté aprobado
      if (currentStep.order_index > 1 && status !== "pending") {
        const [prevStep] = await db.execute(`
          SELECT pm.estado FROM ${T.pasos} pm
          JOIN tipos_paso tp ON pm.tipo_paso_id = tp.id
          WHERE pm.muestra_id = ? AND tp.orden = ?
        `, [req.params.id, currentStep.order_index - 1]);

        if (prevStep.length && prevStep[0].estado !== "aprobado" && prevStep[0].estado !== "omitido") {
          return res.status(400).json({ error: "El paso anterior debe estar aprobado para continuar" });
        }
      }

      const now = new Date().toISOString().slice(0, 19).replace("T", " ");
      const iniciado_en  = ["en_proceso", "aprobado", "fallido"].includes(estadoDB) ? now : null;
      const completado_en = ["aprobado", "fallido"].includes(estadoDB) ? now : null;

      await db.execute(`
        UPDATE ${T.pasos}
        SET estado=?, notas=?, resultado_porcentaje=?, actualizado_por=?,
            iniciado_en=COALESCE(iniciado_en, ?),
            completado_en=?
        WHERE id=? AND muestra_id=?
      `, [estadoDB, notes || null, resultado_porcentaje ?? null, req.user.id, iniciado_en, completado_en, req.params.stepId, req.params.id]);

      if (isAnalisisStepName(prevStepData?.step_name || currentStep.step_name)) {
        await takeTicket(req, req.params.id, gate);
      } else if (req.user?.role === "analyst" || req.user?.role === "admin") {
        await stampAnalystShift(req.user.id, req.params.id);
      }

      // Resetear pasos posteriores si regresa a pendiente o falla
      if (status === "pending" || status === "failed") {
        await db.execute(`
          UPDATE ${T.pasos} pm
          JOIN tipos_paso tp ON pm.tipo_paso_id = tp.id
          SET pm.estado='pendiente', pm.notas=NULL, pm.actualizado_por=NULL, pm.iniciado_en=NULL, pm.completado_en=NULL
          WHERE pm.muestra_id = ? AND tp.orden > ?
        `, [req.params.id, currentStep.order_index]);
      }

      // Recalcular estado general de la muestra
      const [[maxOrden]] = await db.execute(
        `SELECT MAX(tp.orden) as max_orden FROM ${T.pasos} pm JOIN tipos_paso tp ON pm.tipo_paso_id = tp.id WHERE pm.muestra_id = ?`,
        [req.params.id]
      );
      const isLastStep = currentStep.order_index === Number(maxOrden.max_orden);

      const [allSteps] = await db.execute(
        `SELECT estado FROM ${T.pasos} WHERE muestra_id=?`,
        [req.params.id]
      );
      const estados = allSteps.map(s => s.estado);
      const hasFailed = estados.some(s => s === "fallido");
      const allDone = estados.every(s => s === "aprobado" || s === "omitido");

      let estadoMuestra = "pendiente";
      let approvalPending = false;

      if (hasFailed) {
        // Fallo: rechazo inmediato. Si aún no hubo Análisis, liberar asignación
        // para que cualquier analista pueda retomarla.
        estadoMuestra = "rechazada";
        const touchedAnalisis = await analisisWasTouched(req.params.id);
        if (touchedAnalisis) {
          await db.execute(
            `UPDATE ${T.muestras} SET estado=?, aprobacion_pendiente=0, actualizado_en=CURRENT_TIMESTAMP WHERE id=?`,
            [estadoMuestra, req.params.id]
          );
        } else {
          await db.execute(
            `UPDATE ${T.muestras} SET estado=?, asignado_a=NULL, aprobacion_pendiente=0, actualizado_en=CURRENT_TIMESTAMP WHERE id=?`,
            [estadoMuestra, req.params.id]
          );
        }
      } else if (allDone) {
        estadoMuestra = "completada";
        await db.execute(
          `UPDATE ${T.muestras} SET estado=?, aprobacion_pendiente=0, actualizado_en=CURRENT_TIMESTAMP WHERE id=?`,
          [estadoMuestra, req.params.id]
        );
      } else if (estados.some(s => s !== "pendiente")) {
        estadoMuestra = "en_proceso";
        await db.execute(
          `UPDATE ${T.muestras} SET estado=?, aprobacion_pendiente=0, actualizado_en=CURRENT_TIMESTAMP WHERE id=?`,
          [estadoMuestra, req.params.id]
        );
      } else {
        await db.execute(
          `UPDATE ${T.muestras} SET estado=?, aprobacion_pendiente=0, actualizado_en=CURRENT_TIMESTAMP WHERE id=?`,
          [estadoMuestra, req.params.id]
        );
      }

      await db.execute(
        `INSERT INTO ${T.historial} (muestra_id, nombre_paso, accion, estado_anterior, estado_nuevo, notas, realizado_por, realizado_en) VALUES (?,?,?,?,?,?,?,?)`,
        [req.params.id, prevStepData?.step_name || null, "paso_actualizado",
         prevStepData?.estado || null, estadoDB, notes || null, req.user.id, nowUTC()]
      );

      const newStatus = STATUS_MUESTRA[estadoMuestra] || estadoMuestra;
      await emitStepsUpdated(req, req.params.id, newStatus);

      res.json({
        success: true,
        sampleStatus: newStatus,
        approvalPending,
        resultadoEnviado: estadoMuestra === "completada",
      });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: "Error del servidor" });
    }
  });

  // ── DESBLOQUEAR un ticket completado para editarlo (PIN de cualquier analista) ──
  router.post("/:id/unlock", authMiddleware(["admin", "analyst"]), async (req, res) => {
    try {
      const sampleId = parseId(req.params.id);
      if (!sampleId) return res.status(400).json({ error: "ID inválido" });
      const pin = typeof req.body?.pin === "string" ? req.body.pin.trim() : "";
      if (!pin || pin.length > 20) return res.status(400).json({ error: "Ingresa el PIN" });

      const blockedMs = unlockBlockedFor(req.user.id);
      if (blockedMs) {
        return res.status(429).json({ error: `Demasiados intentos. Espera ${Math.ceil(blockedMs / 1000)} s.` });
      }

      const [[sample]] = await db.execute(`SELECT id, estado FROM ${T.muestras} WHERE id=?`, [sampleId]);
      if (!sample) return res.status(404).json({ error: "Muestra no encontrada" });
      if (sample.estado !== "completada") return res.status(409).json({ error: "El ticket no está bloqueado." });

      const [[owner]] = await db.execute(
        "SELECT id, nombre FROM usuarios WHERE contrasena=? AND activo=1 AND rol IN ('analista', 'admin') LIMIT 1",
        [pin]
      );
      if (!owner) {
        registerUnlockFail(req.user.id);
        return res.status(401).json({ error: "PIN incorrecto" });
      }
      unlockFails.delete(req.user.id);

      const token = jwt.sign(
        { purpose: "unlock", cat: T.id, sampleId, by: owner.id, session: req.user.id },
        JWT_SECRET,
        { expiresIn: UNLOCK_TTL_S }
      );
      await db.execute(
        `INSERT INTO ${T.historial} (muestra_id, nombre_paso, accion, estado_anterior, estado_nuevo, notas, realizado_por, realizado_en) VALUES (?,?,?,?,?,?,?,?)`,
        [sampleId, null, "edicion_desbloqueada", sample.estado, sample.estado, null, owner.id, nowUTC()]
      );
      res.json({
        token,
        expires_at: new Date(Date.now() + UNLOCK_TTL_S * 1000).toISOString(),
        unlocked_by: { id: owner.id, name: owner.nombre },
      });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: "Error del servidor" });
    }
  });

  // ── CORREGIR un paso ya aprobado / fallido (error de dedo) ────────────────
  // Puede cambiar el texto y/o voltear Aprobado ↔ Fallido. Solo el último paso
  // decidido de la etapa vigente; no reinicia el intento.
  router.put("/:id/steps/:stepId/correct", authMiddleware(["admin", "analyst"]), async (req, res) => {
    try {
      const sampleId = parseId(req.params.id);
      const stepId = parseId(req.params.stepId);
      if (!sampleId || !stepId) return res.status(400).json({ error: "ID inválido" });

      const { status } = req.body || {};
      if (typeof req.body?.notes !== "string") return res.status(400).json({ error: "Falta el resultado" });
      if (!["passed", "failed"].includes(status)) return res.status(400).json({ error: "Estado inválido" });
      const notes = req.body.notes.trim();
      if (notes.length > 2000) return res.status(400).json({ error: "El resultado es demasiado largo (máx. 2000 caracteres)" });
      const estadoNuevoPaso = ESTADO_PASO[status];

      const gate = await assertAnalystCanEdit(req, sampleId);
      if (!gate.ok) return res.status(gate.status).json({ error: gate.error });
      if (gate.sample.estado === "cancelada") {
        return res.status(409).json({ error: "La muestra está cancelada; no se puede corregir." });
      }
      const lockError = completedLockError(req, gate.sample);
      if (lockError) return res.status(423).json({ error: lockError, locked: true });

      const [steps] = await db.execute(`
        SELECT pm.id, pm.estado, pm.notas, tp.nombre AS step_name, tp.orden AS order_index
        FROM ${T.pasos} pm
        JOIN tipos_paso tp ON pm.tipo_paso_id = tp.id
        WHERE pm.muestra_id = ?
        ORDER BY tp.orden
      `, [sampleId]);
      const step = steps.find((s) => s.id === stepId);
      if (!step) return res.status(404).json({ error: "Paso no encontrado" });
      if (!isCorrectableStepName(step.step_name)) {
        return res.status(400).json({ error: "Este paso no se puede corregir." });
      }
      if (isAnalisisStepName(step.step_name)) {
        const verdictError = analysisVerdictError(notes, status);
        if (verdictError) return res.status(400).json({ error: verdictError });
      }
      if (!["aprobado", "fallido"].includes(step.estado)) {
        return res.status(409).json({ error: "Solo se puede corregir un paso ya aprobado o fallido." });
      }

      const statusChanged = step.estado !== estadoNuevoPaso;
      if (!statusChanged && String(step.notas || "").trim() === notes) {
        return res.status(400).json({ error: "No hay cambios que guardar." });
      }
      if (await isOrdenSellada(sampleId)) {
        return res.status(409).json({ error: "La orden ya fue terminada por el operador; no se puede corregir." });
      }

      if (statusChanged) {
        const decidedAfter = steps.find(
          (s) => s.order_index > step.order_index && !["pendiente", "en_proceso"].includes(s.estado)
        );
        if (decidedAfter) {
          return res.status(409).json({ error: `Primero corrige el paso «${decidedAfter.step_name}».` });
        }
        const [[laterPhase]] = await db.execute(`
          SELECT 1 AS existe
          FROM ${T.registro} rc
          JOIN ${T.registro} rc2 ON rc2.codigo_orden = rc.codigo_orden AND rc2.muestra_id <> rc.muestra_id
          JOIN ${T.muestras} m2 ON m2.id = rc2.muestra_id
          JOIN ${T.muestras} m ON m.id = rc.muestra_id
          WHERE rc.muestra_id = ? AND m2.fase > m.fase
          LIMIT 1
        `, [sampleId]);
        if (laterPhase) {
          return res.status(409).json({ error: "La orden ya tiene una etapa posterior; solo se puede corregir el texto." });
        }
      }

      const now = nowUTC();
      if (statusChanged) {
        await db.execute(
          `UPDATE ${T.pasos} SET estado=?, notas=?, actualizado_por=?, completado_en=? WHERE id=? AND muestra_id=?`,
          [estadoNuevoPaso, notes || null, req.user.id, now, stepId, sampleId]
        );
      } else {
        await db.execute(
          `UPDATE ${T.pasos} SET notas=?, actualizado_por=? WHERE id=? AND muestra_id=?`,
          [notes || null, req.user.id, stepId, sampleId]
        );
      }

      let estadoMuestra = gate.sample.estado;
      if (statusChanged) {
        const estados = steps.map((s) => (s.id === stepId ? estadoNuevoPaso : s.estado));
        if (estados.includes("fallido")) estadoMuestra = "rechazada";
        else if (estados.every((s) => s === "aprobado" || s === "omitido")) estadoMuestra = "completada";
        else estadoMuestra = "en_proceso";

        // El veredicto cambió: el operador debe volver a verlo y la confirmación de turno ya no aplica
        const [[prev]] = await db.execute(`SELECT confirmado_operador FROM ${T.muestras} WHERE id=?`, [sampleId]);
        await db.execute(
          `UPDATE ${T.muestras}
           SET estado=?, aprobacion_pendiente=0, aprobacion_resultado=NULL, aprobado_por=NULL, aprobado_en=NULL,
               confirmado_operador=0, confirmado_en=NULL, actualizado_en=CURRENT_TIMESTAMP
           WHERE id=?`,
          [estadoMuestra, sampleId]
        );
        if (Number(prev?.confirmado_operador) === 1) {
          req.app.get("io")?.emit(ev("sample-restored"), { id: sampleId });
        }
      }

      await db.execute(
        `INSERT INTO ${T.historial} (muestra_id, nombre_paso, accion, estado_anterior, estado_nuevo, notas, realizado_por, realizado_en) VALUES (?,?,?,?,?,?,?,?)`,
        [sampleId, step.step_name, "resultado_corregido", statusChanged ? step.estado : null, estadoNuevoPaso, notes || null, req.user.id, now]
      );

      const sampleStatus = STATUS_MUESTRA[estadoMuestra] || estadoMuestra;
      await emitStepsUpdated(req, sampleId, sampleStatus);
      res.json({ success: true, sampleStatus, statusChanged });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: "Error del servidor" });
    }
  });

  // ── ENVIAR RESULTADO: completar muestra con todos los pasos aprobados ────────
  router.post("/:id/completar", authMiddleware(["admin", "analyst"]), async (req, res) => {
    try {
      const gate = await assertAnalystCanEdit(req, req.params.id);
      if (!gate.ok) return res.status(gate.status).json({ error: gate.error });

      const [[sample]] = await db.execute(`SELECT * FROM ${T.muestras} WHERE id=?`, [req.params.id]);
      if (!sample) return res.status(404).json({ error: "Muestra no encontrada" });
      if (sample.estado === "completada") return res.status(400).json({ error: "La muestra ya está completada" });
      if (sample.estado === "cancelada")  return res.status(400).json({ error: "No se puede completar una muestra cancelada" });

      const [allSteps] = await db.execute(`SELECT estado FROM ${T.pasos} WHERE muestra_id=?`, [req.params.id]);
      const estados = allSteps.map(s => s.estado);
      const allDone = estados.every(s => s === "aprobado" || s === "omitido");
      if (!allDone) return res.status(400).json({ error: "Aún hay pasos pendientes" });

      const now = nowUTC();
      await db.execute(
        `UPDATE ${T.muestras} SET estado='completada', aprobacion_pendiente=0, actualizado_en=? WHERE id=?`,
        [now, req.params.id]
      );
      // Quien envía el resultado queda como dueño del ticket
      await takeTicket(req, req.params.id, gate);
      await db.execute(
        `INSERT INTO ${T.historial} (muestra_id, accion, estado_anterior, estado_nuevo, realizado_por, realizado_en) VALUES (?,?,?,?,?,?)`,
        [req.params.id, "resultado_enviado", sample.estado, "completada", req.user.id, now]
      );

      const io = req.app.get("io");
      if (io) io.emit(ev("sample-status-changed"), { id: Number(req.params.id), status: "completed" });

      res.json({ success: true });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: "Error del servidor" });
    }
  });

  // ── REINTENTAR muestra rechazada ──────────────────────────────────────────
  router.post("/:id/retry", authMiddleware(["admin", "analyst"]), async (req, res) => {
    try {
      const gate = await assertAnalystCanEdit(req, req.params.id);
      if (!gate.ok) return res.status(gate.status).json({ error: gate.error });

      const [[sample]] = await db.execute(`SELECT * FROM ${T.muestras} WHERE id=?`, [req.params.id]);
      if (!sample) return res.status(404).json({ error: "Muestra no encontrada" });
      if (sample.estado === "completada") return res.status(400).json({ error: "No se puede reintentar una muestra ya completada" });
      if (sample.estado === "cancelada")  return res.status(400).json({ error: "No se puede reintentar una muestra cancelada" });
      if (sample.estado !== "rechazada") return res.status(400).json({ error: "Solo se pueden reintentar muestras rechazadas" });

      const newAttempt = (sample.intento || 1) + 1;

      await db.execute(
        `UPDATE ${T.pasos} SET estado='pendiente', notas=NULL, resultado_porcentaje=NULL, actualizado_por=NULL, iniciado_en=NULL, completado_en=NULL WHERE muestra_id=?`,
        [req.params.id]
      );

      // En reintento: aprobar automáticamente todos los pasos hasta "Entrega" (inclusive)
      const [stepTypes] = await db.execute(
        "SELECT id, nombre, orden FROM tipos_paso WHERE activo=1 ORDER BY orden"
      );
      const entrega = stepTypes.find((st) => st.nombre === "Entrega");
      const autoApproveUntilOrden = entrega
        ? Number(entrega.orden)
        : (stepTypes.find((st) => st.nombre === "Ingreso")?.orden ?? 1);

      const now = nowUTC();
      const toApprove = stepTypes.filter((st) => Number(st.orden) <= autoApproveUntilOrden);
      for (const st of toApprove) {
        await db.execute(
          `UPDATE ${T.pasos} SET estado='aprobado', completado_en=?, iniciado_en=COALESCE(iniciado_en, ?) WHERE muestra_id=? AND tipo_paso_id=?`,
          [now, now, req.params.id, st.id]
        );
      }

      // Con pasos ya aprobados el ticket queda en proceso (siguiente: Análisis)
      const nextEstado = toApprove.length > 0 ? "en_proceso" : "pendiente";

      await db.execute(
        `UPDATE ${T.muestras} SET estado=?, intento=?,
         asignado_a=NULL,
         aprobacion_pendiente=0, aprobacion_resultado=NULL,
         aprobado_por=NULL, aprobado_en=NULL,
         actualizado_en=CURRENT_TIMESTAMP WHERE id=?`,
        [nextEstado, newAttempt, req.params.id]
      );
      // Reintento libera asignación: cualquier analista puede retomar hasta Análisis
      await db.execute(
        `INSERT INTO ${T.historial} (muestra_id, accion, estado_anterior, estado_nuevo, realizado_por, realizado_en) VALUES (?,?,?,?,?,?)`,
        [req.params.id, "reintento_iniciado", "rechazada", nextEstado, req.user.id, now]
      );

      const [retrySteps] = await db.execute(`
        SELECT pm.id, pm.estado, tp.nombre as step_name, tp.orden as order_index, tp.color
        FROM ${T.pasos} pm
        JOIN tipos_paso tp ON pm.tipo_paso_id = tp.id
        WHERE pm.muestra_id = ?
        ORDER BY tp.orden
      `, [req.params.id]);
      const io = req.app.get("io");
      const apiStatus = STATUS_MUESTRA[nextEstado] || "in_progress";
      if (io) io.emit(ev("sample-steps-updated"), {
        sampleId: Number(req.params.id),
        status: apiStatus,
        attempt: newAttempt,
        steps: retrySteps.map(r => ({
          id: r.id,
          status: STATUS_PASO[r.estado] || r.estado,
          step_name: r.step_name,
          order_index: r.order_index,
          color: r.color,
        })),
      });

      res.json({ success: true, attempt: newAttempt, status: apiStatus });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: "Error del servidor" });
    }
  });

  // ── CANCELAR muestra ──────────────────────────────────────────────────────
  router.post("/:id/cancel", authMiddleware(["admin", "analyst"]), async (req, res) => {
    try {
      const gate = await assertAnalystCanEdit(req, req.params.id);
      if (!gate.ok) return res.status(gate.status).json({ error: gate.error });

      const [[sample]] = await db.execute(`SELECT * FROM ${T.muestras} WHERE id=?`, [req.params.id]);
      if (!sample) return res.status(404).json({ error: "Muestra no encontrada" });
      if (sample.estado === "completada") return res.status(400).json({ error: "No se puede cancelar una muestra ya completada" });
      if (sample.estado === "cancelada")  return res.status(400).json({ error: "La muestra ya está cancelada" });

      await db.execute(
        `UPDATE ${T.muestras} SET estado='cancelada', actualizado_en=CURRENT_TIMESTAMP WHERE id=?`,
        [req.params.id]
      );
      await db.execute(
        `INSERT INTO ${T.historial} (muestra_id, accion, estado_anterior, estado_nuevo, realizado_por, realizado_en) VALUES (?,?,?,?,?,?)`,
        [req.params.id, "muestra_cancelada", sample.estado, "cancelada", req.user.id, nowUTC()]
      );

      const io = req.app.get("io");
      if (io) io.emit(ev("sample-status-changed"), { id: Number(req.params.id), status: "cancelled" });

      res.json({ success: true });
    } catch (e) {
      res.status(500).json({ error: "Error del servidor" });
    }
  });

  // ── REACTIVAR / DESCANCELAR muestra (solo admin) ───────────────────────────
  router.post("/:id/uncancel", authMiddleware(["admin"]), async (req, res) => {
    try {
      const [[sample]] = await db.execute(`SELECT * FROM ${T.muestras} WHERE id=?`, [req.params.id]);
      if (!sample) return res.status(404).json({ error: "Muestra no encontrada" });
      if (sample.estado !== "cancelada") {
        return res.status(400).json({ error: "La muestra no está cancelada" });
      }

      // Recalcular estado según los pasos actuales (no se tocaron al cancelar)
      const [allSteps] = await db.execute(
        `SELECT estado FROM ${T.pasos} WHERE muestra_id=?`,
        [req.params.id]
      );
      const estados = allSteps.map(s => s.estado);
      let estadoMuestra = "pendiente";
      if (estados.some(s => s === "fallido")) {
        estadoMuestra = "rechazada";
      } else if (estados.length > 0 && estados.every(s => s === "aprobado" || s === "omitido")) {
        estadoMuestra = "completada";
      } else if (estados.some(s => s !== "pendiente")) {
        estadoMuestra = "en_proceso";
      }

      await db.execute(
        `UPDATE ${T.muestras} SET estado=?, actualizado_en=CURRENT_TIMESTAMP WHERE id=?`,
        [estadoMuestra, req.params.id]
      );
      await db.execute(
        `INSERT INTO ${T.historial} (muestra_id, accion, estado_anterior, estado_nuevo, realizado_por, realizado_en) VALUES (?,?,?,?,?,?)`,
        [req.params.id, "muestra_reactivada", "cancelada", estadoMuestra, req.user.id, nowUTC()]
      );

      const newStatus = STATUS_MUESTRA[estadoMuestra] || estadoMuestra;
      const io = req.app.get("io");
      if (io) io.emit(ev("sample-status-changed"), { id: Number(req.params.id), status: newStatus });

      res.json({ success: true, status: newStatus });
    } catch (e) {
      console.error("uncancel:", e);
      res.status(500).json({ error: "Error del servidor" });
    }
  });

  // ── HISTORIAL de muestra (solo admin) ────────────────────────────────────
  router.get("/:id/history", authMiddleware(["admin"]), async (req, res) => {
    try {
      const [[sample]] = await db.execute(`
        SELECT m.id, m.codigo as code, u.nombre as assigned_name
        FROM ${T.muestras} m
        LEFT JOIN usuarios u ON m.asignado_a = u.id
        WHERE m.id = ?
      `, [req.params.id]);
      if (!sample) return res.status(404).json({ error: "Muestra no encontrada" });

      const [history] = await db.execute(`
        SELECT hm.*, u.nombre as performed_by_name, u.rol as performed_by_role
        FROM ${T.historial} hm
        LEFT JOIN usuarios u ON hm.realizado_por = u.id
        WHERE hm.muestra_id = ?
        ORDER BY hm.realizado_en DESC
      `, [req.params.id]);

      res.json({ sample, history });
    } catch (e) {
      res.status(500).json({ error: "Error del servidor" });
    }
  });

  // ── ELIMINAR muestra (solo admin) ─────────────────────────────────────────
  router.delete("/:id", authMiddleware(["admin"]), async (req, res) => {
    try {
      await db.execute(`DELETE FROM ${T.muestras} WHERE id=?`, [req.params.id]);
      const io = req.app.get("io");
      const id = Number(req.params.id);
      io?.emit(ev("sample-deleted"), { id });
      io?.emit(ev("display-changed"), { reason: "ticket-delete", id });
      res.json({ success: true });
    } catch (e) {
      res.status(500).json({ error: "Error del servidor" });
    }
  });

  return router;
}

module.exports = { createSamplesRouter };
