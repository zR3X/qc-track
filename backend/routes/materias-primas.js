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
      conditions.push("(codigo LIKE ? OR lote LIKE ? OR codigo_material LIKE ? OR nombre_material LIKE ? OR nombre_empleado LIKE ? OR apellido_empleado LIKE ? OR numero_empleado LIKE ? OR tipo LIKE ?)");
      params.push(like, like, like, like, like, like, like, like);
    }

    const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
    const lim = Math.min(500, Math.max(1, parseInt(limit) || 200));
    const [rows] = await db.execute(
      `SELECT * FROM materias_primas ${where} ORDER BY creado_en DESC LIMIT ${lim}`,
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
    const { tipo, lote, codigo_material, nombre_material, numero_empleado, nombre_empleado, apellido_empleado, grupo_turno } = req.body;
    if (!tipo || !lote || !codigo_material || !numero_empleado || !grupo_turno)
      return res.status(400).json({ error: "Campos requeridos faltantes" });
    const [[existing]] = await db.execute("SELECT id FROM materias_primas WHERE lote=?", [lote]);
    if (existing) return res.status(409).json({ error: `El lote ${lote} ya está registrado` });
    const [result] = await db.execute(
      `INSERT INTO materias_primas
         (codigo, tipo, lote, codigo_material, nombre_material, numero_empleado, nombre_empleado, apellido_empleado, grupo_turno, creado_en)
       VALUES (?,?,?,?,?,?,?,?,?,?)`,
      ["MP-0", tipo, lote, codigo_material, nombre_material || null, numero_empleado, nombre_empleado || null, apellido_empleado || null, grupo_turno, nowUTC()]
    );
    const id = result.insertId;
    await db.execute("UPDATE materias_primas SET codigo=? WHERE id=?", [`MP-${id}`, id]);
    const [[row]] = await db.execute("SELECT * FROM materias_primas WHERE id=?", [id]);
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

    const [[existing]] = await db.execute("SELECT id FROM materias_primas WHERE id=?", [id]);
    if (!existing) return res.status(404).json({ error: "No encontrado" });

    await db.execute("UPDATE materias_primas SET estado=?, actualizado_en=? WHERE id=?", [estado, nowUTC(), id]);
    const [[row]] = await db.execute("SELECT * FROM materias_primas WHERE id=?", [id]);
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
    const [[existing]] = await db.execute("SELECT id FROM materias_primas WHERE id=?", [id]);
    if (!existing) return res.status(404).json({ error: "No encontrado" });
    await db.execute("UPDATE materias_primas SET estado='cancelada', actualizado_en=? WHERE id=?", [nowUTC(), id]);
    res.json({ ok: true });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Error del servidor" });
  }
});

module.exports = router;
