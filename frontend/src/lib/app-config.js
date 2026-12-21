// Configuración del ambiente (pruebas / producción) que expone el backend en GET /api/app-env.
// Se carga una sola vez antes de montar la app; si falla, quedan los valores de producción.
const DEFAULT_CONFIG = Object.freeze({
  env: "produccion",
  features: Object.freeze({ analysisParams: false }),
});

let config = DEFAULT_CONFIG;

function sanitize(data) {
  if (!data || typeof data !== "object") return DEFAULT_CONFIG;
  return {
    env: data.env === "pruebas" ? "pruebas" : "produccion",
    features: { analysisParams: data.features?.analysisParams === true },
  };
}

export async function loadAppConfig(timeoutMs = 4000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch("/api/app-env", { cache: "no-store", signal: controller.signal });
    if (res.ok) config = sanitize(await res.json());
  } catch {
    config = DEFAULT_CONFIG;
  } finally {
    clearTimeout(timer);
  }
  return config;
}

export const isTestEnv = () => config.env === "pruebas";

/** Resultado del Análisis por parámetro (PARÁMETRO=VALOR con Cumple / No cumple). */
export const isAnalysisParamsEnabled = () => config.features.analysisParams;
