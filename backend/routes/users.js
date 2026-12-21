const express = require("express");
const db = require("../db");
const { authMiddleware } = require("../middleware/auth");
const { normalizePin, nextAvailablePin } = require("../middleware/pins");
const { CATEGORIES } = require("../lib/categories");
const { toApiRole, toDbRole } = require("../lib/roles");
const { normalizeAnalystGroup } = require("../lib/analyst-shifts");

const router = express.Router();

function toApiUser(u) {
  return {
    id:            u.id,
    username:      u.usuario,
    role:          toApiRole(u.rol),
    name:          u.nombre,
    active:        u.activo,
    created_at:    u.creado_en,
    pin:           u.contrasena ?? undefined,
    analyst_shift: u.turno_analista || null,
    analyst_group: u.grupo_analista || null,
  };
}

function resolveGroupForRole(rolDB, rawGroup) {
  if (rolDB !== "analista") return null;
  return normalizeAnalystGroup(rawGroup, { required: false });
}

router.get("/analysts", authMiddleware(["admin", "analyst"]), async (req, res) => {
  try {
    const [rows] = await db.execute(`
      SELECT
        u.id,
        u.nombre AS name,
        COALESCE(SUM(m.estado IN ('pendiente', 'en_proceso', 'rechazada')), 0) AS active_count,
        COALESCE(SUM(m.estado = 'en_proceso'), 0) AS in_progress_count
      FROM usuarios u
      LEFT JOIN (
        ${Object.values(CATEGORIES)
          .map((T) => `SELECT asignado_a, estado FROM \`${T.muestras}\``)
          .join(" UNION ALL ")}
      ) m ON m.asignado_a = u.id
      WHERE u.rol = 'analista' AND u.activo = 1
      GROUP BY u.id, u.nombre
      ORDER BY u.nombre
    `);
    res.json(rows.map(r => ({
      id: r.id,
      name: r.name,
      active_count: Number(r.active_count) || 0,
      in_progress_count: Number(r.in_progress_count) || 0,
    })));
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Error del servidor" });
  }
});

router.get("/", authMiddleware(["admin"]), async (req, res) => {
  try {
    const [rows] = await db.execute(
      "SELECT id, usuario, contrasena, rol, nombre, activo, creado_en, turno_analista, grupo_analista FROM usuarios ORDER BY creado_en DESC"
    );
    res.json(rows.map(toApiUser));
  } catch (e) {
    res.status(500).json({ error: "Error del servidor" });
  }
});

router.post("/", authMiddleware(["admin"]), async (req, res) => {
  try {
    const { username, role, name } = req.body;
    const pin = normalizePin(req.body.pin ?? req.body.password);

    if (!role || !name)
      return res.status(400).json({ error: "Nombre y rol son requeridos" });
    const rolDB = toDbRole(role);
    if (!rolDB) return res.status(400).json({ error: "Rol inválido" });

    let grupoAnalista;
    try {
      grupoAnalista = resolveGroupForRole(rolDB, req.body.analyst_group);
    } catch (err) {
      return res.status(err.status || 400).json({ error: err.message });
    }

    const assignedPin = pin || await nextAvailablePin(db, role);

    const [pinTaken] = await db.execute(
      "SELECT id FROM usuarios WHERE contrasena=?",
      [assignedPin]
    );
    if (pinTaken.length) return res.status(409).json({ error: "Ese PIN ya está en uso" });

    const usuario = (username && String(username).trim()) || assignedPin;

    const [existing] = await db.execute("SELECT id FROM usuarios WHERE usuario=?", [usuario]);
    if (existing.length > 0) return res.status(409).json({ error: "El usuario ya existe" });

    const [result] = await db.execute(
      "INSERT INTO usuarios (usuario, contrasena, rol, nombre, turno_analista, grupo_analista) VALUES (?,?,?,?,NULL,?)",
      [usuario, assignedPin, rolDB, name, grupoAnalista]
    );
    const [rows] = await db.execute(
      "SELECT id, usuario, contrasena, rol, nombre, activo, creado_en, turno_analista, grupo_analista FROM usuarios WHERE id=?",
      [result.insertId]
    );
    res.status(201).json(toApiUser(rows[0]));
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Error del servidor" });
  }
});

router.put("/:id", authMiddleware(["admin"]), async (req, res) => {
  try {
    const { name, username, role, active } = req.body;
    const pin = normalizePin(req.body.pin ?? req.body.password);
    const hasGroup = Object.prototype.hasOwnProperty.call(req.body, "analyst_group");

    if (username) {
      const [existing] = await db.execute(
        "SELECT id FROM usuarios WHERE usuario=? AND id != ?",
        [username, req.params.id]
      );
      if (existing.length > 0)
        return res.status(409).json({ error: "El usuario ya está en uso" });
    }

    if (pin) {
      const [pinTaken] = await db.execute(
        "SELECT id FROM usuarios WHERE contrasena=? AND id != ?",
        [pin, req.params.id]
      );
      if (pinTaken.length) return res.status(409).json({ error: "Ese PIN ya está en uso" });
      await db.execute("UPDATE usuarios SET contrasena=? WHERE id=?", [pin, req.params.id]);
    }

    const rolDB = role ? toDbRole(role) : null;
    if (role && !rolDB) return res.status(400).json({ error: "Rol inválido" });

    const [[current]] = await db.execute(
      "SELECT rol, turno_analista, grupo_analista FROM usuarios WHERE id=?",
      [req.params.id]
    );
    if (!current) return res.status(404).json({ error: "Usuario no encontrado" });

    const nextRol = rolDB || current.rol;
    let turnoAnalista = current.turno_analista || null;
    let grupoAnalista = current.grupo_analista || null;
    if (nextRol !== "analista") {
      turnoAnalista = null;
      grupoAnalista = null;
    } else if (hasGroup) {
      try {
        grupoAnalista = resolveGroupForRole(nextRol, req.body.analyst_group);
      } catch (err) {
        return res.status(err.status || 400).json({ error: err.message });
      }
    }

    await db.execute(
      "UPDATE usuarios SET nombre=COALESCE(?,nombre), usuario=COALESCE(?,usuario), rol=COALESCE(?,rol), activo=COALESCE(?,activo), turno_analista=?, grupo_analista=? WHERE id=?",
      [name ?? null, username ?? null, rolDB ?? null, active ?? null, turnoAnalista, grupoAnalista, req.params.id]
    );
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ error: "Error del servidor" });
  }
});

router.delete("/:id", authMiddleware(["admin"]), async (req, res) => {
  try {
    if (req.user.id == req.params.id)
      return res.status(400).json({ error: "No puedes eliminarte a ti mismo" });
    await db.execute("UPDATE usuarios SET activo=0 WHERE id=?", [req.params.id]);
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ error: "Error del servidor" });
  }
});

module.exports = router;
