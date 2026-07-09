const express = require("express");
const db = require("../db");
const router = express.Router();
const nowUTC = () => new Date().toISOString().slice(0, 19).replace("T", " ");

router.get("/", async (req, res) => {
  try {
    const [rows] = await db.execute("SELECT * FROM analisis_varios ORDER BY creado_en DESC LIMIT 100");
    res.json(rows);
  } catch (e) { res.status(500).json({ error: "Error del servidor" }); }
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
  } catch (e) { console.error(e); res.status(500).json({ error: "Error del servidor" }); }
});

module.exports = router;
