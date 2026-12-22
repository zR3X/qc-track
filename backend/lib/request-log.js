/**
 * Registro de peticiones para PM2: solo cambios, errores y peticiones lentas.
 * Las consultas normales y la presencia (un aviso cada 30 s por pantalla) no se registran.
 * `LOG_REQUESTS=all` en el .env vuelve a registrar todo, para diagnosticar.
 */
const SLOW_MS = 1000;

const pathOf = (url) => String(url || "").split("?")[0];

function shouldLog({ method, url, status, ms }) {
  if (status >= 400) return true;
  const path = pathOf(url);
  if (path === "/api/events") return false; // canal abierto por horas
  if (ms >= SLOW_MS) return true;
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return false;
  return !path.startsWith("/api/presence/");
}

/** Los tokens y sesiones no deben quedar escritos en los logs. */
const cleanUrl = (url) => String(url || "").replace(/([?&](?:token|sid)=)[^&]*/g, "$1***");

function requestLog({ all = false, log = console.log } = {}) {
  return (req, res, next) => {
    const start = Date.now();
    res.on("finish", () => {
      const entry = { method: req.method, url: req.originalUrl, status: res.statusCode, ms: Date.now() - start };
      if (all || shouldLog(entry)) log(`${entry.method} ${cleanUrl(entry.url)} ${entry.status} ${entry.ms} ms`);
    });
    next();
  };
}

module.exports = { requestLog, shouldLog, cleanUrl };
