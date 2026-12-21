// Qué muestras necesita la vista pública de planta (PublicStatus).
// Replica la regla del navegador: las etapas se agrupan por orden y el grupo se ve
// mientras su etapa más reciente no esté confirmada por el operador. De cada grupo
// visible se devuelven todas sus etapas (el modal del ticket las muestra todas).

const activityAt = (s) => {
  const t = new Date(s?.updated_at || s?.created_at || 0).getTime();
  return Number.isNaN(t) ? 0 : t;
};

const groupKey = (s) => String(s.codigo_orden || s.code || s.id);

// ¿a es más reciente que b? Etapa, luego intento, luego actividad, luego id (como PublicStatus)
function isNewer(a, b) {
  const fa = Number(a.fase || 1), fb = Number(b.fase || 1);
  if (fa !== fb) return fa > fb;
  const ia = Number(a.attempt || 1), ib = Number(b.attempt || 1);
  if (ia !== ib) return ia > ib;
  const ta = activityAt(a), tb = activityAt(b);
  if (ta !== tb) return ta > tb;
  return Number(a.id) > Number(b.id);
}

function matchesFocus(s, focus) {
  return String(s.ticket || s.id) === focus
    || String(s.codigo_orden || "") === focus
    || String(s.code || "") === focus;
}

function selectPlantView(samples, { focus } = {}) {
  const f = String(focus || "").replace(/^#/, "").trim();
  const latest = new Map();
  const focused = new Set();
  for (const s of samples) {
    const key = groupKey(s);
    const cur = latest.get(key);
    if (!cur || isNewer(s, cur)) latest.set(key, s);
    if (f && matchesFocus(s, f)) focused.add(key);
  }
  const keep = new Set();
  for (const [key, s] of latest) {
    if (!s.confirmado_operador || focused.has(key)) keep.add(key);
  }
  return samples.filter((s) => keep.has(groupKey(s)));
}

module.exports = { selectPlantView };
