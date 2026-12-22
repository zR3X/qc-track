/** Fila de `/ccr/notificaciones` → elemento de la campana. */
export const toNotification = (s) => ({
  id: s.id,
  code: s.code,
  codigo_orden: s.codigo_orden,
  product_name: s.nombre_material || s.product_name,
  created_at: s.created_at,
});

/**
 * Evita avisos repetidos: la misma muestra llega por el socket y por la recarga de la campana.
 * - `announce(id)`: true si aún no se ha avisado de esa muestra.
 * - `unseen(rows)`: las que faltan por avisar (p. ej. llegaron durante un corte). La primera
 *   carga no avisa de nada: son pendientes de antes.
 */
export function createNotificationTracker() {
  const known = new Set();
  let loaded = false;
  const announce = (id) => {
    const key = Number(id);
    if (known.has(key)) return false;
    known.add(key);
    return true;
  };
  return {
    announce,
    unseen(rows) {
      const nuevas = rows.map(toNotification).filter((n) => announce(n.id));
      if (loaded) return nuevas;
      loaded = true;
      return [];
    },
  };
}
