import { useEffect, useState } from "react";
import { RefreshCw, PauseCircle } from "lucide-react";
import { useAppUpdate } from "../hooks/useAppUpdate";
import { isUpdateHeld, isUserTyping } from "../lib/app-version";

const COUNTDOWN_S = 10;

export default function UpdateBanner() {
  const { pendingVersion, autoReload, reloadNow } = useAppUpdate();
  const [secondsLeft, setSecondsLeft] = useState(COUNTDOWN_S);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (!pendingVersion || !autoReload) return undefined;
    setSecondsLeft(COUNTDOWN_S);

    // Cuenta con tiempo real: el navegador frena los intervalos en ventanas sin foco
    let remainingMs = COUNTDOWN_S * 1000;
    let last = Date.now();
    const tick = setInterval(() => {
      const now = Date.now();
      const elapsed = now - last;
      last = now;
      const held = isUpdateHeld() || isUserTyping();
      setPaused(held);
      if (held) return;
      remainingMs = Math.max(0, remainingMs - elapsed);
      setSecondsLeft(Math.ceil(remainingMs / 1000));
    }, 1000);

    return () => clearInterval(tick);
  }, [pendingVersion, autoReload]);

  useEffect(() => {
    if (pendingVersion && autoReload && secondsLeft === 0) reloadNow();
  }, [pendingVersion, autoReload, secondsLeft, reloadNow]);

  if (!pendingVersion) return null;

  const progress = ((COUNTDOWN_S - secondsLeft) / COUNTDOWN_S) * 100;
  const message = !autoReload
    ? "Pulsa Actualizar para cargar la nueva versión."
    : paused
      ? "Esperando a que termines lo que estás haciendo…"
      : `Actualizando en ${secondsLeft} s`;

  return (
    <div className="fixed inset-x-0 top-3 z-[150] flex justify-center px-3 pointer-events-none">
      <div
        role="status"
        aria-live="polite"
        className="pointer-events-auto w-full max-w-md overflow-hidden rounded-2xl border border-indigo-200 dark:border-indigo-900/60 bg-white dark:bg-slate-900 shadow-xl shadow-indigo-900/10 animate-slide-up"
      >
        <div className="flex items-center gap-3 p-3 sm:p-4">
          <div className="w-10 h-10 flex-shrink-0 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-300 flex items-center justify-center">
            {paused && autoReload ? (
              <PauseCircle size={22} aria-hidden />
            ) : (
              <RefreshCw size={20} aria-hidden className={autoReload ? "animate-spin [animation-duration:2.5s]" : ""} />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="font-display font-bold text-sm sm:text-base text-slate-900 dark:text-slate-100 leading-tight">
              Nueva versión disponible
            </p>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 leading-snug">
              {message}
            </p>
          </div>
          <button
            type="button"
            onClick={reloadNow}
            className="btn-tap flex-shrink-0 min-h-[40px] rounded-xl bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 px-3.5 text-xs sm:text-sm font-bold text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900 touch-manipulation"
          >
            Actualizar ahora
          </button>
        </div>
        {autoReload && (
          <div className="h-1 bg-indigo-100 dark:bg-indigo-950" aria-hidden>
            <div
              className={`h-full transition-[width] duration-1000 ease-linear ${paused ? "bg-amber-400" : "bg-indigo-500"}`}
              style={{ width: `${progress}%` }}
            />
          </div>
        )}
      </div>
    </div>
  );
}
