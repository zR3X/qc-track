import test from "node:test";
import assert from "node:assert/strict";
import { orderStagesInPlant } from "../src/lib/order-stages.js";

const st = (id, extra = {}) => ({ id, codigo_orden: "31234567", planta: "QUATERNARIOS", fase: 1, status: "completed", ...extra });
const ids = (list) => list.map((x) => x.id).sort((a, b) => a - b);

test("sin datos no hay etapas", () => {
  assert.deepEqual(orderStagesInPlant([], null, "31234567", "QUATERNARIOS"), []);
  assert.deepEqual(orderStagesInPlant(undefined, undefined, "", "QUATERNARIOS"), []);
});

test("toma las etapas de la lista local de la planta", () => {
  const local = [st(1), st(2, { fase: 2 }), st(3, { codigo_orden: "39999999" })];
  assert.deepEqual(ids(orderStagesInPlant(local, null, "31234567", "QUATERNARIOS")), [1, 2]);
});

test("encuentra etapas confirmadas que ya no vienen en la lista local (consulta ?orden=)", () => {
  const remote = [st(5), st(6, { fase: 2 })];
  assert.deepEqual(ids(orderStagesInPlant([], remote, "31234567", "QUATERNARIOS")), [5, 6]);
});

test("de la consulta remota solo usa las etapas de esta planta", () => {
  const remote = [st(7), st(8, { fase: 2, planta: "DESTILACION" }), st(9, { fase: 3, planta: " quaternarios " })];
  assert.deepEqual(ids(orderStagesInPlant([], remote, "31234567", "QUATERNARIOS")), [7, 9]);
});

test("no duplica etapas y prefiere la versión local", () => {
  const local = [st(1, { status: "in_progress" })];
  const remote = [st(1, { status: "completed" }), st(2, { fase: 2 })];
  const out = orderStagesInPlant(local, remote, "31234567", "QUATERNARIOS");
  assert.deepEqual(ids(out), [1, 2]);
  assert.equal(out.find((x) => x.id === 1).status, "in_progress");
});

test("ignora remotas de otra orden", () => {
  const remote = [st(1), st(2, { codigo_orden: "38888888" })];
  assert.deepEqual(ids(orderStagesInPlant([], remote, "31234567", "QUATERNARIOS")), [1]);
});
