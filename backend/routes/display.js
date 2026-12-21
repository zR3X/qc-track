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
        m.fase,
        m.actualizado_en,
        m.creado_en,
        r.codigo_orden,
        r.nombre_material,
        r.codigo_material,
        r.planta,
        r.grupo_turno,
        r.codigo_reactor,
        r.nombre_reactor,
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
      WHERE (
          m.estado IN ('pendiente','en_proceso')
          OR (m.estado = 'completada' AND m.actualizado_en >= DATE_SUB(NOW(), INTERVAL 1 MINUTE))
          OR (
            m.estado IN ('completada','rechazada')
            AND EXISTS (
              SELECT 1 FROM chat_messages cm2
              WHERE cm2.muestra_id = m.id AND cm2.sender_role = 'operator' AND cm2.leido = 0
            )
          )
        )
        -- Cancelados fuera del tablero aunque tengan mensajes sin leer:
        -- ni el ticket cancelado ni las etapas anteriores de una orden cuya etapa posterior se canceló
        AND m.estado <> 'cancelada'
        AND NOT EXISTS (
          SELECT 1
          FROM Registo_ccr r3
          JOIN muestras m3 ON m3.id = r3.muestra_id
          WHERE r.codigo_orden IS NOT NULL
            AND r3.codigo_orden = r.codigo_orden
            AND m3.fase > m.fase
            AND m3.estado = 'cancelada'
        )
      ORDER BY
        COALESCE(m.actualizado_en, m.creado_en) DESC,
        m.id DESC
      LIMIT 80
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
      reactor:      (() => {
        const nombre = String(r.nombre_reactor || "").trim();
        const codigo = String(r.codigo_reactor || "").trim();
        const inParens = nombre.match(/\(([^)]+)\)/);
        if (inParens?.[1]) return inParens[1].trim();
        // Código corto tipo V901 / V-472 (no el recurso largo C20301R1)
        const short = (nombre.match(/\b(V-?\d{2,4}(?:\s*\/\s*V-?\d{2,4})?|[A-Z]\d{3,4}(?:\s*\/\s*[A-Z]\d{3,4})?)\b/i) || [])[1];
        if (short) return short.replace(/\s+/g, "");
        if (codigo && !/^C\d/i.test(codigo) && codigo.length <= 12) return codigo;
        if (nombre && nombre.length <= 12 && !/^C\d/i.test(nombre)) return nombre;
        return codigo || nombre || null;
      })(),
      fase:         r.fase || 1,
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
