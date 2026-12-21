import { useCallback, useEffect, useMemo, useState } from "react";

// Estados a los que "avanza" un paso; volver a Pendiente (reintento) no avisa
const ALERT_STATUSES = new Set(["in_progress", "passed", "failed", "skipped"]);

const read = (key) => {
  try {
    const v = JSON.parse(localStorage.getItem(key) || "{}");
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
};
const write = (key, map) => {
  try { localStorage.setItem(key, JSON.stringify(map)); } catch { /* sin localStorage: solo en memoria */ }
};

const stepStatuses = (sample) =>
  Object.fromEntries((sample.steps || []).map((st) => [st.step_name, st.status]));

/**
 * Avisos de pasos que cambiaron en la vista de planta (por PC, en localStorage).
 * - La primera vez que esta PC ve una muestra, su estado actual queda como "visto" (sin aviso).
 * - Un paso que pasa a En proceso / Aprobado / Fallido / Omitido queda marcado hasta que lo tocan
 *   (`ack(id, [paso])`) o abren el ticket (`ack(id)`).
 * Devuelve `alerts`: Map(id → Map(paso → estado)).
 */
export function useStepAlerts(samples, storageKey, enabled = true) {
  const [acks, setAcks] = useState(() => read(storageKey));

  // Otra pestaña de la misma PC marcó como visto
  useEffect(() => {
    const onStorage = (e) => { if (e.key === storageKey) setAcks(read(storageKey)); };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [storageKey]);

  // Muestras nuevas → estado base; reintentos (vuelta a Pendiente) → se actualiza sin aviso; se olvidan las que ya no están
  useEffect(() => {
    if (!enabled || !samples.length) return;
    setAcks((prev) => {
      let changed = false;
      const next = {};
      for (const s of samples) {
        const id = String(s.id);
        const cur = stepStatuses(s);
        const old = prev[id];
        if (!old) {
          next[id] = cur;
          changed = true;
          continue;
        }
        const merged = { ...old };
        for (const [name, status] of Object.entries(cur)) {
          if (!(name in merged) || (status === "pending" && merged[name] !== "pending")) {
            merged[name] = status;
            changed = true;
          }
        }
        next[id] = merged;
      }
      if (Object.keys(prev).some((id) => !(id in next))) changed = true;
      if (!changed) return prev;
      write(storageKey, next);
      return next;
    });
  }, [samples, storageKey, enabled]);

  const alerts = useMemo(() => {
    const map = new Map();
    for (const s of samples) {
      const old = acks[String(s.id)];
      if (!old) continue;
      for (const st of s.steps || []) {
        const seen = old[st.step_name];
        if (seen !== undefined && seen !== st.status && ALERT_STATUSES.has(st.status)) {
          if (!map.has(Number(s.id))) map.set(Number(s.id), new Map());
          map.get(Number(s.id)).set(st.step_name, st.status);
        }
      }
    }
    return map;
  }, [samples, acks]);

  /** Marca como vistos los pasos indicados (o todos) de una muestra. */
  const ack = useCallback((id, stepNames) => {
    const sample = samples.find((s) => Number(s.id) === Number(id));
    if (!sample) return;
    setAcks((prev) => {
      const entry = { ...(prev[String(id)] || {}) };
      for (const st of sample.steps || []) {
        if (!stepNames || stepNames.includes(st.step_name)) entry[st.step_name] = st.status;
      }
      const next = { ...prev, [String(id)]: entry };
      write(storageKey, next);
      return next;
    });
  }, [samples, storageKey]);

  return { alerts, ack };
}
