import axios from "axios";

/** Claves de localStorage que guardan IDs de muestra (se invalidan si las tablas se reinician). */
const ID_KEYS = ["qc_dismissed_ids", "qc_confirmed_ids", "qc_confirmed_at", "qc_pinned_ids_public", "qc_pinned_ids"];
const EMPTY = "empty";

function clearIdKeys(category) {
  let hadData = false;
  for (const key of ID_KEYS) {
    const k = category.storageKey(key);
    try {
      const v = localStorage.getItem(k);
      if (v && v !== "[]" && v !== "{}") hadData = true;
      localStorage.removeItem(k);
    } catch { /* localStorage no disponible */ }
  }
  return hadData;
}

/**
 * Compara la huella de datos del servidor con la guardada. Si las tablas se vaciaron o
 * reiniciaron, borra los IDs guardados en este navegador. Devuelve true si hay que recargar.
 * De "vacío" al primer ticket no se borra nada (no pudo guardarse ningún ID válido).
 */
export async function syncDataEpoch(category) {
  const epochKey = category.storageKey("qc_data_epoch");
  let epoch;
  try {
    const { data } = await axios.get(category.api("/samples/data-epoch"), { params: { t: Date.now() } });
    epoch = typeof data?.epoch === "string" ? data.epoch : null;
  } catch {
    return false;
  }
  if (!epoch) return false;

  let stored = null;
  try { stored = localStorage.getItem(epochKey); } catch { /* sin acceso */ }
  if (stored === epoch) return false;

  const mustClear = stored === null || epoch === EMPTY || stored !== EMPTY;
  const hadData = mustClear ? clearIdKeys(category) : false;
  try { localStorage.setItem(epochKey, epoch); } catch { /* sin acceso */ }
  return hadData;
}
