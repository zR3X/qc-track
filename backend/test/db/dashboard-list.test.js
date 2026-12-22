// Lista del Dashboard: activas aparte de completadas, con los mismos números que la lista completa.
// Base de PRUEBAS: se fija antes de cargar db.js (ver history-and-indexes.test.js).
process.env.APP_ENV = "pruebas";
process.env.DB_NAME = "qk-cc-muestras-pruebas";

const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const jwt = require("jsonwebtoken");
const db = require("../../db");
const { CATEGORIES } = require("../../lib/categories");
const { JWT_SECRET } = require("../../middleware/auth");
const { createSamplesRouter } = require("../../routes/samples");

const PLANTA = "TDD-DASHBOARD";
const YO = 990001; // analista ficticio: asignado_a no exige que exista
const OTRO = 990002;
const CASOS = [
  ["pendiente", null], ["pendiente", YO], ["en_proceso", OTRO], ["rechazada", null], ["cancelada", null],
  ["completada", YO], ["completada", OTRO], ["completada", null],
];
let server;
let base;

const get = async (path, user = { id: YO, role: "analyst" }) => {
  const token = jwt.sign(user, JWT_SECRET, { expiresIn: "1m" });
  const r = await fetch(base + path, { headers: { Authorization: `Bearer ${token}` } });
  assert.equal(r.status, 200);
  return r.json();
};
const ids = (rows) => rows.map((s) => s.id).sort((a, b) => a - b);

async function limpiar() {
  const [rows] = await db.query("SELECT muestra_id id FROM Registo_ccr WHERE planta=?", [PLANTA]);
  for (const { id } of rows) {
    await db.query("DELETE FROM pasos_muestra WHERE muestra_id=?", [id]);
    await db.query("DELETE FROM Registo_ccr WHERE muestra_id=?", [id]);
    await db.query("DELETE FROM muestras WHERE id=?", [id]);
  }
}

test.before(async () => {
  assert.match(process.env.DB_NAME, /prueba/i, "estas pruebas solo corren en la base de pruebas");
  await limpiar();
  const [[paso]] = await db.query("SELECT id FROM tipos_paso WHERE activo=1 ORDER BY orden LIMIT 1");
  for (const [i, [estado, asignado]] of CASOS.entries()) {
    const [r] = await db.query(
      "INSERT INTO muestras (codigo, nombre_producto, lote, fase, ticket, estado, asignado_a, creado_en) VALUES (?,'TDD','12345678',1,?,?,?,UTC_TIMESTAMP())",
      [`TDD-DASH-${i}`, 83000 + i, estado, asignado]
    );
    await db.query(
      "INSERT INTO Registo_ccr (muestra_id, grupo_turno, numero_empleado, planta, codigo_orden, noti) VALUES (?,'T1','1000',?,?,0)",
      [r.insertId, PLANTA, `3999700${i}`]
    );
    await db.query("INSERT INTO pasos_muestra (muestra_id, tipo_paso_id) VALUES (?,?)", [r.insertId, paso.id]);
  }
  const app = express();
  app.use("/samples", createSamplesRouter(CATEGORIES.op));
  await new Promise((resolve) => { server = app.listen(0, resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
  try {
    await limpiar();
    if (server) await new Promise((resolve) => server.close(resolve));
  } finally {
    await db.end();
  }
});

test("vista=activas: todo menos completadas, idéntico a la lista completa, y el conteo de completadas", async () => {
  const todas = await get(`/samples?planta=${PLANTA}`);
  assert.equal(todas.length, CASOS.length);
  const r = await get(`/samples?planta=${PLANTA}&vista=activas`);
  assert.deepEqual(r.samples, todas.filter((s) => s.status !== "completed"));
  assert.equal(r.samples.length, 5);
  assert.ok(r.samples.every((s) => s.steps.length === 1));
  assert.deepEqual(r.completed, { total: 3, mine: 1 });
});

test("vista=activas respeta los filtros también en el conteo de completadas", async () => {
  assert.deepEqual((await get(`/samples?planta=${PLANTA}&vista=activas&assigned_to=${OTRO}`)).completed, { total: 1, mine: 0 });
  const porOrden = await get("/samples?vista=activas&search=39997005");
  assert.deepEqual(porOrden.samples, []);
  assert.deepEqual(porOrden.completed, { total: 1, mine: 1 });
});

test("vista=completadas: solo completadas, idéntico a la lista completa", async () => {
  const todas = await get(`/samples?planta=${PLANTA}`);
  const r = await get(`/samples?planta=${PLANTA}&vista=completadas`);
  assert.deepEqual(r, todas.filter((s) => s.status === "completed"));
  assert.equal(r.length, 3);
});

test("active-count: agrega los abiertos sin tomar (con rechazados) sin cambiar los demás números", async () => {
  const r = await get("/samples/active-count");
  const todas = await get("/samples");
  const n = (f) => todas.filter(f).length;
  const activa = (s) => ["pending", "in_progress"].includes(s.status);
  assert.deepEqual(r, {
    count: n(activa),
    pending: n((s) => s.status === "pending"),
    in_progress: n((s) => s.status === "in_progress"),
    unassigned: n((s) => activa(s) && s.assigned_to == null),
    unassigned_open: n((s) => (activa(s) || s.status === "rejected") && s.assigned_to == null),
  });
  assert.ok(r.unassigned_open > r.unassigned);
});
