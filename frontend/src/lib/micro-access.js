/**
 * Acceso a Microbiología con el PIN del jefe de turno / gerente (registra solicitudes)
 * o de un analista (`read_only`: solo consulta).
 * Vive en sessionStorage (se pierde al cerrar la pestaña) y vence con el token del servidor,
 * que también se usa para crear solicitudes.
 */
const KEY = "qc_micro_access";
export const MICRO_ACCESS_EVENT = "micro-access-changed";

let lastReason = "";

const isValid = (access) =>
  !!access?.token && new Date(access.expires_at).getTime() > Date.now();

const notify = () => window.dispatchEvent(new Event(MICRO_ACCESS_EVENT));

export function getMicroAccess() {
  try {
    const access = JSON.parse(sessionStorage.getItem(KEY) || "null");
    if (isValid(access)) return access;
    if (access) sessionStorage.removeItem(KEY);
  } catch {
    // sessionStorage no disponible o JSON dañado
  }
  return null;
}

export function saveMicroAccess({ token, expires_at, editor, read_only }) {
  lastReason = "";
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ token, expires_at, editor, read_only: !!read_only }));
  } catch {
    // sin sessionStorage no hay forma de recordar el acceso
  }
  notify();
}

/** Cierra el acceso; `reason` se muestra en la pantalla de PIN. */
export function clearMicroAccess(reason = "") {
  lastReason = reason;
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // nada que limpiar
  }
  notify();
}

/** Motivo del último cierre (p. ej. vencido); se borra al volver a entrar. */
export function getMicroAccessReason() {
  return lastReason;
}
