import { useEffect } from "react";
import axios from "axios";

function getSessionId() {
  try {
    let sid = sessionStorage.getItem("qc_presence_sid") || "";
    if (!sid) {
      sid = (crypto.randomUUID && crypto.randomUUID()) || `p_${Date.now()}_${Math.random().toString(36).slice(2)}`;
      sessionStorage.setItem("qc_presence_sid", sid);
    }
    return sid;
  } catch {
    return `p_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  }
}

/** Marca la planta online mientras la página está abierta; avisa al salir o cambiar. */
export function usePlantPresence(planta) {
  useEffect(() => {
    if (!planta) return;
    const sid = getSessionId();
    const pingUrl = `/api/presence/${encodeURIComponent(planta)}?sid=${encodeURIComponent(sid)}`;
    const leaveUrl = `/api/presence/${encodeURIComponent(planta)}/leave?sid=${encodeURIComponent(sid)}`;
    const ping = () => axios.post(pingUrl).catch(() => {});
    const leave = () => {
      try {
        if (navigator.sendBeacon) navigator.sendBeacon(leaveUrl);
        else fetch(leaveUrl, { method: "POST", keepalive: true }).catch(() => {});
      } catch {}
    };

    ping();
    const id = setInterval(ping, 30000);
    window.addEventListener("pagehide", leave);
    return () => {
      clearInterval(id);
      window.removeEventListener("pagehide", leave);
      leave();
    };
  }, [planta]);
}
