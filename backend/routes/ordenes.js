const express = require("express");
const db = require("../db");
const { CATEGORIES } = require("../lib/categories");

const nowUTC = () => new Date().toISOString().slice(0, 19).replace("T", " ");

/** Solo cuenta como terminada si está en la tabla de selladas (Terminar explícito). */
async function findOrdenSellada(codigoOrden, T = CATEGORIES.op) {
  const codigo = String(codigoOrden || "").trim();
  if (!codigo) return null;

  const [[row]] = await db.execute(
    `SELECT codigo_orden, planta, reactor, sellada_en
     FROM \`${T.selladas}\`
     WHERE codigo_orden = ?
     LIMIT 1`,
    [codigo]
  );
  if (!row) return null;

  // Sello huérfano: si la última fase sigue en vista pública (sin Terminar real),
  // la orden NO está cerrada — limpiar sello falso.
  const [[latest]] = await db.execute(
    `SELECT m.confirmado_operador, m.estado
     FROM \`${T.muestras}\` m
     JOIN \`${T.registro}\` rc ON rc.muestra_id = m.id
     WHERE rc.codigo_orden = ?
     ORDER BY m.fase DESC, m.id DESC
     LIMIT 1`,
    [codigo]
  );
  if (latest && Number(latest.confirmado_operador) !== 1) {
    await db.execute(`DELETE FROM \`${T.selladas}\` WHERE codigo_orden = ?`, [codigo]);
    return null;
  }

  return {
    sellada: true,
    codigo_orden: row.codigo_orden,
    planta: row.planta,
    reactor: row.reactor,
    fecha: row.sellada_en,
    fuente: T.selladas,
  };
}

function createOrdenesRouter(T = CATEGORIES.op) {
  const router = express.Router();

  // ── Sellar una orden (público — al pulsar Terminar) ───────────────────────
  router.post("/sellar", async (req, res) => {
    try {
      const { codigo_orden, planta, reactor } = req.body;
      if (!codigo_orden) return res.status(400).json({ error: "codigo_orden requerido" });

      const codigo = String(codigo_orden).trim();
      const existing = await findOrdenSellada(codigo, T);
      if (existing) {
        return res.json({ success: true, already: true, ...existing });
      }

      try {
        await db.execute(
          `INSERT INTO \`${T.selladas}\` (codigo_orden, planta, reactor, sellada_en) VALUES (?,?,?,?)`,
          [codigo, planta || "", reactor || null, nowUTC()]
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

  // ── Reabrir orden (deshacer Terminar) ─────────────────────────────────────
  router.post("/reabrir", async (req, res) => {
    try {
      const codigo = String(req.body?.codigo_orden || "").trim();
      if (!codigo) return res.status(400).json({ error: "codigo_orden requerido" });
      await db.execute(`DELETE FROM \`${T.selladas}\` WHERE codigo_orden = ?`, [codigo]);
      res.json({ success: true, codigo_orden: codigo });
    } catch (e) {
      console.error("reabrir orden:", e);
      res.status(500).json({ error: "Error del servidor" });
    }
  });

  // ── Verificar si una orden está sellada / terminada ───────────────────────
  router.get("/verificar/:codigo_orden", async (req, res) => {
    try {
      const found = await findOrdenSellada(req.params.codigo_orden, T);
      if (found) return res.json(found);
      res.json({ sellada: false });
    } catch (e) {
      console.error("verificar orden:", e);
      res.status(500).json({ error: "Error del servidor" });
    }
  });

  return router;
}

module.exports = { createOrdenesRouter, findOrdenSellada };
