/** Turno de lab (automático por hora) y grupo de lab (manual A/B/C/D/Mixto).
 *  Independientes del grupo_turno T1/T2/T3/Mixto de planta (mismo nombre, otro campo). */
const TZ = "America/Mexico_City";

const ANALYST_SHIFTS = [
  { id: "Matutino",   hours: "7:00 – 14:30" },
  { id: "Vespertino", hours: "14:30 – 22:00" },
  { id: "Nocturno",   hours: "22:00 – 7:00" },
];

const ANALYST_GROUPS = [
  { id: "A",     label: "Grupo A" },
  { id: "B",     label: "Grupo B" },
  { id: "C",     label: "Grupo C" },
  { id: "D",     label: "Grupo D" },
  { id: "Mixto", label: "Mixto" },
];

const SHIFT_IDS = new Set(ANALYST_SHIFTS.map((s) => s.id));
const GROUP_IDS = new Set(ANALYST_GROUPS.map((g) => g.id));
const GROUP_BY_KEY = new Map(
  ANALYST_GROUPS.map((g) => [g.id.toUpperCase(), g.id])
);

function normalizeAnalystShift(value, { required = false } = {}) {
  if (value == null || value === "") {
    if (required) throw Object.assign(new Error("Turno de laboratorio inválido"), { status: 400 });
    return null;
  }
  const shift = String(value).trim();
  if (!SHIFT_IDS.has(shift)) {
    throw Object.assign(new Error("Turno de laboratorio inválido"), { status: 400 });
  }
  return shift;
}

function normalizeAnalystGroup(value, { required = false } = {}) {
  if (value == null || value === "") {
    if (required) throw Object.assign(new Error("Selecciona tu grupo de laboratorio"), { status: 400 });
    return null;
  }
  const raw = String(value).trim().replace(/^grupo\s+/i, "");
  const id = GROUP_BY_KEY.get(raw.toUpperCase());
  if (!id) {
    throw Object.assign(new Error("Grupo de laboratorio inválido"), { status: 400 });
  }
  return id;
}

/** Minutos desde medianoche en hora de México. */
function mexicoMinutes(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: TZ,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const hour = Number(parts.find((p) => p.type === "hour")?.value || 0);
  const minute = Number(parts.find((p) => p.type === "minute")?.value || 0);
  return ((hour % 24) * 60) + minute;
}

/** Turno de lab según la hora actual de México (automático). */
function shiftAt(date = new Date()) {
  const mins = mexicoMinutes(date);
  if (mins >= 7 * 60 && mins < 14 * 60 + 30) return "Matutino";
  if (mins >= 14 * 60 + 30 && mins < 22 * 60) return "Vespertino";
  return "Nocturno";
}

module.exports = {
  ANALYST_SHIFTS,
  ANALYST_GROUPS,
  SHIFT_IDS,
  GROUP_IDS,
  normalizeAnalystShift,
  normalizeAnalystGroup,
  mexicoMinutes,
  shiftAt,
  TZ,
};
