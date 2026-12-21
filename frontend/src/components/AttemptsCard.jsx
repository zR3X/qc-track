import { useEffect, useState } from "react";
import axios from "axios";
import { ChevronDown, RotateCcw } from "lucide-react";
import { isAnalysisStepName, parseResult } from "../lib/analysis-results";
import { fmtDate, fmtTime } from "../utils/date";
import { useCategory } from "../context/CategoryContext";

const ATTEMPT_UI = {
  passed:      { label: "Pasó",      dot: "bg-emerald-500 ring-emerald-100 dark:ring-emerald-900/60", bar: "bg-emerald-400", text: "text-emerald-600 dark:text-emerald-400", quote: "border-emerald-300" },
  failed:      { label: "Falló",     dot: "bg-rose-500 ring-rose-100 dark:ring-rose-900/60",          bar: "bg-rose-400",    text: "text-rose-600 dark:text-rose-400",       quote: "border-rose-300 dark:border-rose-700" },
  in_progress: { label: "En curso",  dot: "bg-blue-500 ring-blue-100 dark:ring-blue-900/60",          bar: "bg-blue-400",    text: "text-blue-600 dark:text-blue-400",       quote: "border-blue-300", pulse: true },
  cancelled:   { label: "Cancelado", dot: "bg-zinc-400 ring-zinc-100 dark:ring-zinc-800",            bar: "bg-zinc-300",    text: "text-zinc-500",                           quote: "border-zinc-300" },
};

const isValidAttempt = (a) => a && Number.isInteger(a.attempt) && typeof a.status === "string" && Array.isArray(a.failures);

/** Del resultado de un Análisis fallido deja solo los datos que no cumplieron (y los comentarios). */
function failedAnalysisText(notes) {
  const result = parseResult(notes, "failed");
  if (!result.marked || !result.failCount) return notes;
  return [
    ...result.rows.filter((r) => r.ok === false).map((r) => `${r.param}=${r.value}`),
    ...result.comments,
  ].join("\n");
}

function useAttempts(sampleId, refreshKey, enabled) {
  const category = useCategory();
  const [state, setState] = useState({ sampleId: null, key: null, data: [], error: false });

  useEffect(() => {
    if (!enabled || !sampleId) return;
    let cancelled = false;
    axios.get(category.api(`/samples/public/${sampleId}/attempts`))
      .then((r) => {
        if (cancelled) return;
        const data = Array.isArray(r.data) ? r.data.filter(isValidAttempt) : [];
        setState({ sampleId, key: refreshKey, data, error: false });
      })
      .catch(() => { if (!cancelled) setState({ sampleId, key: refreshKey, data: [], error: true }); });
    return () => { cancelled = true; };
  }, [sampleId, refreshKey, enabled, category]);

  const sameSample = state.sampleId === sampleId;
  return {
    data: sameSample ? state.data : [],
    error: sameSample && state.error,
    loading: enabled && (!sameSample || state.key !== refreshKey),
  };
}

function attemptsSummary(attempts) {
  const failed = attempts.filter((a) => a.status === "failed").length;
  const last = attempts[attempts.length - 1];
  const parts = [];
  if (failed) parts.push(`${failed} ${failed === 1 ? "intento fallido" : "intentos fallidos"}`);
  if (last?.status === "passed") parts.push(`pasó en el intento ${last.attempt}`);
  if (last?.status === "in_progress") parts.push(`intento ${last.attempt} en curso`);
  return parts.join(" · ") || "Por qué se volvió a analizar la muestra";
}

/**
 * Historial de intentos de una etapa (por qué se volvió a analizar). No se dibuja si la etapa
 * va en su primer intento. Se recarga cuando cambian el intento, el estado o los pasos.
 */
export default function AttemptsCard({ sample, faseNum, defaultOpen = false, className = "" }) {
  const [open, setOpen] = useState(defaultOpen);
  const attemptNum = Number(sample?.attempt) || 1;
  const stepsKey = (sample?.steps || []).map((s) => `${s.id}:${s.status}`).join("|");
  const { data: attempts, loading, error } = useAttempts(
    sample?.id,
    `${sample?.id}:${attemptNum}:${sample?.status}:${stepsKey}`,
    attemptNum > 1,
  );

  if (attemptNum <= 1) return null;
  const panelId = `intentos-etapa-${sample.id}`;

  return (
    <section className={`rounded-2xl border border-slate-200/80 dark:border-gray-800 bg-white dark:bg-gray-900 overflow-hidden ${className}`}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={panelId}
        className="w-full flex items-center gap-3 px-4 sm:px-5 py-3 min-h-[56px] text-left hover:bg-slate-50/70 dark:hover:bg-gray-800/40 transition-colors touch-manipulation"
      >
        <RotateCcw size={16} strokeWidth={2.2} className="text-slate-400 flex-shrink-0" />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-slate-700 dark:text-slate-200">
            Intentos de la Etapa {faseNum}
          </span>
          <span className="block text-xs text-slate-400 truncate">
            {loading && !attempts.length ? "Cargando…" : attemptsSummary(attempts)}
          </span>
        </span>
        <span className="hidden sm:flex items-center gap-1 flex-shrink-0" aria-hidden>
          {attempts.map((a) => {
            const ui = ATTEMPT_UI[a.status] || ATTEMPT_UI.in_progress;
            return <span key={a.attempt} className={`h-1.5 w-5 rounded-full ${ui.bar}`} />;
          })}
        </span>
        <span className="text-xs font-medium text-indigo-500 dark:text-indigo-400 flex-shrink-0">
          {open ? "Ocultar" : "Ver"}
        </span>
        <ChevronDown
          size={16}
          className={`flex-shrink-0 text-slate-400 transition-transform duration-200 ${open ? "rotate-180" : ""}`}
        />
      </button>

      <div
        id={panelId}
        className={`grid transition-[grid-template-rows] duration-200 ease-out ${open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}
      >
      <div className="overflow-hidden">
      <div className="border-t border-slate-100 dark:border-gray-800">
      {loading && !attempts.length ? (
        <p className="px-5 py-5 text-sm text-slate-400 text-center">Cargando intentos…</p>
      ) : error && !attempts.length ? (
        <p className="px-5 py-5 text-sm text-rose-500 text-center">No se pudo cargar el historial de intentos</p>
      ) : (
        <ol className="px-4 sm:px-5 pt-4 pb-2">
          {attempts.map((a, i) => {
            const ui = ATTEMPT_UI[a.status] || ATTEMPT_UI.in_progress;
            const when = a.failures[0]?.at || a.started_at;
            const isLast = i === attempts.length - 1;
            const notes = a.failures.filter((f) => f.notes);
            return (
              <li key={a.attempt} className="flex gap-3.5">
                <div className="flex flex-col items-center flex-shrink-0 w-3">
                  <span className="relative mt-1.5 flex h-2.5 w-2.5">
                    {ui.pulse && <span className={`absolute inset-0 rounded-full opacity-60 animate-ping ${ui.dot}`} />}
                    <span className={`relative h-2.5 w-2.5 rounded-full ring-4 ${ui.dot}`} />
                  </span>
                  {!isLast && <span className="w-px flex-1 bg-slate-200 dark:bg-gray-700 mt-2" />}
                </div>
                <div className="min-w-0 flex-1 pb-4">
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">Intento {a.attempt}</span>
                    <span className={`text-sm font-medium ${ui.text}`}>
                      {ui.label}
                      {a.status === "failed" && a.failures.length > 0 && ` en ${a.failures.map((f) => f.step_name).join(", ")}`}
                    </span>
                    {when && (
                      <span className="ml-auto text-[11px] text-slate-400 whitespace-nowrap">{fmtDate(when)}, {fmtTime(when)}</span>
                    )}
                  </div>
                  {a.status === "failed" && (
                    notes.length ? (
                      notes.map((f) => (
                        <p
                          key={f.step_name}
                          className={`mt-1.5 border-l-2 pl-3 py-0.5 text-sm sm:text-[15px] leading-snug whitespace-pre-line break-words text-slate-600 dark:text-slate-300 ${ui.quote}`}
                        >
                          {isAnalysisStepName(f.step_name) ? failedAnalysisText(f.notes) : f.notes}
                        </p>
                      ))
                    ) : (
                      <p className="mt-1 text-xs text-slate-400">Sin detalle registrado por el analista</p>
                    )
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}
      </div>
      </div>
      </div>
    </section>
  );
}
