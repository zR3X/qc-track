// Compresión gzip sin dependencias nuevas (solo zlib de Node): el servidor no corre
// npm install al actualizar, así que un paquete nuevo como "compression" lo tumbaría.
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");

const acceptsGzip = (req) => /\bgzip\b/i.test(String(req.headers["accept-encoding"] || ""));

function addVary(res) {
  const vary = String(res.getHeader("Vary") || "");
  if (!/accept-encoding/i.test(vary)) res.setHeader("Vary", vary ? `${vary}, Accept-Encoding` : "Accept-Encoding");
}

// res.json comprimido cuando el cuerpo pasa de `threshold` bytes y el cliente acepta gzip
function gzipJson({ threshold = 1024 } = {}) {
  return (req, res, next) => {
    if (!acceptsGzip(req)) return next();
    const json = res.json.bind(res);
    res.json = (obj) => {
      const body = Buffer.from(JSON.stringify(obj) ?? "null");
      if (body.length < threshold || res.headersSent) return json(obj);
      zlib.gzip(body, (err, gz) => {
        if (err || res.headersSent) return err ? json(obj) : undefined;
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        res.setHeader("Content-Encoding", "gzip");
        res.setHeader("Content-Length", gz.length);
        addVary(res);
        res.end(req.method === "HEAD" ? undefined : gz);
      });
      return res;
    };
    next();
  };
}

const ASSET_TYPES = {
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".json": "application/json; charset=utf-8",
};

// /assets/* (JS, CSS, SVG) comprimidos una sola vez y guardados en memoria:
// los nombres llevan hash, así que el contenido de cada archivo nunca cambia.
function gzipAssets(distPath) {
  const root = path.resolve(distPath, "assets");
  const cache = new Map();
  return (req, res, next) => {
    if ((req.method !== "GET" && req.method !== "HEAD") || !req.path.startsWith("/assets/") || !acceptsGzip(req)) return next();
    let rel;
    try { rel = decodeURIComponent(req.path.slice("/assets/".length)); } catch { return next(); }
    const file = path.resolve(root, rel);
    const type = ASSET_TYPES[path.extname(file).toLowerCase()];
    if (!type || !file.startsWith(root + path.sep)) return next();

    let gz = cache.get(file);
    if (!gz) {
      try { gz = zlib.gzipSync(fs.readFileSync(file), { level: 9 }); } catch { return next(); }
      cache.set(file, gz);
    }
    res.setHeader("Content-Type", type);
    res.setHeader("Content-Encoding", "gzip");
    res.setHeader("Content-Length", gz.length);
    res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    addVary(res);
    res.end(req.method === "HEAD" ? undefined : gz);
  };
}

module.exports = { gzipJson, gzipAssets };
