import { useCallback, useEffect, useState } from "react";
import { getSocket } from "../lib/socket";
import {
  CURRENT_VERSION,
  IS_DEV_VERSION,
  canAutoReload,
  holdUpdate,
  reloadToVersion,
} from "../lib/app-version";

const POLL_MS = 60_000;

async function fetchServerVersion() {
  const res = await fetch(`/api/app-version?t=${Date.now()}`, { cache: "no-store" });
  if (!res.ok) return null;
  const data = await res.json().catch(() => null);
  return typeof data?.version === "string" && data.version ? data.version : null;
}

export function useAppUpdate() {
  const [pendingVersion, setPendingVersion] = useState(null);

  useEffect(() => {
    if (IS_DEV_VERSION) return undefined;

    const accept = (version) => {
      if (!version || version === CURRENT_VERSION) return;
      setPendingVersion((prev) => (prev === version ? prev : version));
    };

    const check = () => {
      fetchServerVersion().then(accept).catch(() => {});
    };

    const socket = getSocket();
    const onSocketVersion = (payload) => accept(payload?.version);
    const onVisible = () => {
      if (document.visibilityState === "visible") check();
    };

    socket.on("app-version", onSocketVersion);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", check);
    const interval = setInterval(check, POLL_MS);
    check();

    return () => {
      socket.off("app-version", onSocketVersion);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", check);
      clearInterval(interval);
    };
  }, []);

  const reloadNow = useCallback(() => {
    if (pendingVersion) reloadToVersion(pendingVersion);
  }, [pendingVersion]);

  return {
    pendingVersion,
    autoReload: pendingVersion ? canAutoReload(pendingVersion) : false,
    reloadNow,
  };
}

export function useUpdateHold(active = true) {
  useEffect(() => {
    if (!active) return undefined;
    return holdUpdate();
  }, [active]);
}
