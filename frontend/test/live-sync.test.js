import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { createLiveSync, createLatest, shouldRetry } from "../src/lib/live-sync.js";

const SEG = 1000;
const MIN = 60 * SEG;

// Socket, documento y ventana falsos: solo lo que usa createLiveSync
function escenario(t, { connected = true, resultado = () => true, opciones = {} } = {}) {
  t.mock.timers.enable({ apis: ["setInterval", "Date"], now: 1_000_000 });
  const socket = new EventEmitter();
  socket.connected = connected;
  const objetivo = () => {
    const e = new EventEmitter();
    e.addEventListener = e.on;
    e.removeEventListener = e.off;
    return e;
  };
  const doc = objetivo();
  doc.visibilityState = "visible";
  const win = objetivo();
  const estado = { veces: 0 };
  const live = createLiveSync({
    socket, doc, win, ...opciones,
    sync: async () => { estado.veces += 1; return resultado(estado.veces); },
  });
  t.after(() => live.stop());
  // Deja resolver las promesas de sync antes de seguir
  const avanzar = async (ms) => {
    for (let r = ms; r > 0; r -= SEG) {
      t.mock.timers.tick(Math.min(SEG, r));
      await Promise.resolve();
      await Promise.resolve();
    }
  };
  return { socket, doc, win, live, estado, avanzar };
}

test("conectado: no pregunta nada hasta el respaldo de 5 minutos", async (t) => {
  const { estado, avanzar } = escenario(t);
  await avanzar(4 * MIN + 59 * SEG);
  assert.equal(estado.veces, 0);
  await avanzar(21 * SEG);
  assert.equal(estado.veces, 1);
  await avanzar(5 * MIN + 20 * SEG);
  assert.equal(estado.veces, 2);
});

test("al reconectar el socket se pone al día de inmediato", async (t) => {
  const { socket, estado } = escenario(t);
  socket.connected = false;
  socket.emit("disconnect");
  socket.connected = true;
  socket.emit("connect");
  assert.equal(estado.veces, 1);
});

test("sin socket vuelve a preguntar cada 20 s, como antes", async (t) => {
  const { estado, avanzar } = escenario(t, { connected: false });
  await avanzar(MIN);
  assert.equal(estado.veces, 3);
});

test("volver a la pestaña sincroniza una vez aunque lleguen focus y visibilitychange juntos", async (t) => {
  const { doc, win, estado, avanzar } = escenario(t);
  doc.emit("visibilitychange");
  win.emit("focus");
  assert.equal(estado.veces, 1);
  await avanzar(2 * SEG);
  win.emit("focus");
  assert.equal(estado.veces, 2);
});

test("focusEveryMs: con datos pesados, cambiar de ventana seguido no vuelve a descargar", async (t) => {
  const { win, socket, live, estado, avanzar } = escenario(t, { opciones: { focusEveryMs: MIN } });
  await avanzar(10 * SEG);
  win.emit("focus"); // recién cargado
  assert.equal(estado.veces, 0);
  await avanzar(MIN);
  win.emit("focus");
  assert.equal(estado.veces, 1);
  win.emit("focus");
  assert.equal(estado.veces, 1);
  // Sin socket o con una falla pendiente sí vale la pena pedir de inmediato
  await avanzar(2 * SEG);
  live.retrySoon();
  win.emit("focus");
  assert.equal(estado.veces, 2);
  await avanzar(2 * SEG);
  socket.connected = false;
  win.emit("focus");
  assert.equal(estado.veces, 3);
});

test("ocultar la pestaña no sincroniza", async (t) => {
  const { doc, estado } = escenario(t);
  doc.visibilityState = "hidden";
  doc.emit("visibilitychange");
  assert.equal(estado.veces, 0);
});

test("si la sincronización falla, reintenta a los 20 s y no a los 5 minutos", async (t) => {
  const { socket, estado, avanzar } = escenario(t, { resultado: (n) => n > 1 });
  socket.emit("connect"); // falla
  await avanzar(20 * SEG);
  assert.equal(estado.veces, 2); // reintento, ya bien
  await avanzar(MIN);
  assert.equal(estado.veces, 2);
});

test("retrySoon pide un reintento en la siguiente revisión", async (t) => {
  const { live, estado, avanzar } = escenario(t);
  live.retrySoon();
  await avanzar(20 * SEG);
  assert.equal(estado.veces, 1);
});

test("stop quita temporizador y escuchas", async (t) => {
  const { socket, doc, win, live, estado, avanzar } = escenario(t, { connected: false });
  live.stop();
  await avanzar(10 * MIN);
  socket.emit("connect");
  doc.emit("visibilitychange");
  win.emit("focus");
  assert.equal(estado.veces, 0);
  assert.equal(socket.listenerCount("connect"), 0);
});

test("createLatest: una respuesta vieja que llega tarde se descarta", () => {
  const latest = createLatest();
  const primera = latest();
  const segunda = latest();
  assert.equal(primera(), false);
  assert.equal(segunda(), true);
});

test("shouldRetry: una sesión vencida no se arregla reintentando; un fallo de red o del servidor sí", () => {
  assert.equal(shouldRetry({ response: { status: 401 } }), false);
  assert.equal(shouldRetry({ response: { status: 500 } }), true);
  assert.equal(shouldRetry(new Error("Network Error")), true);
});
