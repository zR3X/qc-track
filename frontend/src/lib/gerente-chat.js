/**
 * Permiso del gerente de producción para escribir en los chats desde la pantalla de planta.
 * Vive en sessionStorage (se pierde al cerrar la pestaña) y vence con el token del servidor.
 */
const KEY = "chat-gerente";

const isValid = (auth) =>
  !!auth?.token && !!auth?.name && new Date(auth.expires_at).getTime() > Date.now();

export function getGerenteAuth(category) {
  try {
    const auth = JSON.parse(sessionStorage.getItem(category.storageKey(KEY)) || "null");
    if (isValid(auth)) return auth;
    if (auth) sessionStorage.removeItem(category.storageKey(KEY));
  } catch {
    // sessionStorage no disponible o JSON dañado
  }
  return null;
}

export function saveGerenteAuth(category, { token, expires_at, name }) {
  const auth = { token, expires_at, name };
  try {
    sessionStorage.setItem(category.storageKey(KEY), JSON.stringify(auth));
  } catch {
    // sin sessionStorage el permiso dura solo mientras el chat siga abierto
  }
  return auth;
}

export function clearGerenteAuth(category) {
  try {
    sessionStorage.removeItem(category.storageKey(KEY));
  } catch {
    // nada que limpiar
  }
}
