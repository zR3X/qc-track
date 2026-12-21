import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import axios from "axios";
import {
  X, Check, Clock, Loader, XCircle, CheckCircle2, MinusCircle, User, MessageSquare,
  ChevronDown, ChevronUp, ChevronLeft, ChevronRight, FileText, History, Layers, AlertTriangle,
  AlertCircle, Package, Barcode, FlaskConical, Factory, Calendar, RefreshCw, Tag, Download,
  Truck, Award, CircleDot, ShieldCheck, Lock, Pencil, PencilLine,
} from "lucide-react";
import { fmtDate, fmtTime } from "../utils/date";
import AnalysisResultView from "../components/AnalysisResultView";
import TicketEditEvidence, { roleLabel } from "../components/TicketEditEvidence";
import PlantTitle, { PlantDetail } from "../components/PlantTitle";
import { hasResultRows, usesParamResults } from "../lib/analysis-results";
import { useTheme } from "../context/ThemeContext";
import { useCategory } from "../context/CategoryContext";
import { usePlantPresence } from "../hooks/usePlantPresence";
import { PUBLIC_NAV_HEADER, PUBLIC_NAV_INNER, PUBLIC_NAV_LOGO, PUBLIC_NAV_CTRL } from "../lib/publicNavbar";

const SAMPLE_UI = {
  pending:     { label: "Pendiente",  Icon: Clock,        chip: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300", node: "bg-slate-300 text-white", NodeIcon: Clock },
  in_progress: { label: "En proceso", Icon: Loader,       chip: "bg-blue-50 text-blue-600 dark:bg-blue-950/50 dark:text-blue-300", node: "bg-blue-500 text-white", NodeIcon: ChevronRight, spin: true },
  completed:   { label: "Completada", Icon: CheckCircle2, chip: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300", node: "bg-blue-500 text-white", NodeIcon: Check },
  rejected:    { label: "Rechazada",  Icon: XCircle,      chip: "bg-rose-50 text-rose-600 dark:bg-rose-950/40 dark:text-rose-300", node: "bg-rose-500 text-white", NodeIcon: X },
  cancelled:   { label: "Cancelada",  Icon: X,            chip: "bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400", node: "bg-zinc-400 text-white", NodeIcon: X },
};

const STEP_UI = {
  passed:      { label: "Aprobado",   Icon: Check,       chip: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300", card: "border-emerald-200 bg-emerald-50/50 dark:bg-emerald-950/20 dark:border-emerald-800/60" },
  failed:      { label: "Fallido",    Icon: X,           chip: "bg-rose-50 text-rose-600 dark:bg-rose-950/40 dark:text-rose-300",             card: "border-rose-200 bg-rose-50/60 dark:bg-rose-950/20 dark:border-rose-800/60" },
  in_progress: { label: "En proceso", Icon: Loader,      chip: "bg-blue-50 text-blue-600 dark:bg-blue-950/40 dark:text-blue-300",             card: "border-blue-200 bg-blue-50/50 dark:bg-blue-950/20 dark:border-blue-800/60", spin: true },
  skipped:     { label: "Omitido",    Icon: MinusCircle, chip: "bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400",               card: "border-zinc-200 bg-zinc-50 dark:bg-zinc-900 dark:border-zinc-700" },
  pending:     { label: "Pendiente",  Icon: Clock,       chip: "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400",            card: "border-slate-200 bg-white dark:bg-gray-900 dark:border-gray-700" },
};

const ATTEMPT_UI = {
  passed:      { label: "Pasó",      chip: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300", node: "bg-emerald-500", Icon: Check },
  failed:      { label: "Falló",     chip: "bg-rose-50 text-rose-600 dark:bg-rose-950/40 dark:text-rose-300",             node: "bg-rose-500",    Icon: X },
  in_progress: { label: "En curso",  chip: "bg-blue-50 text-blue-600 dark:bg-blue-950/40 dark:text-blue-300",             node: "bg-blue-500",    Icon: Loader, spin: true },
  cancelled:   { label: "Cancelado", chip: "bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400",               node: "bg-zinc-400",    Icon: X },
};

const STEP_ICONS = [
  [/ingreso/i, Download],
  [/entrega/i, Truck],
  [/an[aá]lisis/i, FlaskConical],
  [/resultado/i, Award],
];
const stepIcon = (name) => STEP_ICONS.find(([re]) => re.test(name || ""))?.[1] || CircleDot;

const EVENT_LABEL = {
  muestra_creada: "Muestra registrada por el operador",
  reintento_iniciado: "El analista reinició la muestra (nuevo intento)",
  resultado_enviado: "El analista liberó el resultado",
  muestra_cancelada: "Muestra cancelada",
  muestra_reactivada: "Muestra reactivada",
  aprobacion_rechazada: "Rechazada por el jefe de turno",
  reasignado: "Reasignada a otro analista",
  liberado: "Liberada al dashboard (sin asignar)",
  edicion_desbloqueada: "Edición desbloqueada con PIN de analista",
  ticket_editado: "Ticket editado",
};

const APPROVAL_LABEL = { aprobado: "Aprobado", approved: "Aprobado", rechazado: "Rechazado", rejected: "Rechazado" };

const TIMELINE_DOT = {
  passed: "bg-emerald-500", failed: "bg-rose-500", in_progress: "bg-blue-500",
  retry: "bg-amber-500", skipped: "bg-zinc-400", pending: "bg-slate-300", info: "bg-indigo-400",
  edit: "bg-amber-500 ring-4 ring-amber-100 dark:ring-amber-900/50",
};

const CARD = "rounded-2xl border border-slate-200/80 dark:border-gray-800 bg-white/95 dark:bg-gray-900/95 shadow-[0_4px_24px_-12px_rgba(79,70,229,0.18)] dark:shadow-none";

const when = (iso) => (iso ? `${fmtDate(iso)}, ${fmtTime(iso)}` : null);
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const personName = (s) =>
  [s?.nombre_empleado?.split(" ")[0], s?.apellido_empleado?.split(" ")[0]].filter(Boolean).join(" ") || null;
const reactorShort = (t) => {
  const n = t?.nombre_reactor || t?.codigo_reactor || "";
  return String(n).match(/\(([^)]+)\)/)?.[1] || n || null;
};
const parseId = (raw) => {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
};
const isValidTrace = (d) => d && Array.isArray(d.phases) && d.phases.every((p) => Number.isInteger(p.id) && Array.isArray(p.attempts));

function useOrderTrace(sampleId) {
  const category = useCategory();
  const [state, setState] = useState({ sampleId: null, data: null, error: null });

  useEffect(() => {
    if (!sampleId) return;
    let cancelled = false;
    axios.get(category.api(`/samples/public/${sampleId}/trace`))
      .then((r) => {
        if (cancelled) return;
        if (!isValidTrace(r.data)) throw new Error("Respuesta inválida");
        setState({ sampleId, data: r.data, error: null });
      })
      .catch((e) => {
        if (cancelled) return;
        const msg = e.response?.status === 404
          ? "No se encontró la orden"
          : "No se pudo cargar la trazabilidad. Verifica la conexión e intenta de nuevo.";
        setState({ sampleId, data: null, error: msg });
      });
    return () => { cancelled = true; };
  }, [sampleId, category]);

  if (!sampleId) return { data: null, error: "Ticket inválido", loading: false };
  const ready = state.sampleId === sampleId;
  return { data: ready ? state.data : null, error: ready ? state.error : null, loading: !ready };
}

function Chip({ ui, label, className = "", icon = true }) {
  const Icon = ui.Icon;
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-[11px] font-bold leading-none whitespace-nowrap ${ui.chip} ${className}`}>
      {icon && Icon && <Icon size={11} strokeWidth={2.8} className={ui.spin ? "animate-spin" : ""} />}
      {label || ui.label}
    </span>
  );
}

function CardTitle({ icon: Icon, children, extra }) {
  return (
    <div className="flex items-center justify-between gap-2 mb-3">
      <h3 className="flex items-center gap-2 text-sm sm:text-base font-bold text-slate-800 dark:text-slate-100">
        <Icon size={18} className="text-indigo-500 flex-shrink-0" />
        {children}
      </h3>
      {extra}
    </div>
  );
}

/* ── Resumen ─────────────────────────────────────────────────────────── */

function SummaryInfo({ icon: Icon, label, value }) {
  if (!value) return null;
  return (
    <div className="flex items-center gap-3 min-w-0">
      <span className="w-9 h-9 rounded-xl border border-slate-200 dark:border-gray-700 flex items-center justify-center text-slate-400 flex-shrink-0">
        <Icon size={17} />
      </span>
      <div className="min-w-0">
        <p className="text-[11px] font-medium text-slate-400">{label}</p>
        <p className="text-sm font-bold text-slate-800 dark:text-slate-100 break-words">{value}</p>
      </div>
    </div>
  );
}

function StatTile({ icon: Icon, value, label, tone }) {
  return (
    <div className={`flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-3 rounded-2xl border px-3 sm:px-4 py-3 min-w-0 ${tone.box}`}>
      <span className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${tone.icon}`}>
        <Icon size={20} strokeWidth={2.4} />
      </span>
      <div className="min-w-0">
        <p className="text-xl font-black text-slate-900 dark:text-white leading-none tabular-nums">{value}</p>
        <p className={`text-xs font-semibold mt-1 ${tone.label}`}>{label}</p>
      </div>
    </div>
  );
}

/* ── Etapas ──────────────────────────────────────────────────────────── */

function PhaseNav({ phases, selectedId, onSelect }) {
  return (
    <nav aria-label="Etapas de la orden" className={`${CARD} p-3 min-w-0 lg:sticky lg:top-20`}>
      <p className="px-2 pb-2 text-[11px] font-black uppercase tracking-[0.14em] text-slate-400">Etapas</p>
      <ol className="flex lg:flex-col gap-2 lg:gap-1 overflow-x-auto">
        {phases.map((p, i) => {
          const ui = SAMPLE_UI[p.status] || SAMPLE_UI.pending;
          const NodeIcon = ui.NodeIcon;
          const active = p.id === selectedId;
          const fails = p.attempts.filter((a) => a.status === "failed").length;
          return (
            <li key={p.id} className="relative flex-shrink-0 lg:flex-shrink">
              {i < phases.length - 1 && (
                <span aria-hidden="true" className="hidden lg:block absolute left-[23px] top-10 -bottom-3 w-px bg-indigo-200 dark:bg-indigo-800" />
              )}
              <button
                type="button"
                onClick={() => onSelect(p.id)}
                aria-current={active ? "true" : undefined}
                className={`relative w-full min-w-[200px] lg:min-w-0 flex items-start gap-3 text-left rounded-xl px-2 py-2.5 transition-colors touch-manipulation ${
                  active ? "bg-indigo-50 dark:bg-indigo-950/40" : "hover:bg-slate-50 dark:hover:bg-gray-800/60"
                }`}
              >
                <span className={`w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5 ring-4 ring-white dark:ring-gray-900 ${ui.node}`}>
                  <NodeIcon size={14} strokeWidth={3} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="text-sm font-black text-slate-800 dark:text-slate-100">Etapa {p.fase || 1}</span>
                    <Chip ui={ui} icon={false} className="!text-[10px] !px-2" />
                  </span>
                  <span className="block text-xs text-slate-500 dark:text-slate-400 mt-1">
                    {plural(p.attempts.length, "intento", "intentos")}
                    {fails > 0 && <span className="text-rose-500 font-semibold"> · {plural(fails, "fallo", "fallos")}</span>}
                  </span>
                  {p.created_at && <span className="block text-[11px] text-slate-400 mt-0.5">{when(p.created_at)}</span>}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/* ── Detalle de etapa ────────────────────────────────────────────────── */

function InfoBox({ icon: Icon, label, value, tone }) {
  if (!value) return null;
  return (
    <div className="flex items-center gap-3 rounded-xl border border-slate-200 dark:border-gray-700 px-3.5 py-3 min-w-0">
      <Icon size={18} className="text-slate-400 flex-shrink-0" />
      <div className="min-w-0">
        <p className="text-[11px] font-medium text-slate-400">{label}</p>
        <p className={`text-sm font-bold break-words ${tone || "text-slate-800 dark:text-slate-100"}`}>{value}</p>
      </div>
    </div>
  );
}

function StepCard({ step }) {
  const ui = STEP_UI[step.status] || STEP_UI.pending;
  const Icon = stepIcon(step.step_name);
  const notes = String(step.notes || "").trim();
  const hasPct = step.resultado_porcentaje != null && step.resultado_porcentaje !== "";
  return (
    <div className={`rounded-xl border p-3.5 ${ui.card}`}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <Icon size={17} className="text-indigo-500 flex-shrink-0" />
        <p className="text-sm font-bold text-slate-800 dark:text-slate-100">{step.step_name}</p>
        <Chip ui={ui} />
        {hasPct && (
          <span className="px-2 py-1 rounded-full text-[11px] font-bold tabular-nums bg-indigo-50 text-indigo-600 leading-none">
            {step.resultado_porcentaje}%
          </span>
        )}
        {step.corrected && (
          <span
            title="El analista corrigió este resultado después de capturarlo"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-[11px] font-bold bg-violet-50 text-violet-600 dark:bg-violet-950/40 dark:text-violet-300 leading-none"
          >
            <Pencil size={11} strokeWidth={2.5} /> Corregido
          </span>
        )}
        {step.at && step.status !== "pending" && (
          <span className="ml-auto text-[11px] text-slate-400">{when(step.at)}</span>
        )}
      </div>
      {notes && usesParamResults(step.step_name) && hasResultRows(notes) ? (
        <div className="mt-2.5">
          <AnalysisResultView notes={notes} status={step.status} />
        </div>
      ) : notes ? (
        <p className={`mt-2.5 text-sm font-semibold leading-snug whitespace-pre-line break-words rounded-lg border px-3 py-2.5 ${
          step.status === "failed"
            ? "bg-white border-rose-200 text-rose-800 dark:bg-gray-900 dark:border-rose-800/60 dark:text-rose-200"
            : "bg-white border-slate-200 text-slate-800 dark:bg-gray-800 dark:border-gray-700 dark:text-slate-100"
        }`}>
          {notes}
        </p>
      ) : (
        <p className="mt-1.5 text-xs text-slate-400">
          {step.status === "pending" || step.status === "in_progress" ? "Aún sin captura del analista" : "Sin notas"}
        </p>
      )}
    </div>
  );
}

function AttemptCard({ attempt, defaultOpen }) {
  const [open, setOpen] = useState(defaultOpen);
  const ui = ATTEMPT_UI[attempt.status] || ATTEMPT_UI.in_progress;
  const NodeIcon = ui.Icon;
  const steps = attempt.steps.filter((s) => s.step_name);
  const bodyId = `attempt-${attempt.attempt}`;

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-gray-700 overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={bodyId}
        className="w-full flex flex-wrap items-center gap-2 px-3.5 py-3 min-h-[56px] text-left hover:bg-slate-50/70 dark:hover:bg-gray-800/40 touch-manipulation"
      >
        <span className={`w-7 h-7 rounded-full flex items-center justify-center text-white flex-shrink-0 ${ui.node}`}>
          <NodeIcon size={15} strokeWidth={3} className={ui.spin ? "animate-spin" : ""} />
        </span>
        <span className="text-base font-black text-slate-800 dark:text-slate-100">Intento {attempt.attempt}</span>
        <ChevronRight size={15} className="text-slate-300" />
        <Chip ui={ui} />
        <span className="ml-auto flex items-center gap-2">
          {attempt.started_at && (
            <span className="hidden sm:inline text-xs text-slate-400">Inicio: {when(attempt.started_at)}</span>
          )}
          <span className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-gray-800 flex items-center justify-center text-slate-500">
            {open ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </span>
        </span>
      </button>

      {open && (
        <div id={bodyId} className="px-3.5 pb-3.5">
          {attempt.started_at && (
            <p className="sm:hidden text-xs text-slate-400 mb-2">Inicio: {when(attempt.started_at)}</p>
          )}
          {attempt.status === "failed" && attempt.failures.length > 0 && (
            <p className="mb-3 flex items-start gap-2 rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-sm font-semibold text-rose-700 dark:bg-rose-950/30 dark:border-rose-800/60 dark:text-rose-300">
              <AlertTriangle size={16} className="flex-shrink-0 mt-0.5" />
              No pasó en {attempt.failures.map((f) => f.step_name).join(", ")}; por eso se volvió a analizar.
            </p>
          )}
          {steps.length ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {steps.map((s) => <StepCard key={s.step_name} step={s} />)}
            </div>
          ) : (
            <p className="text-sm text-slate-400 text-center py-4">Sin registros de pasos para este intento</p>
          )}
        </div>
      )}
    </div>
  );
}

function PhaseMain({ phase }) {
  const ui = SAMPLE_UI[phase.status] || SAMPLE_UI.pending;
  const operador = personName(phase);
  const approval = phase.approval_result
    ? APPROVAL_LABEL[String(phase.approval_result).toLowerCase()] || phase.approval_result
    : null;
  const lastIndex = phase.attempts.length - 1;

  return (
    <section className={`${CARD} p-4 sm:p-5 space-y-5`}>
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-2xl sm:text-[28px] font-black text-slate-900 dark:text-white">Etapa {phase.fase || 1}</h2>
        <Chip ui={ui} />
        {phase.created_at && (
          <span className="ml-auto inline-flex items-center gap-1.5 text-xs font-medium text-slate-500">
            <Calendar size={14} /> {when(phase.created_at)}
          </span>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <InfoBox icon={User} label="Operador" value={operador ? `${operador}${phase.numero_empleado ? ` (#${phase.numero_empleado})` : ""}` : null} />
        <InfoBox icon={RefreshCw} label="Turno" value={phase.grupo_turno} />
        <InfoBox icon={Tag} label="Intentos" value={String(phase.attempt || 1)} tone={(phase.attempt || 1) > 1 ? "text-amber-600" : undefined} />
        <InfoBox icon={CheckCircle2} label="Confirmado por operador" value={when(phase.confirmado_en)} tone="text-emerald-600" />
        <InfoBox icon={ShieldCheck} label="Jefe de turno" value={approval ? `${approval}${phase.approved_at ? ` · ${when(phase.approved_at)}` : ""}` : null} />
      </div>

      {phase.comentarios?.trim() && (
        <div>
          <CardTitle icon={FileText}>Qué se pidió revisar (Operador)</CardTitle>
          <p className="rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-100 dark:border-indigo-900/60 px-4 py-3 text-sm sm:text-base font-semibold text-indigo-950 dark:text-indigo-100 whitespace-pre-wrap">
            {phase.comentarios.trim()}
          </p>
        </div>
      )}

      <div>
        <CardTitle
          icon={History}
          extra={
            <span className="px-2.5 py-1 rounded-full bg-indigo-50 dark:bg-indigo-950/50 text-[11px] font-bold text-indigo-600 dark:text-indigo-300">
              {plural(phase.attempts.length, "intento", "intentos")}
            </span>
          }
        >
          Intentos y resultados
        </CardTitle>
        <div className="space-y-3">
          {phase.attempts.map((a, i) => (
            <AttemptCard key={a.attempt} attempt={a} defaultOpen={i === lastIndex} />
          ))}
        </div>
      </div>
    </section>
  );
}

/* ── Línea de tiempo ─────────────────────────────────────────────────── */

function buildTimeline(phase) {
  const items = [];
  phase.attempts.forEach((a) => {
    a.events.forEach((e) => {
      if (e.action === "paso_actualizado") {
        const ui = STEP_UI[e.status] || STEP_UI.pending;
        items.push({ at: e.at, attempt: a.attempt, title: `${e.step_name}: ${ui.label}`, notes: e.notes, stepName: e.step_name, status: e.status, tone: e.status });
      } else if (e.action === "resultado_corregido") {
        const ui = STEP_UI[e.status] || STEP_UI.pending;
        const flipped = e.prev_status && e.prev_status !== e.status;
        items.push({
          at: e.at,
          attempt: a.attempt,
          title: flipped ? `${e.step_name}: corregido a ${ui.label}` : `${e.step_name}: resultado corregido`,
          notes: e.notes,
          stepName: e.step_name,
          status: e.status,
          tone: flipped ? e.status : "info",
        });
      } else if (e.action === "ticket_editado") {
        const who = [e.by?.name, roleLabel(e.by?.role)].filter(Boolean).join(" · ");
        items.push({
          at: e.at,
          attempt: a.attempt,
          title: who ? `${EVENT_LABEL.ticket_editado} por ${who}` : EVENT_LABEL.ticket_editado,
          edit: { notes: e.notes, by: e.by },
          tone: "edit",
        });
      } else {
        items.push({ at: e.at, attempt: a.attempt, title: EVENT_LABEL[e.action] || e.action, tone: e.action === "reintento_iniciado" ? "retry" : "info" });
      }
    });
  });
  if (phase.confirmado_en) items.push({ at: phase.confirmado_en, title: "Confirmado por el operador", tone: "passed" });
  if (phase.approved_at) {
    const r = APPROVAL_LABEL[String(phase.approval_result || "").toLowerCase()] || phase.approval_result || "Revisado";
    items.push({ at: phase.approved_at, title: `Jefe de turno: ${r}`, tone: /rechaz|reject/i.test(r) ? "failed" : "passed" });
  }
  return items.filter((i) => i.at).sort((x, y) => new Date(x.at) - new Date(y.at));
}

function TimelineCard({ phase }) {
  const items = useMemo(() => buildTimeline(phase), [phase]);
  return (
    <section className={`${CARD} p-4 sm:p-5`}>
      <CardTitle icon={History}>Línea de tiempo</CardTitle>
      {items.length ? (
        <ol>
          {items.map((it, i) => (
            <li key={`${it.at}-${i}`} className="flex gap-3">
              <div className="flex flex-col items-center flex-shrink-0 w-3">
                <span className={`w-2.5 h-2.5 rounded-full mt-1.5 ${TIMELINE_DOT[it.tone] || TIMELINE_DOT.info}`} />
                {i < items.length - 1 && <span className="w-px flex-1 bg-slate-200 dark:bg-gray-700 my-1" />}
              </div>
              <div className="min-w-0 flex-1 pb-4">
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <p className={`text-sm font-bold ${it.edit ? "text-amber-800 dark:text-amber-200" : "text-slate-800 dark:text-slate-100"}`}>{it.title}</p>
                    {it.attempt && <p className="text-[11px] text-slate-400">Intento {it.attempt}</p>}
                  </div>
                  <span className="text-[11px] text-slate-400 whitespace-nowrap">{when(it.at)}</span>
                </div>
                {it.edit && (
                  <TicketEditEvidence notes={it.edit.notes} by={it.edit.by} compact showHeader={false} className="mt-1.5" />
                )}
                {it.notes && (
                  <div className="mt-1">
                    <AnalysisResultView
                      notes={usesParamResults(it.stepName) ? it.notes : ""}
                      status={it.status}
                      compact
                      fallback={(text) => <p className="text-sm text-slate-600 dark:text-slate-300 whitespace-pre-line break-words">{text || it.notes}</p>}
                    />
                  </div>
                )}
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <p className="rounded-xl border border-dashed border-slate-200 dark:border-gray-700 p-4 text-sm text-slate-400 text-center">Sin eventos registrados</p>
      )}
    </section>
  );
}

/* ── Chat ────────────────────────────────────────────────────────────── */

function ChatCard({ messages }) {
  const [open, setOpen] = useState(false);
  const scrollRef = useRef(null);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [open]);

  return (
    <section className={`${CARD} overflow-hidden flex flex-col`}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="w-full flex items-center gap-3 px-4 sm:px-5 py-4 text-left touch-manipulation"
      >
        <MessageSquare size={18} className="text-indigo-500 flex-shrink-0" />
        <span className="flex-1 min-w-0">
          <span className="block text-sm sm:text-base font-bold text-slate-800 dark:text-slate-100">Conversación entre operador y analista</span>
          <span className="block text-xs text-slate-400">
            {messages.length ? plural(messages.length, "mensaje", "mensajes") : "Sin mensajes en esta etapa"}
          </span>
        </span>
        {open ? <ChevronUp size={18} className="text-slate-400" /> : <ChevronDown size={18} className="text-slate-400" />}
      </button>

      {open && (
        <>
          <div ref={scrollRef} className="px-4 sm:px-5 pb-3 max-h-[26rem] overflow-y-auto flex flex-col">
            {messages.length === 0 && (
              <p className="py-6 text-center text-sm text-slate-400">No hubo conversación en esta etapa.</p>
            )}
            <div className="mt-auto space-y-3">
              {messages.map((m, i) => {
                const fromOperator = m.sender_role === "operator";
                const fromGerente = m.sender_role === "gerente";
                const roleText = fromOperator ? "Operador"
                  : fromGerente ? "Gerente de producción"
                  : m.sender_role === "jefe_turno" ? "Jefe de turno" : "Analista";
                return (
                  <div key={m.id || `${m.created_at}-${i}`} className={`flex flex-col ${fromOperator ? "items-end" : "items-start"}`}>
                    <div className={`max-w-[85%] px-3.5 py-2 rounded-2xl text-sm font-medium break-words ${
                      fromOperator
                        ? "bg-indigo-600 text-white rounded-tr-md"
                        : fromGerente
                        ? "bg-amber-100 text-amber-950 dark:bg-amber-950/60 dark:text-amber-50 border-2 border-amber-400 dark:border-amber-500 rounded-tl-md"
                        : "bg-slate-100 text-slate-800 dark:bg-gray-800 dark:text-slate-100 rounded-tl-md"
                    }`}>
                      {fromGerente && (
                        <p className="flex items-center gap-1 text-[11px] font-extrabold uppercase tracking-wide text-amber-700 dark:text-amber-300 mb-0.5">
                          <ShieldCheck size={12} className="flex-shrink-0" aria-hidden />
                          {m.sender_name || "Gerente"}
                        </p>
                      )}
                      <p>{m.body}</p>
                    </div>
                    <span className={`text-[10px] mt-1 px-1 ${fromGerente ? "text-amber-600 dark:text-amber-400 font-bold" : "text-slate-400"}`}>
                      {roleText} · {when(m.created_at)}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <p className="flex items-center justify-center gap-1.5 border-t border-slate-100 dark:border-gray-800 px-4 py-2.5 text-[11px] font-semibold text-slate-400">
            <Lock size={12} /> Solo lectura
          </p>
        </>
      )}
    </section>
  );
}

/* ── Página ──────────────────────────────────────────────────────────── */

export default function OrderTrace() {
  const category = useCategory();
  const { dark } = useTheme();
  const { planta: plantaParam, id: idParam } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const sampleId = parseId(idParam);
  const { data, error, loading } = useOrderTrace(sampleId);

  const planta = plantaParam ? decodeURIComponent(plantaParam) : category.fixedPlant || data?.planta || "";
  const isMicro = Boolean(category.fixedPlant);
  usePlantPresence(planta);
  const historyPath = planta ? category.plantPath(planta, "/historial") : category.basePath;

  const phases = data?.phases || [];
  const origin = phases.find((p) => p.id === sampleId) || phases[0];
  const latest = phases[phases.length - 1];
  const etapaId = parseId(searchParams.get("etapa")) || sampleId;
  const selected = phases.find((p) => p.id === etapaId) || origin;
  const totalAttempts = phases.reduce((n, p) => n + p.attempts.length, 0);
  const totalFails = phases.reduce((n, p) => n + p.attempts.filter((a) => a.status === "failed").length, 0);
  // Ediciones de ticket (jefe de turno / gerente) en cualquier etapa: se marcan en el encabezado
  const totalEdits = phases.reduce(
    (n, p) => n + p.attempts.reduce((m, a) => m + (a.events || []).filter((e) => e.action === "ticket_editado").length, 0),
    0
  );
  const ticketLabel = origin ? `#${origin.ticket || origin.id} - ${data.codigo_orden || origin.code}` : null;

  const selectPhase = (id) => {
    setSearchParams(id === sampleId ? {} : { etapa: String(id) }, { replace: true });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <div className={`relative min-h-screen flex flex-col bg-gradient-to-br from-slate-50 via-indigo-50/40 to-sky-50 dark:from-gray-950 dark:via-gray-950 dark:to-gray-900 ${dark ? "dark" : ""}`}>
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden dark:hidden">
        <img
          src="/bk-kao-01.png"
          alt=""
          width={1920}
          height={1080}
          decoding="async"
          className="absolute inset-0 w-full h-full object-cover object-top"
        />
      </div>

      <header className={`${PUBLIC_NAV_HEADER} border-t-4 border-t-amber-400`}>
        <div className={PUBLIC_NAV_INNER}>
          <div className="flex items-center gap-2 flex-shrink-0">
            <Link
              to={historyPath}
              className={`flex items-center gap-2 group px-1 sm:px-1.5 rounded-xl hover:bg-gray-100 dark:hover:bg-gray-800 active:scale-95 transition-all ${PUBLIC_NAV_CTRL}`}
              title="Regresar al historial"
            >
              <img src="/LogoKao.png" alt="KAO" className={PUBLIC_NAV_LOGO} />
              <div className="hidden lg:flex items-center gap-1 px-3 h-9 rounded-full border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-sm font-medium text-gray-600 dark:text-gray-300">
                <ChevronLeft size={16} /> Regresar
              </div>
            </Link>
          </div>

          {planta && (
            <Link
              to={historyPath}
              className="hidden sm:flex items-center gap-2.5 min-w-0 flex-shrink-0 xl:max-w-[26rem] select-none"
              title="Ir al historial de la planta"
            >
              <span className="w-9 h-9 rounded-xl bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300 flex items-center justify-center flex-shrink-0">
                <History size={19} strokeWidth={2.4} />
              </span>
              <span className="min-w-0">
                <span className="block text-[10px] font-black text-amber-600 dark:text-amber-400 uppercase tracking-widest leading-none mb-0.5">
                  Historial{!isMicro && <PlantDetail planta={planta} />}
                </span>
                <span className="block font-black text-gray-900 dark:text-white text-sm sm:text-base xl:text-lg leading-tight tracking-tight truncate" title={isMicro ? category.label : planta}>
                  {isMicro ? category.label : <PlantTitle planta={planta} inlineDetailClass={null} />}
                </span>
              </span>
            </Link>
          )}

          <nav aria-label="Ruta" className="min-w-0 flex items-center gap-2 text-sm text-slate-400">
            <span className="hidden sm:inline text-slate-300 dark:text-gray-600">/</span>
            <span className="hidden md:inline">Trazabilidad</span>
            <span className="hidden md:inline text-slate-300 dark:text-gray-600">/</span>
            <span className="font-bold text-slate-800 dark:text-slate-100 truncate">{ticketLabel || "Cargando…"}</span>
          </nav>
        </div>
      </header>

      {loading && (
        <div className="relative flex-1 flex flex-col items-center justify-center gap-3 py-20">
          <div className="w-10 h-10 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin" />
          <p className="text-slate-500 font-semibold">Cargando trazabilidad…</p>
        </div>
      )}

      {!loading && error && (
        <div className="relative flex-1 flex flex-col items-center justify-center gap-3 px-6 py-20 text-center">
          <AlertTriangle size={40} className="text-rose-400" />
          <p className="text-slate-700 dark:text-slate-200 font-bold text-lg">{error}</p>
          <Link to={historyPath} className="text-indigo-600 font-bold hover:underline">Volver al historial</Link>
        </div>
      )}

      {!loading && data && selected && (
        <main className="relative flex-1 w-full max-w-[1600px] mx-auto px-3 sm:px-6 py-4 sm:py-6 space-y-5">
          <section className={`${CARD} px-4 sm:px-6 py-5 flex flex-col xl:flex-row xl:items-center gap-5`}>
            <div className="flex-1 min-w-0 space-y-4">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <p className="font-mono font-black text-4xl sm:text-5xl text-indigo-600 dark:text-indigo-400 leading-none">
                  #{origin.ticket || origin.id}
                </p>
                <p className="font-black text-2xl sm:text-3xl text-slate-900 dark:text-white tabular-nums">
                  {data.codigo_orden || origin.code}
                </p>
                {latest && <Chip ui={SAMPLE_UI[latest.status] || SAMPLE_UI.pending} className="!text-sm !px-3 !py-1.5" />}
                {totalEdits > 0 && (
                  <span
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm font-bold text-amber-800 bg-amber-100 border border-amber-300 dark:text-amber-200 dark:bg-amber-950/50 dark:border-amber-700"
                    title="Los datos del ticket se editaron con PIN de jefe de turno o gerente; el detalle está en la línea de tiempo"
                  >
                    <PencilLine size={15} strokeWidth={2.5} aria-hidden />
                    {totalEdits === 1 ? "Editado" : `Editado ×${totalEdits}`}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <SummaryInfo icon={Package} label="Material" value={data.nombre_material} />
                <SummaryInfo icon={Barcode} label="Código material" value={data.codigo_material} />
                <SummaryInfo icon={FlaskConical} label={category.equipoLabel || "Reactor"} value={reactorShort(data)} />
                <SummaryInfo icon={Factory} label={isMicro ? "Área" : "Planta"} value={isMicro ? category.label : data.planta} />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2 sm:gap-3 xl:w-[430px] flex-shrink-0">
              <StatTile
                icon={Layers}
                value={phases.length}
                label={phases.length === 1 ? "Etapa" : "Etapas"}
                tone={{ box: "bg-indigo-50/60 border-indigo-100 dark:bg-indigo-950/30 dark:border-indigo-900/60", icon: "bg-indigo-100 text-indigo-600 dark:bg-indigo-900/60 dark:text-indigo-300", label: "text-indigo-600 dark:text-indigo-300" }}
              />
              <StatTile
                icon={Check}
                value={totalAttempts}
                label={totalAttempts === 1 ? "Intento" : "Intentos"}
                tone={{ box: "bg-emerald-50/60 border-emerald-100 dark:bg-emerald-950/30 dark:border-emerald-900/60", icon: "bg-emerald-500 text-white", label: "text-emerald-700 dark:text-emerald-300" }}
              />
              <StatTile
                icon={AlertCircle}
                value={totalFails}
                label={totalFails === 1 ? "Fallo" : "Fallos"}
                tone={totalFails
                  ? { box: "bg-rose-50/60 border-rose-100 dark:bg-rose-950/30 dark:border-rose-900/60", icon: "bg-rose-100 text-rose-500 dark:bg-rose-900/50 dark:text-rose-300", label: "text-rose-600 dark:text-rose-300" }
                  : { box: "bg-slate-50 border-slate-200 dark:bg-gray-800/50 dark:border-gray-700", icon: "bg-slate-100 text-slate-400 dark:bg-gray-800", label: "text-slate-500" }}
              />
            </div>
          </section>

          {data.sellada_en && (
            <p className="text-center text-xs font-semibold text-slate-500">
              Orden terminada por el operador el {when(data.sellada_en)}
            </p>
          )}

          <div className="grid gap-5 items-start lg:grid-cols-[240px_minmax(0,1fr)] xl:grid-cols-[240px_minmax(0,1fr)_minmax(320px,400px)]">
            <PhaseNav phases={phases} selectedId={selected.id} onSelect={selectPhase} />

            <div key={`main-${selected.id}`} className="animate-soft-in min-w-0">
              <PhaseMain phase={selected} />
            </div>

            <div key={`side-${selected.id}`} className="animate-soft-in min-w-0 space-y-5 lg:col-start-2 xl:col-start-auto">
              <TimelineCard phase={selected} />
              <ChatCard messages={selected.chat} />
            </div>
          </div>

          <p className="flex items-center justify-center gap-1.5 text-[11px] text-slate-400 pb-2">
            <User size={11} /> Los nombres de analistas no se muestran; solo el rol.
          </p>
        </main>
      )}
    </div>
  );
}
