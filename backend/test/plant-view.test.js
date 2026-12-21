const test = require("node:test");
const assert = require("node:assert/strict");
const { selectPlantView } = require("../lib/plant-view");

// Muestra con la forma de toApiSample (lo que recibe la vista de planta)
const s = (id, extra = {}) => ({
  id,
  code: `OP-${id}`,
  ticket: id,
  codigo_orden: null,
  fase: 1,
  attempt: 1,
  confirmado_operador: false,
  created_at: "2026-12-01T10:00:00.000Z",
  updated_at: null,
  ...extra,
});
const ids = (list) => list.map((x) => x.id).sort((a, b) => a - b);

test("muestra suelta sin confirmar se queda; confirmada se va", () => {
  const out = selectPlantView([s(1), s(2, { confirmado_operador: true })]);
  assert.deepEqual(ids(out), [1]);
});

test("orden con su última etapa sin confirmar trae TODAS sus etapas", () => {
  const rows = [
    s(10, { codigo_orden: "31111111", fase: 1, confirmado_operador: true }),
    s(11, { codigo_orden: "31111111", fase: 2, confirmado_operador: true }),
    s(12, { codigo_orden: "31111111", fase: 3 }),
  ];
  assert.deepEqual(ids(selectPlantView(rows)), [10, 11, 12]);
});

test("orden con su última etapa confirmada desaparece completa aunque una vieja no lo esté", () => {
  const rows = [
    s(20, { codigo_orden: "32222222", fase: 1 }), // vieja, nunca confirmada
    s(21, { codigo_orden: "32222222", fase: 2, confirmado_operador: true }),
  ];
  assert.deepEqual(selectPlantView(rows), []);
});

test("la última etapa se decide por etapa, luego intento y luego fecha (igual que el navegador)", () => {
  // Misma etapa: gana el intento mayor
  const porIntento = [
    s(30, { codigo_orden: "33333333", fase: 2, attempt: 2, confirmado_operador: true }),
    s(31, { codigo_orden: "33333333", fase: 2, attempt: 1 }),
  ];
  assert.deepEqual(selectPlantView(porIntento), []);

  // Mismo intento: gana la actividad más reciente (updated_at o created_at)
  const porFecha = [
    s(40, { codigo_orden: "34444444", fase: 1, updated_at: "2026-12-02T10:00:00.000Z" }),
    s(41, { codigo_orden: "34444444", fase: 1, created_at: "2026-12-01T09:00:00.000Z", confirmado_operador: true }),
  ];
  assert.deepEqual(ids(selectPlantView(porFecha)), [40, 41]);
});

test("las muestras sin orden se agrupan por su código, no se mezclan entre sí", () => {
  const rows = [s(50, { code: "TQ-50" }), s(51, { code: "TQ-51", confirmado_operador: true })];
  assert.deepEqual(ids(selectPlantView(rows)), [50]);
});

test("focus por ticket, orden o código conserva el grupo aunque esté confirmado", () => {
  const rows = [
    s(60, { ticket: 900, codigo_orden: "35555555", confirmado_operador: true }),
    s(61, { ticket: 901, codigo_orden: "36666666", confirmado_operador: true }),
    s(62, { ticket: 902, code: "OP-62", confirmado_operador: true }),
  ];
  assert.deepEqual(ids(selectPlantView(rows, { focus: "#900" })), [60]);
  assert.deepEqual(ids(selectPlantView(rows, { focus: "36666666" })), [61]);
  assert.deepEqual(ids(selectPlantView(rows, { focus: "OP-62" })), [62]);
  assert.deepEqual(selectPlantView(rows, { focus: "  " }), []);
});

test("conserva el orden original de las filas", () => {
  const rows = [s(72), s(70), s(71)];
  assert.deepEqual(selectPlantView(rows).map((x) => x.id), [72, 70, 71]);
});
