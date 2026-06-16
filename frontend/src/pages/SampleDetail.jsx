import { useState, useEffect, useCallback, useMemo } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import axios from "axios";
import { ArrowLeft, User, Calendar, Save, X, Trash2, AlertTriangle, History, RotateCcw, Ban, CheckCircle2, ShieldCheck, XCircle, Globe } from "lucide-react";
import { fmtDateTime } from "../utils/date";
import { useAuth } from "../context/AuthContext";
import StepTracker from "../components/StepTracker";
import SampleStatusBadge from "../components/SampleStatusBadge";
import MiniProgress from "../components/MiniProgress";
import ChatPanel from "../components/ChatPanel";
import { SHOW_RESET_STEP_BUTTON } from "../config/featureFlags";
import SearchBar from "../components/SearchBar";
import { useNavActions } from "../context/NavActionsContext";

const ALLOWED_TRANSITIONS = {
  pending:     ["passed", "failed"],
  in_progress: ["passed", "failed"],
  passed:      ["pending"],
  failed:      ["pending"],
  skipped:     ["pending"],
};

const STATUS_LABELS = {
  pending:     "Pendiente",
  in_progress: "En Proceso",
  passed:      "Aprobado",
  failed:      "Fallido",
  skipped:     "Omitido",
};

const STATUS_STYLES = {
  pending:     "bg-gray-50 dark:bg-gray-800 border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-300",
  in_progress: "bg-blue-50 dark:bg-blue-950 border-blue-400 dark:border-blue-500 text-blue-600 dark:text-blue-400",
  passed:      "bg-emerald-50 dark:bg-emerald-950 border-emerald-400 dark:border-emerald-500 text-emerald-700 dark:text-emerald-400",
  failed:      "bg-red-50 dark:bg-red-950 border-red-400 dark:border-red-500 text-red-600 dark:text-red-400",
  skipped:     "bg-yellow-50 dark:bg-yellow-950 border-yellow-400 dark:border-yellow-500 text-yellow-600 dark:text-yellow-400",
};

const STATUS_ACCENT = {
  pending:     "from-gray-400 to-gray-500",
  in_progress: "from-blue-500 to-blue-600",
  completed:   "from-emerald-500 to-emerald-600",
  rejected:    "from-red-500 to-red-600",
  cancelled:   "from-zinc-400 to-zinc-500",
};


const PHASE_STATUS_UI = {
  pending:     { label: "Pendiente",  dot: "bg-gray-300 dark:bg-gray-600",   text: "text-gray-500 dark:text-gray-400",    ring: "ring-gray-300 dark:ring-gray-600" },
  in_progress: { label: "En proceso", dot: "bg-blue-500",                    text: "text-blue-600 dark:text-blue-400",    ring: "ring-blue-400 dark:ring-blue-500" },
  completed:   { label: "Completada", dot: "bg-emerald-500",                 text: "text-emerald-600 dark:text-emerald-400", ring: "ring-emerald-400 dark:ring-emerald-500" },
};

function getPhaseUiStatus(sampleStatus) {
  if (sampleStatus === "pending") return "pending";
  if (sampleStatus === "in_progress") return "in_progress";
  return "completed";
}

function normalizeStepName(name = "") {
  return name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

/* ── Modal de paso ────────────────────────────────────────────────────────── */
function StepNotesModal({ step, onClose, onSave, analysts = [], userRole }) {
  const [status, setStatus] = useState(step.status);
  const [notes, setNotes] = useState(step.notes || "");
  const [analystId, setAnalystId] = useState("");
  const [loading, setLoading] = useState(false);

  const hasChanges =
    status !== step.originalStatus ||
    notes !== (step.notes || "");

  const handleSave = async () => {
    setLoading(true);
    await onSave(step.id, status, notes, analystId || null, null);
    setLoading(false);
    onClose();
  };

  const validTargets = (ALLOWED_TRANSITIONS[step.originalStatus] || []).filter(
    (t) => SHOW_RESET_STEP_BUTTON || t !== "pending"
  );
  const STATUS_OPTS = validTargets.map(v => ({ value: v, label: STATUS_LABELS[v] }));

  return (
    <div className="fixed inset-0 bg-black/50 dark:bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700/80 rounded-2xl w-full max-w-sm shadow-2xl overflow-hidden" onClick={e => e.stopPropagation()}>

        {/* Modal header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100 dark:border-gray-800">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-widest text-gray-400 dark:text-gray-500 mb-0.5">Actualizar paso</p>
            <h3 className="font-bold text-gray-900 dark:text-white text-sm">{step.step_name}</h3>
          </div>
          <button onClick={onClose} className="w-8 h-8 flex items-center justify-center rounded-lg text-gray-400 hover:text-gray-700 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors">
            <X size={15} />
          </button>
        </div>

        <div className="px-5 py-4 space-y-4">
          {/* Estado actual */}
          <div className="flex items-center gap-2 bg-gray-50 dark:bg-gray-800/60 border border-gray-200 dark:border-gray-700 rounded-xl px-3.5 py-2.5">
            <span className="text-xs text-gray-400 dark:text-gray-500">Estado actual:</span>
            <span className={`font-semibold px-2.5 py-0.5 rounded-full border text-xs ${STATUS_STYLES[step.originalStatus]}`}>
              {STATUS_LABELS[step.originalStatus]}
            </span>
          </div>

          {/* Cambiar estado */}
          {STATUS_OPTS.length > 0 && (
            <div>
              <label className="text-[10px] font-bold uppercase tracking-widest text-gray-400 dark:text-gray-500 block mb-2">Cambiar a</label>
              <div className="grid grid-cols-2 gap-2">
                {STATUS_OPTS.map(o => (
                  <button key={o.value} onClick={() => setStatus(o.value)}
                    className={`py-2.5 px-3 rounded-xl text-xs font-semibold transition-all border ${
                      status === o.value
                        ? `${STATUS_STYLES[o.value]} ring-2 ring-offset-1 ring-current shadow-sm`
                        : "bg-gray-50 dark:bg-gray-800 border-gray-200 dark:border-gray-700 text-gray-500 dark:text-gray-400 hover:border-gray-300 dark:hover:border-gray-600"
                    }`}>
                    {o.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Analista */}
          {analysts.length > 0 && (
            <div>
              <label className="text-[10px] font-bold uppercase tracking-widest text-gray-400 dark:text-gray-500 block mb-2">Analista asignado *</label>
              <select value={analystId} onChange={e => setAnalystId(e.target.value)}
                className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-white rounded-xl px-3.5 py-2.5 text-sm focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20">
                <option value="">— Seleccionar analista —</option>
                {analysts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </div>
          )}

          {/* Notas */}
          <div>
            <label className="text-[10px] font-bold uppercase tracking-widest text-gray-400 dark:text-gray-500 block mb-2">Notas</label>
            <textarea value={notes} onChange={e => setNotes(e.target.value)}
              placeholder="Escribe el resultado…" rows={3}
              className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-white rounded-xl px-3.5 py-2.5 text-sm resize-none focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 placeholder-gray-300 dark:placeholder-gray-600"
            />
          </div>

          <button onClick={handleSave} disabled={loading || !hasChanges || (analysts.length > 0 && !analystId)}
            className="w-full bg-indigo-600 hover:bg-indigo-500 active:bg-indigo-700 disabled:opacity-40 disabled:cursor-not-allowed text-white py-2.5 rounded-xl text-sm font-semibold transition-all flex items-center justify-center gap-2 shadow-sm shadow-indigo-500/20">
            {loading ? <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : <Save size={14} />}
            Guardar cambios
          </button>
        </div>
      </div>
    </div>
  );
}

/* ── Página principal ─────────────────────────────────────────────────────── */
export default function SampleDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { setNavCenter, setNavActions } = useNavActions();
  const [sample, setSample] = useState(null);
  const [loading, setLoading] = useState(true);
  const [selectedStep, setSelectedStep] = useState(null);
  const [showDelete, setShowDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [showRetry, setShowRetry] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [showCancel, setShowCancel] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [analysts, setAnalysts] = useState([]);
  const [showApprovalPending, setShowApprovalPending] = useState(false);
  const [showJefeConfirmModal, setShowJefeConfirmModal] = useState(false);
  const [jefeConfirmLoading, setJefeConfirmLoading] = useState(false);
  const [phaseSamples, setPhaseSamples] = useState([]);
  const [selectedPhaseId, setSelectedPhaseId] = useState(null);

  useEffect(() => {
    axios.get("/api/users/analysts").then(r => setAnalysts(r.data)).catch(() => {});
  }, []);

  const fetchSample = useCallback(async () => {
    setLoading(true);
    try {
      const res = await axios.get(`/api/samples/${id}`);
      setSample(res.data);
    } catch { navigate("/dashboard"); }
    finally { setLoading(false); }
  }, [id, navigate]);

  const fetchPhaseSamples = useCallback(async () => {
    try {
      const res = await axios.get(`/api/samples/${id}/phases`);
      setPhaseSamples(Array.isArray(res.data) ? res.data : []);
    } catch { setPhaseSamples([]); }
  }, [id]);

  useEffect(() => {
    fetchSample();
    fetchPhaseSamples();
  }, [fetchSample, fetchPhaseSamples]);

  useEffect(() => {
    setNavCenter(
      <SearchBar
        placeholder="Buscar código, producto o lote..."
        onFilterChange={() => {}}
        showPlantaFilter={true}
        persistFilters={true}
      />
    );
    setNavActions(
      <Link to="/"
        className="p-2 text-gray-400 hover:text-gray-700 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg transition-all"
        title="Ver estado público">
        <Globe size={16} />
      </Link>
    );
    return () => { setNavCenter(null); setNavActions(null); };
  }, [setNavCenter, setNavActions]);

  useEffect(() => {
    if (!sample || user?.role !== "jefe_turno" || !sample.approval_pending) return;
    const t = setTimeout(() => setShowJefeConfirmModal(true), 500);
    return () => clearTimeout(t);
  }, [sample?.id, sample?.approval_pending, user?.role]);

  const analystRejectionPending = useMemo(
    () => (sample?.steps || []).some(st => st.status === "failed"),
    [sample]
  );

  const processPhases = useMemo(
    () => (sample?.steps || []).filter(s => s.step_name !== "Toma de muestra"),
    [sample]
  );

  const orderedPhases = useMemo(() => {
    const list = phaseSamples.length ? phaseSamples : (sample ? [sample] : []);
    return [...list].sort((a, b) => {
      const fa = Number(a.fase || 1), fb = Number(b.fase || 1);
      if (fa !== fb) return fa - fb;
      return Number(a.attempt || 1) - Number(b.attempt || 1);
    });
  }, [phaseSamples, sample]);

  useEffect(() => {
    if (!orderedPhases.length) return;
    const exists = orderedPhases.some(s => s.id === selectedPhaseId);
    if (!exists) {
      const active = orderedPhases.find(s => s.id === sample?.id) || orderedPhases[orderedPhases.length - 1];
      setSelectedPhaseId(active?.id || orderedPhases[0].id);
    }
  }, [orderedPhases, selectedPhaseId, sample?.id]);

  const selectedPhase = useMemo(
    () => orderedPhases.find(s => s.id === selectedPhaseId) || orderedPhases[orderedPhases.length - 1] || null,
    [orderedPhases, selectedPhaseId]
  );

  const handleConfirmarResultadoTurno = async () => {
    setJefeConfirmLoading(true);
    try {
      await axios.post(`/api/samples/${id}/confirmar-resultado-turno`);
      setShowJefeConfirmModal(false);
      await fetchSample();
      await fetchPhaseSamples();
    } catch (e) {
      window.alert(e.response?.data?.error || "No se pudo confirmar el resultado");
    } finally { setJefeConfirmLoading(false); }
  };

  const handleVetoRechazarMuestra = async () => {
    setJefeConfirmLoading(true);
    try {
      await axios.post(`/api/samples/${id}/reject`);
      setShowJefeConfirmModal(false);
      await fetchSample();
      await fetchPhaseSamples();
    } catch (e) {
      window.alert(e.response?.data?.error || "No se pudo registrar el rechazo");
    } finally { setJefeConfirmLoading(false); }
  };

  const handleUpdateStep = async (stepId, status, notes, analystId = null, resultadoPorcentaje = null) => {
    const updatedStep = sample.steps.find(s => s.id === stepId);
    if (status === "passed" && updatedStep?.step_name === "Entrega") {
      const tomaStep = sample.steps.find(s => s.step_name === "Toma de muestra");
      if (tomaStep && tomaStep.status !== "passed") {
        await axios.put(`/api/samples/${id}/steps/${tomaStep.id}`, { status: "passed", notes: null });
      }
    }
    const res = await axios.put(`/api/samples/${id}/steps/${stepId}`, { status, notes, resultado_porcentaje: resultadoPorcentaje });
    if (analystId) await axios.put(`/api/samples/${id}`, { assigned_to: analystId });
    if (res.data?.approvalPending) setShowApprovalPending(true);
    await fetchSample();
    await fetchPhaseSamples();
  };

  const handleDelete = async () => {
    setDeleting(true);
    await axios.delete(`/api/samples/${id}`);
    navigate("/dashboard");
  };

  const handleRetry = async () => {
    setRetrying(true);
    try {
      await axios.post(`/api/samples/${id}/retry`);
      await fetchSample();
      await fetchPhaseSamples();
      setShowRetry(false);
    } finally { setRetrying(false); }
  };

  const handleCancel = async () => {
    setCancelling(true);
    try {
      await axios.post(`/api/samples/${id}/cancel`);
      await fetchSample();
      await fetchPhaseSamples();
      setShowCancel(false);
    } finally { setCancelling(false); }
  };

  /* ── Loading ── */
  if (loading) return (
    <div className="flex flex-col items-center justify-center h-64 gap-3">
      <div className="w-8 h-8 border-[3px] border-gray-200 dark:border-gray-700 border-t-indigo-500 rounded-full animate-spin" />
      <p className="text-xs text-gray-400 dark:text-gray-600 font-medium">Cargando muestra…</p>
    </div>
  );

  if (!sample) return null;

  const accentGradient = STATUS_ACCENT[sample.status] || "from-gray-400 to-gray-500";
  const completedSteps = processPhases.filter(s => s.status === "passed").length;
  const progressPct = processPhases.length ? Math.round((completedSteps / processPhases.length) * 100) : 0;

  return (
    <div className="flex flex-col lg:flex-row gap-4 p-3 lg:p-4 items-start">

      {/* ══ Left column ══ */}
      <div className="flex-1 min-w-0 flex flex-col gap-3">

        {/* Back + actions row */}
        <div className="flex items-center justify-between gap-2">
          <Link to="/dashboard" className="inline-flex items-center gap-1.5 text-xs font-semibold text-gray-500 dark:text-gray-400 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors group">
            <ArrowLeft size={13} className="transition-transform group-hover:-translate-x-0.5" />
            Dashboard
          </Link>

          {/* Action buttons */}
          <div className="flex items-center gap-1">
            {sample.status === "rejected" && (
              <button onClick={() => setShowRetry(true)} title="Reintentar"
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-700/50 hover:bg-amber-100 dark:hover:bg-amber-900/40 transition-all">
                <RotateCcw size={12} /> Reintentar
              </button>
            )}
            {sample.status !== "completed" && sample.status !== "cancelled" && (
              <button onClick={() => setShowCancel(true)} title="Cancelar muestra"
                className="p-1.5 rounded-lg text-gray-400 hover:text-zinc-600 dark:hover:text-zinc-300 hover:bg-gray-100 dark:hover:bg-gray-800 transition-all">
                <Ban size={14} />
              </button>
            )}
            {user?.role === "admin" && (
              <>
                <Link to={`/samples/${id}/history`} title="Historial"
                  className="p-1.5 rounded-lg text-gray-400 hover:text-indigo-500 hover:bg-indigo-50 dark:hover:bg-indigo-950/30 transition-all">
                  <History size={14} />
                </Link>
                {sample.status !== "completed" && sample.status !== "cancelled" && (
                  <button onClick={() => setShowDelete(true)} title="Eliminar"
                    className="p-1.5 rounded-lg text-gray-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 transition-all">
                    <Trash2 size={14} />
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        {/* ── Banner de jefe de turno ── */}
        {user?.role === "jefe_turno" && sample.approval_pending && (
          <div className="rounded-xl border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/30 px-4 py-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-8 h-8 rounded-full bg-amber-200 dark:bg-amber-900/50 flex items-center justify-center flex-shrink-0">
                <ShieldCheck size={15} className="text-amber-800 dark:text-amber-200" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-amber-900 dark:text-amber-100">Confirmación requerida</p>
                <p className="text-[11px] text-amber-800/80 dark:text-amber-300/80 truncate">El analista cerró esta muestra</p>
              </div>
            </div>
            <button type="button" onClick={() => setShowJefeConfirmModal(true)}
              className="flex-shrink-0 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold shadow-sm transition-all">
              Confirmar
            </button>
          </div>
        )}

        {/* ── Header card ── */}
        <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl overflow-hidden shadow-sm dark:shadow-none">
          {/* Color accent strip */}
          <div className={`h-1 w-full bg-gradient-to-r ${accentGradient}`} />

          <div className="p-5">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0 flex-1">
                {/* Ticket ID */}
                <p className="text-[10px] font-mono font-black text-indigo-500 dark:text-indigo-400 uppercase tracking-widest leading-none mb-1.5 select-none">
                  Ticket <span className="text-xl">#{sample.id}</span>
                </p>
                {/* Código de orden */}
                <div className="flex items-center gap-2 mb-1 flex-wrap">
                  <span className="font-mono text-lg font-black tracking-tight text-gray-700 dark:text-gray-300 leading-none">
                    {sample.codigo_orden || sample.code}
                  </span>
                  {sample.attempt > 1 && (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-orange-100 dark:bg-orange-900/40 text-orange-700 dark:text-orange-300 border border-orange-200 dark:border-orange-700">
                      Intento #{sample.attempt}
                    </span>
                  )}
                  {sample.fase > 1 && (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-700">
                      Fase {sample.fase}
                    </span>
                  )}
                </div>

                {/* Nombre producto */}
                <h1 className="text-base font-bold text-gray-900 dark:text-white leading-snug">
                  {sample.nombre_material || sample.product_name}
                </h1>
              </div>

              {/* Status badge */}
              <div className="flex-shrink-0">
                <SampleStatusBadge status={sample.status} size="lg" />
              </div>
            </div>

            {/* Progress bar */}
            <div className="mt-4">
              <div className="h-1.5 bg-gray-100 dark:bg-gray-800 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-500 bg-gradient-to-r ${accentGradient}`}
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>

            {/* Comentarios */}
            {sample.comentarios && (
              <div className="mt-3 bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800/40 rounded-xl px-3.5 py-2.5">
                <p className="text-xs text-amber-900 dark:text-amber-200 leading-relaxed">{sample.comentarios}</p>
              </div>
            )}
          </div>

          {/* Footer metadata — una sola fila con todo */}
          <div className="px-5 py-2.5 bg-gray-50/80 dark:bg-gray-800/30 border-t border-gray-100 dark:border-gray-800/60 flex flex-wrap items-center gap-x-4 gap-y-1">
            <div className="flex items-center gap-1.5 text-[11px] text-gray-400 dark:text-gray-500">
              <Calendar size={11} />
              <span>{fmtDateTime(sample.created_at)}</span>
            </div>
            {sample.grupo_turno && (
              <span className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400">Turno {sample.grupo_turno}</span>
            )}
            {sample.nombre_reactor && (
              <span className="text-[11px] text-gray-400 dark:text-gray-500">{sample.nombre_reactor}</span>
            )}
            {(sample.nombre_empleado || sample.apellido_empleado) && (
              <div className="flex items-center gap-1 text-[11px] text-gray-400 dark:text-gray-500">
                <User size={10} />
                <span>{[sample.nombre_empleado?.split(" ")[0], sample.apellido_empleado?.split(" ")[0]].filter(Boolean).join(" ")}</span>
              </div>
            )}
            {sample.assigned_name && (
              <div className="flex items-center gap-1 text-[11px] text-gray-400 dark:text-gray-500">
                <User size={10} />
                <span>{sample.assigned_name}</span>
              </div>
            )}
          </div>
        </div>

        {/* ── Panel de pasos ── */}
        <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl overflow-hidden shadow-sm dark:shadow-none">

          {/* Steps header */}
          <div className="px-5 py-3.5 border-b border-gray-100 dark:border-gray-800 flex items-center justify-between">
            <h2 className="text-[11px] font-black uppercase tracking-widest text-gray-500 dark:text-gray-400">Control de Calidad</h2>
            <span className="text-[10px] font-bold text-gray-400 dark:text-gray-600 tabular-nums">{completedSteps}/{processPhases.length} pasos</span>
          </div>

          <div className="p-5">
            {/* Wizard de fases */}
            {orderedPhases.length > 0 && (
              <div className="mb-5">
                <p className="text-[10px] font-bold uppercase tracking-widest text-gray-400 dark:text-gray-500 mb-3">
                  {orderedPhases.length > 1 ? "Historial de fases" : "Fase"}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  {orderedPhases.map((phase, idx) => {
                    const phaseStatus = getPhaseUiStatus(phase.status);
                    const ui = PHASE_STATUS_UI[phaseStatus] || PHASE_STATUS_UI.pending;
                    const isSelected = selectedPhase?.id === phase.id;
                    const isCompleted = phaseStatus === "completed";
                    return (
                      <div key={phase.id} className="flex items-center flex-1">
                        <button
                          type="button"
                          onClick={() => setSelectedPhaseId(phase.id)}
                          className={`min-w-[5rem] flex-1 text-left rounded-xl border px-3 py-2.5 transition-all ${
                            isSelected
                              ? "border-indigo-400 dark:border-indigo-600 bg-indigo-50 dark:bg-indigo-950/30 shadow-sm"
                              : "border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 hover:border-gray-300 dark:hover:border-gray-600"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1 mb-1">
                            <span className={`text-[11px] font-bold ${isSelected ? "text-indigo-700 dark:text-indigo-300" : "text-gray-600 dark:text-gray-400"}`}>
                              Fase {phase.fase || 1}
                            </span>
                            <span className={`w-2 h-2 rounded-full flex-shrink-0 ${ui.dot} ${phaseStatus === "in_progress" ? "animate-pulse" : ""}`} />
                          </div>
                          <p className={`text-[10px] font-medium ${ui.text}`}>{ui.label}</p>
                        </button>
                      </div>
                    );
                  })}
                </div>

              </div>
            )}

            {/* StepTracker */}
            <StepTracker
              steps={(selectedPhase?.steps || []).filter(s => s.step_name !== "Toma de muestra")}
              onUpdateStep={(stepId, status) => {
                if (!selectedPhase || selectedPhase.id !== sample.id) return;
                const step = sample.steps.find(s => s.id === stepId);
                if (step.status === "failed" && status === "pending") {
                  setShowRetry(true);
                  return;
                }
                setSelectedStep({ ...step, originalStatus: step.status, newStatus: status });
              }}
              readOnly={
                selectedPhase?.id !== sample.id ||
                user?.role === "jefe_turno" ||
                (!!sample.approval_pending && user?.role !== "admin")
              }
            />
          </div>
        </div>

      </div>{/* end left column */}

      {/* ══ Right column: Chat ══ */}
      <div className="w-full lg:w-80 xl:w-96 flex-shrink-0 flex flex-col h-[40vh] sm:h-[48vh] lg:h-[calc(100vh-5.5rem)] lg:sticky lg:top-4 overflow-hidden">
        <ChatPanel
          sampleId={id}
          sampleCode={sample.codigo_orden || sample.code}
          senderName={user?.name?.split(" ").slice(0, 2).join(" ")}
          senderRole={user?.role}
        />
      </div>

      {/* ══ Modals ══ */}

      {selectedStep && (
        <StepNotesModal
          step={{ ...selectedStep, status: selectedStep.newStatus || selectedStep.status, originalStatus: selectedStep.originalStatus || selectedStep.status }}
          onClose={() => setSelectedStep(null)}
          onSave={handleUpdateStep}
          analysts={selectedStep.step_name === "Análisis" ? analysts : []}
          userRole={user?.role}
        />
      )}

      {/* Jefe: confirmar resultado */}
      {showJefeConfirmModal && user?.role === "jefe_turno" && sample.approval_pending && (
        <div className="fixed inset-0 bg-black/50 dark:bg-black/75 backdrop-blur-sm z-[60] flex items-center justify-center p-4">
          <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-2xl w-full max-w-md shadow-2xl overflow-hidden">
            <div className={`h-1 w-full bg-gradient-to-r ${analystRejectionPending ? "from-red-500 to-red-600" : "from-emerald-500 to-emerald-600"}`} />
            <div className="p-6">
              <div className="flex items-start gap-3 mb-5">
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${analystRejectionPending ? "bg-red-100 dark:bg-red-950" : "bg-emerald-100 dark:bg-emerald-950"}`}>
                  <ShieldCheck size={18} className={analystRejectionPending ? "text-red-500 dark:text-red-400" : "text-emerald-600 dark:text-emerald-400"} />
                </div>
                <div className="flex-1 min-w-0">
                  <h3 className="font-bold text-gray-900 dark:text-white">Confirmar resultado del analista</h3>
                  <p className="text-xs text-gray-500 dark:text-gray-400 font-mono mt-0.5 truncate">{sample.codigo_orden || sample.code}</p>
                </div>
                <button type="button" onClick={() => setShowJefeConfirmModal(false)} className="w-8 h-8 flex items-center justify-center rounded-lg text-gray-400 hover:text-gray-700 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors flex-shrink-0">
                  <X size={15} />
                </button>
              </div>

              <div className={`rounded-xl border px-4 py-3 mb-5 text-sm leading-relaxed ${
                analystRejectionPending
                  ? "bg-red-50 dark:bg-red-950/25 border-red-200 dark:border-red-900/50 text-red-900 dark:text-red-100"
                  : "bg-emerald-50 dark:bg-emerald-950/25 border-emerald-200 dark:border-emerald-900/50 text-emerald-900 dark:text-emerald-100"
              }`}>
                {analystRejectionPending ? (
                  <>El analista registró <strong>no conformidad</strong>. Confirme para cerrar la muestra como <strong>rechazada</strong>.</>
                ) : (
                  <>El analista registró <strong>conformidad</strong>. Confirme para cerrar como <strong>completada</strong>.</>
                )}
              </div>

              <button type="button" onClick={handleConfirmarResultadoTurno} disabled={jefeConfirmLoading}
                className={`w-full py-2.5 rounded-xl text-sm font-bold text-white transition-all flex items-center justify-center gap-2 disabled:opacity-50 ${
                  analystRejectionPending ? "bg-red-600 hover:bg-red-500" : "bg-emerald-600 hover:bg-emerald-500"
                }`}>
                {jefeConfirmLoading ? <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : <CheckCircle2 size={15} />}
                {analystRejectionPending ? "Confirmar no conformidad" : "Confirmar conformidad"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Approval pending */}
      {showApprovalPending && (
        <div className="fixed inset-0 bg-black/50 dark:bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-gray-900 border border-indigo-200 dark:border-indigo-800/50 rounded-2xl w-full max-w-sm shadow-2xl overflow-hidden">
            <div className="h-1 w-full bg-gradient-to-r from-indigo-500 to-indigo-600" />
            <div className="p-6">
              <div className="flex items-center gap-3 mb-4">
                <div className="w-10 h-10 bg-indigo-100 dark:bg-indigo-950 rounded-xl flex items-center justify-center">
                  <CheckCircle2 size={18} className="text-indigo-500 dark:text-indigo-400" />
                </div>
                <div>
                  <h3 className="font-bold text-gray-900 dark:text-white">Pendiente de aprobación</h3>
                  <p className="text-xs text-gray-500 dark:text-gray-400">Esperando visto bueno del jefe de turno</p>
                </div>
              </div>
              <p className="text-sm text-gray-600 dark:text-gray-300 mb-5 leading-relaxed">
                La muestra <span className="font-mono font-bold text-gray-900 dark:text-white">{sample.codigo_orden || sample.code}</span> está esperando que el <strong className="text-gray-800 dark:text-gray-200">Jefe de Turno</strong> confirme el resultado para cerrar el ticket.
              </p>
              <button onClick={() => { setShowApprovalPending(false); navigate("/dashboard"); }}
                className="w-full bg-indigo-600 hover:bg-indigo-500 text-white py-2.5 rounded-xl text-sm font-bold transition-all">
                Entendido
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Retry */}
      {showRetry && (
        <div className="fixed inset-0 bg-black/50 dark:bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4" onClick={() => setShowRetry(false)}>
          <div className="bg-white dark:bg-gray-900 border border-amber-200 dark:border-amber-700/50 rounded-2xl w-full max-w-sm shadow-2xl overflow-hidden" onClick={e => e.stopPropagation()}>
            <div className="h-1 w-full bg-gradient-to-r from-amber-400 to-amber-500" />
            <div className="p-6">
              <div className="flex items-center gap-3 mb-4">
                <div className="w-10 h-10 bg-amber-100 dark:bg-amber-950/50 rounded-xl flex items-center justify-center">
                  <RotateCcw size={18} className="text-amber-600 dark:text-amber-400" />
                </div>
                <div>
                  <h3 className="font-bold text-gray-900 dark:text-white">Reintentar muestra</h3>
                  <p className="text-xs text-gray-500 dark:text-gray-400">Intento #{(sample.attempt || 1) + 1}</p>
                </div>
              </div>
              <p className="text-sm text-gray-500 dark:text-gray-400 mb-5 leading-relaxed">
                Se reiniciarán todos los pasos de <span className="font-mono font-bold text-gray-900 dark:text-white">{sample.codigo_orden || sample.code}</span> y comenzará un nuevo ciclo de validación.
              </p>
              <div className="flex gap-2">
                <button onClick={() => setShowRetry(false)} className="flex-1 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-300 py-2.5 rounded-xl text-sm font-semibold transition-all">
                  Cancelar
                </button>
                <button onClick={handleRetry} disabled={retrying}
                  className="flex-1 bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-white py-2.5 rounded-xl text-sm font-bold transition-all flex items-center justify-center gap-2">
                  {retrying ? <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : <RotateCcw size={14} />}
                  Reintentar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Cancel */}
      {showCancel && (
        <div className="fixed inset-0 bg-black/50 dark:bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4" onClick={() => setShowCancel(false)}>
          <div className="bg-white dark:bg-gray-900 border border-zinc-200 dark:border-zinc-700/50 rounded-2xl w-full max-w-sm shadow-2xl overflow-hidden" onClick={e => e.stopPropagation()}>
            <div className="h-1 w-full bg-gradient-to-r from-zinc-400 to-zinc-500" />
            <div className="p-6">
              <div className="flex items-center gap-3 mb-4">
                <div className="w-10 h-10 bg-zinc-100 dark:bg-zinc-900 rounded-xl flex items-center justify-center">
                  <Ban size={18} className="text-zinc-500 dark:text-zinc-400" />
                </div>
                <div>
                  <h3 className="font-bold text-gray-900 dark:text-white">Cancelar muestra</h3>
                  <p className="text-xs text-gray-500 dark:text-gray-400">El ticket quedará cerrado permanentemente</p>
                </div>
              </div>
              <p className="text-sm text-gray-500 dark:text-gray-400 mb-5 leading-relaxed">
                ¿Confirmas cancelar <span className="font-mono font-bold text-gray-900 dark:text-white">{sample.codigo_orden || sample.code}</span>? Esta acción no se puede deshacer.
              </p>
              <div className="flex gap-2">
                <button onClick={() => setShowCancel(false)} className="flex-1 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-300 py-2.5 rounded-xl text-sm font-semibold transition-all">Volver</button>
                <button onClick={handleCancel} disabled={cancelling}
                  className="flex-1 bg-zinc-700 hover:bg-zinc-600 dark:bg-zinc-700 dark:hover:bg-zinc-600 disabled:opacity-50 text-white py-2.5 rounded-xl text-sm font-bold transition-all flex items-center justify-center gap-2">
                  {cancelling ? <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : <Ban size={14} />}
                  Cancelar muestra
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Delete */}
      {showDelete && (
        <div className="fixed inset-0 bg-black/50 dark:bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4" onClick={() => setShowDelete(false)}>
          <div className="bg-white dark:bg-gray-900 border border-red-200 dark:border-red-800/50 rounded-2xl w-full max-w-sm shadow-2xl overflow-hidden" onClick={e => e.stopPropagation()}>
            <div className="h-1 w-full bg-gradient-to-r from-red-500 to-red-600" />
            <div className="p-6">
              <div className="flex items-center gap-3 mb-4">
                <div className="w-10 h-10 bg-red-100 dark:bg-red-950 rounded-xl flex items-center justify-center">
                  <AlertTriangle size={18} className="text-red-500 dark:text-red-400" />
                </div>
                <div>
                  <h3 className="font-bold text-gray-900 dark:text-white">Eliminar muestra</h3>
                  <p className="text-xs text-gray-500 dark:text-gray-400">Esta acción no se puede deshacer</p>
                </div>
              </div>
              <p className="text-sm text-gray-500 dark:text-gray-400 mb-5 leading-relaxed">
                ¿Estás seguro de que deseas eliminar <span className="font-mono font-bold text-gray-900 dark:text-white">{sample.codigo_orden || sample.code}</span>?
              </p>
              <div className="flex gap-2">
                <button onClick={() => setShowDelete(false)} className="flex-1 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-300 py-2.5 rounded-xl text-sm font-semibold transition-all">Cancelar</button>
                <button onClick={handleDelete} disabled={deleting}
                  className="flex-1 bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white py-2.5 rounded-xl text-sm font-bold transition-all flex items-center justify-center gap-2">
                  {deleting ? <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : null}
                  Eliminar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
