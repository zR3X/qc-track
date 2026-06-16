import { memo } from "react";
import { Check, X, Clock, Loader, Lock, SkipForward } from "lucide-react";
import { fmtDateTime } from "../utils/date";
import { SHOW_RESET_STEP_BUTTON } from "../config/featureFlags";

const STATUS_CONFIG = {
  pending:     { icon: Clock,       label: "Pendiente",  accent: "bg-gray-300 dark:bg-gray-600",   iconBg: "bg-gray-100 dark:bg-gray-800",   iconColor: "text-gray-400 dark:text-gray-500",   badge: "bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400 border-gray-200 dark:border-gray-700" },
  in_progress: { icon: Loader,      label: "En Proceso", accent: "bg-blue-500",                    iconBg: "bg-blue-500",                    iconColor: "text-white",                          badge: "bg-blue-50 dark:bg-blue-950 text-blue-600 dark:text-blue-400 border-blue-300 dark:border-blue-700", pulse: true },
  passed:      { icon: Check,       label: "Aprobado",   accent: "bg-emerald-500",                 iconBg: "bg-emerald-500",                 iconColor: "text-white",                          badge: "bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-400 border-emerald-300 dark:border-emerald-700" },
  failed:      { icon: X,           label: "Fallido",    accent: "bg-red-500",                     iconBg: "bg-red-500",                     iconColor: "text-white",                          badge: "bg-red-50 dark:bg-red-950 text-red-600 dark:text-red-400 border-red-300 dark:border-red-700" },
  skipped:     { icon: SkipForward, label: "Omitido",    accent: "bg-yellow-400",                  iconBg: "bg-yellow-400",                  iconColor: "text-white",                          badge: "bg-yellow-50 dark:bg-yellow-950 text-yellow-700 dark:text-yellow-400 border-yellow-300 dark:border-yellow-700" },
};

const ALLOWED_TRANSITIONS = {
  pending:     ["passed", "failed"],
  in_progress: ["passed", "failed"],
  passed:      ["pending"],
  failed:      ["pending"],
  skipped:     ["pending"],
};

const ACTION_STYLES = {
  passed:  "bg-emerald-600 hover:bg-emerald-500 text-white",
  failed:  "bg-red-500 hover:bg-red-400 text-white",
  pending: "bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-600 dark:text-gray-300 border border-gray-200 dark:border-gray-700",
};

const ACTION_LABELS = {
  passed:  "Aprobar",
  failed:  "Marcar Fallo",
  pending: "Restablecer",
};

function getLockedMap(steps) {
  const locked = {};
  for (let i = 1; i < steps.length; i++) {
    const prev = steps[i - 1];
    locked[steps[i].id] = prev.status !== "passed" && prev.status !== "skipped";
  }
  return locked;
}

function getActiveIndex(steps, lockedMap) {
  for (let i = 0; i < steps.length; i++) {
    if (!lockedMap[steps[i].id] && (steps[i].status === "pending" || steps[i].status === "in_progress")) {
      return i;
    }
  }
  return -1;
}

function StepTracker({ steps, onUpdateStep, readOnly = false }) {
  if (!steps || steps.length === 0) return null;

  const lockedMap = getLockedMap(steps);
  const activeIdx = getActiveIndex(steps, lockedMap);
  const failedIdx = steps.findIndex(s => s.status === "failed");

  return (
    <div className="flex flex-col divide-y divide-gray-100 dark:divide-gray-800">
      {steps.map((step, idx) => {
        const locked        = !!lockedMap[step.id];
        const isActive      = idx === activeIdx;
        const cfg           = STATUS_CONFIG[step.status] ?? STATUS_CONFIG.pending;
        const Icon          = locked ? Lock : cfg.icon;
        const isSpinning    = step.status === "in_progress";
        const blockedByFail = locked && failedIdx !== -1 && idx > failedIdx;

        const transitions = (ALLOWED_TRANSITIONS[step.status] ?? []).filter(
          t => SHOW_RESET_STEP_BUTTON || t !== "pending"
        );
        const canAct = !readOnly && !locked && onUpdateStep && transitions.length > 0;

        return (
          <div
            key={step.id}
            className={`flex items-start gap-3 py-3.5 px-1 transition-colors ${
              locked ? "opacity-40" : isActive ? "bg-indigo-50/30 dark:bg-indigo-950/10 -mx-1 px-2 rounded-xl" : ""
            }`}
          >
            {/* Left accent dot */}
            <div className="flex flex-col items-center flex-shrink-0 w-8 pt-0.5">
              <div className={`relative w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0 ${
                locked ? "bg-gray-100 dark:bg-gray-800" : cfg.iconBg
              }`}>
                <Icon
                  size={locked ? 11 : 14}
                  className={locked ? "text-gray-400 dark:text-gray-600" : cfg.iconColor + (isSpinning ? " animate-spin" : "")}
                />
                {isSpinning && !locked && (
                  <span className="absolute inset-0 rounded-xl bg-blue-500 opacity-20 animate-ping" />
                )}
              </div>
            </div>

            {/* Content */}
            <div className="flex-1 min-w-0">
              {/* Name + badge row */}
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mb-0.5">
                <p className={`text-sm font-semibold min-w-0 ${locked ? "text-gray-400 dark:text-gray-600" : "text-gray-900 dark:text-white"}`}>
                  {step.step_name}
                </p>

                {locked ? (
                  <span className="flex items-center gap-1 text-[11px] text-gray-400 dark:text-gray-600 flex-shrink-0">
                    <Lock size={9} />
                    {blockedByFail ? "Bloqueado" : "En espera"}
                  </span>
                ) : (
                  <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border flex-shrink-0 ${cfg.badge}`}>
                    {cfg.label}
                  </span>
                )}
              </div>

              {/* Resultado */}
              {!locked && step.resultado_porcentaje != null && (
                <p className="text-xs font-mono font-bold text-emerald-600 dark:text-emerald-400 mb-1.5">
                  {step.resultado_porcentaje}%
                </p>
              )}

              {/* Notas */}
              {!locked && step.notes && (
                <p className="text-[11px] text-gray-500 dark:text-gray-400 italic leading-relaxed mb-1.5">
                  "{step.notes}"
                </p>
              )}

              {/* Updated by + timestamp */}
              {!locked && step.updated_by_name && step.status !== "pending" && (
                <p className="text-[10px] text-gray-400 dark:text-gray-600 mb-1.5">
                  {step.updated_by_name}
                  {step.completed_at && <span className="ml-1.5">{fmtDateTime(step.completed_at)}</span>}
                </p>
              )}

              {/* Action buttons */}
              {canAct && (
                <div className="flex flex-col sm:flex-row flex-wrap gap-1.5 mt-2">
                  {transitions.map(target => (
                    <button
                      key={target}
                      onClick={() => onUpdateStep(step.id, target)}
                      className={`text-xs px-3 py-1.5 rounded-lg font-semibold transition-all active:scale-95 w-full sm:w-auto ${ACTION_STYLES[target] ?? ""}`}
                    >
                      {ACTION_LABELS[target]}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default memo(StepTracker);
export { STATUS_CONFIG };
