/**
 * Tiempo real por socket con respaldo. Los eventos del socket actualizan la pantalla al instante;
 * esto solo cubre lo que un evento no puede: cortes de red, pestaña dormida y consultas fallidas.
 */
const CHECK_MS = 20_000;          // cada cuánto se revisa si hace falta sincronizar (sin red)
const BACKUP_MS = 5 * 60_000;     // respaldo con el socket conectado
const FOCUS_DEDUPE_MS = 1000;     // focus y visibilitychange llegan juntos

/**
 * `sync` devuelve (o promete) false si no pudo sincronizar: se reintenta en la siguiente revisión.
 * Sincroniza al (re)conectar, al volver a la pestaña, cada 20 s sin socket y cada 5 min con él.
 */
export function createLiveSync({ socket, sync, doc = document, win = window }) {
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
    if (Date.now() - lastFocus < FOCUS_DEDUPE_MS) return;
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
