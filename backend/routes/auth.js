const express = require("express");
const jwt = require("jsonwebtoken");
const db = require("../db");
const { authMiddleware, JWT_SECRET } = require("../middleware/auth");
const { normalizePin } = require("../middleware/pins");
const { toApiRole, TICKET_EDITOR_ROLES_DB } = require("../lib/roles");
const {
  normalizeAnalystShift,
  normalizeAnalystGroup,
  shiftAt,
} = require("../lib/analyst-shifts");

const router = express.Router();

function toAuthUser(row) {
  return {
    id: row.id,
    username: row.usuario ?? row.username,
    role: toApiRole(row.rol),
    name: row.nombre ?? row.name,
    analyst_shift: row.turno_analista || null,
    analyst_group: row.grupo_analista || null,
  };
}

router.post("/login", async (req, res) => {
  try {
    const pin = normalizePin(req.body.pin ?? req.body.password);
    if (!pin) return res.status(400).json({ error: "Ingresa tu código PIN" });

    const [rows] = await db.execute(
      "SELECT * FROM usuarios WHERE contrasena=? AND activo=1 LIMIT 1",
      [pin]
    );
    const user = rows[0];
    if (!user) {
      return res.status(401).json({ error: "PIN incorrecto" });
    }
    if (TICKET_EDITOR_ROLES_DB.includes(user.rol)) {
      return res.status(403).json({ error: "Tu PIN se usa en la pantalla de la planta para corregir tickets" });
    }

    const role = toApiRole(user.rol);
    let turnoAnalista = null;
    let grupoAnalista = null;

    if (role === "analyst") {
      try {
        grupoAnalista = normalizeAnalystGroup(req.body.analyst_group, { required: true });
      } catch (err) {
        return res.status(err.status || 400).json({ error: err.message });
      }
      // Turno siempre automático según la hora de México
      turnoAnalista = shiftAt();
      await db.execute(
        "UPDATE usuarios SET turno_analista=?, grupo_analista=? WHERE id=?",
        [turnoAnalista, grupoAnalista, user.id]
      );
      user.turno_analista = turnoAnalista;
      user.grupo_analista = grupoAnalista;
    } else {
      await db.execute(
        "UPDATE usuarios SET turno_analista=NULL, grupo_analista=NULL WHERE id=?",
        [user.id]
      );
      user.turno_analista = null;
      user.grupo_analista = null;
    }

    const token = jwt.sign(
      { id: user.id, username: user.usuario, role, name: user.nombre },
      JWT_SECRET,
      { expiresIn: "8h" }
    );
    res.json({ token, user: toAuthUser(user) });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Error del servidor" });
  }
});

router.get("/me", authMiddleware(), async (req, res) => {
  try {
    const [rows] = await db.execute(
      "SELECT id, usuario, rol, nombre, creado_en AS created_at, turno_analista, grupo_analista FROM usuarios WHERE id=?",
      [req.user.id]
    );
    const u = rows[0];
    if (!u) return res.status(404).json({ error: "Usuario no encontrado" });
    res.json({ ...toAuthUser(u), created_at: u.created_at });
  } catch (e) {
    res.status(500).json({ error: "Error del servidor" });
  }
});

/**
 * Actualiza turno (al cruzar horario) y/o grupo de lab de la sesión.
 * Si no manda analyst_shift, al aceptar cambio de turno se usa el turno del reloj.
 */
router.put("/shift", authMiddleware(["analyst", "admin"]), async (req, res) => {
  try {
    if (req.user.role !== "analyst") {
      return res.status(400).json({ error: "Solo los analistas tienen turno y grupo de laboratorio" });
    }

    const [[current]] = await db.execute(
      "SELECT turno_analista, grupo_analista FROM usuarios WHERE id=?",
      [req.user.id]
    );
    if (!current) return res.status(404).json({ error: "Usuario no encontrado" });

    let turnoAnalista = current.turno_analista || null;
    let grupoAnalista = current.grupo_analista || null;

    if (Object.prototype.hasOwnProperty.call(req.body, "analyst_shift") || req.body.accept_clock_shift) {
      try {
        turnoAnalista = req.body.accept_clock_shift
          ? shiftAt()
          : normalizeAnalystShift(req.body.analyst_shift, { required: true });
      } catch (err) {
        return res.status(err.status || 400).json({ error: err.message });
      }
    }

    if (Object.prototype.hasOwnProperty.call(req.body, "analyst_group")) {
      try {
        grupoAnalista = normalizeAnalystGroup(req.body.analyst_group, { required: true });
      } catch (err) {
        return res.status(err.status || 400).json({ error: err.message });
      }
    }

    if (!turnoAnalista && !grupoAnalista) {
      return res.status(400).json({ error: "Indica el turno o el grupo" });
    }

    await db.execute(
      "UPDATE usuarios SET turno_analista=?, grupo_analista=? WHERE id=?",
      [turnoAnalista, grupoAnalista, req.user.id]
    );
    res.json({ analyst_shift: turnoAnalista, analyst_group: grupoAnalista });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Error del servidor" });
  }
});

module.exports = router;
