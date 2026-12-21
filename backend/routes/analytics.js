const express = require("express");
const db = require("../db");
const { authMiddleware } = require("../middleware/auth");

const router = express.Router();

// Todas las rutas solo para admin
router.use(authMiddleware(["admin"]));

// ── Distribución por estado ───────────────────────────────────────────────
router.get("/status-distribution", async (req, res) => {
  try {
    const [rows] = await db.execute(`
      SELECT estado, COUNT(*) AS count
      FROM muestras
      GROUP BY estado
    `);
    const map = { pendiente: "Pendientes", en_proceso: "En proceso", completada: "Completadas", rechazada: "Rechazadas", cancelada: "Canceladas" };
    res.json(rows.map(r => ({ name: map[r.estado] || r.estado, value: Number(r.count), estado: r.estado })));
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Error del servidor" });
  }
});

// ── Muestras en el tiempo ─────────────────────────────────────────────────
router.get("/samples-over-time", async (req, res) => {
  try {
    const range = parseInt(req.query.range) || 30;
    const [rows] = await db.execute(`
      SELECT DATE(creado_en) AS date, COUNT(*) AS count
      FROM muestras
      WHERE creado_en >= DATE_SUB(NOW(), INTERVAL ? DAY)
      GROUP BY DATE(creado_en)
      ORDER BY date ASC
    `, [range]);
    res.json(rows.map(r => ({ date: r.date, count: Number(r.count) })));
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Error del servidor" });
  }
});

// ── Top materiales por nº de muestras ────────────────────────────────────
router.get("/top-materials", async (req, res) => {
  try {
    const limit = parseInt(req.query.limit) || 10;
    const [rows] = await db.execute(`
      SELECT rc.nombre_material AS material,
             COUNT(*)                                          AS total,
             SUM(m.estado = 'completada')                     AS completadas,
             SUM(m.estado = 'rechazada')                      AS rechazadas,
             SUM(m.estado = 'en_proceso')                     AS en_proceso,
             SUM(m.estado = 'pendiente')                      AS pendientes
      FROM muestras m
      JOIN Registo_ccr rc ON rc.muestra_id = m.id
      WHERE rc.nombre_material IS NOT NULL AND rc.nombre_material != ''
      GROUP BY rc.nombre_material
      ORDER BY total DESC
      LIMIT ?
    `, [limit]);
    res.json(rows.map(r => ({
      material: r.material,
      total:       Number(r.total),
      completadas: Number(r.completadas),
      rechazadas:  Number(r.rechazadas),
      en_proceso:  Number(r.en_proceso),
      pendientes:  Number(r.pendientes),
    })));
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Error del servidor" });
  }
});

// Fallos desde el historial: el reintento regresa los pasos a pendiente, así que el estado actual
// no los conserva. +1 por paso marcado fallido; −1 si después se anuló (corrección o restablecer).
const FAILURE_WEIGHT = `
  CASE
    WHEN h.accion = 'paso_actualizado'    AND h.estado_nuevo = 'fallido' AND NOT (h.estado_anterior <=> 'fallido') THEN 1
    WHEN h.accion = 'paso_actualizado'    AND h.estado_anterior = 'fallido' AND h.estado_nuevo <> 'fallido' THEN -1
    WHEN h.accion = 'resultado_corregido' AND h.estado_anterior = 'aprobado' AND h.estado_nuevo = 'fallido' THEN 1
    WHEN h.accion = 'resultado_corregido' AND h.estado_anterior = 'fallido' AND h.estado_nuevo = 'aprobado' THEN -1
    ELSE 0
  END`;

// ── Top materiales con más fallos ─────────────────────────────────────────
router.get("/material-failures", async (req, res) => {
  try {
    const limit = parseInt(req.query.limit) || 10;
    const [rows] = await db.execute(`
      SELECT rc.nombre_material AS material,
             SUM(${FAILURE_WEIGHT}) AS rechazadas
      FROM historial_muestras h
      JOIN Registo_ccr rc ON rc.muestra_id = h.muestra_id
      WHERE h.accion IN ('paso_actualizado', 'resultado_corregido')
        AND rc.nombre_material IS NOT NULL AND rc.nombre_material != ''
      GROUP BY rc.nombre_material
      HAVING rechazadas > 0
      ORDER BY rechazadas DESC, material
      LIMIT ?
    `, [limit]);
    res.json(rows.map(r => ({
      material:    r.material,
      rechazadas:  Number(r.rechazadas),
    })));
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Error del servidor" });
  }
});

// ── Pasos con más fallos ──────────────────────────────────────────────────
router.get("/step-failures", async (req, res) => {
  try {
    const [rows] = await db.execute(`
      SELECT h.nombre_paso AS step, SUM(${FAILURE_WEIGHT}) AS fallos
      FROM historial_muestras h
      WHERE h.accion IN ('paso_actualizado', 'resultado_corregido')
        AND h.nombre_paso IS NOT NULL AND h.nombre_paso != ''
      GROUP BY h.nombre_paso
      HAVING fallos > 0
      ORDER BY fallos DESC, step
    `);
    res.json(rows.map(r => ({ step: r.step, fallos: Number(r.fallos) })));
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Error del servidor" });
  }
});

// ── Rendimiento por analista ──────────────────────────────────────────────
router.get("/analyst-performance", async (req, res) => {
  try {
    const [rows] = await db.execute(`
      SELECT u.nombre AS analista,
             COUNT(*)                          AS total,
             SUM(m.estado = 'completada')      AS completadas,
             SUM(m.estado = 'rechazada')       AS rechazadas,
             SUM(m.estado = 'en_proceso')      AS en_proceso
      FROM muestras m
      JOIN usuarios u ON m.asignado_a = u.id
      WHERE u.rol = 'analista'
      GROUP BY u.id, u.nombre
      ORDER BY total DESC
    `);
    res.json(rows.map(r => ({
      analista:    r.analista,
      total:       Number(r.total),
      completadas: Number(r.completadas),
      rechazadas:  Number(r.rechazadas),
      en_proceso:  Number(r.en_proceso),
    })));
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Error del servidor" });
  }
});

// ── Distribución por turno ────────────────────────────────────────────────
router.get("/turno-distribution", async (req, res) => {
  try {
    const [rows] = await db.execute(`
      SELECT rc.grupo_turno AS turno, COUNT(*) AS count
      FROM muestras m
      JOIN Registo_ccr rc ON rc.muestra_id = m.id
      WHERE rc.grupo_turno IS NOT NULL AND rc.grupo_turno != ''
      GROUP BY rc.grupo_turno
      ORDER BY count DESC
    `);
    res.json(rows.map(r => ({ turno: r.turno, count: Number(r.count) })));
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Error del servidor" });
  }
});

// ── Rendimiento por analista × grupo × turno de laboratorio ───────────────
// Preferimos lo sellado en la muestra; si falta, el de la sesión del usuario.
// NO usa el grupo_turno T1/T2/T3/Mixto de planta.
router.get("/analyst-shift-performance", async (req, res) => {
  try {
    const [rows] = await db.execute(`
      SELECT COALESCE(NULLIF(m.turno_analista, ''), u.turno_analista, 'Sin turno') AS turno,
             COALESCE(NULLIF(m.grupo_analista, ''), u.grupo_analista, 'Sin grupo') AS grupo,
             u.nombre AS analista,
             COUNT(*)                          AS total,
             SUM(m.estado = 'completada')      AS completadas,
             SUM(m.estado = 'rechazada')       AS rechazadas,
             SUM(m.estado = 'en_proceso')      AS en_proceso
      FROM muestras m
      JOIN usuarios u ON m.asignado_a = u.id
      WHERE u.rol = 'analista'
      GROUP BY u.id, u.nombre,
               COALESCE(NULLIF(m.turno_analista, ''), u.turno_analista, 'Sin turno'),
               COALESCE(NULLIF(m.grupo_analista, ''), u.grupo_analista, 'Sin grupo')
      ORDER BY FIELD(COALESCE(NULLIF(m.grupo_analista, ''), u.grupo_analista, 'Sin grupo'),
        'A', 'B', 'C', 'D', 'Mixto', 'Sin grupo'),
        FIELD(COALESCE(NULLIF(m.turno_analista, ''), u.turno_analista, 'Sin turno'),
        'Matutino', 'Vespertino', 'Nocturno', 'Sin turno'), total DESC
    `);
    res.json(rows.map(r => ({
      turno:       r.turno,
      grupo:       r.grupo,
      analista:    r.analista,
      total:       Number(r.total),
      completadas: Number(r.completadas),
      rechazadas:  Number(r.rechazadas),
      en_proceso:  Number(r.en_proceso),
    })));
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Error del servidor" });
  }
});

module.exports = router;
