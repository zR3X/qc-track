// Catálogos de solo lectura para Tanques de Producto: mfg.plantas (HS, QS, NS, MS),
// mfg.tanques (DESCRIPCION "T-408", PLANTA = idplantas) y todo mfg.materiales.
const tankCollator = new Intl.Collator("es", { numeric: true, sensitivity: "base" });

/** Subconsulta con la planta de cada tanque: columnas `planta` y `tanque`. */
const TANKS_SQL = `
  SELECT DISTINCT TRIM(p.\`DESCRIPCION\`) AS planta, TRIM(t.\`DESCRIPCION\`) AS tanque
  FROM mfg.tanques t
  JOIN mfg.plantas p ON p.\`idplantas\` = t.\`PLANTA\`
  WHERE t.\`DESCRIPCION\` IS NOT NULL AND TRIM(t.\`DESCRIPCION\`) <> ''`;

/** Plantas del catálogo de tanques (para unir con las ya registradas). */
const TANK_PLANTS_SQL = `
  SELECT TRIM(\`DESCRIPCION\`) AS planta FROM mfg.plantas
  WHERE \`DESCRIPCION\` IS NOT NULL AND TRIM(\`DESCRIPCION\`) <> ''`;

async function listTanks(db, planta) {
  const [rows] = await db.execute(`SELECT tanque FROM (${TANKS_SQL}) x WHERE x.planta = ?`, [String(planta || "").trim()]);
  return rows
    .map((r) => ({ codigo: r.tanque, nombre: r.tanque, planta }))
    .sort((a, b) => tankCollator.compare(a.codigo, b.codigo));
}

async function findTank(db, planta, tanque) {
  const [[row]] = await db.execute(
    `SELECT planta, tanque FROM (${TANKS_SQL}) x WHERE x.planta = ? AND x.tanque = ? LIMIT 1`,
    [String(planta || "").trim(), String(tanque || "").trim()]
  );
  return row || null;
}

/** Materiales de 8 dígitos de todo el catálogo (un tanque puede tener cualquiera). */
async function listMaterials(db) {
  const [rows] = await db.execute(`
    SELECT \`CODIGO\` AS codigo, MIN(\`DESCRIPCION\`) AS nombre
    FROM mfg.materiales
    WHERE \`CODIGO\` REGEXP '^[0-9]{8}$'
    GROUP BY \`CODIGO\`
    ORDER BY \`CODIGO\`
  `);
  return rows;
}

async function findMaterial(db, codigo) {
  const [[row]] = await db.execute(
    "SELECT MIN(`DESCRIPCION`) AS nombre FROM mfg.materiales WHERE `CODIGO` = ?",
    [String(codigo || "").trim()]
  );
  return row?.nombre ? { codigo: String(codigo).trim(), nombre: row.nombre } : null;
}

module.exports = { TANK_PLANTS_SQL, listTanks, findTank, listMaterials, findMaterial };
