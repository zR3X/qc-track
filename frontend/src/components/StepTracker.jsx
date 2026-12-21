import { memo } from "react";
import { Check, X, Clock, Loader, Lock, Calendar, AlertTriangle, Pencil, ClipboardList } from "lucide-react";
import { SHOW_RESET_STEP_BUTTON } from "../config/featureFlags";
import { usesParamResults } from "../lib/analysis-results";
import AnalysisResultView from "./AnalysisResultView";

const STEP_DESCRIPTIONS = {
  ingreso: "Registro de muestra en el sistema",
  entrega: "Entrega al laboratorio para análisis",
  analisis: "Ejecución de pruebas de laboratorio",
  resultado: "Revisión y liberación de resultados",
};

const STATUS_CHIP = {
  pending: {
    label: "Pendiente",
    cls: "bg-slate-100 dark:bg-slate-800/50 border-transparent text-slate-500 dark:text-slate-400",
    icon: "clock",
  },
  in_progress: {
    label: "En Proceso",
    cls: "bg-blue-100 dark:bg-blue-900/50 border-transparent text-blue-600 dark:text-blue-300",
    icon: "loader",
  },
  passed: {
    label: "Aprobado",
    cls: "bg-emerald-100 dark:bg-emerald-900/50 border-transparent text-emerald-700 dark:text-emerald-300",
    icon: "check-fill",
  },
  failed: {
    label: "Fallido",
    cls: "bg-rose-100 dark:bg-rose-900/50 border-transparent text-rose-600 dark:text-rose-300",
    icon: "x-fill",
  },
  skipped: {
    label: "Omitido",
    cls: "bg-amber-100 dark:bg-amber-900/50 border-transparent text-amber-600 dark:text-amber-300",
    icon: "skip",
  },
};

const ALLOWED_TRANSITIONS = {
  pending:     ["passed", "failed"],
  in_progress: ["passed", "failed"],
  passed:      ["pending"],
  failed:      ["pending"],
  skipped:     ["pending"],
};

function normalizeKey(name = "") {
  return name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

function stepDescription(name = "") {
  const key = normalizeKey(name);
  return STEP_DESCRIPTIONS[key] || "Paso del proceso QC";
}

/** Ingreso es automático; el resto se puede corregir tras aprobar/fallar. */
function isCorrectableStep(step) {
  if (!step || (step.status !== "passed" && step.status !== "failed")) return false;
  return !["ingreso", "toma de muestra"].includes(normalizeKey(step.step_name));
}

function parseStepDate(str) {
  if (!str) return null;
  const d = str instanceof Date
    ? str
    : new Date(
        String(str).endsWith("Z") || /[+-]\d{2}:\d{2}$/.test(String(str))
          ? String(str)
          : String(str).replace(" ", "T") + "Z"
      );
  if (Number.isNaN(d.getTime())) return null;
  return {
    date: d.toLocaleDateString("es-MX", {
      day: "numeric", month: "short", year: "numeric", timeZone: "America/Mexico_City",
    }),
    time: d.toLocaleTimeString("es-MX", {
      hour: "numeric", minute: "2-digit", hour12: true, timeZone: "America/Mexico_City",
    }),
  };
}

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

function isDone(status) {
  return status === "passed" || status === "skipped";
}

function StepIcon({ status, locked, spinning }) {
  if (locked) {
    return (
      <div className="w-12 h-12 rounded-full bg-slate-100 dark:bg-gray-800 border-2 border-slate-200 dark:border-gray-700 flex items-center justify-center ui-transition animate-pop">
        <Lock size={18} className="text-slate-300 dark:text-gray-600" strokeWidth={2.5} />
      </div>
    );
  }
  if (status === "passed" || status === "skipped") {
    return (
      <div className="w-12 h-12 rounded-full bg-emerald-500 shadow-md shadow-emerald-500/20 flex items-center justify-center ui-transition animate-pop">
        <Check size={22} className="text-white" strokeWidth={2.75} />
      </div>
    );
  }
  if (status === "failed") {
    return (
      <div className="w-12 h-12 rounded-full bg-rose-500 shadow-md shadow-rose-500/20 flex items-center justify-center ui-transition animate-pop">
        <X size={20} className="text-white" strokeWidth={2.75} />
      </div>
    );
  }
  if (status === "in_progress") {
    return (
      <div className="w-12 h-12 rounded-full bg-blue-500 shadow-md shadow-blue-500/20 flex items-center justify-center ui-transition animate-pop">
        <Loader size={20} className={`text-white ${spinning ? "animate-spin" : ""}`} strokeWidth={2.5} />
      </div>
    );
  }
  return (
    <div className="w-12 h-12 rounded-full bg-slate-400 shadow-md shadow-slate-400/20 flex items-center justify-center ui-transition animate-pop">
      <Clock size={20} className="text-white" strokeWidth={2.5} />
    </div>
  );
}

function ChipIcon({ type }) {
  if (type === "check-fill") {
    return (
      <span className="w-4 h-4 rounded-full bg-emerald-600 dark:bg-emerald-500 flex items-center justify-center flex-shrink-0">
        <Check size={10} className="text-white" strokeWidth={3} />
      </span>
    );
  }
  if (type === "x-fill") {
    return (
      <span className="w-4 h-4 rounded-full bg-rose-500 dark:bg-rose-400 flex items-center justify-center flex-shrink-0">
        <X size={10} className="text-white" strokeWidth={3} />
      </span>
    );
  }
  if (type === "loader") {
    return <Loader size={13} className="flex-shrink-0 animate-spin" strokeWidth={2.25} />;
  }
  if (type === "skip") {
    return <Lock size={12} className="flex-shrink-0 opacity-70" strokeWidth={2.25} />;
  }
  return <Clock size={13} className="flex-shrink-0" strokeWidth={2.25} />;
}

function StatusChip({ status, locked, blockedByFail }) {
  if (locked) {
    return (
      <span
        key="locked"
        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-[12px] font-semibold bg-slate-100 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400 ui-transition animate-chip-in"
      >
        <Lock size={12} strokeWidth={2.25} />
        {blockedByFail ? "Bloqueado" : "En espera"}
      </span>
    );
  }
  const chip = STATUS_CHIP[status] || STATUS_CHIP.pending;
  return (
    <span
      key={status}
      className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-[12px] font-semibold ui-transition animate-chip-in ${chip.cls}`}
    >
      <ChipIcon type={chip.icon} />
      {chip.label}
    </span>
  );
}

function StepNumBadge({ n, done, failed, active }) {
  let cls = "bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400";
  if (done) cls = "bg-emerald-100 dark:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300";
  if (failed) cls = "bg-rose-100 dark:bg-rose-900/50 text-rose-600 dark:text-rose-300";
  if (active) cls = "bg-blue-100 dark:bg-blue-900/50 text-blue-600 dark:text-blue-300";
  return (
    <span className={`w-6 h-6 rounded-full flex items-center justify-center text-[12px] font-bold flex-shrink-0 ui-transition ${cls}`}>
      {n}
    </span>
  );
}

function StepTracker({ steps, onUpdateStep, onCorrectStep, readOnly = false, editLocked = false, onUnlock }) {
  if (!steps || steps.length === 0) return null;

  const lockedMap = getLockedMap(steps);
  const activeIdx = getActiveIndex(steps, lockedMap);
  const failedIdx = steps.findIndex(s => s.status === "failed");
  const n = steps.length;

  return (
    <div className="w-full overflow-x-auto">
      <div
        className="grid gap-4 min-w-[680px] items-start"
        style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}
      >
        {steps.map((step, idx) => {
          const locked = !!lockedMap[step.id];
          const isActive = idx === activeIdx;
          const done = isDone(step.status);
          const failed = step.status === "failed";
          const blockedByFail = locked && failedIdx !== -1 && idx > failedIdx;
          const transitions = (ALLOWED_TRANSITIONS[step.status] ?? []).filter(
            t => SHOW_RESET_STEP_BUTTON || t !== "pending"
          );
          const canAct = !readOnly && !editLocked && !locked && onUpdateStep && transitions.length > 0;
          const canCorrect = !readOnly && !locked && !!onCorrectStep && isCorrectableStep(step);
          const when = parseStepDate(step.completed_at);
          const prevDone = idx === 0 || isDone(steps[idx - 1].status);
          const isLast = idx === n - 1;
          const isAnalysis = usesParamResults(step.step_name);
          const renderNotes = (text, spacing = "mt-2") => (
            <p className={`${spacing} text-[10px] text-slate-500 dark:text-gray-400 leading-relaxed line-clamp-2 text-center animate-soft-in`}>
              {text}
            </p>
          );
          const notesText = step.notes ? renderNotes(step.notes) : null;

          let cardBorder = "border border-slate-200 dark:border-gray-700";
          let cardBg = "bg-white dark:bg-gray-900";
          if (done) {
            cardBorder = "border border-emerald-100 dark:border-emerald-900/40";
            cardBg = "bg-emerald-50/80 dark:bg-emerald-950/30";
          } else if (failed) {
            cardBorder = "border border-rose-100 dark:border-rose-900/40";
            cardBg = "bg-rose-50/80 dark:bg-rose-950/30";
          } else if (isActive || step.status === "in_progress") {
            cardBorder = "border-2 border-dashed border-blue-300 dark:border-blue-600";
            cardBg = "bg-blue-50/70 dark:bg-blue-950/25";
          } else if (locked) {
            cardBorder = "border border-slate-200/70 dark:border-gray-800";
            cardBg = "bg-slate-50/90 dark:bg-gray-900/50";
          } else if (step.status === "pending") {
            cardBorder = "border border-slate-200 dark:border-gray-700";
            cardBg = "bg-slate-50/70 dark:bg-slate-900/40";
          } else if (step.status === "skipped") {
            cardBorder = "border border-amber-100 dark:border-amber-900/40";
            cardBg = "bg-amber-50/70 dark:bg-amber-950/25";
          }

          return (
            <div key={step.id} className={`relative flex flex-col ui-transition ${locked && !isActive ? "opacity-75" : "opacity-100"}`}>
              {/* Connector + top icon */}
              <div className="relative flex justify-center mb-3 h-12">
                {idx > 0 && (
                  <div
                    className={`absolute top-1/2 right-1/2 left-[-0.5rem] h-0.5 -translate-y-1/2 ui-transition ${
                      prevDone ? "bg-emerald-400" : "bg-slate-200 dark:bg-gray-700"
                    }`}
                    aria-hidden
                  />
                )}
                {!isLast && (
                  <div
                    className={`absolute top-1/2 left-1/2 right-[-0.5rem] h-0.5 -translate-y-1/2 ui-transition ${
                      done ? "bg-emerald-400" : "bg-slate-200 dark:bg-gray-700"
                    }`}
                    aria-hidden
                  />
                )}
                <div className="relative z-10" key={`${step.id}-${step.status}-${locked ? "l" : "u"}`}>
                  <StepIcon
                    status={step.status}
                    locked={locked}
                    spinning={step.status === "in_progress"}
                  />
                </div>
              </div>

              {/* Card — altura según contenido */}
              <div className={`flex flex-col rounded-2xl ${cardBg} ${cardBorder} px-4 pt-4 pb-3.5 ui-transition`}>
                <div className="flex items-center justify-center gap-2">
                  <StepNumBadge n={idx + 1} done={done} failed={failed} active={isActive} />
                  <h3 className="text-[15px] font-bold text-slate-800 dark:text-white leading-none">
                    {step.step_name}
                  </h3>
                </div>

                <p className="mt-2.5 text-[12px] leading-snug text-slate-400 dark:text-gray-500 text-center px-1">
                  {stepDescription(step.step_name)}
                </p>

                <div className="mt-3 flex justify-center">
                  <StatusChip status={step.status} locked={locked} blockedByFail={blockedByFail} />
                </div>

                {!locked && step.resultado_porcentaje != null && (
                  <p className="mt-2 text-center text-xs font-mono font-bold text-emerald-600 dark:text-emerald-400 animate-soft-in">
                    {step.resultado_porcentaje}%
                  </p>
                )}

                {!locked && step.notes && (
                  isAnalysis ? (
                    <div className="mt-2 text-center animate-soft-in">
                      <AnalysisResultView notes={step.notes} status={step.status} compact fallback={(text) => renderNotes(text, "")} />
                    </div>
                  ) : notesText
                )}

                <div className="mt-3 border-t border-slate-100 dark:border-gray-800 pt-3 flex items-start gap-2">
                  <Calendar size={14} className="flex-shrink-0 mt-0.5 text-slate-400 dark:text-gray-500" strokeWidth={1.75} />
                  {when ? (
                    <div key={step.completed_at || "when"} className="min-w-0 leading-tight animate-soft-in">
                      <p className="text-[12px] font-semibold text-slate-700 dark:text-gray-200 truncate">
                        {when.date}
                      </p>
                      <p className="text-[11px] text-slate-400 dark:text-gray-500 mt-0.5">
                        {when.time}
                      </p>
                    </div>
                  ) : (
                    <p className="text-[12px] text-slate-400 dark:text-gray-500">Sin fecha estimada</p>
                  )}
                  {canCorrect && editLocked && (
                    <button
                      type="button"
                      onClick={() => onUnlock?.()}
                      aria-label={`Desbloquear ${step.step_name} para editar`}
                      title="Ticket completado: desbloquear con PIN para editar"
                      className="btn-tap ml-auto -my-1.5 -mr-1.5 w-9 h-9 flex-shrink-0 inline-flex items-center justify-center rounded-lg text-amber-600 dark:text-amber-400 hover:text-amber-700 hover:bg-white dark:hover:text-amber-300 dark:hover:bg-gray-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/40 touch-manipulation animate-soft-in"
                    >
                      <Lock size={16} strokeWidth={2.4} />
                    </button>
                  )}
                  {canCorrect && !editLocked && (
                    <button
                      type="button"
                      onClick={() => onCorrectStep(step)}
                      aria-label={`Corregir ${step.step_name} (estado o resultado)`}
                      title="Corregir estado o resultado"
                      className="btn-tap ml-auto -my-1.5 -mr-1.5 w-9 h-9 flex-shrink-0 inline-flex items-center justify-center rounded-lg text-slate-400 dark:text-gray-500 hover:text-indigo-600 hover:bg-white dark:hover:text-indigo-300 dark:hover:bg-gray-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40 touch-manipulation animate-soft-in"
                    >
                      <Pencil size={16} strokeWidth={2.2} />
                    </button>
                  )}
                </div>

                {canAct && (
                  <div className="flex flex-col gap-2.5 mt-4 -mx-1 animate-soft-in">
                    {isAnalysis && transitions.includes("passed") && (
                      <button
                        type="button"
                        onClick={() => onUpdateStep(step.id, "passed")}
                        className="btn-tap w-full min-h-[60px] inline-flex items-center justify-center gap-2 text-base font-extrabold px-3 py-3.5 rounded-2xl bg-indigo-600 hover:bg-indigo-500 text-white shadow-md shadow-indigo-600/25 touch-manipulation"
                      >
                        <ClipboardList size={22} strokeWidth={2.5} />
                        Registrar resultado
                      </button>
                    )}
                    {!isAnalysis && transitions.includes("passed") && (
                      <button
                        type="button"
                        onClick={() => onUpdateStep(step.id, "passed")}
                        className="btn-tap w-full min-h-[60px] inline-flex items-center justify-center gap-2 text-base font-extrabold px-3 py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white shadow-md shadow-emerald-600/25 touch-manipulation"
                      >
                        <Check size={22} strokeWidth={3} />
                        Aprobar
                      </button>
                    )}
                    {!isAnalysis && transitions.includes("failed") && (
                      <button
                        type="button"
                        onClick={() => onUpdateStep(step.id, "failed")}
                        className="btn-tap w-full min-h-[60px] inline-flex items-center justify-center gap-2 text-base font-extrabold px-3 py-3.5 rounded-2xl bg-white dark:bg-gray-900 text-rose-600 dark:text-rose-400 border-2 border-rose-300 dark:border-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/40 touch-manipulation"
                      >
                        <AlertTriangle size={20} strokeWidth={2.6} />
                        Marcar fallo
                      </button>
                    )}
                    {transitions.includes("pending") && (
                      <button
                        type="button"
                        onClick={() => onUpdateStep(step.id, "pending")}
                        className="btn-tap w-full min-h-[48px] text-sm font-bold px-3 py-2.5 rounded-2xl bg-white dark:bg-gray-900 text-slate-600 dark:text-gray-300 border border-slate-200 dark:border-gray-700 hover:bg-slate-50 dark:hover:bg-gray-800 touch-manipulation"
                      >
                        Restablecer
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default memo(StepTracker);
