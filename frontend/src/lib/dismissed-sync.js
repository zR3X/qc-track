import axios from "axios";

/** IDs confirmados según la BD (`confirmado_operador=1`). Devuelve null si la respuesta no es válida. */
export async function fetchServerDismissed(category) {
  const { data } = await axios.get(category.api("/samples/dismissed"), { params: { t: Date.now() } });
  if (!Array.isArray(data)) return null;
  return new Set(data.map(Number).filter(Number.isFinite));
}

/** Guarda la lista confirmada y descarta las fechas de IDs que ya no están confirmados. */
export function persistDismissed(category, ids) {
  try {
    localStorage.setItem(category.storageKey("qc_dismissed_ids"), JSON.stringify([...ids]));
    const datesKey = category.storageKey("qc_confirmed_at");
    const dates = JSON.parse(localStorage.getItem(datesKey) || "{}");
    const pruned = Object.fromEntries(Object.entries(dates).filter(([id]) => ids.has(Number(id))));
    localStorage.setItem(datesKey, JSON.stringify(pruned));
    return pruned;
  } catch {
    return null;
  }
}

export function sameIdSet(a, b) {
  if (a.size !== b.size) return false;
  for (const id of a) if (!b.has(id)) return false;
  return true;
}
