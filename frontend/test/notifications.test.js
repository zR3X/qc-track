import test from "node:test";
import assert from "node:assert/strict";
import { createNotificationTracker, toNotification } from "../src/lib/notifications.js";

const fila = (id, extra = {}) => ({
  id, code: `OP-${id}`, codigo_orden: "39992001", product_name: "PRODUCTO", nombre_material: "MATERIAL", created_at: "2026-12-22", ...extra,
});

test("la primera carga no avisa: son pendientes de antes", () => {
  const t = createNotificationTracker();
  assert.deepEqual(t.unseen([fila(1), fila(2)]), []);
});

test("después avisa solo las nuevas, una vez", () => {
  const t = createNotificationTracker();
  t.unseen([fila(1)]);
  assert.deepEqual(t.unseen([fila(1), fila(2)]).map((n) => n.id), [2]);
  assert.deepEqual(t.unseen([fila(1), fila(2)]), []);
});

test("si el socket ya avisó, la recarga de la campana no repite el aviso", () => {
  const t = createNotificationTracker();
  t.unseen([]);
  assert.equal(t.announce(7), true);
  assert.deepEqual(t.unseen([fila(7)]), []);
});

test("si la recarga ya avisó, el socket tampoco lo repite", () => {
  const t = createNotificationTracker();
  t.unseen([]);
  t.unseen([fila(7)]);
  assert.equal(t.announce(7), false);
});

test("un aviso del socket antes de la primera carga cuenta como avisado", () => {
  const t = createNotificationTracker();
  assert.equal(t.announce(7), true);
  assert.deepEqual(t.unseen([fila(1), fila(7)]), []);
  assert.deepEqual(t.unseen([fila(1), fila(7), fila(8)]).map((n) => n.id), [8]);
});

test("una leída que ya no viene no vuelve a avisar", () => {
  const t = createNotificationTracker();
  t.unseen([]);
  t.unseen([fila(3)]);
  t.unseen([]);
  assert.deepEqual(t.unseen([fila(3)]), []);
});

test("toNotification usa el material y, si no hay, el producto", () => {
  assert.equal(toNotification(fila(1)).product_name, "MATERIAL");
  assert.equal(toNotification(fila(1, { nombre_material: null })).product_name, "PRODUCTO");
});
