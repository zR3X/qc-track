const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const zlib = require("node:zlib");
const express = require("express");
const { gzipJson, gzipAssets } = require("../lib/gzip");

// Petición cruda (sin descompresión automática) para revisar cabeceras y bytes
function get(port, urlPath, headers = {}) {
  return new Promise((resolve, reject) => {
    http.get({ port, path: urlPath, headers }, (res) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    }).on("error", reject);
  });
}

function listen(app) {
  return new Promise((resolve) => {
    const server = app.listen(0, () => resolve(server));
  });
}

const BIG = { rows: Array.from({ length: 400 }, (_, i) => ({ id: i, nombre: "Muestra de prueba", estado: "pendiente" })) };

test("gzipJson", async (t) => {
  const app = express();
  app.use(gzipJson());
  app.get("/big", (req, res) => res.json(BIG));
  app.get("/small", (req, res) => res.json({ ok: true }));
  app.get("/err", (req, res) => res.status(409).json({ ...BIG, error: "x" }));
  app.get("/cache", (req, res) => { res.setHeader("Cache-Control", "no-store"); res.json(BIG); });
  const server = await listen(app);
  const { port } = server.address();
  t.after(() => server.close());

  await t.test("comprime JSON grande si el cliente acepta gzip", async () => {
    const r = await get(port, "/big", { "Accept-Encoding": "gzip, deflate" });
    assert.equal(r.status, 200);
    assert.equal(r.headers["content-encoding"], "gzip");
    assert.match(r.headers["content-type"], /application\/json/);
    assert.match(r.headers.vary || "", /Accept-Encoding/i);
    assert.equal(Number(r.headers["content-length"]), r.body.length);
    assert.deepEqual(JSON.parse(zlib.gunzipSync(r.body)), BIG);
    assert.ok(r.body.length < JSON.stringify(BIG).length / 3);
  });

  await t.test("no comprime si el cliente no acepta gzip", async () => {
    const r = await get(port, "/big");
    assert.equal(r.headers["content-encoding"], undefined);
    assert.deepEqual(JSON.parse(r.body), BIG);
  });

  await t.test("no comprime respuestas pequeñas", async () => {
    const r = await get(port, "/small", { "Accept-Encoding": "gzip" });
    assert.equal(r.headers["content-encoding"], undefined);
    assert.deepEqual(JSON.parse(r.body), { ok: true });
  });

  await t.test("respeta el código de estado y las cabeceras ya puestas", async () => {
    const r = await get(port, "/err", { "Accept-Encoding": "gzip" });
    assert.equal(r.status, 409);
    assert.equal(r.headers["content-encoding"], "gzip");
    const c = await get(port, "/cache", { "Accept-Encoding": "gzip" });
    assert.equal(c.headers["cache-control"], "no-store");
  });
});

test("gzipAssets", async (t) => {
  const dist = fs.mkdtempSync(path.join(os.tmpdir(), "qc-gzip-"));
  fs.mkdirSync(path.join(dist, "assets"));
  const js = "console.log('hola');\n".repeat(500);
  fs.writeFileSync(path.join(dist, "assets", "index-abc.js"), js);
  fs.writeFileSync(path.join(dist, "assets", "logo.png"), Buffer.alloc(4000, 1));
  t.after(() => fs.rmSync(dist, { recursive: true, force: true }));

  const app = express();
  app.use(gzipAssets(dist));
  app.use(express.static(dist));
  const server = await listen(app);
  const { port } = server.address();
  t.after(() => server.close());

  await t.test("sirve el JS de /assets comprimido, con caché inmutable", async () => {
    const r = await get(port, "/assets/index-abc.js", { "Accept-Encoding": "gzip" });
    assert.equal(r.status, 200);
    assert.equal(r.headers["content-encoding"], "gzip");
    assert.match(r.headers["content-type"], /javascript/);
    assert.match(r.headers["cache-control"], /immutable/);
    assert.equal(zlib.gunzipSync(r.body).toString(), js);
  });

  await t.test("sin gzip, lo deja a express.static", async () => {
    const r = await get(port, "/assets/index-abc.js");
    assert.equal(r.headers["content-encoding"], undefined);
    assert.equal(r.body.toString(), js);
  });

  await t.test("no toca imágenes ni archivos que no existen ni rutas fuera de /assets", async () => {
    const png = await get(port, "/assets/logo.png", { "Accept-Encoding": "gzip" });
    assert.equal(png.headers["content-encoding"], undefined);
    const missing = await get(port, "/assets/nada.js", { "Accept-Encoding": "gzip" });
    assert.equal(missing.status, 404);
    const escape = await get(port, "/assets/..%2f..%2fpackage.json", { "Accept-Encoding": "gzip" });
    assert.notEqual(escape.headers["content-encoding"], "gzip");
  });
});
