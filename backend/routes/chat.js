const express = require("express");
const db = require("../db");
const { authMiddleware } = require("../middleware/auth");
const { normalizePin } = require("../middleware/pins");
const { CATEGORIES } = require("../lib/categories");
const { createPinGuard } = require("../lib/pin-guard");
const { GERENTE_CHAT_TTL_S, signGerenteChatToken } = require("../lib/gerente-chat");

const pinGuard = createPinGuard();

function createChatRouter(T = CATEGORIES.op) {
  const router = express.Router();
  const ev = (name) => T.eventPrefix + name;

  // POST /gerente-auth — PIN del gerente de producción para escribir en cualquier chat (público)
  router.post("/gerente-auth", async (req, res) => {
    const ip = req.ip || "?";
    try {
      const blockedMs = pinGuard.blockedFor(ip);
      if (blockedMs) {
        return res.status(429).json({ error: `Demasiados intentos. Espera ${Math.ceil(blockedMs / 1000)} s.` });
      }
      const pin = normalizePin(req.body?.pin);
      if (!pin) return res.status(400).json({ error: "Ingresa el PIN" });

      const [[owner]] = await db.execute(
        "SELECT id, nombre FROM usuarios WHERE contrasena=? AND activo=1 AND rol='gerente' LIMIT 1",
        [pin]
      );
      if (!owner) {
        pinGuard.registerFail(ip);
        return res.status(401).json({ error: "PIN incorrecto o no es de un gerente de producción" });
      }
      pinGuard.reset(ip);

      res.json({
        token: signGerenteChatToken(T.id, owner.id),
        expires_at: new Date(Date.now() + GERENTE_CHAT_TTL_S * 1000).toISOString(),
        name: owner.nombre,
      });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: "Error del servidor" });
    }
  });

  // GET /:sampleId — historial de mensajes
  router.get("/:sampleId", async (req, res) => {
    try {
      const [rows] = await db.execute(
        `SELECT id, muestra_id, sender_name, sender_role, body, created_at
         FROM \`${T.chat}\`
         WHERE muestra_id = ?
         ORDER BY created_at ASC`,
        [req.params.sampleId]
      );
      res.json(rows);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: "Error al cargar mensajes" });
    }
  });

  // PUT /:sampleId/read — analista marca mensajes del operador y del gerente como leídos
  router.put("/:sampleId/read", authMiddleware(), async (req, res) => {
    try {
      await db.execute(
        `UPDATE \`${T.chat}\` SET leido=1 WHERE muestra_id=? AND sender_role IN ('operator','gerente') AND leido=0`,
        [req.params.sampleId]
      );
      const io = req.app.get("io");
      if (io) {
        io.emit(ev("display-changed"), {
          type: "chat-read",
          sampleId: Number(req.params.sampleId),
        });
      }
      res.json({ ok: true });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: "Error al marcar como leídos" });
    }
  });

  // PUT /:sampleId/read-operator — operador marca mensajes de analista/jefe_turno/gerente como leídos (público)
  router.put("/:sampleId/read-operator", async (req, res) => {
    try {
      const [result] = await db.execute(
        `UPDATE \`${T.chat}\` SET leido_operador=1 WHERE muestra_id=? AND sender_role IN ('analyst','jefe_turno','gerente') AND leido_operador=0`,
        [req.params.sampleId]
      );
      // Evento propio: "display-changed / chat-read" es del analista y apaga la alarma del tablero
      if (result.affectedRows) {
        req.app.get("io")?.emit(ev("chat-read-operator"), { sampleId: Number(req.params.sampleId) });
      }
      res.json({ ok: true });
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: "Error al marcar como leídos" });
    }
  });

  // GET /unread/counts — mensajes no leídos del operador y del gerente (para Dashboard, requiere auth)
  router.get("/unread/counts", authMiddleware(), async (req, res) => {
    try {
      const [rows] = await db.execute(
        `SELECT muestra_id, COUNT(*) AS count
         FROM \`${T.chat}\`
         WHERE sender_role IN ('operator', 'gerente') AND leido = 0
         GROUP BY muestra_id`
      );
      res.json(rows);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: "Error al obtener conteos" });
    }
  });

  // GET /unread-operator/counts — mensajes no leídos de analista/jefe_turno/gerente (para PublicStatus, público)
  router.get("/unread-operator/counts", async (req, res) => {
    try {
      const [rows] = await db.execute(
        `SELECT muestra_id, COUNT(*) AS count
         FROM \`${T.chat}\`
         WHERE sender_role IN ('analyst', 'jefe_turno', 'gerente') AND leido_operador = 0
         GROUP BY muestra_id`
      );
      res.json(rows);
    } catch (e) {
      console.error(e);
      res.status(500).json({ error: "Error al obtener conteos" });
    }
  });

  return router;
}

module.exports = { createChatRouter };
