/* global __APP_VERSION__ */
export const CURRENT_VERSION =
  typeof __APP_VERSION__ !== "undefined" ? __APP_VERSION__ : "dev";

export const IS_DEV_VERSION = CURRENT_VERSION === "dev";

const RELOAD_KEY = "qc-app-reload";
/** La recarga saca al navegador de pantalla completa; esta marca permite restaurarla con el primer toque. */
export const RESTORE_FULLSCREEN_KEY = "qc-restore-fullscreen";
const MAX_RELOAD_TRIES = 2;
const NON_TEXT_INPUTS = new Set([
  "button", "checkbox", "radio", "submit", "reset", "range", "color", "file", "image", "hidden",
]);

/** Sin teclear en este tiempo, un campo enfocado ya no cuenta como "escribiendo". */
const TYPING_GRACE_MS = 10_000;
/** Sin ninguna interacción en este tiempo, se ignoran las pausas (pantallas de visualización). */
const IDLE_OVERRIDE_MS = 3 * 60_000;

let holds = 0;
let lastKeyAt = 0;
let lastActivityAt = Date.now();

if (typeof window !== "undefined") {
  const onKey = () => {
    lastKeyAt = Date.now();
    lastActivityAt = lastKeyAt;
  };
  const onPointer = () => {
    lastActivityAt = Date.now();
  };
  window.addEventListener("keydown", onKey, true);
  window.addEventListener("input", onKey, true);
  window.addEventListener("pointerdown", onPointer, true);
  window.addEventListener("wheel", onPointer, { capture: true, passive: true });
}

function isIdle() {
  return Date.now() - lastActivityAt > IDLE_OVERRIDE_MS;
}

export function holdUpdate() {
  holds += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    holds = Math.max(0, holds - 1);
  };
}

export function isUpdateHeld() {
  return holds > 0 && !isIdle();
}

export function isUserTyping() {
  if (isIdle() || Date.now() - lastKeyAt > TYPING_GRACE_MS) return false;
  const el = document.activeElement;
  if (!el) return false;
  if (el.isContentEditable) return true;
  const tag = el.tagName;
  if (tag === "TEXTAREA" || tag === "SELECT") return true;
  if (tag !== "INPUT") return false;
  return !NON_TEXT_INPUTS.has((el.type || "text").toLowerCase());
}

function readReloadState() {
  try {
    const parsed = JSON.parse(sessionStorage.getItem(RELOAD_KEY) || "null");
    if (!parsed || typeof parsed.target !== "string") return null;
    return { target: parsed.target, tries: Number(parsed.tries) || 0 };
  } catch {
    return null;
  }
}

function writeReloadState(state) {
  try {
    if (state) sessionStorage.setItem(RELOAD_KEY, JSON.stringify(state));
    else sessionStorage.removeItem(RELOAD_KEY);
  } catch {
    /* sessionStorage no disponible */
  }
}

export function canAutoReload(targetVersion) {
  const state = readReloadState();
  if (!state || state.target !== targetVersion) return true;
  return state.tries < MAX_RELOAD_TRIES;
}

export function reloadToVersion(targetVersion) {
  const prev = readReloadState();
  const tries = prev?.target === targetVersion ? prev.tries : 0;
  writeReloadState({ target: targetVersion, tries: tries + 1 });
  try {
    if (document.fullscreenElement) sessionStorage.setItem(RESTORE_FULLSCREEN_KEY, "1");
  } catch {
    /* sessionStorage no disponible */
  }

  if (tries === 0) {
    window.location.reload();
    return;
  }
  const url = new URL(window.location.href);
  url.searchParams.set("v", targetVersion);
  window.location.replace(url.toString());
}

function settleReloadState() {
  const state = readReloadState();
  if (!state || state.target !== CURRENT_VERSION) return;
  writeReloadState(null);
  const url = new URL(window.location.href);
  if (!url.searchParams.has("v")) return;
  url.searchParams.delete("v");
  window.history.replaceState(window.history.state, "", url.toString());
}

if (typeof window !== "undefined" && !IS_DEV_VERSION) settleReloadState();
