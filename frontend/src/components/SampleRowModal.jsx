import { useState, useEffect, useMemo, useRef } from "react";
import axios from "axios";
import {
  X, Check, Clock, Loader, CheckCircle2, XCircle, MoreHorizontal, ChevronDown, ChevronUp,
  MinusCircle,
} from "lucide-react";
import ChatPanel from "./ChatPanel";
import AnalysisResultView from "./AnalysisResultView";
import AttemptsCard from "./AttemptsCard";
import { TicketEditsCard, ticketEditKey } from "./TicketEditEvidence";
import { hasResultRows, usesParamResults } from "../lib/analysis-results";
import { fmtDate, fmtDateTime, fmtTime } from "../utils/date";
import { useCategory } from "../context/CategoryContext";
import { plantLabel } from "../lib/plant-names";

function normalizeKey(name = "") {
  return String(name).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

function findAnalisisStep(steps = []) {
  return steps.find((s) => {
    const n = normalizeKey(s.step_name);
    return n === "analisis" || n.includes("analisis");
  });
}

function findResultadoStep(steps = []) {
  return steps.find((s) => normalizeKey(s.step_name) === "resultado");
}

/** Veredicto real: prioriza pasos Análisis/Resultado sobre el status de la muestra */
function getPhaseVerdict(phaseSample) {
  const steps = phaseSample?.steps || [];
  const analisis = findAnalisisStep(steps);
  const resultado = findResultadoStep(steps);
  const analisisFailed = analisis?.status === "failed";
  const resultadoFailed = resultado?.status === "failed";
  const resultadoPassed = resultado?.status === "passed";

  if (analisisFailed || resultadoFailed) {
    return { failed: true, passed: false, analisis, resultado, analisisFailed, resultadoFailed };
  }
  if (resultadoPassed) {
    return { failed: false, passed: true, analisis, resultado, analisisFailed, resultadoFailed };
  }
  // Sin veredicto de pasos: usar status de ESTA fase (nunca el del grupo)
  if (phaseSample?.status === "rejected") {
    return { failed: true, passed: false, analisis, resultado, analisisFailed, resultadoFailed };
  }
  if (phaseSample?.status === "completed") {
    return { failed: false, passed: true, analisis, resultado, analisisFailed, resultadoFailed };
  }
  return { failed: false, passed: false, analisis, resultado, analisisFailed, resultadoFailed };
}

function mapSampleStatusToWizardStatus(sampleStatus) {
  if (sampleStatus === "completed") return "passed";
  if (sampleStatus === "rejected") return "failed";
  if (sampleStatus === "cancelled") return "skipped";
  if (sampleStatus === "in_progress") return "in_progress";
  return "pending";
}

function getPhaseWizardStatus(phaseSample, idx, total) {
  if (phaseSample?.status === "cancelled") return "skipped";
  // Fases anteriores ya cerradas al avanzar
  if (idx < total - 1) {
    const verdict = getPhaseVerdict(phaseSample);
    if (verdict.failed) return "failed";
    if (verdict.passed) return "passed";
    return "passed";
  }
  const verdict = getPhaseVerdict(phaseSample);
  if (verdict.failed) return "failed";
  if (verdict.passed) return "passed";
  return mapSampleStatusToWizardStatus(phaseSample?.status);
}

function getCollapsedPhaseIndices(total, selected, expanded) {
  if (total <= 4 || expanded) {
    return Array.from({ length: total }, (_, i) => i);
  }
  const start = 4;
  const set = new Set();
  for (let i = start; i < total; i++) set.add(i);
  if (selected < start) set.add(selected);
  return [...set].sort((a, b) => a - b);
}

function phaseStatusLabel(wizardStatus) {
  if (wizardStatus === "passed") return "Completada";
  if (wizardStatus === "in_progress") return "En proceso";
  if (wizardStatus === "failed") return "Rechazada";
  if (wizardStatus === "skipped") return "Cancelada";
  return "Pendiente";
}

function wizardToSampleStatus(wizardStatus) {
  if (wizardStatus === "passed") return "completed";
  if (wizardStatus === "failed") return "rejected";
  if (wizardStatus === "skipped") return "cancelled";
  if (wizardStatus === "in_progress") return "in_progress";
  return "pending";
}

function operatorName(sample) {
  return [sample?.nombre_empleado?.split(" ")[0], sample?.apellido_empleado?.split(" ")[0]]
    .filter(Boolean)
    .join(" ") || null;
}

const STATUS_CHIP = {
  pending: {
    label: "Pendiente",
    Icon: Clock,
    chip: "bg-slate-100 text-slate-500 border-slate-200",
  },
  in_progress: {
    label: "En proceso",
    Icon: Loader,
    chip: "bg-blue-50 text-blue-500 border-blue-100",
    spin: true,
  },
  completed: {
    label: "Completado",
    Icon: CheckCircle2,
    chip: "bg-emerald-50 text-emerald-600 border-emerald-100",
  },
  rejected: {
    label: "Rechazado",
    Icon: XCircle,
    chip: "bg-rose-50 text-rose-500 border-rose-100",
  },
  cancelled: {
    label: "Cancelado",
    Icon: X,
    chip: "bg-zinc-100 text-zinc-500 border-zinc-200",
  },
};

/** Barra superior del modal — mismos colores que la franja de fila en PublicStatus */
const STATUS_BAR = {
  pending: "bg-slate-300 dark:bg-slate-600",
  in_progress: "bg-blue-500",
  completed: "bg-emerald-500",
  rejected: "bg-rose-500",
  cancelled: "bg-zinc-400",
};

function reactorShort(sample) {
  const nombre = sample?.nombre_reactor || sample?.codigo_reactor || "";
  return String(nombre).match(/\(([^)]+)\)/)?.[1] || nombre || null;
}

function StatusChip({ status, label }) {
  const cfg = STATUS_CHIP[status] || STATUS_CHIP.pending;
  const Icon = cfg.Icon;
  return (
    <span className={`inline-flex items-center gap-1.5 px-3 py-[7px] rounded-full text-[11px] font-bold uppercase tracking-[0.06em] leading-none border ${cfg.chip}`}>
      <Icon size={14} strokeWidth={2.4} className={`flex-shrink-0 ${cfg.spin ? "animate-spin" : ""}`} />
      {label || cfg.label}
    </span>
  );
}

const RESULT_TONE = {
  failed: {
    shell: "bg-rose-50 border-rose-200",
    iconWrap: "bg-rose-500 text-white",
    title: "text-rose-700",
    badge: "bg-white text-rose-600 border-rose-200",
    badgeLabel: "No cumple con las especificaciones",
    BadgeIcon: X,
    headline: "No pasó",
    Icon: XCircle,
    bar: "bg-rose-500",
  },
  passed: {
    shell: "bg-emerald-50 border-emerald-200",
    iconWrap: "bg-emerald-500 text-white",
    title: "text-emerald-700",
    badge: "bg-white text-emerald-600 border-emerald-200",
    badgeLabel: "Cumple con las especificaciones",
    BadgeIcon: Check,
    headline: "Sí pasó",
    Icon: CheckCircle2,
    bar: "bg-emerald-500",
  },
  pending: {
    shell: "bg-slate-50 border-slate-200 dark:bg-gray-900 dark:border-gray-700",
    iconWrap: "bg-slate-200 text-slate-500 dark:bg-gray-800 dark:text-slate-400",
    title: "text-slate-600 dark:text-slate-300",
    badge: "bg-white text-slate-500 border-slate-200",
    badgeLabel: "Veredicto pendiente",
    BadgeIcon: Clock,
    headline: "En análisis",
    Icon: Clock,
    bar: "bg-slate-300 dark:bg-slate-600",
  },
};

function ResultadoCard({ verdict = "pending", commentSections = [] }) {
  const sections = commentSections.map((s) => ({
    title: s.title,
    status: s.status || "pending",
    at: s.at || null,
    structured: usesParamResults(s.title) && hasResultRows(s.notes),
    notes: s.notes,
    lines: String(s.notes || "")
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean),
  }));

  const tone = RESULT_TONE[verdict] || RESULT_TONE.pending;
  const StatusIcon = tone.Icon;
  const BadgeIcon = tone.BadgeIcon;

  return (
    <div className={`rounded-2xl border-2 ${tone.shell} overflow-hidden shadow-sm`}>
      <div className={`h-1.5 ${tone.bar}`} />
      <div className="p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3 mb-5">
          <div className="flex items-center gap-3 min-w-0">
            <div className={`w-12 h-12 rounded-xl ${tone.iconWrap} flex items-center justify-center flex-shrink-0`}>
              <StatusIcon size={26} strokeWidth={2.4} />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400 leading-none">
                Resultado del analista
              </p>
              <p className={`font-black text-2xl sm:text-3xl leading-tight mt-1.5 ${tone.title}`}>
                {tone.headline}
              </p>
            </div>
          </div>
          <span className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-full text-xs font-bold border ${tone.badge}`}>
            <BadgeIcon size={14} strokeWidth={2.75} />
            {tone.badgeLabel}
          </span>
        </div>

        <div className="bg-white dark:bg-gray-900 rounded-xl border border-slate-200 dark:border-gray-700 px-4 sm:px-5 py-4 space-y-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 px-0.5">
            Comentarios
          </p>

          {sections.map((section) => {
            const stepUi = STEP_UI[section.status] || STEP_UI.pending;
            const stepFailed = section.status === "failed";
            const waiting = section.status === "pending" || section.status === "in_progress";
            return (
              <div key={section.title}>
                <div className="flex items-center gap-2 mb-2 px-0.5">
                  <p className="text-sm sm:text-base font-bold text-slate-800 dark:text-slate-100">{section.title}</p>
                  <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold border leading-none ${stepUi.chip}`}>
                    {stepUi.label}
                  </span>
                  {!waiting && section.at && (
                    <span className="ml-auto inline-flex items-center gap-1 text-xs font-semibold text-slate-400 dark:text-slate-500 tabular-nums">
                      <Clock size={12} strokeWidth={2.4} />
                      {fmtDateTime(section.at)}
                    </span>
                  )}
                </div>
                {section.structured ? (
                  <AnalysisResultView notes={section.notes} status={section.status} />
                ) : section.lines.length > 0 ? (
                  <ul className="space-y-2">
                    {section.lines.map((line, i) => (
                      <li
                        key={`${section.title}-${i}-${line.slice(0, 24)}`}
                        className={`rounded-lg border px-3.5 py-2.5 ${
                          stepFailed
                            ? "bg-rose-50/60 border-rose-100"
                            : "bg-white border-slate-200 dark:bg-gray-800 dark:border-gray-700"
                        }`}
                      >
                        <p className={`text-sm sm:text-base font-semibold leading-snug break-words ${stepFailed ? "text-rose-800" : "text-slate-800 dark:text-slate-100"}`}>
                          {line}
                        </p>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="rounded-lg border border-dashed border-slate-200 dark:border-gray-700 px-3.5 py-2.5 text-sm text-slate-400">
                    {waiting ? "El analista aún no captura este paso" : "Sin comentarios"}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

const STEP_UI = {
  passed:      { label: "Aprobado",   Icon: Check,       node: "bg-emerald-500 text-white", chip: "bg-emerald-50 text-emerald-600 border-emerald-200" },
  failed:      { label: "Rechazado",  Icon: X,           node: "bg-rose-500 text-white",    chip: "bg-rose-50 text-rose-600 border-rose-200" },
  in_progress: { label: "En proceso", Icon: Loader,      node: "bg-blue-500 text-white",    chip: "bg-blue-50 text-blue-600 border-blue-100", spin: true },
  skipped:     { label: "Omitido",    Icon: MinusCircle, node: "bg-zinc-300 text-white",    chip: "bg-zinc-100 text-zinc-500 border-zinc-200" },
  pending:     { label: "Pendiente",  Icon: Clock,       node: "bg-slate-200 text-slate-500 dark:bg-slate-700 dark:text-slate-400", chip: "bg-slate-100 text-slate-500 border-slate-200" },
};

export default function SampleRowModal({ sample, onClose, onReadChat, chatReadOnly = false }) {
  const category = useCategory();
  const hasOrders = category?.hasOrders !== false;
  const localPhases = useMemo(() => (
    Array.isArray(sample.grouped_samples) && sample.grouped_samples.length
      ? sample.grouped_samples
      : [sample]
  ), [sample]);

  // La vista de planta solo trae sus muestras; las etapas de la orden registradas en otra planta se piden aparte
  const codigoOrden = hasOrders ? String(sample.codigo_orden || "").trim() : "";
  const [orderPhases, setOrderPhases] = useState([]);
  useEffect(() => {
    setOrderPhases([]);
    if (!codigoOrden || !category?.api) return;
    let cancelled = false;
    axios.get(category.api("/samples/public"), { params: { orden: codigoOrden } })
      .then(({ data }) => { if (!cancelled && Array.isArray(data)) setOrderPhases(data); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [codigoOrden, category]);

  const phaseSamples = useMemo(() => {
    const localIds = new Set(localPhases.map((s) => Number(s.id)));
    const extra = orderPhases.filter((s) => (
      String(s.codigo_orden || "") === codigoOrden && !localIds.has(Number(s.id))
    ));
    return [...localPhases, ...extra].sort((a, b) => {
      const faseA = Number(a.fase || 1);
      const faseB = Number(b.fase || 1);
      if (faseA !== faseB) return faseA - faseB;
      return new Date(a.created_at) - new Date(b.created_at);
    });
  }, [localPhases, orderPhases, codigoOrden]);

  const orderKey = String(sample.codigo_orden || sample.code || sample.ticket || sample.id);
  const [selectedPhaseIndex, setSelectedPhaseIndex] = useState(Math.max(0, phaseSamples.length - 1));
  const [phasesExpanded, setPhasesExpanded] = useState(false);
  const selectedPhaseIdRef = useRef(phaseSamples[phaseSamples.length - 1]?.id ?? null);
  const prevLocalCountRef = useRef(localPhases.length);

  const selectPhase = (idx) => {
    const safe = Math.max(0, Math.min(idx, phaseSamples.length - 1));
    setSelectedPhaseIndex(safe);
    selectedPhaseIdRef.current = phaseSamples[safe]?.id ?? null;
  };

  useEffect(() => {
    const found = phaseSamples.findIndex((p) => Number(p.id) === Number(sample.id));
    const target = found >= 0 ? found : Math.max(0, phaseSamples.length - 1);
    setSelectedPhaseIndex(target);
    setPhasesExpanded(false);
    selectedPhaseIdRef.current = phaseSamples[target]?.id ?? null;
    prevLocalCountRef.current = localPhases.length;
  }, [orderKey]);

  useEffect(() => {
    const prevLocal = prevLocalCountRef.current;
    prevLocalCountRef.current = localPhases.length;
    const curCount = phaseSamples.length;
    if (!curCount) return;

    // Nueva etapa en vivo en esta planta: se selecciona; las de otra planta no mueven la selección
    const keepId = localPhases.length > prevLocal ? sample.id : selectedPhaseIdRef.current;
    if (keepId != null) {
      const idx = phaseSamples.findIndex((p) => Number(p.id) === Number(keepId));
      if (idx >= 0) {
        setSelectedPhaseIndex(idx);
        selectedPhaseIdRef.current = phaseSamples[idx].id;
        return;
      }
    }
    setSelectedPhaseIndex((i) => Math.min(Math.max(0, i), curCount - 1));
  }, [phaseSamples]);

  const selectedPhaseSample = phaseSamples[selectedPhaseIndex] || phaseSamples[phaseSamples.length - 1] || sample;
  const senderName = operatorName(sample) || "Operador";
  const faseNum = selectedPhaseSample.fase || selectedPhaseIndex + 1;
  const attemptNum = selectedPhaseSample.attempt || 1;

  const verdict = getPhaseVerdict(selectedPhaseSample);
  const {
    failed: analystFailed,
    passed: analystPassed,
    analisis: analisisStep,
    resultado: resultadoStep,
  } = verdict;

  const commentSections = [
    { title: analisisStep?.step_name || "Análisis", notes: analisisStep?.notes || "", status: analisisStep?.status, at: analisisStep?.completed_at },
    { title: resultadoStep?.step_name || "Resultado", notes: resultadoStep?.notes || "", status: resultadoStep?.status, at: resultadoStep?.completed_at },
  ];

  const selectedWizard = getPhaseWizardStatus(selectedPhaseSample, selectedPhaseIndex, phaseSamples.length);
  const phaseCancelled = selectedPhaseSample.status === "cancelled";
  const statusForChip = phaseCancelled
    ? "cancelled"
    : analystFailed
      ? "rejected"
      : analystPassed
        ? "completed"
        : wizardToSampleStatus(selectedWizard);
  const chipLabel = phaseCancelled
    ? "Cancelada"
    : analystFailed
      ? "Rechazada"
      : analystPassed
        ? "Completada"
        : phaseStatusLabel(selectedWizard);
  const barStatus = phaseCancelled
    ? "cancelled"
    : analystFailed
      ? "rejected"
      : analystPassed
        ? "completed"
        : (selectedPhaseSample.status || "pending");
  const barCls = STATUS_BAR[barStatus] || STATUS_BAR.pending;
  const lote = category?.fixedPlant ? (selectedPhaseSample.codigo_reactor || sample.codigo_reactor) : null;
  const reactor = category?.fixedPlant
    ? (lote ? `Lote ${lote}` : "")
    : reactorShort(selectedPhaseSample) || reactorShort(sample);
  const materialName = selectedPhaseSample.nombre_material || selectedPhaseSample.product_name
    || sample.nombre_material || sample.product_name;
  const ordenCode = selectedPhaseSample.codigo_orden || selectedPhaseSample.code
    || sample.codigo_orden || sample.code;

  return (
    <div
      className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-3 sm:p-4 animate-backdrop-in"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        className="flex flex-col xl:flex-row items-stretch gap-3 w-full max-w-[min(96vw,1400px)] h-[min(92vh,860px)] animate-modal-in"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Panel principal — mismo lenguaje que NewSampleModal / tabla */}
        <div className="bg-white dark:bg-gray-900 rounded-2xl flex-1 shadow-2xl flex flex-col min-w-0 min-h-0 overflow-hidden border border-gray-200 dark:border-gray-700">
          <div className={`h-1.5 flex-shrink-0 ${barCls}`} />

          {/* Header */}
          <div className="px-5 sm:px-6 pt-4 sm:pt-5 pb-3 flex-shrink-0 border-b border-gray-100 dark:border-gray-800">
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-start gap-4 flex-wrap">
                  <p className="font-mono font-black text-3xl sm:text-4xl text-indigo-600 dark:text-indigo-400 leading-none tracking-tight flex-shrink-0 pt-0.5">
                    #{sample.ticket || sample.id}
                  </p>

                  {(reactor || materialName || ordenCode) && (
                    <div className="flex flex-col gap-0.5 min-w-0">
                      <p className="font-black text-xl text-indigo-900 dark:text-indigo-200 leading-none">
                        {reactor || "—"}
                      </p>
                      <p
                        className="text-sm font-semibold text-slate-500 dark:text-slate-400 leading-tight truncate max-w-[220px] sm:max-w-xs"
                        title={materialName || undefined}
                      >
                        {materialName || "—"}
                      </p>
                      {ordenCode ? (
                        <p className="text-sm font-semibold text-indigo-400 dark:text-indigo-400 tabular-nums leading-none">
                          {ordenCode}
                        </p>
                      ) : null}
                    </div>
                  )}

                  <div className="flex items-center gap-2 flex-wrap ml-auto sm:ml-0">
                    {hasOrders && (
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold text-slate-500 bg-slate-100 border border-slate-200 dark:text-slate-400 dark:bg-slate-800 dark:border-slate-600">
                        Etapa {faseNum}
                      </span>
                    )}
                    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                      attemptNum > 1
                        ? "text-amber-700 bg-amber-50 border-amber-200 dark:text-amber-300 dark:bg-amber-950/50 dark:border-amber-700/60"
                        : "text-slate-500 bg-slate-100 border-slate-200 dark:text-slate-400 dark:bg-slate-800 dark:border-slate-600"
                    }`}>
                      Intento {attemptNum}
                    </span>
                    <StatusChip status={statusForChip} label={chipLabel} />
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="btn-tap w-10 h-10 flex-shrink-0 flex items-center justify-center rounded-xl text-gray-400 hover:text-gray-700 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-gray-800 touch-manipulation"
                aria-label="Cerrar"
              >
                <X size={18} />
              </button>
            </div>

            {/* Phase stepper — estilo StepsTimeline */}
            <div className="mt-4 pt-2 pb-1 overflow-visible">
              {(() => {
                const total = phaseSamples.length;
                const needsCollapse = total > 4;
                const visibleIdx = getCollapsedPhaseIndices(total, selectedPhaseIndex, phasesExpanded);
                const nodes = [];

                const statusChipCls = (wizard) => {
                  if (wizard === "passed") return "bg-emerald-50 text-emerald-600 border-emerald-200";
                  if (wizard === "failed") return "bg-rose-50 text-rose-500 border-rose-200";
                  if (wizard === "in_progress") return "bg-blue-50 text-blue-500 border-blue-100";
                  if (wizard === "skipped") return "bg-zinc-100 text-zinc-500 border-zinc-200";
                  return "bg-slate-100 text-slate-500 border-slate-200";
                };

                for (let vi = 0; vi < visibleIdx.length; vi++) {
                  const idx = visibleIdx[vi];

                  if (!phasesExpanded && needsCollapse && vi === 0 && idx >= 4) {
                    nodes.push(
                      <div key="collapsed-lead" className="flex flex-col items-center min-w-[72px] flex-shrink-0">
                        <div className="flex items-center w-full h-11">
                          <div className="h-[3px] flex-1 bg-transparent" />
                          <button
                            type="button"
                            onClick={() => setPhasesExpanded(true)}
                            className="btn-tap w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 z-[1] bg-slate-100 text-slate-500 border border-slate-200 touch-manipulation"
                          >
                            <MoreHorizontal size={14} strokeWidth={2.5} />
                          </button>
                          <div className="h-[3px] flex-1 bg-slate-200 dark:bg-slate-700" />
                        </div>
                        <p className="mt-1.5 text-[11px] font-semibold text-slate-400">+4</p>
                        <p className="text-[10px] font-semibold text-indigo-500">Ver más</p>
                      </div>
                    );
                  }

                  const phaseSample = phaseSamples[idx];
                  const wizard = getPhaseWizardStatus(phaseSample, idx, total);
                  const isSelected = idx === selectedPhaseIndex;
                  const isDone = wizard === "passed";
                  const isFailed = wizard === "failed";
                  const isActive = wizard === "in_progress" || (isSelected && !isDone && !isFailed && wizard !== "skipped");
                  const isFirst = vi === 0 && !( !phasesExpanded && needsCollapse && idx >= 4);
                  const isLast = vi === visibleIdx.length - 1;
                  const dateStr = phaseSample.created_at
                    ? `${fmtDate(phaseSample.created_at)}, ${fmtTime(phaseSample.created_at)}`
                    : null;
                  const otherPlant = phaseSample.planta && sample.planta
                    && String(phaseSample.planta).trim().toUpperCase() !== String(sample.planta).trim().toUpperCase()
                    ? plantLabel(phaseSample.planta)
                    : null;

                  const nodeCls = isDone
                    ? "bg-emerald-500 text-white"
                    : isFailed
                      ? "bg-rose-500 text-white"
                      : isActive
                        ? "bg-blue-500 text-white shadow-[0_0_0_4px_rgba(59,130,246,0.25)]"
                        : "bg-slate-200 text-slate-500 dark:bg-slate-700 dark:text-slate-400";

                  const lineLeft = isFirst
                    ? "bg-transparent"
                    : isDone || isFailed || isActive
                      ? (isFailed ? "bg-rose-400" : isDone ? "bg-emerald-400" : "bg-blue-400")
                      : "bg-slate-200 dark:bg-slate-700";

                  const nextWizard = !isLast
                    ? getPhaseWizardStatus(phaseSamples[visibleIdx[vi + 1]], visibleIdx[vi + 1], total)
                    : null;
                  const lineRight = isLast
                    ? "bg-transparent"
                    : nextWizard === "passed" || isDone
                      ? "bg-emerald-400"
                      : nextWizard === "failed"
                        ? "bg-rose-400"
                        : "bg-slate-200 dark:bg-slate-700";

                  nodes.push(
                    <button
                      key={phaseSample.id}
                      type="button"
                      onClick={() => selectPhase(idx)}
                      className="group flex-1 flex flex-col items-center min-w-[72px] touch-manipulation overflow-visible"
                    >
                      <div className="flex items-center w-full h-11 overflow-visible">
                        <div className={`h-[3px] flex-1 ${lineLeft}`} />
                        <span
                          className={`w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 z-[1] text-[11px] font-bold transition-transform duration-150 ease-out group-active:scale-90 ${nodeCls} ${
                            isSelected && !isActive
                              ? "shadow-[0_0_0_4px_rgba(99,102,241,0.22)]"
                              : ""
                          }`}
                        >
                          {isDone ? <Check size={14} strokeWidth={2.8} /> : isFailed ? <X size={13} strokeWidth={2.8} /> : (phaseSample.fase || idx + 1)}
                        </span>
                        <div className={`h-[3px] flex-1 ${lineRight}`} />
                      </div>
                      <p className={`mt-1 text-[12px] font-black leading-none text-center ${
                        isDone ? "text-emerald-600"
                          : isFailed ? "text-rose-500"
                            : isActive || wizard === "in_progress" ? "text-blue-500"
                              : wizard === "skipped" ? "text-zinc-500"
                                : "text-slate-500"
                      }`}>
                        Etapa {phaseSample.fase || idx + 1}
                      </p>
                      <span className={`mt-1.5 inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border leading-none ${
                        statusChipCls(wizard === "pending" && isActive ? "in_progress" : wizard)
                      }`}>
                        {phaseStatusLabel(wizard)}
                      </span>
                      {dateStr && (
                        <p className="mt-1 text-[10px] text-slate-400 text-center leading-tight max-w-[96px]">
                          {dateStr}
                        </p>
                      )}
                      {otherPlant && (
                        <p
                          className="mt-0.5 text-[10px] font-semibold text-indigo-500 dark:text-indigo-400 text-center leading-tight max-w-[120px] truncate"
                          title={`Registrada en ${otherPlant}`}
                        >
                          {otherPlant}
                        </p>
                      )}
                    </button>
                  );
                }

                return (
                  <>
                    <div className={`flex items-start w-full overflow-visible ${phasesExpanded && needsCollapse ? "overflow-x-auto scrollbar-thin pb-1" : ""}`}>
                      {nodes}
                    </div>
                    {needsCollapse && (
                      <div className="mt-2 flex justify-center">
                        <button
                          type="button"
                          onClick={() => setPhasesExpanded((v) => !v)}
                          className="btn-tap inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-bold border border-slate-200 bg-white text-slate-600 hover:border-indigo-300 hover:text-indigo-600 dark:bg-gray-900 dark:border-gray-700 dark:text-slate-300 touch-manipulation"
                        >
                          {phasesExpanded ? (
                            <>
                              <ChevronUp size={14} strokeWidth={2.5} />
                              Ocultar etapas 1–4
                            </>
                          ) : (
                            <>
                              <ChevronDown size={14} strokeWidth={2.5} />
                              Ver las {total} etapas
                            </>
                          )}
                        </button>
                      </div>
                    )}
                  </>
                );
              })()}
            </div>
          </div>

          {/* Resultados */}
          <div className="flex-1 min-h-0 overflow-y-auto px-5 sm:px-6 py-5 bg-slate-50/60 dark:bg-gray-950/40">
            <div key={`resultados-${selectedPhaseIndex}`} className="animate-soft-in w-full max-w-4xl mx-auto">
              <TicketEditsCard sampleId={selectedPhaseSample.id} refreshKey={ticketEditKey(selectedPhaseSample)} className="mb-4" />
              <AttemptsCard sample={selectedPhaseSample} faseNum={faseNum} className="mb-4" />
              <ResultadoCard
                verdict={analystFailed ? "failed" : analystPassed ? "passed" : "pending"}
                commentSections={commentSections}
              />
            </div>
          </div>
        </div>

        <div className="flex h-56 xl:h-auto xl:w-80 flex-shrink-0 flex-col min-h-0">
          <ChatPanel
            sampleId={selectedPhaseSample.id}
            sampleCode={sample.codigo_orden || sample.code}
            senderName={senderName}
            senderRole="operator"
            readOnly={chatReadOnly}
            onClose={onClose}
            onRead={onReadChat}
            stepNotes={(selectedPhaseSample.steps || []).filter((s) => s.notes).map((s) => ({
              step_name: s.step_name,
              notes: s.notes,
              status: s.status,
              completed_at: s.completed_at,
            }))}
          />
        </div>
      </div>
    </div>
  );
}
