const test = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { shouldLog, cleanUrl, requestLog } = require("../lib/request-log");

const req = (method, url, status = 200, ms = 20) => shouldLog({ method, url, status, ms });

test("las consultas normales no se registran", () => {
  assert.equal(req("GET", "/api/samples/public?vista=activas"), false);
  assert.equal(req("GET", "/assets/index-abc.js", 304), false);
});

test("los cambios sí se registran", () => {
  assert.equal(req("POST", "/api/new-sample", 201), true);
  assert.equal(req("PUT", "/api/samples/5/steps/8"), true);
  assert.equal(req("DELETE", "/api/samples/5"), true);
});

test("la presencia (aviso cada 30 s por pantalla) no se registra", () => {
  assert.equal(req("POST", "/api/presence/QUATERNARIOS?sid=abc"), false);
  assert.equal(req("POST", "/api/presence/QUATERNARIOS/leave?sid=abc"), false);
});

test("los errores y las peticiones lentas siempre se registran", () => {
  assert.equal(req("GET", "/api/samples", 500), true);
  assert.equal(req("GET", "/api/samples", 401), true);
  assert.equal(req("POST", "/api/presence/X", 500), true);
  assert.equal(req("GET", "/api/samples", 200, 1500), true);
});

test("el canal de eventos dura horas abierto: no es una petición lenta", () => {
  assert.equal(req("GET", "/api/events", 200, 3_600_000), false);
});

test("los tokens no llegan a los logs", () => {
  assert.equal(cleanUrl("/api/events?token=abc.def&x=1"), "/api/events?token=***&x=1");
  assert.equal(cleanUrl("/api/presence/A?sid=123"), "/api/presence/A?sid=***");
});

test("el middleware registra al terminar, con estado y duración, y siempre sigue", () => {
  const lineas = [];
  const mw = requestLog({ log: (l) => lineas.push(l) });
  const pasar = (method, originalUrl, statusCode) => {
    const res = Object.assign(new EventEmitter(), { statusCode });
    let siguio = false;
    // express recorta req.url dentro de los routers: debe usarse la original
    mw({ method, originalUrl, url: "/" }, res, () => { siguio = true; });
    assert.equal(siguio, true);
    res.emit("finish");
  };
  pasar("GET", "/api/samples", 200);
  pasar("POST", "/api/new-sample", 201);
  assert.equal(lineas.length, 1);
  assert.match(lineas[0], /^POST \/api\/new-sample 201 \d+ ms$/);
});

test("con all: true registra todo, para diagnosticar", () => {
  const lineas = [];
  const res = Object.assign(new EventEmitter(), { statusCode: 200 });
  requestLog({ all: true, log: (l) => lineas.push(l) })({ method: "GET", originalUrl: "/api/samples" }, res, () => {});
  res.emit("finish");
  assert.equal(lineas.length, 1);
});
