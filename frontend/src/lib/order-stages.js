// Etapas de una orden en esta planta para el formulario de nueva muestra.
// La lista local de la vista de planta ya no trae las órdenes confirmadas, así que
// se completan con la consulta `?orden=` (todas las plantas), filtrada a esta planta.
const samePlant = (a, b) => String(a || "").trim().toUpperCase() === String(b || "").trim().toUpperCase();

export function orderStagesInPlant(local, remote, codigo, planta) {
  const code = String(codigo || "");
  if (!code) return [];
  const isOrder = (s) => s && String(s.codigo_orden || "") === code;
  const out = (local || []).filter(isOrder);
  const seen = new Set(out.map((s) => Number(s.id)));
  for (const s of remote || []) {
    if (!isOrder(s) || !samePlant(s.planta, planta) || seen.has(Number(s.id))) continue;
    seen.add(Number(s.id));
    out.push(s);
  }
  return out;
}
