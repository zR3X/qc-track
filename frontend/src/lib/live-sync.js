/**
 * Tiempo real por socket con respaldo. Los eventos del socket actualizan la pantalla al instante;
 * esto solo cubre lo que un evento no puede: cortes de red, pestaña dormida y consultas fallidas.
 */
const CHECK_MS = 20_000;          // cada cuánto se revisa si hace falta sincronizar (sin red)
const BACKUP_MS = 5 * 60_000;     // respaldo con el socket conectado
const FOCUS_EVERY_MS = 1000;      // focus y visibilitychange llegan juntos

/**
 * `sync` devuelve (o promete) false si no pudo sincronizar: se reintenta en la siguiente revisión.
 * Sincroniza al (re)conectar, al volver a la pestaña, cada 20 s sin socket y cada 5 min con él.
 * `focusEveryMs`: para consultas pesadas, no repetirlas en cada cambio de ventana si ya hay datos
 * recientes y el socket está conectado.
 */
export function createLiveSync({ socket, sync, focusEveryMs = FOCUS_EVERY_MS, doc = document, win = window }) {
  let lastSync = Date.now();
  let lastFocus = -Infinity;
  let retry = false;
  let stopped = false;

  const run = async () => {
    lastSync = Date.now();
    retry = false;
    let ok = false;
    try { ok = (await sync()) !== false; } catch { /* se reintenta */ }
    if (!ok && !stopped) retry = true;
  };

  const onConnect = () => { run(); };
  const onVisible = () => {
    if (doc.visibilityState !== "visible") return;
    if (Date.now() - lastFocus < FOCUS_EVERY_MS) return;
    const reciente = focusEveryMs > FOCUS_EVERY_MS && Date.now() - lastSync < focusEveryMs;
    if (reciente && socket.connected && !retry) return;
    lastFocus = Date.now();
    run();
  };

  const timer = setInterval(() => {
    if (!socket.connected || retry || Date.now() - lastSync >= BACKUP_MS) run();
  }, CHECK_MS);
  socket.on("connect", onConnect);
  doc.addEventListener("visibilitychange", onVisible);
  win.addEventListener("focus", onVisible);

  return {
    retrySoon() { retry = true; },
    stop() {
      stopped = true;
      clearInterval(timer);
      socket.off("connect", onConnect);
      doc.removeEventListener("visibilitychange", onVisible);
      win.removeEventListener("focus", onVisible);
    },
  };
}

/** Cada llamada invalida las anteriores: `const vigente = latest(); …await…; if (!vigente()) return;` */
export function createLatest() {
  let current = 0;
  return () => {
    const mine = ++current;
    return () => mine === current;
  };
}

/** Con la sesión vencida (401) reintentar cada 20 s no sirve: queda el respaldo de 5 min. */
export const shouldRetry = (err) => err?.response?.status !== 401;
