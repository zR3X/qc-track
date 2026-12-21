import { useEffect } from "react";
import { syncDataEpoch } from "../lib/data-epoch";

const CHECK_MS = 60_000;

/** Recarga una vez si las tablas de muestras se reiniciaron (IDs guardados en el navegador ya no valen). */
export function useDataEpochSync(category) {
  useEffect(() => {
    let alive = true;
    const check = () =>
      syncDataEpoch(category).then((mustReload) => {
        if (alive && mustReload) window.location.reload();
      });
    check();
    const interval = setInterval(check, CHECK_MS);
    return () => {
      alive = false;
      clearInterval(interval);
    };
  }, [category]);
}
