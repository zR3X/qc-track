import { useState } from "react";
import { X, ListChecks, AlertTriangle } from "lucide-react";
import AnalysisResultEditor from "./AnalysisResultEditor";
import { useAnalysisResult } from "../hooks/useAnalysisResult";
import { useUpdateHold } from "../hooks/useAppUpdate";
import { analysisSaveBlocker } from "../lib/analysis-results";

export default function AnalysisResultModal({ step, material, analysts = [], onClose, onSave }) {
  useUpdateHold();
  const result = useAnalysisResult(step.notes, step.status);
  const [analystId, setAnalystId] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const blocker = analysisSaveBlocker(result) || (analysts.length > 0 && !analystId ? "Selecciona el analista asignado." : null);
  const failed = result.status === "failed";

  const handleSave = async () => {
    if (blocker || saving) return;
    setSaving(true);
    setError("");
    try {
      await onSave(step.id, result.status, result.notes, analystId || null, null);
      onClose();
    } catch (e) {
      setError(e.response?.data?.error || "No se pudo guardar el resultado");
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 dark:bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-4 animate-backdrop-in">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="analysis-result-title"
        className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700/80 rounded-2xl w-full max-w-md md:max-w-4xl max-h-[calc(100dvh-1.5rem-var(--osk-height,0px))] flex flex-col shadow-2xl overflow-hidden animate-modal-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100 dark:border-gray-800 flex-shrink-0">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-widest text-gray-400 dark:text-gray-500 mb-0.5">Registrar resultado</p>
            <h3 id="analysis-result-title" className="font-bold text-gray-900 dark:text-white text-sm">{step.step_name}</h3>
          </div>
          <button onClick={onClose} aria-label="Cerrar" className="w-11 h-11 flex items-center justify-center rounded-xl text-gray-400 hover:text-gray-700 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors touch-manipulation">
            <X size={20} />
          </button>
        </div>

        <div className="px-5 md:px-6 py-4 md:py-5 space-y-4 overflow-y-auto">
          {analysts.length > 0 && (
            <div className="md:max-w-sm">
              <label htmlFor="analysis-result-analyst" className="text-[10px] font-bold uppercase tracking-widest text-gray-400 dark:text-gray-500 block mb-2">
                Analista asignado *
              </label>
              <select
                id="analysis-result-analyst"
                value={analystId}
                onChange={(e) => setAnalystId(e.target.value)}
                className="w-full min-h-[52px] bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-white rounded-xl px-3.5 py-3 text-base focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
              >
                <option value="">— Seleccionar analista —</option>
                {analysts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </div>
          )}

          <AnalysisResultEditor result={result} material={material} />

          {(error || blocker) && (
            <p role={error ? "alert" : undefined} className={`flex items-start gap-2 text-sm font-semibold ${error ? "text-rose-600 dark:text-rose-400" : "text-amber-700 dark:text-amber-400"}`}>
              <AlertTriangle size={16} className="flex-shrink-0 mt-0.5" aria-hidden />
              {error || blocker}
            </p>
          )}
        </div>

        <div className="px-5 md:px-6 py-4 border-t border-gray-100 dark:border-gray-800 flex-shrink-0 flex gap-3 md:justify-end">
          <button
            type="button"
            onClick={onClose}
            className="btn-tap flex-1 md:flex-none md:min-w-[160px] min-h-[52px] px-6 rounded-2xl bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-600 dark:text-gray-300 text-base font-bold touch-manipulation"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving || !!blocker}
            className={`btn-tap flex-[2] md:flex-none md:min-w-[280px] md:px-8 min-h-[52px] disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-2xl text-base font-extrabold flex items-center justify-center gap-2 shadow-md touch-manipulation ${
              failed
                ? "bg-rose-600 hover:bg-rose-500 active:bg-rose-700 shadow-rose-600/25"
                : "bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 shadow-emerald-600/25"
            }`}
          >
            {saving ? <span className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : <ListChecks size={20} aria-hidden />}
            {failed ? "Guardar como Fallido" : "Guardar como Aprobado"}
          </button>
        </div>
      </div>
    </div>
  );
}
