// Crea (o sincroniza) la base del ambiente de pruebas a partir de la base real.
//   node scripts/crear-bd-pruebas.js
// - Copia la ESTRUCTURA de todas las tablas (CREATE TABLE ... LIKE), sin datos.
// - Copia los DATOS solo de las tablas de configuración (usuarios, tipos_paso).
// - En la base real solo lee (SHOW / SELECT); nunca escribe en ella.
// Se puede correr varias veces: no borra tickets de prueba y vuelve a sincronizar usuarios y pasos.
require("dotenv").config({ path: require("path").join(__dirname, "..", ".env") });
const mysql = require("mysql2/promise");

const SOURCE_DB = process.env.DB_NAME_REAL || "qk-cc-muestras";
const TARGET_DB = process.env.DB_NAME_PRUEBAS || "qk-cc-muestras-pruebas";
const CONFIG_TABLES = ["usuarios", "tipos_paso"];

const quote = (name) => `\`${String(name).replace(/`/g, "``")}\``;

async function main() {
  if (!/prueba/i.test(TARGET_DB) || TARGET_DB === SOURCE_DB) {
    throw new Error(`La base destino "${TARGET_DB}" debe ser distinta de la real y contener "prueba" en el nombre.`);
  }

  const conn = await mysql.createConnection({
    host: process.env.DB_HOST || "10.55.1.20",
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD || "",
    charset: "utf8mb4",
  });

  try {
    const [[sourceInfo]] = await conn.query(
      "SELECT DEFAULT_CHARACTER_SET_NAME AS cs, DEFAULT_COLLATION_NAME AS co FROM information_schema.SCHEMATA WHERE SCHEMA_NAME = ?",
      [SOURCE_DB]
    );
    if (!sourceInfo) throw new Error(`No existe la base real "${SOURCE_DB}".`);

    await conn.query(
      `CREATE DATABASE IF NOT EXISTS ${quote(TARGET_DB)} CHARACTER SET ${sourceInfo.cs} COLLATE ${sourceInfo.co}`
    );
    console.log(`✓ Base ${TARGET_DB} lista`);

    const [tables] = await conn.query(
      "SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? AND TABLE_TYPE = 'BASE TABLE' ORDER BY TABLE_NAME",
      [SOURCE_DB]
    );

    for (const { name } of tables) {
      await conn.query(`CREATE TABLE IF NOT EXISTS ${quote(TARGET_DB)}.${quote(name)} LIKE ${quote(SOURCE_DB)}.${quote(name)}`);
    }
    console.log(`✓ Estructura de ${tables.length} tablas copiada (sin datos)`);

    const existing = new Set(tables.map((t) => t.name.toLowerCase()));
    for (const table of CONFIG_TABLES) {
      if (!existing.has(table)) {
        console.log(`  (sin tabla ${table} en la base real, se omite)`);
        continue;
      }
      await conn.query(
        `REPLACE INTO ${quote(TARGET_DB)}.${quote(table)} SELECT * FROM ${quote(SOURCE_DB)}.${quote(table)}`
      );
      const [[{ n }]] = await conn.query(`SELECT COUNT(*) AS n FROM ${quote(TARGET_DB)}.${quote(table)}`);
      console.log(`✓ ${table} sincronizada (${n} filas)`);
    }

    console.log(`\nListo. El ambiente de pruebas usa DB_NAME=${TARGET_DB}`);
  } finally {
    await conn.end();
  }
}

main().catch((err) => {
  console.error("✗ Error:", err.message);
  process.exitCode = 1;
});
