/** Turno de lab (automático por hora) y grupo de lab (manual A/B/C/D/Mixto). */
export const ANALYST_TZ = "America/Mexico_City";

export const ANALYST_SHIFTS = [
  { id: "Matutino",   hours: "7:00 – 14:30" },
  { id: "Vespertino", hours: "14:30 – 22:00" },
  { id: "Nocturno",   hours: "22:00 – 7:00" },
];

export const ANALYST_GROUPS = [
  { id: "A",     label: "Grupo A" },
  { id: "B",     label: "Grupo B" },
  { id: "C",     label: "Grupo C" },
  { id: "D",     label: "Grupo D" },
  { id: "Mixto", label: "Mixto" },
];

export const ANALYST_SHIFT_HOURS =
  ANALYST_SHIFTS.map((s) => `${s.id} ${s.hours}`).join(" · ");

/** Minutos desde medianoche en hora de México. */
export function mexicoMinutes(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: ANALYST_TZ,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const hour = Number(parts.find((p) => p.type === "hour")?.value || 0);
  const minute = Number(parts.find((p) => p.type === "minute")?.value || 0);
  return ((hour % 24) * 60) + minute;
}

/** Turno de lab según la hora actual de México (automático). */
export function shiftAt(date = new Date()) {
  const mins = mexicoMinutes(date);
  if (mins >= 7 * 60 && mins < 14 * 60 + 30) return "Matutino";
  if (mins >= 14 * 60 + 30 && mins < 22 * 60) return "Vespertino";
  return "Nocturno";
}

export function shiftHours(id) {
  return ANALYST_SHIFTS.find((s) => s.id === id)?.hours || "";
}

export function groupLabel(id) {
  if (!id) return "";
  return ANALYST_GROUPS.find((g) => g.id.toUpperCase() === String(id).toUpperCase())?.label
    || (id.length <= 2 ? `Grupo ${id}` : String(id));
}
