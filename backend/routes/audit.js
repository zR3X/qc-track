const express = require("express");
const db = require("../db");
const { authMiddleware } = require("../middleware/auth");

const router = express.Router();
router.use(authMiddleware(["admin"]));

// ── JOIN base reutilizable ────────────────────────────────────────────────
const BASE_FROM = `
  FROM historial_muestras h
  LEFT JOIN usuarios u ON h.realizado_por = u.id
  LEFT JOIN muestras m ON h.muestra_id = m.id
  LEFT JOIN Registo_ccr r ON r.muestra_id = h.muestra_id
`;

function buildConditions(q) {
  const { desde, hasta, usuario_id, accion, ticket, muestra_id, planta } = q;
  const conditions = [];
  const params = [];

  if (desde && /^\d{4}-\d{2}-\d{2}$/.test(desde)) {
    conditions.push("DATE(h.realizado_en) >= ?");
    params.push(desde);
  }
  if (hasta && /^\d{4}-\d{2}-\d{2}$/.test(hasta)) {
    conditions.push("DATE(h.realizado_en) <= ?");
    params.push(hasta);
  }
  if (usuario_id) {
    conditions.push("h.realizado_por = ?");
    params.push(parseInt(usuario_id));
  }
  if (accion) {
    conditions.push("h.accion = ?");
    params.push(accion);
  }
  // Preferir ticket (compartido entre fases); muestra_id queda por compatibilidad
  const ticketVal = ticket || muestra_id;
  if (ticketVal) {
    conditions.push("COALESCE(NULLIF(m.ticket, 0), m.id) = ?");
    params.push(parseInt(ticketVal));
  }
  if (planta) {
    conditions.push("r.planta = ?");
    params.push(planta);
  }

  return { conditions, params, where: conditions.length ? `WHERE ${conditions.join(" AND ")}` : "" };
}

const SELECT_FIELDS = `
  SELECT
    h.id, h.muestra_id, h.accion, h.nombre_paso,
    h.estado_anterior, h.estado_nuevo, h.notas, h.realizado_en,
    u.id AS usuario_id, u.nombre AS usuario_nombre, u.rol AS usuario_rol,
    m.codigo AS muestra_codigo,
    COALESCE(NULLIF(m.ticket, 0), m.id) AS ticket,
    COALESCE(m.fase, 1) AS fase,
    r.codigo_orden, r.grupo_turno, r.planta,
    r.numero_empleado, r.nombre_empleado, r.apellido_empleado,
    r.codigo_material, r.nombre_material
`;

function mapEntry(r) {
  return {
    ...r,
    ticket: Number(r.ticket) || Number(r.muestra_id),
    fase: Number(r.fase) || 1,
  };
}

function groupEntriesByTicket(entries) {
  const byTicket = new Map();
  for (const raw of entries) {
    const e = mapEntry(raw);
    const tid = e.ticket;
    if (!byTicket.has(tid)) {
      byTicket.set(tid, {
        ticket: tid,
        codigo_orden: e.codigo_orden || null,
        codigo_material: e.codigo_material || null,
        nombre_material: e.nombre_material || null,
        planta: e.planta || null,
        last_at: e.realizado_en,
        phases: new Map(),
        entry_count: 0,
      });
    }
    const t = byTicket.get(tid);
    t.entry_count += 1;
    if (e.realizado_en && (!t.last_at || String(e.realizado_en) > String(t.last_at))) {
      t.last_at = e.realizado_en;
    }
    if (!t.codigo_orden && e.codigo_orden) t.codigo_orden = e.codigo_orden;
    if (!t.codigo_material && e.codigo_material) t.codigo_material = e.codigo_material;
    if (!t.nombre_material && e.nombre_material) t.nombre_material = e.nombre_material;
    if (!t.planta && e.planta) t.planta = e.planta;

    const fase = e.fase;
    if (!t.phases.has(fase)) {
      t.phases.set(fase, {
        fase,
        muestra_id: e.muestra_id,
        muestra_codigo: e.muestra_codigo || null,
        entries: [],
      });
    }
    const ph = t.phases.get(fase);
    if (!ph.muestra_codigo && e.muestra_codigo) ph.muestra_codigo = e.muestra_codigo;
    ph.entries.push(e);
  }

  return [...byTicket.values()].map(t => ({
    ticket: t.ticket,
    codigo_orden: t.codigo_orden,
    codigo_material: t.codigo_material,
    nombre_material: t.nombre_material,
    planta: t.planta,
    last_at: t.last_at,
    entry_count: t.entry_count,
    phases: [...t.phases.values()]
      .map(ph => ({
        ...ph,
        entries: ph.entries.sort((a, b) => String(b.realizado_en).localeCompare(String(a.realizado_en))),
      }))
      .sort((a, b) => a.fase - b.fase),
  })).sort((a, b) => String(b.last_at || "").localeCompare(String(a.last_at || "")));
}

// ── Log agrupado por ticket + fase (paginado por ticket) ──────────────────
router.get("/log", async (req, res) => {
  try {
    const { page = 1, limit = 20, flat } = req.query;
    const pageNum = Math.max(1, parseInt(page) || 1);
    const wantFlat = flat === "1" || flat === "true";

    const { params, where } = buildConditions(req.query);

    // Vista plana (export / compatibilidad)
    if (wantFlat) {
      const limitNum = Math.min(200, Math.max(1, parseInt(limit) || 50));
      const offset = (pageNum - 1) * limitNum;
      const [[{ total }]] = await db.execute(
        `SELECT COUNT(*) AS total ${BASE_FROM} ${where}`,
        params
      );
      const [rows] = await db.execute(
        `${SELECT_FIELDS} ${BASE_FROM} ${where} ORDER BY h.realizado_en DESC LIMIT ? OFFSET ?`,
        [...params, limitNum, offset]
      );
      return res.json({
        total: Number(total),
        page: pageNum,
        limit: limitNum,
        pages: Math.ceil(Number(total) / limitNum),
        entries: rows.map(mapEntry),
        tickets: [],
      });
    }

    const limitNum = Math.min(50, Math.max(1, parseInt(limit) || 20));
    const offset = (pageNum - 1) * limitNum;

    // Tickets distintos ordenados por última actividad
    const [[{ total }]] = await db.execute(
      `SELECT COUNT(DISTINCT COALESCE(NULLIF(m.ticket, 0), m.id)) AS total ${BASE_FROM} ${where}`,
      params
    );

    const [ticketRows] = await db.execute(
      `SELECT COALESCE(NULLIF(m.ticket, 0), m.id) AS ticket,
              MAX(h.realizado_en) AS last_at
       ${BASE_FROM} ${where}
       GROUP BY COALESCE(NULLIF(m.ticket, 0), m.id)
       ORDER BY last_at DESC
       LIMIT ? OFFSET ?`,
      [...params, limitNum, offset]
    );

    const ticketIds = ticketRows.map(r => Number(r.ticket)).filter(Boolean);
    if (ticketIds.length === 0) {
      return res.json({
        total: Number(total),
        page: pageNum,
        limit: limitNum,
        pages: Math.ceil(Number(total) / limitNum) || 1,
        entries: [],
        tickets: [],
      });
    }

    const placeholders = ticketIds.map(() => "?").join(",");
    const ticketWhere = where
      ? `${where} AND COALESCE(NULLIF(m.ticket, 0), m.id) IN (${placeholders})`
      : `WHERE COALESCE(NULLIF(m.ticket, 0), m.id) IN (${placeholders})`;

    const [rows] = await db.execute(
      `${SELECT_FIELDS} ${BASE_FROM} ${ticketWhere} ORDER BY h.realizado_en DESC`,
      [...params, ...ticketIds]
    );

    const tickets = groupEntriesByTicket(rows);
    // Mantener orden de ticketRows (por last_at)
    const order = new Map(ticketIds.map((id, i) => [id, i]));
    tickets.sort((a, b) => (order.get(a.ticket) ?? 0) - (order.get(b.ticket) ?? 0));

    res.json({
      total: Number(total),
      page: pageNum,
      limit: limitNum,
      pages: Math.ceil(Number(total) / limitNum) || 1,
      entries: rows.map(mapEntry),
      tickets,
    });
  } catch (e) {
    console.error("audit /log:", e);
    res.status(500).json({ error: "Error del servidor" });
  }
});

// ── Export CSV (máx 5000 filas) ───────────────────────────────────────────
router.get("/log/export", async (req, res) => {
  try {
    const { params, where } = buildConditions(req.query);
    const [rows] = await db.execute(
      `${SELECT_FIELDS} ${BASE_FROM} ${where} ORDER BY h.realizado_en DESC LIMIT 5000`,
      params
    );
    res.json({ entries: rows.map(mapEntry) });
  } catch (e) {
    console.error("audit /log/export:", e);
    res.status(500).json({ error: "Error del servidor" });
  }
});

// ── KPI Stats ─────────────────────────────────────────────────────────────
router.get("/stats", async (req, res) => {
  try {
    // Stats sin filtro de accion (para que sean generales dentro del periodo)
    const baseQ = { ...req.query, accion: undefined };
    const { params, where } = buildConditions(baseQ);

    // Total en periodo con filtros
    const [[{ total }]] = await db.execute(
      `SELECT COUNT(*) AS total ${BASE_FROM} ${where}`,
      params
    );

    // Acciones hoy (siempre sin filtros de fecha)
    const [[{ hoy }]] = await db.execute(
      "SELECT COUNT(*) AS hoy FROM historial_muestras WHERE DATE(realizado_en) = CURDATE()"
    );

    // Pasos fallidos en periodo
    const failExtra = "h.accion = 'paso_actualizado' AND h.estado_nuevo = 'fallido'";
    const failWhere = where ? `${where} AND ${failExtra}` : `WHERE ${failExtra}`;
    const [[{ fallidos }]] = await db.execute(
      `SELECT COUNT(*) AS fallidos ${BASE_FROM} ${failWhere}`,
      params
    );

    // Muestras distintas en periodo
    const [[{ muestras }]] = await db.execute(
      `SELECT COUNT(DISTINCT h.muestra_id) AS muestras ${BASE_FROM} ${where}`,
      params
    );

    // Usuario más activo en periodo
    const userExtra = "h.realizado_por IS NOT NULL";
    const userWhere = where ? `${where} AND ${userExtra}` : `WHERE ${userExtra}`;
    const [usuRows] = await db.execute(
      `SELECT u.nombre, COUNT(*) AS cnt ${BASE_FROM} ${userWhere}
       GROUP BY h.realizado_por ORDER BY cnt DESC LIMIT 1`,
      params
    );

    res.json({
      total:          Number(total),
      hoy:            Number(hoy),
      fallidos:       Number(fallidos),
      muestras:       Number(muestras),
      usuario_activo: usuRows[0] || null,
    });
  } catch (e) {
    console.error("audit /stats:", e);
    res.status(500).json({ error: "Error del servidor" });
  }
});

// ── Plantas disponibles para filtro ──────────────────────────────────────
router.get("/plantas", async (req, res) => {
  try {
    const [rows] = await db.execute(
      "SELECT DISTINCT planta FROM Registo_ccr WHERE planta IS NOT NULL AND planta != '' ORDER BY planta"
    );
    res.json(rows.map(r => r.planta));
  } catch (e) {
    res.status(500).json({ error: "Error del servidor" });
  }
});

// ── Usuarios para filtro ──────────────────────────────────────────────────
router.get("/users", async (req, res) => {
  try {
    const [rows] = await db.execute("SELECT id, nombre, rol FROM usuarios ORDER BY nombre");
    res.json(rows);
  } catch (e) {
    res.status(500).json({ error: "Error del servidor" });
  }
});

module.exports = router;
