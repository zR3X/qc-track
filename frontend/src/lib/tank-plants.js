/** Planta de Tanques de Producto (mfg.plantas) de cada vista de planta de Orden de Producción. */
const TANK_PLANT_BY_PREFIX = [
  ["HIDROGENACION", "HS"],
  ["QUATERNARIOS", "QS"],
  ["NITRILOS", "NS"],
  ["MULTIPROPOSITOS", "MS"],
];

/** "HIDROGENACION (H-4, H-5, D-3)" → "HS"; null si la planta no tiene tanques asignados. */
export function tankPlantFor(planta) {
  const name = String(planta || "").trim().toUpperCase();
  return TANK_PLANT_BY_PREFIX.find(([prefix]) => name.startsWith(prefix))?.[1] ?? null;
}

const OP_PLANT_BY_TANK = {
  HS: "HIDROGENACION (H-1, H-2, H-3)",
  QS: "QUATERNARIOS",
  NS: "NITRILOS",
  MS: "MULTIPROPOSITOS",
};

/**
 * Vista de planta de Orden de Producción para una planta de tanques ("HS" → Hidrogenación).
 * Si se llegó desde una planta de OP que corresponde (backTo), se respeta esa vista.
 */
export function opPlantFor(tankPlant, backTo) {
  const fromPlant = backTo?.match(/^\/ordenes\/([^/?#]+)/);
  if (fromPlant) {
    const origin = decodeURIComponent(fromPlant[1]);
    if (tankPlantFor(origin) === tankPlant) return origin;
  }
  return OP_PLANT_BY_TANK[String(tankPlant || "").toUpperCase()] ?? null;
}

/** Ruta interna de la que se llegó (location.state.backTo) o null. */
export function backPathFrom(state) {
  const to = state?.backTo;
  return typeof to === "string" && to.startsWith("/") && !to.startsWith("//") ? to : null;
}
