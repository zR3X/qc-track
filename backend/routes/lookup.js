const express = require("express");
const db = require("../db");
const router = express.Router();

// GET /api/lookup/empleados — descripciones_1.master, excluir dados de baja
router.get("/empleados", async (req, res) => {
  try {
    const [rows] = await db.execute(
      `SELECT
         \`NUMERO DE EMPLEADO\`                        AS numero_empleado,
         SUBSTRING_INDEX(\`NOMBRE\`,   ' ', 1)         AS nombre_empleado,
         SUBSTRING_INDEX(\`APELLIDO\`, ' ', 1)         AS apellido_empleado
       FROM descripciones_1.master
       WHERE (\`FECHA DE BAJA\` IS NULL
          OR  \`FECHA DE BAJA\` = ''
          OR  \`FECHA DE BAJA\` = '0000-00-00')
       ORDER BY \`NOMBRE\`, \`APELLIDO\`
       LIMIT 1000`
    );
    res.json(rows);
  } catch (e) {
    console.error("lookup/empleados:", e.message);
    res.status(500).json({ error: e.message });
  }
});

// GET /api/lookup/materiales — mfg.materiales
router.get("/materiales", async (req, res) => {
  try {
    const [rows] = await db.execute(
      `SELECT
         CODIGO      AS codigo_material,
         DESCRIPCION AS nombre_material,
         PLANTA      AS planta
       FROM mfg.materiales
       ORDER BY CODIGO
       LIMIT 1000`
    );
    res.json(rows);
  } catch (e) {
    console.error("lookup/materiales:", e.message);
    res.status(500).json({ error: e.message });
  }
});

// GET /api/lookup/tanques-cat — mfg.tanques JOIN mfg.plantas
router.get("/tanques-cat", async (req, res) => {
  try {
    const [rows] = await db.execute(
      `SELECT
         t.idtanques           AS id,
         t.DESCRIPCION         AS tanque,
         p.DESCRIPCION         AS planta,
         t.PLANTA              AS planta_id
       FROM mfg.tanques t
       LEFT JOIN mfg.plantas p ON p.idplantas = t.PLANTA
       ORDER BY t.PLANTA, t.DESCRIPCION
       LIMIT 500`
    );
    res.json(rows);
  } catch (e) {
    console.error("lookup/tanques-cat:", e.message);
    res.status(500).json({ error: e.message });
  }
});

// GET /api/lookup/plantas — mfg.plantas
router.get("/plantas", async (req, res) => {
  try {
    const [rows] = await db.execute(
      `SELECT idplantas AS id, DESCRIPCION AS descripcion
       FROM mfg.plantas
       ORDER BY DESCRIPCION
       LIMIT 200`
    );
    res.json(rows);
  } catch (e) {
    console.error("lookup/plantas:", e.message);
    res.status(500).json({ error: e.message });
  }
});

module.exports = router;
