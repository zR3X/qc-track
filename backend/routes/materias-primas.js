const express = require("express");
const db = require("../db");
const router = express.Router();
const nowUTC = () => new Date().toISOString().slice(0, 19).replace("T", " ");

router.get("/", async (req, res) => {
  try {
    const [rows] = await db.execute("SELECT * FROM materias_primas ORDER BY creado_en DESC LIMIT 100");
    res.json(rows);
  } catch (e) { res.status(500).json({ error: "Error del servidor" }); }
});

router.post("/", async (req, res) => {
  try {
    const { tipo, lote, codigo_material, nombre_material, numero_empleado, nombre_empleado, apellido_empleado, grupo_turno } = req.body;
    if (!tipo || !lote || !codigo_material || !numero_empleado || !grupo_turno)
      return res.status(400).json({ error: "Campos requeridos faltantes" });
    // Check lote uniqueness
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
  } catch (e) { console.error(e); res.status(500).json({ error: "Error del servidor" }); }
});

module.exports = router;
