const express = require("express");
const db = require("../db");
const router = express.Router();

const nowUTC = () => new Date().toISOString().slice(0, 19).replace("T", " ");

/** Orden sellada en tabla, o ya marcada Terminar (confirmado_operador=1) */
async function findOrdenSellada(codigoOrden) {
  const codigo = String(codigoOrden || "").trim();
  if (!codigo) return null;

  const [[row]] = await db.execute(
    `SELECT codigo_orden, planta, reactor, sellada_en
     FROM ordenes_selladas
     WHERE codigo_orden = ?
     LIMIT 1`,
    [codigo]
  );
  if (row) {
    return {
      sellada: true,
      codigo_orden: row.codigo_orden,
      planta: row.planta,
      reactor: row.reactor,
      fecha: row.sellada_en,
      fuente: "ordenes_selladas",
    };
  }

  // Fallback: Terminar ya puso confirmado_operador=1 (sirve para órdenes terminadas antes del sellado)
  const [[conf]] = await db.execute(
    `SELECT rc.codigo_orden, rc.planta, rc.nombre_reactor, rc.codigo_reactor, m.confirmado_en
     FROM muestras m
     JOIN Registo_ccr rc ON rc.muestra_id = m.id
     WHERE rc.codigo_orden = ?
       AND m.confirmado_operador = 1
     ORDER BY m.confirmado_en DESC, m.id DESC
     LIMIT 1`,
    [codigo]
  );
  if (conf) {
    return {
      sellada: true,
      codigo_orden: conf.codigo_orden,
      planta: conf.planta || "",
      reactor: conf.nombre_reactor || conf.codigo_reactor || null,
      fecha: conf.confirmado_en,
      fuente: "confirmado_operador",
    };
  }

  return null;
}

// ── Sellar una orden (público — al pulsar Terminar) ───────────────────────
router.post("/sellar", async (req, res) => {
  try {
    const { codigo_orden, planta, reactor } = req.body;
    if (!codigo_orden) return res.status(400).json({ error: "codigo_orden requerido" });

    const codigo = String(codigo_orden).trim();
    const existing = await findOrdenSellada(codigo);
    if (existing?.fuente === "ordenes_selladas") {
      return res.json({ success: true, already: true, ...existing });
    }

    try {
      await db.execute(
        "INSERT INTO ordenes_selladas (codigo_orden, planta, reactor, sellada_en) VALUES (?,?,?,?)",
        [codigo, planta || existing?.planta || "", reactor || existing?.reactor || null, nowUTC()]
      );
    } catch (e) {
      if (e.code !== "ER_DUP_ENTRY") throw e;
      return res.json({ success: true, already: true, codigo_orden: codigo });
    }

    res.json({ success: true, codigo_orden: codigo });
  } catch (e) {
    console.error("sellar orden:", e);
    res.status(500).json({ error: "Error del servidor" });
  }
});

// ── Verificar si una orden está sellada / terminada ───────────────────────
router.get("/verificar/:codigo_orden", async (req, res) => {
  try {
    const found = await findOrdenSellada(req.params.codigo_orden);
    if (found) return res.json(found);
    res.json({ sellada: false });
  } catch (e) {
    console.error("verificar orden:", e);
    res.status(500).json({ error: "Error del servidor" });
  }
});

module.exports = router;
module.exports.findOrdenSellada = findOrdenSellada;
