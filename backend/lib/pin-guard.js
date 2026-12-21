/**
 * Bloqueo por IP para PINs públicos: tras `maxFails` intentos fallidos bloquea `blockMs`.
 * Cada llamada crea su propio contador en memoria.
 */
function createPinGuard({ maxFails = 5, blockMs = 60 * 1000 } = {}) {
  const fails = new Map(); // ip → { count, blockedUntil }

  function blockedFor(ip) {
    const entry = fails.get(ip);
    if (!entry?.blockedUntil) return 0;
    const left = entry.blockedUntil - Date.now();
    if (left > 0) return left;
    fails.delete(ip);
    return 0;
  }

  function registerFail(ip) {
    const entry = fails.get(ip) || { count: 0, blockedUntil: 0 };
    entry.count += 1;
    if (entry.count >= maxFails) {
      entry.count = 0;
      entry.blockedUntil = Date.now() + blockMs;
    }
    fails.set(ip, entry);
  }

  const reset = (ip) => fails.delete(ip);

  return { blockedFor, registerFail, reset };
}

module.exports = { createPinGuard };
