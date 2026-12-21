import { splitPlantName } from "../components/PlantTitle";

/** Orden de las plantas de Orden de Producción en el selector y en el menú de cambio de planta. */
const PRIORITY = ["MULTIPROPOSITOS", "HIDROGENACION (H-1, H-2, H-3)", "HIDROGENACION (H-4, H-5, D-3)", "NITRILOS", "QUATERNARIOS"];

const ACCENTED = {
  MULTIPROPOSITOS: "Multipropósitos",
  HIDROGENACION: "Hidrogenación",
  DESTILACION: "Destilación",
};

/** "HIDROGENACION (H-1, H-2)" → "Hidrogenación"; siglas cortas (HS, QS) quedan en mayúsculas. */
export function plantLabel(planta) {
  const { name } = splitPlantName(planta);
  const upper = String(name).trim().toUpperCase();
  if (ACCENTED[upper]) return ACCENTED[upper];
  return String(name)
    .split(" ")
    .map((w) => (/\d/.test(w) || w.length <= 3 ? w : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()))
    .join(" ");
}

/** Ordena [{ planta, ... }] con las plantas principales primero y el resto alfabético. */
export function sortPlants(list) {
  return [...list].sort((a, b) => {
    const ai = PRIORITY.indexOf(String(a.planta).toUpperCase());
    const bi = PRIORITY.indexOf(String(b.planta).toUpperCase());
    if (ai !== -1 && bi !== -1) return ai - bi;
    if (ai !== -1) return -1;
    if (bi !== -1) return 1;
    return String(a.planta).localeCompare(String(b.planta));
  });
}
