import { useEffect, useState } from "react";
import { MICRO_ACCESS_EVENT, clearMicroAccess, getMicroAccess } from "../lib/micro-access";

const MAX_TIMEOUT_MS = 2 ** 31 - 1;

/** Acceso vigente a Microbiología (o null); se cierra solo al vencer. */
export function useMicroAccess() {
  const [access, setAccess] = useState(getMicroAccess);

  useEffect(() => {
    const sync = () => setAccess(getMicroAccess());
    window.addEventListener(MICRO_ACCESS_EVENT, sync);
    return () => window.removeEventListener(MICRO_ACCESS_EVENT, sync);
  }, []);

  useEffect(() => {
    if (!access) return;
    const ms = new Date(access.expires_at).getTime() - Date.now();
    const t = setTimeout(
      () => clearMicroAccess("Tu acceso venció. Ingresa el PIN otra vez."),
      Math.min(Math.max(ms, 0), MAX_TIMEOUT_MS)
    );
    return () => clearTimeout(t);
  }, [access]);

  return access;
}
