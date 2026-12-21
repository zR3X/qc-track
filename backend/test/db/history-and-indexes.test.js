// Pruebas contra la base de PRUEBAS (qk-cc-muestras-pruebas). Nunca contra la real:
// se fijan las variables antes de cargar db.js, y db.js se niega si la base no es de pruebas.
process.env.APP_ENV = "pruebas";
process.env.DB_NAME = "qk-cc-muestras-pruebas";

const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const db = require("../../db");
const { CATEGORIES } = require("../../lib/categories");
const { createSamplesRouter } = require("../../routes/samples");
const { ensureIndex } = require("../../lib/db-indexes");

const PLANTA_A = "TDD_PLANTA_A";
const PLANTA_B = "TDD_PLANTA_B";
const ORDENES = ["39991001", "39991002", "39991003"];
const TMP_TABLE = "tmp_tdd_indices";

async function limpiar() {
  const [rows] = await db.query("SELECT muestra_id FROM Registo_ccr WHERE codigo_orden IN (?)", [ORDENES]);
  for (const { muestra_id: id } of rows) {
    for (const t of ["pasos_muestra", "historial_muestras", "chat_messages", "Registo_ccr"]) {
      await db.query(`DELETE FROM ${t} WHERE muestra_id=?`, [id]);
    }
    await db.query("DELETE FROM muestras WHERE id=?", [id]);
  }
  await db.query(`DROP TABLE IF EXISTS ${TMP_TABLE}`);
}

async function crearMuestra(orden, planta, estado) {
  const [r] = await db.query(
    "INSERT INTO muestras (codigo, nombre_producto, lote, fase, ticket, estado, creado_en) VALUES (?,'TDD','12345678',1,?,?,UTC_TIMESTAMP())",
    [`TDD-${orden}`, Number(orden.slice(-4)) + 80000, estado]
  );
  const [[tipo]] = await db.query("SELECT id FROM tipos_paso WHERE activo=1 ORDER BY orden LIMIT 1");
  await db.query("INSERT INTO pasos_muestra (muestra_id, tipo_paso_id, estado) VALUES (?,?, 'aprobado')", [r.insertId, tipo.id]);
  await db.query(
    "INSERT INTO Registo_ccr (muestra_id, grupo_turno, codigo_orden, numero_empleado, planta, noti) VALUES (?, 'T1', ?, '1', ?, 0)",
    [r.insertId, orden, planta]
  );
  return r.insertId;
}

let server;
let base;

test.before(async () => {
  assert.match(process.env.DB_NAME, /prueba/i, "estas pruebas solo corren en la base de pruebas");
  await limpiar();
  await crearMuestra(ORDENES[0], PLANTA_A, "completada");
  await crearMuestra(ORDENES[1], PLANTA_A, "pendiente");
  await crearMuestra(ORDENES[2], PLANTA_B, "completada");
  const app = express();
  app.use("/api/samples", createSamplesRouter(CATEGORIES.op));
  await new Promise((resolve) => { server = app.listen(0, resolve); });
  base = `http://127.0.0.1:${server.address().port}/api/samples`;
});

test.after(async () => {
  try {
    await limpiar();
    if (server) await new Promise((resolve) => server.close(resolve));
  } finally {
    await db.end();
  }
});

test("vista=historial: solo la planta pedida y sin pasos", async () => {
  const rows = await (await fetch(`${base}/public?planta=${PLANTA_A}&vista=historial`)).json();
  assert.deepEqual(rows.map((r) => r.codigo_orden).sort(), [ORDENES[0], ORDENES[1]]);
  for (const r of rows) {
    assert.equal(r.planta, PLANTA_A);
    assert.equal("steps" in r, false, "el historial no usa los pasos");
    assert.ok(r.ticket && r.status && "confirmado_operador" in r, "conserva los datos que usa el historial");
  }
});

test("sin vista: igual que antes, con pasos", async () => {
  const rows = await (await fetch(`${base}/public?planta=${PLANTA_A}`)).json();
  assert.equal(rows.length, 2);
  for (const r of rows) assert.ok(Array.isArray(r.steps) && r.steps.length > 0);
});

test("ensureIndex crea el índice una sola vez (idempotente, sin importar mayúsculas)", async () => {
  await db.query(`CREATE TABLE ${TMP_TABLE} (id INT PRIMARY KEY, codigo_orden VARCHAR(20), planta VARCHAR(50))`);
  await ensureIndex(db, TMP_TABLE.toUpperCase(), "idx_codigo_orden", ["codigo_orden"]);
  await ensureIndex(db, TMP_TABLE, "idx_codigo_orden", ["codigo_orden"]);
  await ensureIndex(db, TMP_TABLE, "idx_planta", ["planta"]);
  const [idx] = await db.query(
    `SELECT index_name AS name, COUNT(*) AS cols FROM information_schema.statistics
      WHERE table_schema = DATABASE() AND LOWER(table_name) = ? GROUP BY index_name ORDER BY index_name`,
    [TMP_TABLE]
  );
  assert.deepEqual(idx.map((i) => i.name ?? i.NAME), ["idx_codigo_orden", "idx_planta", "PRIMARY"]);
});
