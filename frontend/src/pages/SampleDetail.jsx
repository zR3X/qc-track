import { useState, useEffect, useCallback, useMemo } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import axios from "axios";
import { ArrowLeft, User, Calendar, Save, X, Trash2, AlertTriangle, History, RotateCcw, Ban, CheckCircle2, XCircle, Globe, UserRoundCog, LayoutDashboard, FlaskConical, Users, MessageSquare, Loader2, Clock, Lock, Unlock, ListChecks } from "lucide-react";
import { fmtDateTime } from "../utils/date";
import { shortPersonName } from "../utils/personName";
import { useAuth } from "../context/AuthContext";
import StepTracker from "../components/StepTracker";
import MiniProgress from "../components/MiniProgress";
import ChatPanel from "../components/ChatPanel";
import SearchBar from "../components/SearchBar";
import ReassignModal from "../components/ReassignModal";
import AnalysisResultModal from "../components/AnalysisResultModal";
import AnalysisResultEditor from "../components/AnalysisResultEditor";
import UnlockEditModal from "../components/UnlockEditModal";
import AttemptsCard from "../components/AttemptsCard";
import { TicketEditsCard, ticketEditKey } from "../components/TicketEditEvidence";
import { useNavActions } from "../context/NavActionsContext";
import { useCategory } from "../context/CategoryContext";
import { useUpdateHold } from "../hooks/useAppUpdate";
import { useAnalysisResult } from "../hooks/useAnalysisResult";
import { analysisSaveBlocker, usesParamResults } from "../lib/analysis-results";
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

function reactorShortLabel(sample) {
  const nombre = String(sample?.nombre_reactor || "").trim();
  const codigo = String(sample?.codigo_reactor || "").trim();
  const inParens = nombre.match(/\(([^)]+)\)/);
  if (inParens?.[1]) return inParens[1].trim();
  const short = (nombre.match(/\b(V-?\d{2,4}(?:\s*\/\s*V-?\d{2,4})?|[A-Z]\d{3,4}(?:\s*\/\s*[A-Z]\d{3,4})?)\b/i) || [])[1];
  if (short) return short.replace(/\s+/g, "");
  if (codigo && !/^C\d/i.test(codigo) && codigo.length <= 12) return codigo;
  if (nombre && nombre.length <= 12 && !/^C\d/i.test(nombre)) return nombre;
  return codigo || nombre || "—";
}

function solicitanteLabel(sample) {
  const nombre = String(sample?.nombre_empleado || "").trim();
  const apellido = String(sample?.apellido_empleado || "").trim();
  if (!nombre && !apellido) return null;
  if (nombre && apellido) {
    const firstName = nombre.split(/\s+/).filter(Boolean)[0];
    const firstLast = apellido.split(/\s+/).filter(Boolean)[0];
    return `${shortPersonName(firstName)} ${shortPersonName(firstLast)}`.trim();
  }
  return shortPersonName(nombre || apellido) || null;
}

/* ── Modal de paso ────────────────────────────────────────────────────────── */
function StepNotesModal({ step, onClose, onSave, analysts = [] }) {
  useUpdateHold();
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
    <div className="fixed inset-0 bg-black/50 dark:bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-backdrop-in">
      <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700/80 rounded-2xl w-full max-w-sm shadow-2xl overflow-hidden animate-modal-in" onClick={e => e.stopPropagation()}>

        {/* Modal header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100 dark:border-gray-800">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-widest text-gray-400 dark:text-gray-500 mb-0.5">Actualizar paso</p>
            <h3 className="font-bold text-gray-900 dark:text-white text-sm">{step.step_name}</h3>
          </div>
          <button onClick={onClose} aria-label="Cerrar" className="w-11 h-11 flex items-center justify-center rounded-xl text-gray-400 hover:text-gray-700 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors touch-manipulation">
            <X size={20} />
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
                className="w-full min-h-[52px] bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-white rounded-xl px-3.5 py-3 text-base focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20">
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
            className="btn-tap w-full min-h-[60px] bg-indigo-600 hover:bg-indigo-500 active:bg-indigo-700 disabled:opacity-40 disabled:cursor-not-allowed text-white py-3.5 rounded-2xl text-base font-extrabold flex items-center justify-center gap-2 shadow-md shadow-indigo-600/25 touch-manipulation">
            {loading ? <span className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : <Save size={20} />}
            Guardar cambios
          </button>
        </div>
      </div>
    </div>
  );
}

/* ── Modal para corregir el resultado de un paso ya aprobado / fallido ────── */
const MAX_RESULT_LEN = 2000;

const VERDICT_OPTIONS = [
  { value: "passed", label: "Aprobado", Icon: CheckCircle2, on: "bg-emerald-600 border-emerald-600 text-white shadow-md shadow-emerald-600/25" },
  { value: "failed", label: "Fallido",  Icon: XCircle,      on: "bg-rose-600 border-rose-600 text-white shadow-md shadow-rose-600/25" },
];

function flipConsequence(status, isLastStep) {
  if (status === "failed") return "La muestra pasará a Rechazada y los pasos siguientes quedan bloqueados.";
  return isLastStep ? "La muestra quedará Completada." : "La muestra vuelve a En proceso y se habilita el siguiente paso.";
}

function CorrectAnalysisModal({ step, material, flipBlockedReason, isLastStep, onClose, onSave }) {
  useUpdateHold();
  const original = String(step.notes || "").trim();
  const result = useAnalysisResult(step.notes, step.status);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const statusChanged = result.status !== step.status;
  const blocker = analysisSaveBlocker(result)
    || (statusChanged && flipBlockedReason
      ? `${flipBlockedReason} El veredicto debe seguir ${STATUS_LABELS[step.status]}.`
      : null);
  const unchanged = !statusChanged && result.notes.trim() === original;

  const handleSave = async () => {
    if (blocker || unchanged || saving) return;
    setSaving(true);
    setError("");
    try {
      await onSave(step.id, result.status, result.notes.trim());
      onClose();
    } catch (e) {
      setError(e.response?.data?.error || "No se pudo guardar la corrección");
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 dark:bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-4 animate-backdrop-in">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="correct-analysis-title"
        className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700/80 rounded-2xl w-full max-w-md md:max-w-4xl max-h-[calc(100dvh-1.5rem-var(--osk-height,0px))] flex flex-col shadow-2xl overflow-hidden animate-modal-in"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100 dark:border-gray-800 flex-shrink-0">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-widest text-gray-400 dark:text-gray-500 mb-0.5">Corregir resultado</p>
            <h3 id="correct-analysis-title" className="font-bold text-gray-900 dark:text-white text-sm">{step.step_name}</h3>
          </div>
          <button onClick={onClose} aria-label="Cerrar" className="w-11 h-11 flex items-center justify-center rounded-xl text-gray-400 hover:text-gray-700 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors touch-manipulation">
            <X size={20} />
          </button>
        </div>

        <div className="px-5 md:px-6 py-4 md:py-5 space-y-4 overflow-y-auto">
          <AnalysisResultEditor
            result={result}
            material={material}
            allowedStatus={flipBlockedReason ? step.status : null}
            inputId="correct-analysis-text"
          />

          {statusChanged && !flipBlockedReason && (
            <p className="flex items-start gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-400">
              <AlertTriangle size={14} className="flex-shrink-0 mt-px" aria-hidden />
              <span>{flipConsequence(result.status, isLastStep)} Si el operador ya lo había confirmado, volverá a verlo.</span>
            </p>
          )}

          {(error || blocker) && (
            <p role={error ? "alert" : undefined} className={`flex items-start gap-2 text-sm font-semibold ${error ? "text-rose-600 dark:text-rose-400" : "text-amber-700 dark:text-amber-400"}`}>
              <AlertTriangle size={16} className="flex-shrink-0 mt-0.5" aria-hidden />
              {error || blocker}
            </p>
          )}
        </div>

        <div className="px-5 md:px-6 py-4 border-t border-gray-100 dark:border-gray-800 flex-shrink-0 flex gap-3 md:justify-end">
          <button type="button" onClick={onClose}
            className="btn-tap flex-1 md:flex-none md:min-w-[160px] min-h-[52px] px-6 rounded-2xl bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-600 dark:text-gray-300 text-base font-bold touch-manipulation">
            Cancelar
          </button>
          <button onClick={handleSave} disabled={saving || unchanged || !!blocker}
            className="btn-tap flex-[2] md:flex-none md:min-w-[280px] md:px-8 min-h-[52px] bg-indigo-600 hover:bg-indigo-500 active:bg-indigo-700 disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-2xl text-base font-extrabold flex items-center justify-center gap-2 shadow-md shadow-indigo-600/25 touch-manipulation">
            {saving ? <span className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : <ListChecks size={20} aria-hidden />}
            Guardar corrección
          </button>
        </div>
      </div>
    </div>
  );
}

function CorrectResultModal({ step, flipBlockedReason, isLastStep, onClose, onSave }) {
  useUpdateHold();
  const original = String(step.notes || "").trim();
  const [status, setStatus] = useState(step.status);
  const [notes, setNotes] = useState(step.notes || "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const trimmed = notes.trim();
  const statusChanged = status !== step.status;
  const invalid = trimmed.length > MAX_RESULT_LEN || (!statusChanged && trimmed === original);

  const consequence = statusChanged ? flipConsequence(status, isLastStep) : null;

  const handleSave = async () => {
    if (invalid || saving) return;
    setSaving(true);
    setError("");
    try {
      await onSave(step.id, status, trimmed);
      onClose();
    } catch (e) {
      setError(e.response?.data?.error || "No se pudo guardar la corrección");
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 dark:bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-backdrop-in">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="correct-result-title"
        className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700/80 rounded-2xl w-full max-w-sm shadow-2xl overflow-hidden animate-modal-in"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100 dark:border-gray-800">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-widest text-gray-400 dark:text-gray-500 mb-0.5">Corregir paso</p>
            <h3 id="correct-result-title" className="font-bold text-gray-900 dark:text-white text-sm">{step.step_name}</h3>
          </div>
          <button onClick={onClose} aria-label="Cerrar" className="w-11 h-11 flex items-center justify-center rounded-xl text-gray-400 hover:text-gray-700 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors touch-manipulation">
            <X size={20} />
          </button>
        </div>

        <div className="px-5 py-4 space-y-4">
          <fieldset>
            <legend className="text-[10px] font-bold uppercase tracking-widest text-gray-400 dark:text-gray-500 mb-2">Estado del paso</legend>
            <div className="grid grid-cols-2 gap-2" role="radiogroup">
              {VERDICT_OPTIONS.map(({ value, label, Icon, on }) => {
                const selected = status === value;
                const disabled = !!flipBlockedReason && value !== step.status;
                return (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    disabled={disabled}
                    onClick={() => setStatus(value)}
                    className={`btn-tap min-h-[52px] inline-flex items-center justify-center gap-2 rounded-xl border-2 text-sm font-extrabold touch-manipulation transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                      selected
                        ? on
                        : "bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:border-gray-300 dark:hover:border-gray-600"
                    }`}
                  >
                    <Icon size={18} strokeWidth={2.5} />
                    {label}
                  </button>
                );
              })}
            </div>
            {flipBlockedReason ? (
              <p className="mt-2 text-xs text-gray-400 dark:text-gray-500">{flipBlockedReason}</p>
            ) : consequence ? (
              <p className="mt-2 flex items-start gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-400">
                <AlertTriangle size={14} className="flex-shrink-0 mt-px" />
                <span>{consequence} Si el operador ya lo había confirmado, volverá a verlo.</span>
              </p>
            ) : null}
          </fieldset>

          {original && (
            <div>
              <p className="text-[10px] font-bold uppercase tracking-widest text-gray-400 dark:text-gray-500 mb-1.5">Resultado actual</p>
              <p className={`text-sm text-gray-500 dark:text-gray-400 bg-gray-50 dark:bg-gray-800/60 border border-gray-200 dark:border-gray-700 rounded-xl px-3.5 py-2.5 whitespace-pre-wrap break-words ${trimmed !== original ? "line-through decoration-gray-300 dark:decoration-gray-600" : ""}`}>
                {original}
              </p>
            </div>
          )}

          <div>
            <label htmlFor="correct-result-notes" className="text-[10px] font-bold uppercase tracking-widest text-gray-400 dark:text-gray-500 block mb-2">Resultado</label>
            <textarea
              id="correct-result-notes"
              value={notes}
              onChange={e => setNotes(e.target.value)}
              maxLength={MAX_RESULT_LEN}
              rows={3}
              placeholder="Escribe el resultado correcto…"
              className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-white rounded-xl px-3.5 py-2.5 text-base sm:text-sm resize-none focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 placeholder-gray-300 dark:placeholder-gray-600"
            />
          </div>

          {error && (
            <p role="alert" className="flex items-start gap-2 text-sm font-semibold text-rose-600 dark:text-rose-400">
              <AlertTriangle size={16} className="flex-shrink-0 mt-0.5" />
              {error}
            </p>
          )}

          <button onClick={handleSave} disabled={saving || invalid}
            className="btn-tap w-full min-h-[60px] bg-indigo-600 hover:bg-indigo-500 active:bg-indigo-700 disabled:opacity-40 disabled:cursor-not-allowed text-white py-3.5 rounded-2xl text-base font-extrabold flex items-center justify-center gap-2 shadow-md shadow-indigo-600/25 touch-manipulation">
            {saving ? <span className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : <Save size={20} />}
            Guardar corrección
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
  const category = useCategory();
  const { setNavCenter, setNavActions, setNavLeading } = useNavActions();
  const [sample, setSample] = useState(null);
  const [loading, setLoading] = useState(true);
  const [selectedStep, setSelectedStep] = useState(null);
  const [correctingStep, setCorrectingStep] = useState(null);
  // Permiso para editar un ticket completado: { sampleId, token, by, expiresAt }
  const [unlock, setUnlock] = useState(null);
  const [showUnlock, setShowUnlock] = useState(false);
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
  const [reassignMode, setReassignMode] = useState(null); // "reassign" | "release" | null

  useEffect(() => {
    axios.get("/api/users/analysts").then(r => setAnalysts((r.data || []).map(a => ({
      ...a,
      name: shortPersonName(a.name),
    })))).catch(() => {});
  }, []);

  const fetchSample = useCallback(async () => {
    setLoading(true);
    try {
      const res = await axios.get(category.api(`/samples/${id}`));
      setSample(res.data);
    } catch { navigate(category.dashboardPath); }
    finally { setLoading(false); }
  }, [id, navigate, category]);

  const fetchPhaseSamples = useCallback(async () => {
    try {
      const res = await axios.get(category.api(`/samples/${id}/phases`));
      setPhaseSamples(Array.isArray(res.data) ? res.data : []);
    } catch { setPhaseSamples([]); }
  }, [id, category]);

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
    setNavLeading(
      <button
        type="button"
        onClick={() => {
          if (window.history.length > 1) navigate(-1);
          else navigate(category.dashboardPath);
        }}
        className="p-2 rounded-lg text-gray-500 dark:text-gray-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/30 transition-all"
        title="Atrás"
      >
        <ArrowLeft size={16} strokeWidth={2.5} />
      </button>
    );
    return () => {
      setNavCenter(null);
      setNavLeading(null);
    };
  }, [setNavCenter, setNavLeading, navigate, category]);

  // Acciones de muestra en la navbar (derecha)
  useEffect(() => {
    if (!sample) {
      setNavActions(null);
      return () => setNavActions(null);
    }

    const canEdit = user?.role === "admin" || user?.role === "analyst";

    const btn =
      "p-2 rounded-lg text-gray-400 hover:text-gray-700 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-gray-800 transition-all";

    setNavActions(
      <div className="flex items-center gap-0.5">
        {canEdit && sample.status !== "completed" && sample.status !== "cancelled" && (
          <>
            <button
              type="button"
              onClick={() => setReassignMode("reassign")}
              title="Reasignar a otro analista"
              className={`${btn} hover:text-indigo-600 dark:hover:text-indigo-400`}
            >
              <UserRoundCog size={15} />
            </button>
            {sample.assigned_to != null && (
              <button
                type="button"
                onClick={() => setReassignMode("release")}
                title="Soltar al dashboard (sin asignar)"
                className={`${btn} hover:text-amber-600 dark:hover:text-amber-400`}
              >
                <LayoutDashboard size={15} />
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowCancel(true)}
              title="Cancelar muestra"
              className={`${btn} hover:text-zinc-600 dark:hover:text-zinc-300`}
            >
              <Ban size={15} />
            </button>
          </>
        )}
        {user?.role === "admin" && (
          <>
            <Link
              to={category.samplePath(id, "/history")}
              title="Historial"
              className={`${btn} hover:text-indigo-500`}
            >
              <History size={15} />
            </Link>
            {sample.status !== "completed" && sample.status !== "cancelled" && (
              <button
                type="button"
                onClick={() => setShowDelete(true)}
                title="Eliminar"
                className={`${btn} hover:text-red-500`}
              >
                <Trash2 size={15} />
              </button>
            )}
          </>
        )}
        <Link
          to={category.basePath}
          className={btn}
          title="Ver estado público"
        >
          <Globe size={16} />
        </Link>
      </div>
    );

    return () => setNavActions(null);
  }, [sample, user, id, setNavActions, category]);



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


  const unlockActive = !!unlock && Number(unlock.sampleId) === Number(sample?.id);
  const unlockHeaders = unlockActive ? { headers: { "X-Unlock-Token": unlock.token } } : undefined;

  useEffect(() => {
    if (!unlock) return undefined;
    const timer = setTimeout(() => setUnlock(null), Math.max(0, new Date(unlock.expiresAt) - Date.now()));
    return () => clearTimeout(timer);
  }, [unlock]);

  const handleUnlock = async (pin) => {
    const res = await axios.post(category.api(`/samples/${id}/unlock`), { pin });
    setUnlock({ sampleId: sample.id, token: res.data.token, by: res.data.unlocked_by?.name, expiresAt: res.data.expires_at });
  };

  const handleUpdateStep = async (stepId, status, notes, analystId = null, resultadoPorcentaje = null) => {
    try {
      const updatedStep = sample.steps.find(s => s.id === stepId);
      if (status === "passed" && updatedStep?.step_name === "Entrega") {
        const tomaStep = sample.steps.find(s => s.step_name === "Toma de muestra");
        if (tomaStep && tomaStep.status !== "passed") {
          await axios.put(category.api(`/samples/${id}/steps/${tomaStep.id}`), { status: "passed", notes: null });
        }
      }
      const res = await axios.put(category.api(`/samples/${id}/steps/${stepId}`), { status, notes, resultado_porcentaje: resultadoPorcentaje }, unlockHeaders);

      // Asignación solo al llegar a Análisis (Ingreso/Entrega quedan libres)
      const stepKey = String(updatedStep?.step_name || "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase();
      const isAnalisis = stepKey.includes("analisis");
      if (isAnalisis) {
        // El analista toma el ticket en el backend al actualizar Análisis; el admin elige a quién asignarlo
        if (user?.role === "admin" && analystId) {
          await axios.put(category.api(`/samples/${id}`), { assigned_to: analystId });
        }
      }

      if (res.data?.resultadoEnviado) setShowApprovalPending(true);
      await fetchSample();
      await fetchPhaseSamples();
    } catch (e) {
      window.alert(e.response?.data?.error || "No se pudo actualizar el paso");
      throw e;
    }
  };

  const handleCorrectResult = async (stepId, status, notes) => {
    try {
      await axios.put(category.api(`/samples/${id}/steps/${stepId}/correct`), { status, notes }, unlockHeaders);
    } catch (e) {
      if (e.response?.status === 423) setUnlock(null);
      throw e;
    }
    await fetchSample();
    await fetchPhaseSamples();
  };

  /** Solo se voltea Aprobado ↔ Fallido en el último paso decidido de la etapa vigente (mismo criterio que el backend). */
  const correctionContext = (step) => {
    const steps = sample?.steps || [];
    const order = steps.find((s) => s.id === step.id)?.order_index ?? step.order_index;
    const decidedAfter = steps.find(
      (s) => s.order_index > order && s.status !== "pending" && s.status !== "in_progress"
    );
    const laterPhase = orderedPhases.some((p) => Number(p.fase || 1) > Number(sample?.fase || 1));
    return {
      isLastStep: !steps.some((s) => s.order_index > order),
      flipBlockedReason: decidedAfter
        ? `Para cambiar el estado, primero corrige «${decidedAfter.step_name}».`
        : laterPhase
          ? "La orden ya tiene una etapa posterior; solo se puede corregir el texto."
          : null,
    };
  };

  const handleEnviarResultado = async () => {
    setSending(true);
    try {
      await axios.post(category.api(`/samples/${id}/completar`));
      await fetchSample();
      await fetchPhaseSamples();
      setShowApprovalPending(true);
    } catch (e) {
      window.alert(e.response?.data?.error || "No se pudo completar la muestra");
    } finally { setSending(false); }
  };

  const handleDelete = async () => {
    setDeleting(true);
    await axios.delete(category.api(`/samples/${id}`));
    navigate(category.dashboardPath);
  };

  const handleRetry = async () => {
    setRetrying(true);
    try {
      await axios.post(category.api(`/samples/${id}/retry`));
      await fetchSample();
      await fetchPhaseSamples();
      setShowRetry(false);
    } catch (e) {
      window.alert(e.response?.data?.error || "No se pudo reintentar");
    } finally { setRetrying(false); }
  };

  const handleCancel = async () => {
    setCancelling(true);
    try {
      await axios.post(category.api(`/samples/${id}/cancel`));
      await fetchSample();
      await fetchPhaseSamples();
      setShowCancel(false);
    } catch (e) {
      window.alert(e.response?.data?.error || "No se pudo cancelar");
    } finally { setCancelling(false); }
  };

  const handleUncancel = async () => {
    setUncancelling(true);
    try {
      await axios.post(category.api(`/samples/${id}/uncancel`));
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
  // Cualquier analista trabaja cualquier ticket; al avanzar Análisis el ticket pasa a quien actúa
  const canEditFlow = user?.role === "admin" || user?.role === "analyst";

  return (
    <div className="flex flex-col lg:flex-row gap-4 p-3 lg:p-4 items-start">

      {/* ══ Left column ══ */}
      <div className="w-full flex-1 min-w-0 flex flex-col gap-3">

        {/* ── Header card ── */}
        <div className="relative bg-white/80 dark:bg-gray-900/85 border border-gray-200/80 dark:border-gray-800 rounded-2xl overflow-hidden shadow-sm dark:shadow-none backdrop-blur-sm">
          {/* Imagen de fondo (cubre header + meta, sin hueco blanco arriba) */}
          <img
            src="/bk-analyst-muestra.png"
            alt=""
            aria-hidden
            className="pointer-events-none absolute right-0 hidden sm:block w-[460px] h-[360px] object-cover select-none"
            style={{ top: "-90px", objectPosition: "100% 100%" }}
          />
          <div
            className="absolute top-0 right-0 hidden sm:block w-[480px] h-[280px] pointer-events-none bg-gradient-to-r from-white via-white/70 to-transparent dark:from-gray-900 dark:via-gray-900/70 dark:to-transparent"
            aria-hidden
          />

          {/* Cabecera */}
          <div className="relative z-10 px-5 sm:px-6 py-4 bg-transparent">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2.5 flex-wrap mb-2">
                  <span className="inline-flex items-center px-3.5 py-1.5 rounded-lg text-sm font-bold bg-indigo-50/90 text-indigo-700 border border-indigo-200/80 backdrop-blur-sm">
                    {category.hasOrders === false ? category.label : `Etapa ${sample.fase || 1}`}
                  </span>
                  {sample.attempt > 1 && (
                    <span className="inline-flex items-center px-3.5 py-1.5 rounded-lg text-sm font-bold bg-orange-50/90 text-orange-600 border border-orange-200/80 backdrop-blur-sm">
                      Intento #{sample.attempt}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-4 sm:gap-5">
                  <p className="font-mono font-black text-4xl sm:text-[2.75rem] text-indigo-600 dark:text-indigo-400 tracking-tight leading-none select-none flex-shrink-0">
                    #{sample.ticket || sample.id}
                  </p>
                  <div className="w-px self-stretch bg-slate-200/80 dark:bg-gray-700 min-h-[2.25rem] flex-shrink-0" aria-hidden />
                  <div className="min-w-0">
                    <p className="font-mono text-sm font-semibold text-slate-500 dark:text-gray-400 tracking-tight truncate leading-tight">
                      {sample.codigo_orden || sample.code}
                    </p>
                    <h1 className="text-lg sm:text-xl font-black text-slate-800 dark:text-white leading-tight tracking-tight truncate mt-0.5">
                      {sample.nombre_material || sample.product_name}
                    </h1>
                  </div>
                </div>
              </div>

              {/* Chip de estado */}
              <div className="flex-shrink-0 flex items-center gap-2 sm:mr-[380px]">
                {canEditFlow && sample.status === "rejected" && (
                  <button
                    type="button"
                    onClick={() => setShowRetry(true)}
                    title="Reintentar"
                    className="inline-flex items-center gap-2 font-semibold rounded-full border px-3.5 py-1.5 text-sm bg-amber-50/90 dark:bg-amber-950 border-amber-300 dark:border-amber-600 text-amber-700 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50 active:scale-[0.98] transition-all backdrop-blur-sm"
                  >
                    <RotateCcw size={14} strokeWidth={2.25} />
                    Reintentar
                  </button>
                )}
                {sample.status === "cancelled" && user?.role === "admin" && (
                  <button
                    type="button"
                    onClick={() => setShowUncancel(true)}
                    title="Reactivar muestra"
                    className="inline-flex items-center gap-2 font-semibold rounded-full border px-3.5 py-1.5 text-sm bg-indigo-50/90 dark:bg-indigo-950 border-indigo-300 dark:border-indigo-600 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 active:scale-[0.98] transition-all backdrop-blur-sm"
                  >
                    <RotateCcw size={14} strokeWidth={2.25} />
                    Reactivar
                  </button>
                )}
                <span
                  key={sample.status}
                  className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm font-semibold shadow-sm ui-transition animate-chip-in ${
                    sample.status === "in_progress"
                      ? "bg-blue-50 dark:bg-blue-950/50 border-blue-200 dark:border-blue-800 text-blue-600 dark:text-blue-400"
                      : sample.status === "completed"
                        ? "bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400"
                        : sample.status === "rejected"
                          ? "bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400"
                          : sample.status === "cancelled"
                            ? "bg-zinc-50 dark:bg-zinc-900/50 border-zinc-200 dark:border-zinc-700 text-zinc-500 dark:text-zinc-400"
                            : "bg-slate-50 dark:bg-slate-900/50 border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400"
                  }`}
                >
                  {sample.status === "pending" && (
                    <Clock size={14} className="flex-shrink-0" strokeWidth={2.5} />
                  )}
                  {sample.status === "in_progress" && (
                    <Loader2 size={14} className="animate-spin flex-shrink-0" strokeWidth={2.5} />
                  )}
                  {sample.status === "completed" && <CheckCircle2 size={14} className="flex-shrink-0" strokeWidth={2.5} />}
                  {sample.status === "rejected" && <XCircle size={14} className="flex-shrink-0" strokeWidth={2.5} />}
                  {sample.status === "cancelled" && (
                    <Ban size={14} className="flex-shrink-0" strokeWidth={2.5} />
                  )}
                  {{
                    pending: "Pendiente",
                    in_progress: "En Proceso",
                    completed: "Completado",
                    rejected: "Rechazado",
                    cancelled: "Cancelado",
                  }[sample.status] || sample.status}
                </span>
              </div>
            </div>
          </div>

          {/* Meta bar — semitransparente */}
          <div className="relative z-10 px-4 sm:px-5 py-3.5 bg-white/55 dark:bg-gray-900/55 backdrop-blur-md border-t border-white/40 dark:border-gray-700/50">
            <div className="flex flex-col sm:flex-row sm:items-stretch sm:divide-x sm:divide-slate-200/70 dark:sm:divide-gray-700/70 gap-3 sm:gap-0">
              {[
                {
                  key: "fecha",
                  Icon: Calendar,
                  label: "Fecha y hora",
                  value: fmtDateTime(sample.created_at) || "—",
                },
                {
                  key: "turno",
                  Icon: Clock,
                  label: "Turno",
                  value: sample.grupo_turno || "—",
                },
                {
                  key: "reactor",
                  Icon: FlaskConical,
                  label: category.equipoLabel || "Reactor",
                  value: reactorShortLabel(sample),
                  title: sample.nombre_reactor || sample.codigo_reactor || undefined,
                },
                {
                  key: "operador",
                  Icon: User,
                  label: "Operador",
                  value: solicitanteLabel(sample) || "—",
                },
                {
                  key: "analista",
                  Icon: Users,
                  label: "Analista",
                  value: sample.assigned_name
                    ? shortPersonName(sample.assigned_name)
                    : "Sin asignar",
                },
              ].map(({ key, Icon, label, value, title }) => (
                <div
                  key={key}
                  className="min-w-0 flex-1 flex items-center gap-2.5 sm:px-3 first:sm:pl-0 last:sm:pr-0"
                >
                  <div className="w-9 h-9 rounded-xl bg-indigo-50/80 dark:bg-indigo-950/40 flex items-center justify-center flex-shrink-0 backdrop-blur-sm">
                    <Icon size={16} className="text-indigo-600 dark:text-indigo-400" strokeWidth={2.25} />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[10px] font-medium text-slate-400 dark:text-gray-500 leading-none mb-1">
                      {label}
                    </p>
                    <p
                      className="text-sm font-bold text-slate-800 dark:text-white leading-snug truncate"
                      title={title || String(value)}
                    >
                      {value}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Comentario */}
          <div className="relative z-10 px-5 py-4 border-t border-white/40 dark:border-gray-700/50 bg-white/70 dark:bg-gray-900/70 backdrop-blur-sm">
            <p className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-blue-600 dark:text-blue-400 mb-2">
              <MessageSquare size={12} strokeWidth={2.5} />
              Comentario del Operador
            </p>
            <div className="rounded-xl border border-slate-200/80 dark:border-gray-700 bg-white/60 dark:bg-gray-800/50 backdrop-blur-sm px-3.5 py-3 min-h-[52px]">
              {sample.comentarios?.trim() ? (
                <p className="text-sm text-slate-700 dark:text-gray-200 leading-relaxed whitespace-pre-wrap font-medium">
                  {sample.comentarios.trim()}
                </p>
              ) : (
                <p className="text-sm text-slate-400 dark:text-gray-500 italic">Sin comentario</p>
              )}
            </div>
          </div>
        </div>

        {/* ── Panel de pasos ── */}
        <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl overflow-hidden shadow-sm dark:shadow-none">

          {/* Steps header */}
          <div className="px-5 py-4 border-b border-gray-100 dark:border-gray-800 flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-base font-black text-slate-800 dark:text-white tracking-tight">
                Control de Calidad
              </h2>
              <p className="text-[11px] text-slate-400 dark:text-gray-500 mt-0.5">
                Proceso de análisis y aprobación de la muestra
              </p>
            </div>
            <div className="flex items-center gap-2 flex-wrap justify-end">
              {orderedPhases.length > 1
                ? orderedPhases.map((phase) => {
                    const phaseStatus = getPhaseUiStatus(phase.status);
                    const ui = PHASE_STATUS_UI[phaseStatus] || PHASE_STATUS_UI.pending;
                    const isSelected = selectedPhase?.id === phase.id;
                    return (
                      <button
                        key={phase.id}
                        type="button"
                        onClick={() => setSelectedPhaseId(phase.id)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-[11px] font-bold transition-all ${
                          isSelected
                            ? "border-blue-300 dark:border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300"
                            : "border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-600 dark:text-gray-300 hover:border-blue-200 dark:hover:border-blue-700"
                        }`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${ui.dot} ${phaseStatus === "in_progress" ? "animate-pulse" : ""}`} />
                        Etapa {phase.fase || 1}
                        <span className={`font-medium ${ui.text}`}>· {ui.label}</span>
                      </button>
                    );
                  })
                : selectedPhase && (() => {
                    const phaseStatus = getPhaseUiStatus(selectedPhase.status);
                    const ui = PHASE_STATUS_UI[phaseStatus] || PHASE_STATUS_UI.pending;
                    return (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-blue-200 dark:border-blue-800 bg-white dark:bg-gray-900 text-[11px] font-bold text-blue-700 dark:text-blue-300">
                        <span className={`w-1.5 h-1.5 rounded-full ${ui.dot} ${phaseStatus === "in_progress" ? "animate-pulse" : ""}`} />
                        {category.hasOrders === false ? ui.label : `Etapa ${selectedPhase.fase || 1} · ${ui.label}`}
                      </span>
                    );
                  })()}
              <span className="inline-flex items-center px-3 py-1.5 rounded-full bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-100 dark:border-indigo-800/50 text-[11px] font-bold tabular-nums text-indigo-600 dark:text-indigo-400">
                {completedSteps}/{processPhases.length} pasos completados
              </span>
            </div>
          </div>

          <div className="p-5">
            {canEditFlow && sample.status === "completed" && selectedPhase?.id === sample.id && (
              unlockActive ? (
                <div role="status" className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/30 px-3.5 py-2.5">
                  <Unlock size={18} className="flex-shrink-0 text-amber-600 dark:text-amber-400" aria-hidden />
                  <p className="min-w-0 flex-1 basis-48 text-sm text-amber-900 dark:text-amber-200">
                    <span className="font-bold">Edición desbloqueada</span>
                    {unlock.by ? ` por ${shortPersonName(unlock.by)}` : ""} hasta las{" "}
                    {new Date(unlock.expiresAt).toLocaleTimeString("es-MX", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "America/Mexico_City" })}
                  </p>
                  <button
                    type="button"
                    onClick={() => setUnlock(null)}
                    className="btn-tap min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-gray-900 px-3 text-xs font-bold text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/40 touch-manipulation"
                  >
                    <Lock size={14} aria-hidden /> Bloquear
                  </button>
                </div>
              ) : (
                <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-slate-200 dark:border-gray-700 bg-slate-50 dark:bg-gray-800/50 px-3.5 py-2.5">
                  <span className="flex-shrink-0 w-9 h-9 rounded-lg bg-white dark:bg-gray-900 border border-slate-200 dark:border-gray-700 flex items-center justify-center" aria-hidden>
                    <Lock size={16} className="text-slate-500 dark:text-gray-400" />
                  </span>
                  <p className="min-w-0 flex-1 basis-48 text-sm text-slate-600 dark:text-gray-300">
                    <span className="font-bold text-slate-800 dark:text-gray-100">Ticket completado.</span> Puedes consultarlo; para editarlo desbloquéalo con el PIN de un analista.
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowUnlock(true)}
                    className="btn-tap min-h-[40px] inline-flex items-center gap-2 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-gray-900 px-4 text-sm font-bold text-indigo-700 dark:text-indigo-300 shadow-sm hover:bg-indigo-50 hover:border-indigo-300 dark:hover:bg-indigo-950/40 transition-colors touch-manipulation"
                  >
                    <Unlock size={15} aria-hidden /> Desbloquear
                  </button>
                </div>
              )
            )}

            {/* StepTracker */}
            <StepTracker
              editLocked={sample.status === "completed" && !unlockActive}
              onUnlock={() => setShowUnlock(true)}
              steps={(selectedPhase?.steps || []).filter(s => s.step_name !== "Toma de muestra")}
              onUpdateStep={(stepId, status) => {
                if (!canEditFlow) return;
                if (!selectedPhase || selectedPhase.id !== sample.id) return;
                const step = sample.steps.find(s => s.id === stepId);
                if (step.status === "failed" && status === "pending") {
                  setShowRetry(true);
                  return;
                }
                // Entrega: sin comentarios — aplicar estado directo
                const stepKey = String(step.step_name || "")
                  .normalize("NFD")
                  .replace(/[\u0300-\u036f]/g, "")
                  .toLowerCase();
                if (stepKey.includes("entrega")) {
                  handleUpdateStep(stepId, status, null);
                  return;
                }
                setSelectedStep({ ...step, originalStatus: step.status, newStatus: status });
              }}
              onCorrectStep={
                canEditFlow && !sample.orden_sellada && selectedPhase?.id === sample.id
                  ? (step) => setCorrectingStep(step)
                  : undefined
              }
              readOnly={
                !canEditFlow ||
                selectedPhase?.id !== sample.id ||
                sample.status === "cancelled"
              }
            />

            {/* Botón Enviar resultado */}
            {(() => {
              const visibleSteps = (sample?.steps || []).filter(s => s.step_name !== "Toma de muestra");
              const allPassed = visibleSteps.length > 0 && visibleSteps.every(s => s.status === "passed" || s.status === "skipped");
              const canSend = canEditFlow && allPassed && sample.status !== "completed" && sample.status !== "cancelled" && selectedPhase?.id === sample.id;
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

        {selectedPhase && (
          <TicketEditsCard
            sampleId={selectedPhase.id}
            refreshKey={ticketEditKey(selectedPhase.id === sample.id ? sample : selectedPhase)}
          />
        )}

        {selectedPhase && (
          <AttemptsCard
            key={selectedPhase.id}
            sample={selectedPhase.id === sample.id ? sample : selectedPhase}
            faseNum={selectedPhase.fase || 1}
          />
        )}

      </div>{/* end left column */}

      {/* ══ Right column: Chat ══ */}
      <div className="w-full lg:w-80 xl:w-96 flex-shrink-0 flex flex-col h-[40vh] sm:h-[48vh] lg:h-[calc(100vh-5.5rem-var(--osk-height,0px))] lg:sticky lg:top-4 overflow-hidden">
        <ChatPanel
          sampleId={id}
          sampleCode={sample.codigo_orden || sample.code}
          senderName={shortPersonName(user?.name)}
          senderRole={user?.role}
        />
      </div>

      {/* ══ Modals ══ */}

      {selectedStep && canEditFlow && usesParamResults(selectedStep.step_name) && (
        <AnalysisResultModal
          step={selectedStep}
          material={sample.codigo_material || sample.batch}
          analysts={user?.role === "admin" ? analysts : []}
          onClose={() => setSelectedStep(null)}
          onSave={handleUpdateStep}
        />
      )}

      {selectedStep && canEditFlow && !usesParamResults(selectedStep.step_name) && (
        <StepNotesModal
          step={{ ...selectedStep, status: selectedStep.newStatus || selectedStep.status, originalStatus: selectedStep.originalStatus || selectedStep.status }}
          onClose={() => setSelectedStep(null)}
          onSave={handleUpdateStep}
          analysts={
            selectedStep.step_name === "Análisis" && user?.role === "admin"
              ? analysts
              : []
          }
        />
      )}


      {correctingStep && canEditFlow && usesParamResults(correctingStep.step_name) && (
        <CorrectAnalysisModal
          step={correctingStep}
          material={sample.codigo_material || sample.batch}
          {...correctionContext(correctingStep)}
          onClose={() => setCorrectingStep(null)}
          onSave={handleCorrectResult}
        />
      )}

      {correctingStep && canEditFlow && !usesParamResults(correctingStep.step_name) && (
        <CorrectResultModal
          step={correctingStep}
          {...correctionContext(correctingStep)}
          onClose={() => setCorrectingStep(null)}
          onSave={handleCorrectResult}
        />
      )}

      {showUnlock && canEditFlow && (
        <UnlockEditModal
          ticketLabel={`#${sample.ticket || sample.id}`}
          onClose={() => setShowUnlock(false)}
          onUnlock={handleUnlock}
        />
      )}

      {reassignMode && (
        <ReassignModal
          mode={reassignMode}
          samples={[sample]}
          initialSelectedIds={[sample.id]}
          analysts={analysts}
          currentUserId={user?.id}
          onClose={() => setReassignMode(null)}
          onDone={async () => {
            await fetchSample();
            await fetchPhaseSamples();
            navigate(category.dashboardPath);
          }}
        />
      )}

      {/* Resultado enviado */}
      {showApprovalPending && (
        <div className="fixed inset-0 bg-black/60 dark:bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-backdrop-in">
          <div className="bg-white dark:bg-gray-900 border border-emerald-200 dark:border-emerald-800/50 rounded-2xl w-full max-w-sm shadow-2xl overflow-hidden animate-modal-in">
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
              <button onClick={() => { setShowApprovalPending(false); navigate(category.dashboardPath); }}
                className="w-full bg-emerald-600 hover:bg-emerald-500 text-white py-2.5 rounded-xl text-sm font-bold transition-all">
                Volver al dashboard
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Retry */}
      {showRetry && (
        <div className="fixed inset-0 bg-black/50 dark:bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-backdrop-in">
          <div className="bg-white dark:bg-gray-900 border border-amber-200 dark:border-amber-700/50 rounded-2xl w-full max-w-sm shadow-2xl overflow-hidden animate-modal-in" onClick={e => e.stopPropagation()}>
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
        <div className="fixed inset-0 bg-black/50 dark:bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-backdrop-in">
          <div className="bg-white dark:bg-gray-900 border border-zinc-200 dark:border-zinc-700/50 rounded-2xl w-full max-w-sm shadow-2xl overflow-hidden animate-modal-in" onClick={e => e.stopPropagation()}>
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
        <div className="fixed inset-0 bg-black/50 dark:bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-backdrop-in">
          <div className="bg-white dark:bg-gray-900 border border-indigo-200 dark:border-indigo-800/50 rounded-2xl w-full max-w-sm shadow-2xl overflow-hidden animate-modal-in" onClick={e => e.stopPropagation()}>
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
        <div className="fixed inset-0 bg-black/50 dark:bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-backdrop-in">
          <div className="bg-white dark:bg-gray-900 border border-red-200 dark:border-red-800/50 rounded-2xl w-full max-w-sm shadow-2xl overflow-hidden animate-modal-in" onClick={e => e.stopPropagation()}>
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
