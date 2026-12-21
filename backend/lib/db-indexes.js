// Crea un índice si no existe (idempotente: se puede correr en cada arranque).
// MySQL en Windows guarda los nombres de tabla en minúsculas, por eso se compara sin mayúsculas.
// table / name / columns salen de listas fijas del código, nunca de datos del usuario.
async function ensureIndex(db, table, name, columns) {
  const [rows] = await db.query(
    `SELECT 1 FROM information_schema.statistics
      WHERE table_schema = DATABASE() AND LOWER(table_name) = LOWER(?) AND index_name = ? LIMIT 1`,
    [table, name]
  );
  if (rows.length) return false;
  const cols = columns.map((c) => `\`${c}\``).join(", ");
  try {
    await db.query(`ALTER TABLE \`${table}\` ADD INDEX \`${name}\` (${cols})`);
    return true;
  } catch (e) {
    if (e?.errno === 1061 || e?.code === "ER_DUP_KEYNAME") return false; // otro proceso lo creó
    throw e;
  }
}

module.exports = { ensureIndex };
