import { useState, useEffect, useCallback, useMemo } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import axios from "axios";
import { ArrowLeft, User, Calendar, Save, X, Trash2, AlertTriangle, History, RotateCcw, Ban, CheckCircle2, XCircle, Globe } from "lucide-react";
import { fmtDateTime } from "../utils/date";
import { useAuth } from "../context/AuthContext";
import StepTracker from "../components/StepTracker";
import SampleStatusBadge from "../components/SampleStatusBadge";
import MiniProgress from "../components/MiniProgress";
import ChatPanel from "../components/ChatPanel";
import SearchBar from "../components/SearchBar";
import { useNavActions } from "../context/NavActionsContext";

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
function StepNotesModal({ step, onClose, onSave, analysts = [] }) {
  // Estado fijado al abrir desde Aprobar / Marcar Fallo — no se puede cambiar aquí
  const [status] = useState(step.status);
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
          {/* Estado actual → nuevo (fijo) */}
          <div className="flex items-center gap-2 flex-wrap bg-gray-50 dark:bg-gray-800/60 border border-gray-200 dark:border-gray-700 rounded-xl px-3.5 py-2.5">
            <span className="text-xs text-gray-400 dark:text-gray-500">De:</span>
            <span className={`font-semibold px-2.5 py-0.5 rounded-full border text-xs ${STATUS_STYLES[step.originalStatus]}`}>
              {STATUS_LABELS[step.originalStatus]}
            </span>
            <span className="text-xs text-gray-300 dark:text-gray-600">→</span>
            <span className="text-xs text-gray-400 dark:text-gray-500">A:</span>
            <span className={`font-semibold px-2.5 py-0.5 rounded-full border text-xs ${STATUS_STYLES[status]}`}>
              {STATUS_LABELS[status]}
            </span>
          </div>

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

          {/* Resultado */}
          <div>
            <label className="text-[10px] font-bold uppercase tracking-widest text-gray-400 dark:text-gray-500 block mb-2">Resultado</label>
            <textarea value={notes} onChange={e => setNotes(e.target.value)}
              placeholder="Escribe el resultado de la muestra…" rows={3}
              className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-white rounded-xl px-3.5 py-2.5 text-sm resize-none focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 placeholder-gray-300 dark:placeholder-gray-600"
            />
          </div>

          <button onClick={handleSave} disabled={loading || !hasChanges || (analysts.length > 0 && !analystId)}
            className="w-full bg-indigo-600 hover:bg-indigo-500 active:bg-indigo-700 disabled:opacity-40 disabled:cursor-not-allowed text-white py-2.5 rounded-xl text-sm font-semibold transition-all flex items-center justify-center gap-2 shadow-sm shadow-indigo-600/20">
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
  const [showUncancel, setShowUncancel] = useState(false);
  const [uncancelling, setUncancelling] = useState(false);
  const [analysts, setAnalysts] = useState([]);
  const [showApprovalPending, setShowApprovalPending] = useState(false);
  const [sending, setSending] = useState(false);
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
    if (res.data?.resultadoEnviado) setShowApprovalPending(true);
    await fetchSample();
    await fetchPhaseSamples();
  };

  const handleEnviarResultado = async () => {
    setSending(true);
    try {
      await axios.post(`/api/samples/${id}/completar`);
      await fetchSample();
      await fetchPhaseSamples();
      setShowApprovalPending(true);
    } catch (e) {
      window.alert(e.response?.data?.error || "No se pudo completar la muestra");
    } finally { setSending(false); }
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

  const handleUncancel = async () => {
    setUncancelling(true);
    try {
      await axios.post(`/api/samples/${id}/uncancel`);
      await fetchSample();
      await fetchPhaseSamples();
      setShowUncancel(false);
    } catch (e) {
      window.alert(e.response?.data?.error || "No se pudo reactivar la muestra");
    } finally { setUncancelling(false); }
  };

  /* ── Loading ── */
  if (loading) return (
    <div className="flex flex-col items-center justify-center h-64 gap-3">
      <div className="w-8 h-8 border-[3px] border-gray-200 dark:border-gray-700 border-t-indigo-500 rounded-full animate-spin" />
      <p className="text-xs text-gray-400 dark:text-gray-600 font-medium">Cargando muestra…</p>
    </div>
  );

  if (!sample) return null;

  const completedSteps = processPhases.filter(s => s.status === "passed").length;

  return (
    <div className="flex flex-col lg:flex-row gap-4 p-3 lg:p-4 items-start">

      {/* ══ Left column ══ */}
      <div className="flex-1 min-w-0 flex flex-col gap-3">

        {/* Back + actions row */}
        <div className="flex items-center justify-between gap-2">
          <Link
            to="/dashboard"
            className="inline-flex items-center gap-2 min-h-[44px] px-3.5 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-sm font-bold text-gray-600 dark:text-gray-300 hover:border-indigo-300 dark:hover:border-indigo-600 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-indigo-50/50 dark:hover:bg-indigo-950/30 active:scale-[0.98] transition-all touch-manipulation shadow-sm"
          >
            <ArrowLeft size={16} strokeWidth={2.5} />
            Dashboard
          </Link>

          {/* Action buttons */}
          <div className="flex items-center gap-1">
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


        {/* ── Header card ── */}
        <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl overflow-hidden shadow-sm dark:shadow-none">
          <div className="p-5">
            {/* Fila principal: ticket · orden/material · estado */}
            <div className="flex items-center gap-4 sm:gap-5">
              <p className="font-mono font-black text-3xl sm:text-4xl text-indigo-600 dark:text-indigo-400 tracking-tight leading-none select-none flex-shrink-0">
                #{sample.ticket || sample.id}
              </p>

              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-sm sm:text-base font-bold text-gray-800 dark:text-gray-200 tracking-tight truncate">
                    {sample.codigo_orden || sample.code}
                  </span>
                  {sample.attempt > 1 && (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold bg-orange-50 dark:bg-orange-950/40 text-orange-700 dark:text-orange-300 border border-orange-200/80 dark:border-orange-800/50">
                      Intento #{sample.attempt}
                    </span>
                  )}
                  {sample.fase > 1 && (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-800/50">
                      Fase {sample.fase}
                    </span>
                  )}
                </div>
                <h1 className="text-base sm:text-lg font-black text-gray-900 dark:text-white leading-snug tracking-tight truncate mt-0.5">
                  {sample.nombre_material || sample.product_name}
                </h1>
              </div>

              <div className="flex-shrink-0 flex items-center gap-2">
                {sample.status === "rejected" && (
                  <button
                    type="button"
                    onClick={() => setShowRetry(true)}
                    title="Reintentar"
                    className="inline-flex items-center gap-2 font-bold rounded-full border-2 px-4 py-2 text-base bg-amber-50 dark:bg-amber-950 border-amber-400 dark:border-amber-500 text-amber-700 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50 active:scale-[0.98] transition-all"
                  >
                    <RotateCcw size={14} strokeWidth={2.5} />
                    Reintentar
                  </button>
                )}
                {sample.status === "cancelled" && user?.role === "admin" && (
                  <button
                    type="button"
                    onClick={() => setShowUncancel(true)}
                    title="Reactivar muestra"
                    className="inline-flex items-center gap-2 font-bold rounded-full border-2 px-4 py-2 text-base bg-indigo-50 dark:bg-indigo-950 border-indigo-400 dark:border-indigo-500 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 active:scale-[0.98] transition-all"
                  >
                    <RotateCcw size={14} strokeWidth={2.5} />
                    Reactivar
                  </button>
                )}
                <SampleStatusBadge status={sample.status} size="lg" />
              </div>
            </div>

            {/* Separador indigo */}
            <div className="mt-4 h-px bg-indigo-200 dark:bg-indigo-800/60" />

            {/* Comentario — estilo ficha, sin ámbar */}
            {sample.comentarios?.trim() && (
              <div className="mt-4">
                <p className="inline-flex text-[10px] font-bold uppercase tracking-[0.14em] text-gray-400 dark:text-gray-500 border border-gray-200 dark:border-gray-700 rounded-md px-2 py-0.5 mb-2">
                  Comentario
                </p>
                <div className="rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50/80 dark:bg-gray-800/40 px-3.5 py-3">
                  <p className="text-sm text-gray-700 dark:text-gray-200 leading-relaxed whitespace-pre-wrap">
                    {sample.comentarios.trim()}
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Meta */}
          <div className="px-5 py-3 bg-gray-50/90 dark:bg-gray-800/40 border-t border-gray-100 dark:border-gray-800 flex flex-wrap items-center gap-x-0 gap-y-1.5 text-[11px]">
            {[
              {
                key: "fecha",
                node: (
                  <span className="inline-flex items-center gap-1.5 text-gray-500 dark:text-gray-400">
                    <Calendar size={11} className="flex-shrink-0" />
                    {fmtDateTime(sample.created_at)}
                  </span>
                ),
              },
              sample.grupo_turno && {
                key: "turno",
                node: (
                  <span className="font-semibold text-indigo-600 dark:text-indigo-400">
                    Turno {sample.grupo_turno}
                  </span>
                ),
              },
              sample.nombre_reactor && {
                key: "reactor",
                node: (
                  <span className="text-gray-500 dark:text-gray-400 truncate max-w-[220px]" title={sample.nombre_reactor}>
                    {sample.nombre_reactor}
                  </span>
                ),
              },
              (sample.nombre_empleado || sample.apellido_empleado) && {
                key: "operador",
                node: (
                  <span className="inline-flex items-center gap-1 text-gray-500 dark:text-gray-400">
                    <User size={10} className="flex-shrink-0" />
                    {[sample.nombre_empleado?.split(" ")[0], sample.apellido_empleado?.split(" ")[0]].filter(Boolean).join(" ")}
                  </span>
                ),
              },
              sample.assigned_name && {
                key: "asignado",
                node: (
                  <span className="inline-flex items-center gap-1 text-gray-500 dark:text-gray-400">
                    <User size={10} className="flex-shrink-0" />
                    {sample.assigned_name}
                  </span>
                ),
              },
            ].filter(Boolean).map((item, i) => (
              <span key={item.key} className="inline-flex items-center">
                {i > 0 && (
                  <span className="mx-2.5 text-gray-300 dark:text-gray-600 select-none" aria-hidden>
                    ·
                  </span>
                )}
                {item.node}
              </span>
            ))}
          </div>
        </div>

        {/* ── Panel de pasos ── */}
        <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl overflow-hidden shadow-sm dark:shadow-none">

          {/* Steps header */}
          <div className="px-5 py-4 border-b border-gray-100 dark:border-gray-800 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-black text-gray-900 dark:text-white tracking-tight">
                Control de Calidad
              </h2>
              <p className="text-[11px] text-gray-400 dark:text-gray-500 mt-0.5">
                Actualiza cada paso en orden
              </p>
            </div>
            <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-100 dark:border-indigo-800/50 text-[11px] font-bold tabular-nums text-indigo-600 dark:text-indigo-400">
              {completedSteps}/{processPhases.length} pasos
            </span>
          </div>

          <div className="p-5">
            {/* Selector de fases — chips compactos */}
            {orderedPhases.length > 0 && (
              <div className="mb-5">
                <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-gray-400 dark:text-gray-500 mb-2.5">
                  {orderedPhases.length > 1 ? "Fases de la orden" : "Fase actual"}
                </p>
                <div className="flex flex-wrap gap-2">
                  {orderedPhases.map((phase) => {
                    const phaseStatus = getPhaseUiStatus(phase.status);
                    const ui = PHASE_STATUS_UI[phaseStatus] || PHASE_STATUS_UI.pending;
                    const isSelected = selectedPhase?.id === phase.id;
                    return (
                      <button
                        key={phase.id}
                        type="button"
                        onClick={() => setSelectedPhaseId(phase.id)}
                        className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-left transition-all ${
                          isSelected
                            ? "border-indigo-400 dark:border-indigo-600 bg-indigo-50 dark:bg-indigo-950/40 shadow-sm shadow-indigo-500/10"
                            : "border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/50 hover:border-indigo-300 dark:hover:border-indigo-700"
                        }`}
                      >
                        <span className={`w-2 h-2 rounded-full flex-shrink-0 ${ui.dot} ${phaseStatus === "in_progress" ? "animate-pulse" : ""}`} />
                        <span className={`text-xs font-bold ${isSelected ? "text-indigo-700 dark:text-indigo-300" : "text-gray-700 dark:text-gray-300"}`}>
                          Fase {phase.fase || 1}
                        </span>
                        <span className={`text-[10px] font-medium ${ui.text}`}>
                          {ui.label}
                        </span>
                      </button>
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
                selectedPhase?.id !== sample.id || sample.status === "cancelled"
              }
            />

            {/* Botón Enviar resultado */}
            {(() => {
              const visibleSteps = (sample?.steps || []).filter(s => s.step_name !== "Toma de muestra");
              const allPassed = visibleSteps.length > 0 && visibleSteps.every(s => s.status === "passed" || s.status === "skipped");
              const canSend = allPassed && sample.status !== "completed" && sample.status !== "cancelled" && selectedPhase?.id === sample.id;
              if (!canSend) return null;
              return (
                <div className="mt-5 pt-4 border-t border-gray-100 dark:border-gray-800">
                  <button
                    type="button"
                    onClick={handleEnviarResultado}
                    disabled={sending}
                    className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold text-sm transition-all flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/20"
                  >
                    {sending
                      ? <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                      : <CheckCircle2 size={16} />
                    }
                    Enviar resultado
                  </button>
                </div>
              );
            })()}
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
        />
      )}


      {/* Resultado enviado */}
      {showApprovalPending && (
        <div className="fixed inset-0 bg-black/60 dark:bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-gray-900 border border-emerald-200 dark:border-emerald-800/50 rounded-2xl w-full max-w-sm shadow-2xl overflow-hidden">
            <div className="h-1.5 w-full bg-gradient-to-r from-emerald-400 to-emerald-600" />
            <div className="p-6 text-center">
              {/* Icono grande */}
              <div className="flex justify-center mb-4">
                <div className="w-16 h-16 bg-emerald-100 dark:bg-emerald-950/60 rounded-full flex items-center justify-center">
                  <CheckCircle2 size={32} className="text-emerald-600 dark:text-emerald-400" />
                </div>
              </div>
              {/* Título */}
              <h3 className="text-xl font-bold text-gray-900 dark:text-white mb-1">Resultado enviado</h3>
              <p className="text-xs font-mono text-gray-400 dark:text-gray-500 mb-4">{sample.codigo_orden || sample.code}</p>
              {/* Info */}
              <div className="bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/40 rounded-xl px-4 py-3 mb-5 text-left space-y-1">
                {sample.nombre_material || sample.product_name ? (
                  <p className="text-sm text-gray-700 dark:text-gray-200 font-semibold">{sample.nombre_material || sample.product_name}</p>
                ) : null}
                {sample.grupo_turno && (
                  <p className="text-xs text-gray-500 dark:text-gray-400">Turno <span className="font-bold text-emerald-600 dark:text-emerald-400">{sample.grupo_turno}</span></p>
                )}
                <p className="text-xs text-emerald-700 dark:text-emerald-300 font-medium mt-1">✓ Muestra cerrada y registrada</p>
              </div>
              <button onClick={() => { setShowApprovalPending(false); navigate("/dashboard"); }}
                className="w-full bg-emerald-600 hover:bg-emerald-500 text-white py-2.5 rounded-xl text-sm font-bold transition-all">
                Volver al dashboard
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
                  <p className="text-xs text-gray-500 dark:text-gray-400">El ticket quedará cerrado (el admin puede reactivarlo)</p>
                </div>
              </div>
              <p className="text-sm text-gray-500 dark:text-gray-400 mb-5 leading-relaxed">
                ¿Confirmas cancelar <span className="font-mono font-bold text-gray-900 dark:text-white">{sample.codigo_orden || sample.code}</span>?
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

      {/* Uncancel / Reactivar */}
      {showUncancel && (
        <div className="fixed inset-0 bg-black/50 dark:bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4" onClick={() => setShowUncancel(false)}>
          <div className="bg-white dark:bg-gray-900 border border-indigo-200 dark:border-indigo-800/50 rounded-2xl w-full max-w-sm shadow-2xl overflow-hidden" onClick={e => e.stopPropagation()}>
            <div className="h-1 w-full bg-gradient-to-r from-indigo-500 to-indigo-600" />
            <div className="p-6">
              <div className="flex items-center gap-3 mb-4">
                <div className="w-10 h-10 bg-indigo-100 dark:bg-indigo-950 rounded-xl flex items-center justify-center">
                  <RotateCcw size={18} className="text-indigo-600 dark:text-indigo-400" />
                </div>
                <div>
                  <h3 className="font-bold text-gray-900 dark:text-white">Reactivar muestra</h3>
                  <p className="text-xs text-gray-500 dark:text-gray-400">Se quitará el estado cancelado</p>
                </div>
              </div>
              <p className="text-sm text-gray-500 dark:text-gray-400 mb-5 leading-relaxed">
                ¿Reactivar <span className="font-mono font-bold text-gray-900 dark:text-white">{sample.codigo_orden || sample.code}</span>?
                El estado volverá según el avance de los pasos QC (pendiente, en proceso, etc.).
              </p>
              <div className="flex gap-2">
                <button onClick={() => setShowUncancel(false)} className="flex-1 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-300 py-2.5 rounded-xl text-sm font-semibold transition-all">Volver</button>
                <button onClick={handleUncancel} disabled={uncancelling}
                  className="flex-1 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white py-2.5 rounded-xl text-sm font-bold transition-all flex items-center justify-center gap-2">
                  {uncancelling ? <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : <RotateCcw size={14} />}
                  Sí, reactivar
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
