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
  const { desde, hasta, usuario_id, accion, muestra_id, planta } = q;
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
  if (muestra_id) {
    conditions.push("h.muestra_id = ?");
    params.push(parseInt(muestra_id));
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
    r.codigo_orden, r.grupo_turno, r.planta,
    r.numero_empleado, r.nombre_empleado, r.apellido_empleado,
    r.codigo_material, r.nombre_material
`;

// ── Log paginado ──────────────────────────────────────────────────────────
router.get("/log", async (req, res) => {
  try {
    const { page = 1, limit = 50 } = req.query;
    const pageNum = Math.max(1, parseInt(page) || 1);
    const limitNum = Math.min(200, Math.max(1, parseInt(limit) || 50));
    const offset = (pageNum - 1) * limitNum;

    const { params, where } = buildConditions(req.query);

    const [[{ total }]] = await db.execute(
      `SELECT COUNT(*) AS total ${BASE_FROM} ${where}`,
      params
    );

    const [rows] = await db.execute(
      `${SELECT_FIELDS} ${BASE_FROM} ${where} ORDER BY h.realizado_en DESC LIMIT ? OFFSET ?`,
      [...params, limitNum, offset]
    );

    res.json({
      total: Number(total),
      page: pageNum,
      limit: limitNum,
      pages: Math.ceil(Number(total) / limitNum),
      entries: rows,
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
    res.json({ entries: rows });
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
