// Vistas de planta: el catálogo (mfg.materiales.PLANTA, solo lectura) no siempre coincide con cómo
// se organiza la planta. Aquí se reagrupan reactores en otra vista; Registo_ccr.planta guarda la vista.
const HIDROGENACION_A = "HIDROGENACION (H-1, H-2, H-3)";
const HIDROGENACION_B = "HIDROGENACION (H-4, H-5, D-3)";

/** CODIGO RECURSO → vista, para reactores que se muestran fuera de su PLANTA del catálogo. */
const REACTOR_VIEWS = {
  C10204R1: HIDROGENACION_B, // H-4 HYDROGENATION REACTOR (V1001)
  C10205R1: HIDROGENACION_B, // H-5 HYDROGENATION REACTOR (V1051)
  C10402D1: HIDROGENACION_B, // D-3 DISTILLATION (C801), en el catálogo es DESTILACION
  C20403M1: "QUATERNARIOS",  // MEZ-1 BLENDING (T413), en el catálogo es MEZCLADORES
};

/** PLANTA del catálogo → vista, para el resto de sus reactores. */
const PLANT_RENAMES = {
  HIDROGENACION: HIDROGENACION_A,
};

/**
 * CODIGO RECURSO → vistas adicionales donde también se ofrece el reactor (sigue en la suya).
 * Cada ticket se queda en la vista donde se registró; migratePlantViews no los toca.
 */
const SHARED_REACTORS = {
  C20402M1: ["ENVASADOS"], // MEZ-1 BLENDING (V270), en el catálogo es MEZCLADORES
};

const sqlString = (s) => `'${String(s).replace(/'/g, "''")}'`;

/** Códigos de reactores compartidos con la vista `planta`. */
function sharedReactorCodes(planta) {
  const wanted = String(planta || "").trim().toUpperCase();
  if (!wanted) return [];
  return Object.entries(SHARED_REACTORS)
    .filter(([, views]) => views.includes(wanted))
    .map(([codigo]) => codigo);
}

/** Vistas adicionales de un reactor compartido. */
const sharedViewsFor = (codigoReactor) => SHARED_REACTORS[String(codigoReactor || "").trim().toUpperCase()] || [];

/** Expresión SQL de la vista; `plantaCol` y `codigoCol` son nombres de columna fijos del código. */
function viewSql(plantaCol, codigoCol) {
  const byReactor = Object.entries(REACTOR_VIEWS)
    .map(([codigo, view]) => `WHEN TRIM(${codigoCol}) = ${sqlString(codigo)} THEN ${sqlString(view)}`);
  const byPlant = Object.entries(PLANT_RENAMES)
    .map(([planta, view]) => `WHEN UPPER(TRIM(${plantaCol})) = ${sqlString(planta)} THEN ${sqlString(view)}`);
  return `(CASE ${[...byReactor, ...byPlant].join(" ")} ELSE TRIM(${plantaCol}) END)`;
}

/**
 * Vista para una muestra (por si llega la PLANTA del catálogo en vez de la vista).
 * `preferida` se respeta si es una vista adicional del reactor compartido.
 */
function resolveView(planta, codigoReactor, preferida) {
  const pref = String(preferida || "").trim();
  if (pref && sharedViewsFor(codigoReactor).includes(pref.toUpperCase())) return pref;
  const byReactor = REACTOR_VIEWS[String(codigoReactor || "").trim().toUpperCase()];
  if (byReactor) return byReactor;
  const clean = String(planta || "").trim();
  return PLANT_RENAMES[clean.toUpperCase()] || clean;
}

/** Reetiqueta registros guardados con la PLANTA del catálogo (idempotente). */
async function migratePlantViews(db, T) {
  const codes = Object.keys(REACTOR_VIEWS).map(sqlString).join(", ");
  const plants = Object.keys(PLANT_RENAMES).map(sqlString).join(", ");
  const views = [...new Set([...Object.values(REACTOR_VIEWS), ...Object.values(PLANT_RENAMES)])].map(sqlString).join(", ");
  const [reg] = await db.execute(
    `UPDATE \`${T.registro}\` SET planta = ${viewSql("planta", "codigo_reactor")}
     WHERE (TRIM(codigo_reactor) IN (${codes}) OR UPPER(TRIM(planta)) IN (${plants}))
       AND NOT (planta <=> ${viewSql("planta", "codigo_reactor")})`
  );
  const [sel] = await db.execute(
    `UPDATE \`${T.selladas}\` s
     JOIN (SELECT codigo_orden, MIN(planta) AS planta FROM \`${T.registro}\`
           WHERE codigo_orden IS NOT NULL AND codigo_orden <> '' GROUP BY codigo_orden) rc
       ON rc.codigo_orden = s.codigo_orden
     SET s.planta = rc.planta
     WHERE rc.planta IN (${views}) AND NOT (s.planta <=> rc.planta)`
  );
  if (reg.affectedRows || sel.affectedRows) {
    console.log(`[vistas de planta] ${T.registro}: ${reg.affectedRows}, ${T.selladas}: ${sel.affectedRows}`);
  }
}

module.exports = { viewSql, resolveView, migratePlantViews, sharedReactorCodes };
