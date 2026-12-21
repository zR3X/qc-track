const db = require("../db");
const { CATEGORIES } = require("./categories");

/** Un solo contador para todas las categorías: cada ticket nuevo es único en la planta. */
const GLOBAL = "global";

async function maxTicket(table) {
  try {
    const [[row]] = await db.execute(`SELECT COALESCE(MAX(ticket), 0) AS max FROM \`${table}\``);
    return Number(row.max) || 0;
  } catch (e) {
    if (e.code === "ER_NO_SUCH_TABLE") return 0;
    throw e;
  }
}

/**
 * Siguiente ticket consecutivo, compartido entre categorías (fila `global` de contador_tickets).
 * El contador arranca (y se corrige) con el mayor ticket de todas las tablas y de los contadores
 * viejos por categoría, para no repetir números; LAST_INSERT_ID(expr) hace el incremento atómico
 * para que dos operadores simultáneos no reciban el mismo número.
 */
async function nextTicket() {
  const maxes = await Promise.all(Object.values(CATEGORIES).map((c) => maxTicket(c.muestras)));
  const [[old]] = await db.execute(
    "SELECT COALESCE(MAX(ultimo), 0) AS max FROM contador_tickets WHERE categoria <> ?",
    [GLOBAL]
  );
  const seed = Math.max(Number(old.max) || 0, ...maxes);
  await db.execute(
    `INSERT INTO contador_tickets (categoria, ultimo) VALUES (?, ?)
     ON DUPLICATE KEY UPDATE ultimo = GREATEST(ultimo, VALUES(ultimo))`,
    [GLOBAL, seed]
  );
  const [result] = await db.execute(
    "UPDATE contador_tickets SET ultimo = LAST_INSERT_ID(ultimo + 1) WHERE categoria = ?",
    [GLOBAL]
  );
  if (!result.insertId) throw new Error("No se pudo generar el número de ticket");
  return Number(result.insertId);
}

module.exports = { nextTicket };
