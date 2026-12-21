import { useEffect, useState } from "react";
import { Clock, LogOut, ArrowRight, Loader2, Users } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { ANALYST_GROUPS, shiftAt, shiftHours, groupLabel } from "../lib/analyst-shifts";

/**
 * - Sin grupo en sesión → pide elegir Grupo A/B/C/D/Mixto (turno = reloj).
 * - Si el reloj de México ya no coincide con el turno de la sesión →
 *   avisa del cambio de turno (Matutino → Vespertino, etc.).
 */
export default function AnalystShiftGuard() {
  const { user, logout, updateLabSession } = useAuth();
  const [prompt, setPrompt] = useState(null); // { mode: 'group'|'shift', from?, to }
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [pickGroup, setPickGroup] = useState("");

  useEffect(() => {
    if (user?.role !== "analyst") {
      setPrompt(null);
      return;
    }

    const evaluate = () => {
      const clock = shiftAt();
      const sessionShift = user.analyst_shift || null;
      const sessionGroup = user.analyst_group || null;

      if (!sessionGroup) {
        setPrompt({ mode: "group", to: clock });
        setPickGroup((p) => p || "A");
        return;
      }

      if (sessionShift !== clock) {
        setPrompt({ mode: "shift", from: sessionShift || "—", to: clock });
        return;
      }

      setPrompt(null);
    };

    evaluate();
    const t = setInterval(evaluate, 30000);
    const onVis = () => { if (document.visibilityState === "visible") evaluate(); };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [user?.role, user?.analyst_shift, user?.analyst_group]);

  if (!prompt || user?.role !== "analyst") return null;

  const accept = async () => {
    setSaving(true);
    setError("");
    try {
      if (prompt.mode === "group") {
        await updateLabSession({ analyst_group: pickGroup, accept_clock_shift: true });
      } else {
        await updateLabSession({ accept_clock_shift: true });
      }
      setPrompt(null);
    } catch (err) {
      setError(err.response?.data?.error || "No se pudo actualizar");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[80] bg-black/50 dark:bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 animate-backdrop-in">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="shift-guard-title"
        className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-2xl w-full max-w-md shadow-2xl overflow-hidden animate-modal-in"
      >
        <div className="h-1.5 bg-indigo-600" />
        <div className="px-5 pt-5 pb-2 flex items-start gap-3">
          <span className="w-11 h-11 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 flex items-center justify-center flex-shrink-0">
            {prompt.mode === "group" ? <Users size={22} aria-hidden /> : <Clock size={22} aria-hidden />}
          </span>
          <div className="min-w-0">
            <h2 id="shift-guard-title" className="text-lg font-extrabold text-gray-900 dark:text-white tracking-tight">
              {prompt.mode === "group" ? "Selecciona tu grupo" : "Cambio de turno"}
            </h2>
            <p className="mt-1 text-sm text-gray-600 dark:text-gray-300 leading-snug">
              {prompt.mode === "group"
                ? `Elige el grupo en el que trabajas. El turno se pondrá en ${prompt.to} (${shiftHours(prompt.to)}) según la hora.`
                : (
                  <>
                    El horario pasó de <strong>{prompt.from}</strong> a <strong>{prompt.to}</strong>
                    {" "}({shiftHours(prompt.to)}). ¿Continúas en el turno {prompt.to} o cierras sesión?
                    {user.analyst_group && (
                      <span className="block mt-1 text-xs text-gray-500">
                        Sigues en {groupLabel(user.analyst_group)}.
                      </span>
                    )}
                  </>
                )}
            </p>
          </div>
        </div>

        <div className="px-5 py-4 space-y-3">
          {prompt.mode === "group" && (
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Grupo">
              {ANALYST_GROUPS.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  role="radio"
                  aria-checked={pickGroup === g.id}
                  onClick={() => setPickGroup(g.id)}
                  className={`min-h-[48px] rounded-xl border-2 font-bold text-sm transition-all ${
                    g.id === "Mixto" ? "col-span-2" : ""
                  } ${
                    pickGroup === g.id
                      ? "border-indigo-500 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300"
                      : "border-gray-200 dark:border-gray-700 hover:border-indigo-300"
                  }`}
                >
                  {g.label}
                </button>
              ))}
            </div>
          )}

          {error && (
            <p role="alert" className="text-sm font-semibold text-rose-600 dark:text-rose-400">{error}</p>
          )}

          <div className="flex flex-col-reverse sm:flex-row gap-2 sm:gap-3 pt-1">
            <button
              type="button"
              onClick={logout}
              disabled={saving}
              className="flex-1 min-h-[48px] rounded-xl border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 font-bold text-sm inline-flex items-center justify-center gap-2 hover:bg-gray-50 dark:hover:bg-gray-800 disabled:opacity-50"
            >
              <LogOut size={16} aria-hidden />
              Cerrar sesión
            </button>
            <button
              type="button"
              disabled={saving || (prompt.mode === "group" && !pickGroup)}
              onClick={accept}
              className="flex-1 min-h-[48px] rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-sm inline-flex items-center justify-center gap-2 disabled:opacity-40 shadow-md shadow-indigo-500/25"
            >
              {saving ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <ArrowRight size={16} aria-hidden />}
              {prompt.mode === "group" ? "Continuar" : `Continuar en ${prompt.to}`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
