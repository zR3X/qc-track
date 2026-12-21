const normName = (s = "") => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const isIngreso = (name) => ["ingreso", "toma de muestra"].includes(normName(name));

/**
 * El jefe de turno / gerente puede corregir los datos solo en la etapa 1 y mientras ningún paso
 * (salvo Ingreso, que es automático) haya avanzado. El backend lo vuelve a validar al guardar.
 */
export function isTicketEditable(sample) {
  if (!sample || ["cancelled", "completed", "rejected"].includes(sample.status)) return false;
  if ((Number(sample.fase) || 1) > 1) return false;
  const steps = sample.steps || [];
  return steps.length > 0 && steps.every((s) => isIngreso(s.step_name) || s.status === "pending");
}
