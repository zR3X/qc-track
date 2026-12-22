/**
 * Respuesta de `GET /samples?vista=activas`: `{ samples, completed: { total, mine } }`.
 * Entre `deploy.bat` y `ACTUALIZAR.bat` el servidor viejo aún responde la lista completa (arreglo):
 * se separa aquí para que la pantalla funcione igual.
 */
export function parseActiveList(data, userId) {
  if (Array.isArray(data)) {
    const done = data.filter((s) => s.status === "completed");
    return {
      samples: data.filter((s) => s.status !== "completed"),
      completed: {
        total: done.length,
        mine: done.filter((s) => Number(s.assigned_to) === Number(userId)).length,
      },
    };
  }
  return {
    samples: data?.samples || [],
    completed: { total: Number(data?.completed?.total) || 0, mine: Number(data?.completed?.mine) || 0 },
  };
}
