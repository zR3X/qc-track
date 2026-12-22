import test from "node:test";
import assert from "node:assert/strict";
import { parseActiveList } from "../src/lib/dashboard-list.js";

const s = (id, status, assigned_to = null) => ({ id, status, assigned_to });

test("respuesta nueva: usa la lista y los conteos del servidor", () => {
  const data = { samples: [s(1, "pending")], completed: { total: 9, mine: 2 } };
  assert.deepEqual(parseActiveList(data, 5), data);
});

test("servidor aún sin reiniciar tras el deploy: responde la lista completa y se separa aquí", () => {
  const todas = [s(1, "pending"), s(2, "completed", 5), s(3, "completed", 6), s(4, "cancelled")];
  assert.deepEqual(parseActiveList(todas, "5"), {
    samples: [todas[0], todas[3]],
    completed: { total: 2, mine: 1 },
  });
});

test("respuesta inesperada: no truena", () => {
  assert.deepEqual(parseActiveList(null, 5), { samples: [], completed: { total: 0, mine: 0 } });
  assert.deepEqual(parseActiveList({ samples: [s(1, "pending")] }, 5).completed, { total: 0, mine: 0 });
});
