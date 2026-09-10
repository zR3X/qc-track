import { memo } from "react";
import { Check, X, Clock, Loader, Lock, SkipForward } from "lucide-react";
import { fmtDateTime } from "../utils/date";
import { SHOW_RESET_STEP_BUTTON } from "../config/featureFlags";

const STATUS_CONFIG = {
  pending: {
    icon: Clock,
    label: "Pendiente",
    iconBg: "bg-gray-100 dark:bg-gray-800 border border-gray-200 dark:border-gray-700",
    iconColor: "text-gray-400 dark:text-gray-500",
    badge: "bg-gray-50 dark:bg-gray-800 text-gray-500 dark:text-gray-400 border-gray-200 dark:border-gray-700",
    rail: "bg-gray-200 dark:bg-gray-700",
  },
  in_progress: {
    icon: Loader,
    label: "En Proceso",
    iconBg: "bg-indigo-600 border border-indigo-500",
    iconColor: "text-white",
    badge: "bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 border-indigo-200 dark:border-indigo-700",
    rail: "bg-indigo-400",
    pulse: true,
  },
  passed: {
    icon: Check,
    label: "Aprobado",
    iconBg: "bg-emerald-500 border border-emerald-400",
    iconColor: "text-white",
    badge: "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-700",
    rail: "bg-emerald-400",
  },
  failed: {
    icon: X,
    label: "Fallido",
    iconBg: "bg-red-500 border border-red-400",
    iconColor: "text-white",
    badge: "bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 border-red-200 dark:border-red-700",
    rail: "bg-red-400",
  },
  skipped: {
    icon: SkipForward,
    label: "Omitido",
    iconBg: "bg-amber-400 border border-amber-300",
    iconColor: "text-white",
    badge: "bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-700",
    rail: "bg-amber-300",
  },
};

const ALLOWED_TRANSITIONS = {
  pending:     ["passed", "failed"],
  in_progress: ["passed", "failed"],
  passed:      ["pending"],
  failed:      ["pending"],
  skipped:     ["pending"],
};

const ACTION_STYLES = {
  passed:  "bg-emerald-100 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 border border-emerald-300 dark:border-emerald-700 hover:bg-emerald-200 dark:hover:bg-emerald-900/60",
  failed:  "bg-red-100 dark:bg-red-950/50 text-red-700 dark:text-red-400 border border-red-300 dark:border-red-700 hover:bg-red-200 dark:hover:bg-red-900/60",
  pending: "bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 border border-gray-200 dark:border-gray-700 hover:bg-gray-200 dark:hover:bg-gray-700",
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
    <div className="relative flex flex-col gap-2">
      {steps.map((step, idx) => {
        const locked        = !!lockedMap[step.id];
        const isActive      = idx === activeIdx;
        const cfg           = STATUS_CONFIG[step.status] ?? STATUS_CONFIG.pending;
        const Icon          = locked ? Lock : cfg.icon;
        const isSpinning    = step.status === "in_progress";
        const blockedByFail = locked && failedIdx !== -1 && idx > failedIdx;
        const isLast        = idx === steps.length - 1;

        const transitions = (ALLOWED_TRANSITIONS[step.status] ?? []).filter(
          t => SHOW_RESET_STEP_BUTTON || t !== "pending"
        );
        const canAct = !readOnly && !locked && onUpdateStep && transitions.length > 0;

        return (
          <div key={step.id} className="relative flex gap-3">
            {/* Rail */}
            <div className="flex flex-col items-center flex-shrink-0 w-9">
              <div
                className={`relative z-10 w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 transition-colors ${
                  locked
                    ? "bg-gray-50 dark:bg-gray-800/80 border border-gray-200 dark:border-gray-700"
                    : cfg.iconBg
                }`}
              >
                <Icon
                  size={locked ? 13 : 15}
                  strokeWidth={2.25}
                  className={
                    locked
                      ? "text-gray-300 dark:text-gray-600"
                      : cfg.iconColor + (isSpinning ? " animate-spin" : "")
                  }
                />
              </div>
              {!isLast && (
                <div
                  className={`w-0.5 flex-1 min-h-[12px] my-1 rounded-full ${
                    step.status === "passed" || step.status === "skipped"
                      ? "bg-emerald-300 dark:bg-emerald-700/60"
                      : "bg-gray-200 dark:bg-gray-700"
                  }`}
                />
              )}
            </div>

            {/* Card */}
            <div
              className={`flex-1 min-w-0 mb-1 rounded-xl border px-3.5 py-3 transition-all ${
                locked
                  ? "border-gray-100 dark:border-gray-800/60 bg-gray-50/50 dark:bg-gray-900/40 opacity-55"
                  : isActive
                    ? "border-indigo-300 dark:border-indigo-600 bg-indigo-50/50 dark:bg-indigo-950/25 shadow-sm shadow-indigo-500/5"
                    : "border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
                <p
                  className={`text-sm font-bold min-w-0 ${
                    locked
                      ? "text-gray-400 dark:text-gray-500"
                      : "text-gray-900 dark:text-white"
                  }`}
                >
                  {step.step_name}
                </p>

                {locked ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-gray-400 dark:text-gray-500 flex-shrink-0">
                    <Lock size={10} />
                    {blockedByFail ? "Bloqueado" : "En espera"}
                  </span>
                ) : (
                  <span className={`inline-flex items-center px-2 py-0.5 rounded-lg text-[11px] font-bold border flex-shrink-0 ${cfg.badge}`}>
                    {cfg.label}
                  </span>
                )}
              </div>

              {!locked && step.resultado_porcentaje != null && (
                <p className="mt-1.5 text-xs font-mono font-bold text-emerald-600 dark:text-emerald-400">
                  {step.resultado_porcentaje}%
                </p>
              )}

              {!locked && step.notes && (
                <p className="mt-1.5 text-[11px] text-gray-500 dark:text-gray-400 leading-relaxed">
                  {step.notes}
                </p>
              )}

              {!locked && step.updated_by_name && step.status !== "pending" && (
                <p className="mt-1.5 text-[10px] text-gray-400 dark:text-gray-500">
                  {step.updated_by_name}
                  {step.completed_at && (
                    <span className="ml-1.5">· {fmtDateTime(step.completed_at)}</span>
                  )}
                </p>
              )}

              {canAct && (
                <div className="flex flex-wrap gap-2 mt-3">
                  {transitions.map(target => (
                    <button
                      key={target}
                      type="button"
                      onClick={() => onUpdateStep(step.id, target)}
                      className={`text-[11px] font-bold px-3 py-1.5 rounded-full border transition-all active:scale-95 touch-manipulation min-h-[36px] ${ACTION_STYLES[target] ?? ""}`}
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
