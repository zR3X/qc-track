import { useEffect } from "react";
import { syncDataEpoch } from "../lib/data-epoch";
import { getSocket } from "../lib/socket";
import { createLiveSync } from "../lib/live-sync";

/** Recarga una vez si las tablas de muestras se reiniciaron (IDs guardados en el navegador ya no valen). */
export function useDataEpochSync(category) {
  useEffect(() => {
    let alive = true;
    const check = () =>
      syncDataEpoch(category).then((mustReload) => {
        if (alive && mustReload) window.location.reload();
      });
    check();
    const live = createLiveSync({ socket: getSocket(), sync: check });
    return () => {
      alive = false;
      live.stop();
    };
  }, [category]);
}
