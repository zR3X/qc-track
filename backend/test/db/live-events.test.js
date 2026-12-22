// Avisos por socket que la vista de planta necesita para no depender del polling.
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
const { createChatRouter } = require("../../routes/chat");
const { createCcrRouter } = require("../../routes/ccr");

const CODIGO = "TDD-LIVE-EVENTS";
const eventos = [];
let server;
let base;
let id;

async function limpiar() {
  const [rows] = await db.query("SELECT id FROM muestras WHERE codigo=?", [CODIGO]);
  for (const r of rows) {
    await db.query("DELETE FROM chat_messages WHERE muestra_id=?", [r.id]);
    await db.query("DELETE FROM Registo_ccr WHERE muestra_id=?", [r.id]);
    await db.query("DELETE FROM muestras WHERE id=?", [r.id]);
  }
}

test.before(async () => {
  assert.match(process.env.DB_NAME, /prueba/i, "estas pruebas solo corren en la base de pruebas");
  await limpiar();
  const [r] = await db.query(
    "INSERT INTO muestras (codigo, nombre_producto, lote, fase, ticket, estado, creado_en) VALUES (?,'TDD','12345678',1,82001,'pendiente',UTC_TIMESTAMP())",
    [CODIGO]
  );
  id = r.insertId;
  const app = express();
  app.use(express.json());
  app.set("io", { emit: (name, payload) => eventos.push({ name, payload }) });
  app.use("/samples", createSamplesRouter(CATEGORIES.op));
  app.use("/chat", createChatRouter(CATEGORIES.op));
  app.use("/ccr", createCcrRouter(CATEGORIES.op));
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

test("el operador lee un mensaje: avisa a las demás PCs de planta", async () => {
  await db.query(
    "INSERT INTO chat_messages (muestra_id, sender_name, sender_role, body, created_at) VALUES (?,'Analista','analyst','hola',UTC_TIMESTAMP())",
    [id]
  );
  eventos.length = 0;
  const r = await fetch(`${base}/chat/${id}/read-operator`, { method: "PUT" });
  assert.equal(r.status, 200);
  // Evento propio: "display-changed / chat-read" apagaría la alarma del tablero de TV,
  // que es de mensajes del operador que el ANALISTA no ha leído.
  assert.deepEqual(eventos, [{ name: "chat-read-operator", payload: { sampleId: id } }]);
});

test("si no había mensajes sin leer, no avisa a nadie", async () => {
  eventos.length = 0;
  await fetch(`${base}/chat/${id}/read-operator`, { method: "PUT" });
  assert.deepEqual(eventos, []);
});

test("un analista marca notificaciones como leídas: avisa a las campanas de las demás PCs", async () => {
  await db.query(
    "INSERT INTO Registo_ccr (muestra_id, grupo_turno, numero_empleado, planta, codigo_orden, noti) VALUES (?,'T1','1000','QUATERNARIOS','39998801',1)",
    [id]
  );
  const token = jwt.sign({ id: 1, role: "analyst" }, JWT_SECRET, { expiresIn: "1m" });
  const leer = () => fetch(`${base}/ccr/notificaciones/leer`, {
    method: "PUT",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ ids: [id] }),
  });
  eventos.length = 0;
  assert.equal((await leer()).status, 200);
  assert.deepEqual(eventos, [{ name: "notifications-read", payload: { ids: [id] } }]);
  // Ya estaban leídas: no hay nada que avisar
  eventos.length = 0;
  assert.equal((await leer()).status, 200);
  assert.deepEqual(eventos, []);
});

test("un admin elimina un ticket: avisa a la planta y al tablero", async () => {
  eventos.length = 0;
  const token = jwt.sign({ id: 1, role: "admin" }, JWT_SECRET, { expiresIn: "1m" });
  const r = await fetch(`${base}/samples/${id}`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } });
  assert.equal(r.status, 200);
  assert.deepEqual(eventos.map((e) => e.name), ["sample-deleted", "display-changed"]);
  assert.equal(eventos[0].payload.id, id);
});
