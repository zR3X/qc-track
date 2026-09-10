const express = require("express");
const db = require("../db");

const router = express.Router();

// Público — sin auth — solo lectura para el tablero de pantalla
router.get("/samples", async (req, res) => {
  try {
    const [rows] = await db.execute(`
      SELECT
        m.id,
        m.ticket,
        m.nombre_producto,
        m.lote,
        m.estado,
        m.actualizado_en,
        m.creado_en,
        r.codigo_orden,
        r.nombre_material,
        r.codigo_material,
        r.planta,
        r.grupo_turno,
        u.nombre AS analista_nombre,
        (
          SELECT COUNT(*)
          FROM chat_messages cm
          WHERE cm.muestra_id = m.id
            AND cm.sender_role = 'operator'
            AND cm.leido = 0
        ) AS unread_chat,
        (
          SELECT tp2.nombre
          FROM pasos_muestra pm2
          JOIN tipos_paso tp2 ON pm2.tipo_paso_id = tp2.id
          WHERE pm2.muestra_id = m.id AND pm2.estado = 'en_proceso'
          ORDER BY tp2.orden LIMIT 1
        ) AS paso_activo,
        (
          SELECT tp2.color
          FROM pasos_muestra pm2
          JOIN tipos_paso tp2 ON pm2.tipo_paso_id = tp2.id
          WHERE pm2.muestra_id = m.id AND pm2.estado = 'en_proceso'
          ORDER BY tp2.orden LIMIT 1
        ) AS paso_color,
        (
          SELECT tp2.nombre
          FROM pasos_muestra pm2
          JOIN tipos_paso tp2 ON pm2.tipo_paso_id = tp2.id
          WHERE pm2.muestra_id = m.id AND pm2.estado = 'aprobado'
          ORDER BY tp2.orden DESC LIMIT 1
        ) AS ultimo_paso
      FROM muestras m
      LEFT JOIN usuarios u ON m.asignado_a = u.id
      LEFT JOIN Registo_ccr r ON r.muestra_id = m.id
      WHERE
        m.estado IN ('pendiente','en_proceso','completada','rechazada')
        AND (
          m.estado IN ('pendiente','en_proceso')
          OR m.actualizado_en >= DATE_SUB(NOW(), INTERVAL 3 HOUR)
        )
      ORDER BY
        CASE m.estado
          WHEN 'en_proceso' THEN 1
          WHEN 'pendiente'  THEN 2
          WHEN 'completada' THEN 3
          WHEN 'rechazada'  THEN 4
          ELSE 5
        END,
        m.actualizado_en DESC
      LIMIT 30
    `);

    res.json(rows.map(r => ({
      id:           r.id,
      ticket:       r.ticket || r.id,
      product:      r.nombre_material || r.nombre_producto || "—",
      batch:        r.lote            || null,
      material_code: r.codigo_material || r.lote || null,
      status:       r.estado,
      current_step: r.paso_activo     || r.ultimo_paso || null,
      step_color:   r.paso_color      || null,
      order_code:   r.codigo_orden    || null,
      plant:        r.planta          || null,
      shift:        r.grupo_turno     || null,
      analyst:      r.analista_nombre || null,
      unread_chat:  Number(r.unread_chat) || 0,
      updated_at:   r.actualizado_en,
      created_at:   r.creado_en,
    })));
  } catch (e) {
    console.error("display /samples:", e);
    res.status(500).json({ error: "Error del servidor" });
  }
});

module.exports = router;
