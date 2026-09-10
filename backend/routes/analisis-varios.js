const express = require("express");
const db = require("../db");
const { authMiddleware } = require("../middleware/auth");

const router = express.Router();
const nowUTC = () => new Date().toISOString().slice(0, 19).replace("T", " ");
const VALID_ESTADOS = ["pendiente", "en_proceso", "completada", "rechazada", "cancelada"];

router.get("/", async (req, res) => {
  try {
    const { estado, q, limit = 200 } = req.query;
    const conditions = [];
    const params = [];

    if (estado && VALID_ESTADOS.includes(estado)) {
      conditions.push("estado = ?");
      params.push(estado);
    }
    if (q && String(q).trim()) {
      const like = `%${String(q).trim()}%`;
      conditions.push("(codigo LIKE ? OR material LIKE ? OR parametros LIKE ? OR nombre_empleado LIKE ? OR apellido_empleado LIKE ? OR numero_empleado LIKE ?)");
      params.push(like, like, like, like, like, like);
    }

    const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
    const lim = Math.min(500, Math.max(1, parseInt(limit) || 200));
    const [rows] = await db.execute(
      `SELECT * FROM analisis_varios ${where} ORDER BY creado_en DESC LIMIT ${lim}`,
      params
    );
    res.json(rows);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Error del servidor" });
  }
});

router.post("/", async (req, res) => {
  try {
    const { material, numero_empleado, nombre_empleado, apellido_empleado, grupo_turno, parametros } = req.body;
    if (!material || !numero_empleado || !grupo_turno)
      return res.status(400).json({ error: "Campos requeridos faltantes" });
    const [result] = await db.execute(
      "INSERT INTO analisis_varios (codigo, material, numero_empleado, nombre_empleado, apellido_empleado, grupo_turno, parametros, creado_en) VALUES (?,?,?,?,?,?,?,?)",
      ["AV-0", material, numero_empleado, nombre_empleado || null, apellido_empleado || null, grupo_turno, parametros || null, nowUTC()]
    );
    const id = result.insertId;
    await db.execute("UPDATE analisis_varios SET codigo=? WHERE id=?", [`AV-${id}`, id]);
    const [[row]] = await db.execute("SELECT * FROM analisis_varios WHERE id=?", [id]);
    res.status(201).json(row);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Error del servidor" });
  }
});

router.put("/:id", authMiddleware(["admin", "analyst"]), async (req, res) => {
  try {
    const id = parseInt(req.params.id);
    const { estado } = req.body;
    if (!id) return res.status(400).json({ error: "ID inválido" });
    if (!estado || !VALID_ESTADOS.includes(estado))
      return res.status(400).json({ error: "Estado inválido" });

    const [[existing]] = await db.execute("SELECT id FROM analisis_varios WHERE id=?", [id]);
    if (!existing) return res.status(404).json({ error: "No encontrado" });

    await db.execute("UPDATE analisis_varios SET estado=?, actualizado_en=? WHERE id=?", [estado, nowUTC(), id]);
    const [[row]] = await db.execute("SELECT * FROM analisis_varios WHERE id=?", [id]);
    res.json(row);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Error del servidor" });
  }
});

router.delete("/:id", authMiddleware(["admin"]), async (req, res) => {
  try {
    const id = parseInt(req.params.id);
    if (!id) return res.status(400).json({ error: "ID inválido" });
    const [[existing]] = await db.execute("SELECT id FROM analisis_varios WHERE id=?", [id]);
    if (!existing) return res.status(404).json({ error: "No encontrado" });
    await db.execute("UPDATE analisis_varios SET estado='cancelada', actualizado_en=? WHERE id=?", [nowUTC(), id]);
    res.json({ ok: true });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Error del servidor" });
  }
});

module.exports = router;
