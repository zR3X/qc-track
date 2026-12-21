/**
 * Categorías de muestras. Cada una usa su propio prefijo de API, rutas, eventos
 * de Socket.IO y claves de localStorage para no mezclar tickets (los IDs se repiten).
 */
const BASE = {
  op: {
    id: "op",
    label: "Orden de Producción",
    shortLabel: "Orden de Producción",
    hasOrders: true,
    equipoLabel: "Reactor",
    accent: "#6366f1",
    basePath: "/ordenes",
    apiBase: "/api",
    eventPrefix: "",
    samplesPath: "/samples",
    dashboardPath: "/dashboard",
  },
  pt: {
    id: "pt",
    // Tanques de producto: sin código de orden ni etapas; el tanque va en codigo_reactor
    label: "Tanques de Producto",
    shortLabel: "Tanques de Producto",
    hasOrders: false,
    equipoLabel: "Tanque",
    accent: "#8b5cf6",
    basePath: "/tanques-producto",
    apiBase: "/api/pt",
    eventPrefix: "pt:",
    samplesPath: "/pt/samples",
    dashboardPath: "/dashboard?cat=pt",
  },
  micro: {
    id: "micro",
    // Microbiología: una sola vista (sin plantas), la solicita el jefe de turno con su PIN.
    // Sin orden ni etapas; el lote va en codigo_reactor.
    label: "Microbiología",
    shortLabel: "Microbiología",
    hasOrders: false,
    equipoLabel: "Lote",
    accent: "#14b8a6",
    basePath: "/microbiologia",
    apiBase: "/api/micro",
    eventPrefix: "micro:",
    samplesPath: "/micro/samples",
    dashboardPath: "/dashboard?cat=micro",
    fixedPlant: "MICROBIOLOGIA",
  },
};

function withHelpers(c) {
  return {
    ...c,
    api: (path) => `${c.apiBase}${path}`,
    evt: (name) => `${c.eventPrefix}${name}`,
    storageKey: (key) => (c.id === "op" ? key : `${key}__${c.id}`),
    samplePath: (id, suffix = "") => `${c.samplesPath}/${id}${suffix}`,
    plantPath: (planta, suffix = "") => (c.fixedPlant
      ? `${c.basePath}${suffix}`
      : `${c.basePath}/${encodeURIComponent(planta)}${suffix}`),
  };
}

export const CATEGORIES = {
  op: withHelpers(BASE.op),
  pt: withHelpers(BASE.pt),
  micro: withHelpers(BASE.micro),
};

export const CATEGORY_LIST = [CATEGORIES.op, CATEGORIES.pt, CATEGORIES.micro];

export function getCategory(id) {
  return CATEGORIES[id] || CATEGORIES.op;
}
