export const SHOW_RESET_STEP_BUTTON = false;

/** Tanques de Producto (categoría "pt"): tarjeta de inicio, rutas públicas y detalle. El backend la apaga con PT_ENABLED=0. */
export const PT_ENABLED = true;

/** Microbiología (categoría "micro"): tarjetas de inicio y del selector de plantas, vista pública y detalle. El backend la apaga con MICRO_ENABLED=0. */
export const MICRO_ENABLED = true;

/** Sección "Tanques de Producto" debajo de las plantas en el selector de Orden de Producción (/ordenes). */
export const SHOW_TANKS_IN_PLANT_SELECTOR = true;

/** Categorías con pestaña en el Dashboard de analistas. */
export const DASHBOARD_CATEGORY_IDS = ["op", ...(PT_ENABLED ? ["pt"] : []), ...(MICRO_ENABLED ? ["micro"] : [])];
