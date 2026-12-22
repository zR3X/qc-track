import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import { Link, useLocation, useParams, useSearchParams } from "react-router-dom";
import axios from "axios";
import {
  FlaskConical, AlertCircle, AlertTriangle,
  X, Plus, Pin, MessageSquare,
  Check, Clock, Loader, SkipForward, User, History, ChevronDown,
  CheckCircle2, XCircle, Archive, Factory, Columns3, RefreshCw, MoreVertical, Minus, PencilLine, Trash2, Lock, Eye,
} from "lucide-react";
import { PT_ENABLED } from "../config/featureFlags";
import { tankPlantFor, opPlantFor, backPathFrom } from "../lib/tank-plants";
import PlantTankSwitch from "../components/PlantTankSwitch";
import EditTicketModal from "../components/EditTicketModal";
import DeleteTicketModal from "../components/DeleteTicketModal";
import MicroRequestModal from "../components/MicroRequestModal";
import { isTicketEditable } from "../lib/ticket-edit";
import SearchBar from "../components/SearchBar";
import { getSocket } from "../lib/socket";
import { createLatest, createLiveSync } from "../lib/live-sync";
import { SampleGridCard, HIDDEN_STEPS } from "../components/SampleGridCard";
import ChatPanel from "../components/ChatPanel";
import SampleRowModal from "../components/SampleRowModal";
import AnalysisResultView from "../components/AnalysisResultView";
import PlantTitle, { PlantDetail, splitPlantName } from "../components/PlantTitle";
import { usesParamResults } from "../lib/analysis-results";
import { useTheme } from "../context/ThemeContext";
import { useToast, ToastContainer } from "../components/Toast";
import { fmtDate, fmtTime } from "../utils/date";
import { usePlantPresence } from "../hooks/usePlantPresence";
import { useUpdateHold } from "../hooks/useAppUpdate";
import { useMicroAccess } from "../hooks/useMicroAccess";
import { useStepAlerts } from "../hooks/useStepAlerts";
import { clearMicroAccess } from "../lib/micro-access";
import { useCategory } from "../context/CategoryContext";
import { useDataEpochSync } from "../hooks/useDataEpochSync";
import { fetchServerDismissed, persistDismissed, sameIdSet } from "../lib/dismissed-sync";
import { PUBLIC_NAV_LOGO } from "../lib/publicNavbar";
import PlantBreadcrumb from "../components/PlantBreadcrumb";
import { plantLabel } from "../lib/plant-names";
import { orderStagesInPlant } from "../lib/order-stages";

const PAGE_SIZE = 20;
const NAV_GROUP = "flex items-center h-10 p-0.5 gap-0.5 rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900";
const NAV_GROUP_BTN = "flex items-center justify-center w-9 h-9 rounded-[9px] text-slate-500 dark:text-gray-400 hover:bg-slate-100 dark:hover:bg-gray-800 hover:text-slate-700 dark:hover:text-gray-200 active:scale-95 transition-all";
const NAV_GROUP_SEP = "w-px h-5 bg-slate-200 dark:bg-gray-700";
const AUTO_HIDE_AFTER_HOURS = 24;
const RECENT_DISMISS_MS = 15000;
const ZOOM_KEY = "qc_ordenes_zoom";
const ZOOM_MIN = 0.75;
const ZOOM_MAX = 1.5;
const ZOOM_STEP = 0.1;

function readZoom() {
  try {
    const v = parseFloat(localStorage.getItem(ZOOM_KEY));
    if (Number.isFinite(v) && v >= ZOOM_MIN && v <= ZOOM_MAX) return Math.round(v * 10) / 10;
  } catch {}
  return 1;
}

/** Destello de 3 rayitas que apuntan a la derecha (va a la izquierda del elemento). `flip` lo refleja. */
function Sparks({ flip = false, className = "" }) {
  return (
    <svg
      viewBox="0 0 24 32"
      width="24"
      height="32"
      aria-hidden="true"
      className={`text-indigo-400/80 dark:text-indigo-400/60 ${flip ? "-scale-x-100" : ""} ${className}`}
    >
      <g stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
        <line x1="4" y1="6" x2="12" y2="10" />
        <line x1="4" y1="16" x2="16" y2="16" />
        <line x1="4" y1="26" x2="12" y2="22" />
      </g>
    </svg>
  );
}

/** Fondo del modal de ticket creado (imagen en claro, degradado en oscuro). */
function TicketModalDecor() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      <img
        src="/bk-modal-ticket.webp"
        alt=""
        width={1312}
        height={1199}
        loading="lazy"
        decoding="async"
        className="absolute inset-0 w-full h-full object-cover object-center dark:hidden"
      />
      <div className="absolute inset-0 hidden dark:block bg-gradient-to-br from-indigo-950/30 via-gray-900 to-violet-950/20" />
    </div>
  );
}

const INPUT_CLS = "w-full bg-gray-50 dark:bg-gray-800 border border-gray-300 dark:border-gray-700 text-gray-900 dark:text-white rounded-xl px-3 py-3 text-base focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 transition-all placeholder-gray-400 dark:placeholder-gray-600 disabled:opacity-50";
const LABEL_CLS = "block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1";

const STEPS = [
  { label: "Turno y Empleado" },
  { label: "Material" },
];

const STEP_DOT = {
  passed:      "bg-green-500",
  failed:      "bg-red-500",
  in_progress: "bg-blue-500",
  skipped:     "bg-yellow-400",
  pending:     "bg-gray-200 dark:bg-gray-700",
};

function StepIndicator({ current }) {
  return (
    <div className="flex items-center gap-0 mb-6">
      {STEPS.map((s, i) => (
        <div key={i} className="flex items-center flex-1 last:flex-none">
          <div className="flex flex-col items-center gap-1.5">
            <div className={`w-10 h-10 rounded-full flex items-center justify-center text-base font-bold transition-all ${
              i < current ? "bg-indigo-600 text-white" :
              i === current ? "bg-indigo-600 text-white ring-4 ring-indigo-100 dark:ring-indigo-900/40" :
              "bg-gray-100 dark:bg-gray-800 text-gray-400 dark:text-gray-600"
            }`}>
              {i < current ? "✓" : i + 1}
            </div>
            <span className={`text-xs font-semibold whitespace-nowrap ${i === current ? "text-indigo-600 dark:text-indigo-400" : "text-gray-400 dark:text-gray-600"}`}>
              {s.label}
            </span>
          </div>
          {i < STEPS.length - 1 && (
            <div className={`flex-1 h-0.5 mx-1 mb-5 transition-all ${i < current ? "bg-indigo-500" : "bg-gray-200 dark:bg-gray-700"}`} />
          )}
        </div>
      ))}
    </div>
  );
}

const ESTADO_ETAPA = {
  pending: "Pendiente", in_progress: "En proceso", completed: "Completada", rejected: "Rechazada", cancelled: "Cancelada",
};
const ESTADOS_ACTIVOS = new Set(["pending", "in_progress"]);
const PLANTAS_ORDEN_LIBRE = ["ENVASADOS"];

function latestPhase(list) {
  return list.reduce((a, b) => {
    const fa = Number(a.fase || 1);
    const fb = Number(b.fase || 1);
    if (fa !== fb) return fa >= fb ? a : b;
    return Number(a.id) >= Number(b.id) ? a : b;
  });
}

function samePlant(a, b) {
  return String(a || "").trim().toUpperCase() === String(b || "").trim().toUpperCase();
}

function OrdenOtraPlantaAviso({ sample, bloquea, onView }) {
  const activa = ESTADOS_ACTIVOS.has(sample.status);
  const fase = Number(sample.fase || 1);
  const { detail } = splitPlantName(sample.planta || "");
  const planta = sample.planta
    ? `${plantLabel(sample.planta)}${detail ? ` (${detail})` : ""}`
    : "otra planta";
  const detalle = [
    `Ticket #${sample.ticket || sample.id}`,
    `Etapa ${fase}`,
    ESTADO_ETAPA[sample.status] || sample.status,
    sample.nombre_reactor || sample.codigo_reactor,
  ].filter(Boolean).join(" · ");
  return (
    <div
      role="alert"
      className={`rounded-xl border px-4 py-3 ${
        bloquea
          ? "bg-red-50 dark:bg-red-950/30 border-red-300 dark:border-red-700/60 text-red-700 dark:text-red-400"
          : "bg-amber-50 dark:bg-amber-950/30 border-amber-300 dark:border-amber-700/60 text-amber-800 dark:text-amber-300"
      }`}
    >
      <div className="flex items-start gap-2.5">
        <AlertTriangle size={16} className="flex-shrink-0 mt-0.5" />
        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold">
            {!bloquea
              ? `Esta orden se canceló en ${planta}`
              : activa ? `Orden en curso en ${planta}` : `Orden ya registrada en ${planta}`}
          </p>
          <p className="text-[11px] mt-0.5 font-semibold opacity-90 truncate" title={detalle}>{detalle}</p>
          {(sample.nombre_material || sample.product_name) && (
            <p className="text-[11px] opacity-80 truncate">{sample.nombre_material || sample.product_name}</p>
          )}
          <p className="text-[11px] mt-1.5 leading-relaxed">
            {bloquea
              ? <>No se puede registrar en otra planta. <strong>Verifica el número de orden.</strong></>
              : <>Verifica el número de orden. Si continúas, se registrará como <strong>Etapa {fase + 1}</strong> con el mismo ticket.</>}
          </p>
        </div>
        <button
          type="button"
          onClick={onView}
          className="flex-shrink-0 text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
        >
          Ver →
        </button>
      </div>
    </div>
  );
}

function NewSampleModal({ onClose, onCreated, samples = [], onViewSample, initialCodigoOrden = "", initialPlanta = "" }) {
  const category = useCategory();
  const hasOrders = category.hasOrders !== false;
  const equipoLabel = category.equipoLabel || "Reactor";
  const [step, setStep] = useState(0);
  const [createdSample, setCreatedSample] = useState(null);
  useUpdateHold(!createdSample);
  const [form, setForm] = useState({
    product_name: "", batch: "", description: "",
    grupo_turno: "", codigo_orden: initialCodigoOrden,
    numero_empleado: "", nombre_empleado: "", apellido_empleado: "",
    planta: initialPlanta, codigo_reactor: "", nombre_reactor: "",
    codigo_material: "", nombre_material: "",
    fases: "", comentarios: "",
  });
  const [plantas, setPlantas] = useState([]);
  const [reactores, setReactores] = useState([]);
  const [reactorQuery, setReactorQuery] = useState("");
  const [reactorOpen, setReactorOpen] = useState(false);
  const reactorRef = useRef(null);
  const ordenInputRef = useRef(null);
  const empleadoInputRef = useRef(null);
  const reactorInputRef = useRef(null);
  const materialInputRef = useRef(null);
  const comentariosRef = useRef(null);
  const [materiales, setMateriales] = useState([]);
  const [matSugerencias, setMatSugerencias] = useState([]);
  const [empSugerencias, setEmpSugerencias] = useState([]);
  const [empleadoBuscado, setEmpleadoBuscado] = useState(false);
  const [empleadoError, setEmpleadoError] = useState("");
  const [loadingEmp, setLoadingEmp] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [ordenSellada, setOrdenSellada] = useState(null); // { planta, fecha } | null

  const set = (key, val) => setForm(f => ({ ...f, [key]: val }));

  // Algunas plantas reciben órdenes que no empiezan con 3; el operador lo habilita con la casilla
  const permiteInicioLibre = hasOrders && PLANTAS_ORDEN_LIBRE.some((p) => samePlant(p, initialPlanta));
  const [inicioLibre, setInicioLibre] = useState(false);
  const ordenInicioOk = (codigo) => codigo.startsWith("3") || (permiteInicioLibre && inicioLibre) || Boolean(initialCodigoOrden);

  // Etapas de la orden en todas las plantas (consulta ?orden=): la lista local ya no trae las confirmadas
  const [ordenFases, setOrdenFases] = useState(null);
  const ordenDuplicada = useMemo(() => {
    if (!form.codigo_orden || form.codigo_orden.length < 3) return null;
    const matches = orderStagesInPlant(samples, ordenFases, form.codigo_orden, initialPlanta);
    if (!matches.length) return null;
    return latestPhase(matches);
  }, [form.codigo_orden, samples, ordenFases, initialPlanta]);

  // La lista local solo trae esta planta. La orden pertenece a la planta de su última etapa
  // no cancelada: si es otra, no se puede registrar aquí; si solo hay canceladas allá, se avisa.
  const [ordenRemota, setOrdenRemota] = useState(null); // { sample, bloquea } | null
  const [verificandoRemota, setVerificandoRemota] = useState(false);
  useEffect(() => {
    setOrdenRemota(null);
    setVerificandoRemota(false);
    setOrdenFases(null);
    const codigo = form.codigo_orden;
    if (!hasOrders || codigo.length !== 8 || !/^\d{8}$/.test(codigo)) return;
    let cancelled = false;
    // Desde Continuar la orden ya es de esta planta: solo se traen sus etapas, sin aviso ni espera
    const revisarPlanta = !initialCodigoOrden;
    if (revisarPlanta) setVerificandoRemota(true);
    axios.get(category.api("/samples/public"), { params: { orden: codigo } })
      .then(({ data }) => {
        if (cancelled || !Array.isArray(data)) return;
        const fases = data.filter((s) => String(s.codigo_orden || "").trim() === codigo);
        setOrdenFases(fases);
        if (!fases.length || !revisarPlanta) return;
        const vigentes = fases.filter((s) => s.status !== "cancelled");
        const vigente = vigentes.length ? latestPhase(vigentes) : null;
        if (vigente && !samePlant(vigente.planta, initialPlanta)) {
          setOrdenRemota({ sample: vigente, bloquea: true });
          return;
        }
        const latest = latestPhase(fases);
        if (!samePlant(latest.planta, initialPlanta)) setOrdenRemota({ sample: latest, bloquea: false });
      })
      .catch(() => {})
      .finally(() => { if (!cancelled) setVerificandoRemota(false); });
    return () => { cancelled = true; };
  }, [form.codigo_orden, initialCodigoOrden, hasOrders, category, initialPlanta]);
  const ordenRemotaBloquea = !!ordenRemota?.bloquea;

  // Solo bloquea si el backend marcó Terminar (ordenes_selladas)
  const ordenCerrada = ordenSellada;

  // Nueva fase: completada y NO terminada con Terminar
  const esNuevaFase = !ordenCerrada && !ordenRemotaBloquea && ordenDuplicada?.status === "completed";
  // Orden fijada al abrir desde Continuar (o al detectar nueva fase) — no se puede cambiar
  const ordenFija = Boolean(initialCodigoOrden) || esNuevaFase;
  // Orden bloqueante: fase activa, registrada en otra planta, o ya terminada
  const ordenBloqueada = !!ordenCerrada || ordenRemotaBloquea || (!!ordenDuplicada && !esNuevaFase);

  // Verificar sellado. Si viene de Continuar, la orden NO está cerrada:
  // limpiar sello falso antes de validar.
  useEffect(() => {
    setOrdenSellada(null);
    if (!form.codigo_orden || form.codigo_orden.length !== 8) return;
    let cancelled = false;
    const codigo = form.codigo_orden;

    (async () => {
      try {
        if (initialCodigoOrden && String(initialCodigoOrden) === String(codigo)) {
          await axios.post(category.api("/ordenes/reabrir"), { codigo_orden: codigo }).catch(() => {});
          if (cancelled) return;
          setOrdenSellada(null);
          return;
        }
        const { data } = await axios.get(category.api(`/ordenes/verificar/${codigo}`));
        if (cancelled) return;
        if (data?.sellada) setOrdenSellada({ planta: data.planta, fecha: data.fecha });
      } catch {
        /* ignore */
      }
    })();

    return () => { cancelled = true; };
  }, [form.codigo_orden, initialCodigoOrden, category]);

  // Auto-rellenar campos desde la muestra completada al detectar nueva fase
  useEffect(() => {
    if (!esNuevaFase || !ordenDuplicada) return;
    setForm(f => ({
      ...f,
      planta:          ordenDuplicada.planta          || f.planta,
      codigo_reactor:  ordenDuplicada.codigo_reactor  || f.codigo_reactor,
      nombre_reactor:  ordenDuplicada.nombre_reactor  || f.nombre_reactor,
      codigo_material: ordenDuplicada.codigo_material || f.codigo_material,
      nombre_material: ordenDuplicada.nombre_material || f.nombre_material,
      comentarios:     "",
    }));
  }, [esNuevaFase, ordenDuplicada?.id]);

  useEffect(() => {
    axios.get(category.api("/ccr/plantas")).then(r => setPlantas(r.data)).catch(() => {});
  }, [category]);

  useEffect(() => {
    setReactores([]);
    setReactorQuery("");
    if (hasOrders) setMateriales([]);
    setMatSugerencias([]);
    setForm(f => ({ ...f, codigo_reactor: "", nombre_reactor: "", codigo_material: "", nombre_material: "" }));
    if (!form.planta) return;
    axios.get(category.api(`/ccr/reactores?planta=${encodeURIComponent(form.planta)}`))
      .then(r => setReactores(r.data)).catch(() => {});
  }, [form.planta, category]);

  useEffect(() => {
    const handler = (e) => { if (reactorRef.current && !reactorRef.current.contains(e.target)) setReactorOpen(false); };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  useEffect(() => {
    setMatSugerencias([]);
    setForm(f => ({ ...f, codigo_material: "", nombre_material: "" }));
    if (!hasOrders) return;
    setMateriales([]);
    if (!form.codigo_reactor) return;
    axios.get(category.api(`/ccr/materiales?reactor=${encodeURIComponent(form.codigo_reactor)}`))
      .then(r => setMateriales(r.data)).catch(() => {});
  }, [form.codigo_reactor, category, hasOrders]);

  // Tanques: cualquier material del catálogo, se carga una sola vez
  useEffect(() => {
    if (hasOrders) return;
    axios.get(category.api("/ccr/materiales")).then(r => setMateriales(r.data)).catch(() => {});
  }, [category, hasOrders]);

  useEffect(() => {
    setEmpleadoBuscado(false); setEmpleadoError(""); setEmpSugerencias([]);
    setForm(f => ({ ...f, nombre_empleado: "", apellido_empleado: "" }));
    if (!form.numero_empleado) return;
    const t = setTimeout(async () => {
      setLoadingEmp(true);
      try {
        const { data } = await axios.get(category.api(`/ccr/empleados?q=${form.numero_empleado}`));
        setEmpSugerencias(data);
        const exacto = data.find(e => String(e.numero) === form.numero_empleado);
        if (exacto) {
          setForm(f => ({ ...f, nombre_empleado: exacto.nombre, apellido_empleado: exacto.apellido }));
          setEmpleadoBuscado(true);
          setEmpSugerencias([]);
        }
      } catch {
        setEmpSugerencias([]);
      } finally { setLoadingEmp(false); }
    }, 400);
    return () => clearTimeout(t);
  }, [form.numero_empleado, category]);

  const seleccionarEmpleado = (emp) => {
    setForm(f => ({ ...f, numero_empleado: String(emp.numero), nombre_empleado: emp.nombre, apellido_empleado: emp.apellido }));
    setEmpleadoBuscado(true);
    setEmpSugerencias([]);
  };

  const confirmarEmpleado = () => {};

  const handleReactorChange = (e) => {
    const val = e.target.value.trim();
    const selected = reactores.find(r => String(r.codigo).trim() === val);
    setForm(f => ({ ...f, codigo_reactor: selected?.codigo || "", nombre_reactor: selected?.nombre || "", codigo_material: "", nombre_material: "" }));
  };

  const handleCodigoMaterialChange = (e) => {
    const val = e.target.value.replace(/\D/g, "").slice(0, 8);
    setForm(f => ({ ...f, codigo_material: val, nombre_material: "" }));
    if (val.length === 0) { setMatSugerencias([]); return; }
    const filtradas = materiales.filter(m => String(m.codigo).trim().startsWith(val));
    setMatSugerencias(filtradas.slice(0, 8));
    if (filtradas.length === 1 && String(filtradas[0].codigo).trim() === val) {
      setForm(f => ({ ...f, codigo_material: filtradas[0].codigo, nombre_material: filtradas[0].nombre }));
      setMatSugerencias([]);
    }
  };

  const seleccionarMaterial = (m) => {
    setForm(f => ({ ...f, codigo_material: m.codigo, nombre_material: m.nombre }));
    setMatSugerencias([]);
  };

  const codigoOrdenValido = form.codigo_orden.length === 8 && ordenInicioOk(form.codigo_orden);

  const canNext = [
    form.grupo_turno && empleadoBuscado && (!hasOrders || codigoOrdenValido),
    form.codigo_material && form.nombre_material,
    true,
  ];

  // Enter salta al siguiente campo; Shift+Enter queda libre para saltos de línea en textareas
  const onEnter = (fn) => (e) => {
    if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
    e.preventDefault();
    fn();
  };
  const focusSoon = (ref, { select = false } = {}) => requestAnimationFrame(() => {
    const el = ref.current;
    if (!el || el.disabled) return;
    el.focus();
    if (select) el.select?.();
  });

  const enterOrden = () => {
    if (codigoOrdenValido) focusSoon(empleadoInputRef, { select: true });
  };

  const enterEmpleado = () => {
    if (!empleadoBuscado && empSugerencias.length === 1) {
      seleccionarEmpleado(empSugerencias[0]);
      return;
    }
    if (!canNext[0] || ordenBloqueada || verificandoRemota) return;
    setStep(1);
  };

  const reactoresFiltrados = reactores.filter(r => {
    const prefix = r.nombre?.split(" ")[0] || "";
    const code = r.nombre?.match(/\(([^)]+)\)/)?.[1] || "";
    const label = `${prefix} ${code}`.toLowerCase();
    return !reactorQuery.trim() || label.includes(reactorQuery.toLowerCase());
  });

  const seleccionarReactor = (r) => {
    const prefix = r.nombre?.split(" ")[0] || r.codigo;
    const code = r.nombre?.match(/\(([^)]+)\)/)?.[1];
    setReactorQuery(code ? `${prefix} (${code})` : r.nombre);
    setReactorOpen(false);
    setForm(f => ({ ...f, codigo_reactor: r.codigo, nombre_reactor: r.nombre, codigo_material: "", nombre_material: "" }));
  };

  const enterReactor = () => {
    if (reactorOpen && reactoresFiltrados.length > 0) {
      seleccionarReactor(reactoresFiltrados[0]);
      focusSoon(materialInputRef);
      return;
    }
    if (form.codigo_reactor) focusSoon(materialInputRef);
  };

  const enterMaterial = () => {
    if (matSugerencias.length === 1) {
      seleccionarMaterial(matSugerencias[0]);
      focusSoon(comentariosRef);
      return;
    }
    if (form.nombre_material) focusSoon(comentariosRef);
  };

  const enterComentarios = () => {
    if (loading || ordenBloqueada || !form.comentarios.trim()) return;
    if (!esNuevaFase && !canNext[1]) {
      focusSoon(form.codigo_reactor ? materialInputRef : reactorInputRef);
      return;
    }
    handleSubmit();
  };

  const handleSubmit = async () => {
    setLoading(true); setError("");
    try {
      const base = esNuevaFase ? {
        ...form,
        planta:          ordenDuplicada.planta,
        codigo_reactor:  ordenDuplicada.codigo_reactor,
        nombre_reactor:  ordenDuplicada.nombre_reactor,
        codigo_material: ordenDuplicada.codigo_material,
        nombre_material: ordenDuplicada.nombre_material,
      } : form;
      const payload = { ...base, product_name: base.nombre_material || base.codigo_material, batch: base.codigo_material };
      const data = await axios.post(category.api("/new-sample"), payload).then(r => r.data);
      setCreatedSample(data);
    } catch (err) {
      setError(err.response?.data?.error || "Error al crear muestra");
    } finally { setLoading(false); }
  };

  if (createdSample) {
    return (
      <div className="fixed inset-0 bg-black/40 dark:bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="ticket-created-title"
          className="relative bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-700 rounded-3xl w-full max-w-lg animate-slide-up shadow-2xl overflow-hidden"
        >
          <TicketModalDecor />

          <div className="relative px-6 sm:px-14 pt-7 pb-7 flex flex-col items-center text-center">
            <div className="relative mb-4">
              <div className="w-28 h-28 rounded-full bg-white/80 dark:bg-gray-800/60 shadow-[0_8px_30px_rgba(99,102,241,0.12)] flex items-center justify-center">
                <div className="w-20 h-20 rounded-full bg-indigo-600 flex items-center justify-center shadow-lg shadow-indigo-500/40">
                  <FlaskConical size={34} className="text-white" />
                </div>
              </div>
              <Sparks className="absolute top-8 -left-9" />
              <Sparks flip className="absolute -top-1 -right-7 -rotate-45" />
            </div>

            <h2 id="ticket-created-title" className="text-2xl sm:text-3xl font-extrabold text-gray-800 dark:text-white tracking-tight">
              Muestra registrada
            </h2>
            <p className="mt-2 text-sm font-medium text-gray-600 dark:text-gray-400">Tu ticket es</p>

            <div className="relative mt-3 mb-3 flex items-center justify-center">
              <Sparks className="absolute -left-10 sm:-left-12" />
              <div className="min-w-[11rem] sm:min-w-[14rem] px-10 py-5 rounded-2xl bg-indigo-100/70 dark:bg-indigo-950/50 backdrop-blur-sm">
                <p className="font-black text-6xl sm:text-7xl text-indigo-600 dark:text-indigo-400 leading-none tracking-tight">
                  #{createdSample.ticket || createdSample.id}
                </p>
              </div>
              <Sparks flip className="absolute -right-10 sm:-right-12" />
            </div>

            <p className="text-sm font-semibold text-gray-600 dark:text-gray-400 tabular-nums">
              {hasOrders
                ? createdSample.codigo_orden || createdSample.code
                : [createdSample.planta, createdSample.codigo_reactor].filter(Boolean).join(" · ") || createdSample.code}
            </p>
            {(createdSample.nombre_material || createdSample.product_name) && (
              <p className="text-sm font-bold text-gray-800 dark:text-gray-200 mt-0.5 uppercase">
                {createdSample.nombre_material || createdSample.product_name}
              </p>
            )}
            {Number(createdSample.fase) > 1 && (
              <p className="mt-2 inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-bold bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-800">
                Etapa {createdSample.fase} · mismo ticket
              </p>
            )}

            <p className="mt-4 text-sm text-gray-500 dark:text-gray-400 leading-relaxed max-w-xs">
              Guarda este número. Lo usarás para dar seguimiento a tu muestra.
            </p>

            <button
              type="button"
              autoFocus
              onClick={() => onCreated(createdSample)}
              className="mt-6 w-full bg-indigo-600 hover:bg-indigo-500 text-white py-4 rounded-2xl text-base font-bold shadow-lg shadow-indigo-500/30 active:scale-[0.98] transition-all focus:outline-none focus-visible:ring-4 focus-visible:ring-indigo-500/30"
            >
              Cerrar
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 bg-black/40 dark:bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-2xl w-full max-w-lg p-6 animate-slide-up shadow-2xl">

        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-bold text-gray-900 dark:text-white">
            {esNuevaFase ? <span className="px-3 py-1 rounded-lg bg-indigo-100 dark:bg-indigo-900/40 text-indigo-600 dark:text-indigo-400 text-lg font-black uppercase tracking-wide">Nueva Etapa</span> : "Nueva Muestra"}
          </h3>
          <button onClick={onClose} className="w-11 h-11 flex items-center justify-center rounded-xl text-gray-400 hover:text-gray-700 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-gray-800 active:scale-95 transition-all"><X size={20} /></button>
        </div>

        <StepIndicator current={step} />

        {error && <p className="mb-4 text-sm text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 border border-red-300 dark:border-red-800 rounded-lg px-3 py-2">{error}</p>}

        <div className="min-h-[180px]">

          {step === 0 && (
            <div className="space-y-4">
              <div className={`grid ${hasOrders ? "grid-cols-2" : "grid-cols-1"} gap-3`}>
                <div>
                  <label className={LABEL_CLS}>Turno *</label>
                  <div className="flex gap-2">
                    {["T1", "T2", "T3", "Mixto"].map(t => (
                      <button key={t} type="button" onClick={() => set("grupo_turno", t)}
                        className={`flex-1 py-4 rounded-xl text-base font-bold border-2 transition-all ${
                          form.grupo_turno === t
                            ? "bg-indigo-600 border-indigo-600 text-white shadow-md shadow-indigo-500/30"
                            : "bg-gray-50 dark:bg-gray-800 border-gray-300 dark:border-gray-700 text-gray-600 dark:text-gray-400 hover:border-indigo-400"
                        }`}>{t}</button>
                    ))}
                  </div>
                </div>
                {hasOrders && (
                <div>
                  <label className={LABEL_CLS}>Código de Orden (8 dígitos)</label>
                  <input value={form.codigo_orden}
                    ref={ordenInputRef}
                    autoFocus={!ordenFija}
                    inputMode="numeric"
                    enterKeyHint="next"
                    onKeyDown={onEnter(enterOrden)}
                    readOnly={ordenFija}
                    onChange={e => {
                      if (ordenFija) return;
                      const val = e.target.value.replace(/\D/g, "").slice(0, 8);
                      if (val.length === 0 || ordenInicioOk(val)) set("codigo_orden", val);
                    }}
                    placeholder={permiteInicioLibre && inicioLibre ? "XXXXXXXX" : "3XXXXXXX"} maxLength={8}
                    className={`${INPUT_CLS} ${
                      ordenFija
                        ? "bg-gray-100 dark:bg-gray-800/80 text-gray-600 dark:text-gray-300 cursor-not-allowed"
                        : ordenCerrada || ordenRemotaBloquea ? "border-red-400 dark:border-red-500 ring-2 ring-red-400/20" :
                      ordenDuplicada || ordenRemota ? "border-amber-400 dark:border-amber-500 ring-2 ring-amber-400/20" :
                      form.codigo_orden && !codigoOrdenValido
                        ? "border-red-400 dark:border-red-500 ring-2 ring-red-400/20" : ""
                    }`}
                  />
                  {ordenFija && (
                    <p className="text-xs text-indigo-600 dark:text-indigo-400 mt-1 font-medium">
                      Orden fija — nueva etapa de esta misma orden
                    </p>
                  )}
                  {!ordenFija && form.codigo_orden && !ordenInicioOk(form.codigo_orden) && (
                    <p className="text-xs text-red-500 dark:text-red-400 mt-1 font-medium">El código debe empezar con 3</p>
                  )}
                  {!ordenFija && form.codigo_orden && ordenInicioOk(form.codigo_orden) && form.codigo_orden.length < 8 && (
                    <p className="text-xs text-gray-400 dark:text-gray-500 mt-1 font-medium">Te faltan {8 - form.codigo_orden.length} dígitos</p>
                  )}
                  {permiteInicioLibre && !ordenFija && (
                    <label className="mt-2 flex items-center gap-2 cursor-pointer select-none text-xs font-semibold text-gray-600 dark:text-gray-300">
                      <input
                        type="checkbox"
                        checked={inicioLibre}
                        onChange={(e) => {
                          const on = e.target.checked;
                          setInicioLibre(on);
                          if (!on && form.codigo_orden && !form.codigo_orden.startsWith("3")) set("codigo_orden", "");
                          focusSoon(ordenInputRef);
                        }}
                        className="w-4 h-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                      />
                      La orden no empieza con 3
                    </label>
                  )}
                </div>
                )}
              </div>

              {ordenCerrada ? (
                <div className="rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-300 dark:border-red-700/60 px-4 py-3">
                  <p className="text-xs font-bold text-red-700 dark:text-red-400 mb-0.5">
                    Orden terminada — no se puede volver a registrar
                  </p>
                  <p className="text-[11px] text-red-600/80 dark:text-red-400/70">
                    El número {form.codigo_orden} ya fue cerrado con Terminar
                    {ordenCerrada.planta ? ` (${ordenCerrada.planta})` : ""} y no admite más etapas ni registros.
                  </p>
                </div>
              ) : ordenRemota && (ordenRemotaBloquea || !ordenDuplicada) ? (
                <OrdenOtraPlantaAviso
                  sample={ordenRemota.sample}
                  bloquea={ordenRemotaBloquea}
                  onView={() => onViewSample(ordenRemota.sample)}
                />
              ) : ordenDuplicada && (
                esNuevaFase ? (
                  <div className="rounded-xl bg-indigo-50 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800/50 px-4 py-3">
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <p className="text-xs font-bold text-indigo-700 dark:text-indigo-300">Continuación de orden</p>
                      <div className="flex items-center gap-1.5">
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-gray-200 dark:bg-gray-700 text-gray-500 dark:text-gray-400">
                          Etapa {ordenDuplicada.fase || 1}
                        </span>
                        <span className="text-gray-400 text-xs">→</span>
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-indigo-600 text-white">
                          Etapa {(ordenDuplicada.fase || 1) + 1}
                        </span>
                      </div>
                    </div>
                    <p className="text-xs text-indigo-600 dark:text-indigo-400">
                      {ordenDuplicada.nombre_material || ordenDuplicada.product_name}
                    </p>
                  </div>
                ) : (
                  <div className="rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-300 dark:border-red-700/60 px-4 py-3 flex items-center justify-between gap-3">
                    <p className="text-xs text-red-700 dark:text-red-400">
                      Pendiente de confirmación — <span className="font-bold">Etapa {ordenDuplicada.fase || 1}</span>
                    </p>
                    <button type="button" onClick={() => onViewSample(ordenDuplicada)}
                      className="flex-shrink-0 text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline">
                      Ver →
                    </button>
                  </div>
                )
              )}
              <div>
                <label className={LABEL_CLS}>Número de Empleado *</label>
                <div className="flex gap-2">
                  <div className="flex-1 relative">
                    <input value={form.numero_empleado}
                      ref={empleadoInputRef}
                      autoFocus={ordenFija || !hasOrders}
                      inputMode="numeric"
                      enterKeyHint="next"
                      onKeyDown={onEnter(enterEmpleado)}
                      onChange={e => set("numero_empleado", e.target.value.replace(/\D/g, "").slice(0, 4))}
                      placeholder="Ej: 1234" maxLength={4} autoComplete="off" className={`${INPUT_CLS} text-base font-semibold`}
                    />
                    {loadingEmp && (
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 border-2 border-indigo-300 border-t-indigo-600 rounded-full animate-spin" />
                    )}
                    {empSugerencias.length > 0 && (
                      <ul className="absolute z-20 top-full left-0 right-0 mt-1 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg shadow-lg max-h-48 overflow-y-auto text-sm">
                        {empSugerencias.map((emp, i) => (
                          <li key={`${emp.numero}-${i}`}>
                            <button
                              type="button"
                              onMouseDown={(e) => {
                                e.preventDefault();
                                seleccionarEmpleado(emp);
                              }}
                              className="w-full text-left px-3 py-3 hover:bg-indigo-50 dark:hover:bg-indigo-900/20 active:bg-indigo-100 dark:active:bg-indigo-900/40 transition-colors min-h-[48px] flex flex-col justify-center"
                            >
                              <span className="font-mono text-sm font-bold text-indigo-600 dark:text-indigo-400">{emp.numero}</span>
                              <span className="text-sm text-gray-700 dark:text-gray-300">{emp.nombre} {emp.apellido}</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <button type="button" onClick={confirmarEmpleado} disabled={!empleadoBuscado}
                    className="px-4 py-3 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white rounded-xl text-base font-bold transition-all flex-shrink-0 min-h-[48px] min-w-[52px]">
                    OK
                  </button>
                </div>
                {empleadoError && <p className="mt-1 text-xs text-red-500">{empleadoError}</p>}
                {empleadoBuscado && (
                  <p className="mt-2 text-sm text-green-600 dark:text-green-400 font-semibold">
                    ✓ {form.nombre_empleado?.split(" ")[0]} {form.apellido_empleado?.split(" ")[0]}
                  </p>
                )}
              </div>
            </div>
          )}

          {step === 1 && (
            <div className="space-y-3">
              {esNuevaFase ? (
                <>
                  {/* Campos auto-rellenados: solo lectura */}
                  <div className="bg-gray-50 dark:bg-gray-800/60 border border-gray-200 dark:border-gray-700 rounded-xl px-3 py-2.5 space-y-2">
                    <p className="text-[10px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-widest">Datos de la orden anterior (autocompletado)</p>
                    <div className="grid grid-cols-2 gap-x-4 gap-y-1.5">
                      {[
                        { label: "Planta",        value: ordenDuplicada.planta },
                        { label: "Reactor",       value: ordenDuplicada.nombre_reactor || ordenDuplicada.codigo_reactor },
                        { label: "Cód. Material", value: ordenDuplicada.codigo_material },
                        { label: "Material",      value: ordenDuplicada.nombre_material },
                      ].map(({ label, value }) => (
                        <div key={label}>
                          <p className="text-[10px] text-gray-400 dark:text-gray-500">{label}</p>
                          <p className="text-xs font-semibold text-gray-700 dark:text-gray-300 truncate" title={value || undefined}>
                            {label === "Planta" && value ? <PlantTitle planta={value} /> : value || "—"}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                  {/* Aviso nueva fase */}
                  <div className="border border-blue-200 dark:border-blue-800/60 bg-blue-50 dark:bg-blue-950/30 rounded-xl px-3 py-2.5 flex items-start gap-2">
                    <AlertCircle size={14} className="flex-shrink-0 mt-0.5 text-blue-500" />
                    <p className="text-xs text-blue-700 dark:text-blue-400 leading-relaxed">
                      Indica qué quieres que se analice en esta muestra. Este campo es <strong>obligatorio</strong>.
                    </p>
                  </div>
                  {/* Comentario obligatorio */}
                  <div>
                    <label className={LABEL_CLS}>
                      ¿Qué etapa es? <span className="text-red-500">*</span>
                      {esNuevaFase && ordenDuplicada && (
                        <span className="ml-2 text-base font-black text-indigo-600 dark:text-indigo-400">
                          — Etapa {(ordenDuplicada.fase || 1) + 1}
                        </span>
                      )}
                    </label>
                    <textarea value={form.comentarios} onChange={e => set("comentarios", e.target.value)}
                      ref={comentariosRef}
                      onKeyDown={onEnter(enterComentarios)}
                      enterKeyHint="done"
                      placeholder="Ej: Segunda revisión de viscosidad, lote observado en línea 3..."
                      rows={3} autoFocus
                      className={`${INPUT_CLS} resize-none ${!form.comentarios.trim() ? "border-blue-400 dark:border-blue-500 ring-2 ring-blue-400/20" : "border-green-400 dark:border-green-600"}`}
                    />
                    <p className="mt-1 text-[11px] text-gray-400 dark:text-gray-500">Enter para registrar · Shift+Enter para otra línea</p>
                  </div>
                </>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className={LABEL_CLS}>
                        Planta{initialPlanta && <PlantDetail planta={form.planta} className="font-bold" />}
                      </label>
                      {initialPlanta
                        ? <div className={`${INPUT_CLS} flex items-center gap-2 cursor-default`} title={form.planta}>
                            <span className="w-2 h-2 rounded-full bg-indigo-500 flex-shrink-0" />
                            <span className="min-w-0 truncate font-semibold text-indigo-600 dark:text-indigo-400">
                              <PlantTitle planta={form.planta} inlineDetailClass={null} />
                            </span>
                          </div>
                        : <select value={form.planta} autoFocus
                            onChange={e => { set("planta", e.target.value); if (e.target.value) focusSoon(reactorInputRef); }}
                            className={INPUT_CLS}>
                            <option value="">— Seleccionar —</option>
                            {plantas.map(p => <option key={p} value={p}>{p}</option>)}
                          </select>
                      }
                    </div>
                    <div ref={reactorRef} className="relative">
                      <label className={LABEL_CLS}>{equipoLabel}</label>
                      <div className="relative">
                        <input
                          type="text"
                          ref={reactorInputRef}
                          autoFocus={!!initialPlanta}
                          enterKeyHint="next"
                          onKeyDown={onEnter(enterReactor)}
                          readOnly={!form.planta}
                          disabled={!form.planta}
                          value={reactorQuery}
                          placeholder={form.planta ? `Buscar ${equipoLabel.toLowerCase()}…` : "Selecciona planta primero"}
                          className={INPUT_CLS}
                          onFocus={() => form.planta && setReactorOpen(true)}
                          onChange={e => { setReactorQuery(e.target.value); setReactorOpen(true); }}
                        />
                        {reactorQuery && (
                          <button type="button" onClick={() => {
                            setReactorQuery("");
                            setReactorOpen(false);
                            setForm(f => ({ ...f, codigo_reactor: "", nombre_reactor: "", codigo_material: "", nombre_material: "" }));
                          }} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
                            <X size={13} />
                          </button>
                        )}
                      </div>
                      {reactorOpen && reactores.length > 0 && (
                        <div className="absolute z-50 mt-1 w-full bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl shadow-lg max-h-52 overflow-y-auto">
                          {reactoresFiltrados
                            .map((r, i) => {
                              const prefix = r.nombre?.split(" ")[0] || r.codigo;
                              const code = r.nombre?.match(/\(([^)]+)\)/)?.[1];
                              return (
                                <button key={r.codigo} type="button"
                                  onMouseDown={() => {
                                    seleccionarReactor(r);
                                    focusSoon(materialInputRef);
                                  }}
                                  className={`w-full text-left px-4 py-3.5 text-base hover:bg-gray-50 dark:hover:bg-gray-700 active:bg-gray-100 dark:active:bg-gray-600 transition-colors border-b border-gray-50 dark:border-gray-700 last:border-0 flex items-center gap-2 min-h-[52px] ${
                                    i === 0 && reactorQuery.trim() ? "bg-indigo-50/70 dark:bg-indigo-900/20" : ""
                                  }`}>
                                  <span className="font-mono font-bold text-gray-700 dark:text-gray-200">{prefix}</span>
                                  {code && <span className="text-indigo-600 dark:text-indigo-400 font-bold">({code})</span>}
                                </button>
                              );
                            })}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="relative">
                      <label className={LABEL_CLS}>Código Material *</label>
                      <input value={form.codigo_material} onChange={handleCodigoMaterialChange}
                        ref={materialInputRef}
                        inputMode="numeric"
                        enterKeyHint="next"
                        onKeyDown={onEnter(enterMaterial)}
                        placeholder="00000000" maxLength={8} disabled={!form.codigo_reactor} className={INPUT_CLS}
                      />
                      {matSugerencias.length > 0 && (
                        <ul className="absolute z-20 top-full left-0 right-0 mt-1 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg shadow-lg max-h-40 overflow-y-auto text-sm">
                          {matSugerencias.map((m, i) => (
                            <li key={`${m.codigo}-${i}`}>
                              <button type="button" onMouseDown={(e) => { e.preventDefault(); seleccionarMaterial(m); }}
                                className="w-full text-left px-3 py-3 hover:bg-indigo-50 dark:hover:bg-indigo-900/20 active:bg-indigo-100 dark:active:bg-indigo-900/40 text-gray-800 dark:text-gray-200 transition-colors min-h-[48px] flex flex-col justify-center">
                                <span className="font-mono text-sm font-bold text-indigo-600 dark:text-indigo-400">{m.codigo}</span>
                                <span className="truncate text-sm text-gray-500 dark:text-gray-400">{m.nombre}</span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                    <div>
                      <label className={LABEL_CLS}>Nombre Material</label>
                      <input value={form.nombre_material} readOnly placeholder="Auto"
                        className={`${INPUT_CLS} bg-gray-100 dark:bg-gray-700 cursor-default`}
                      />
                    </div>
                  </div>
                  <div>
                    <label className={LABEL_CLS}>{hasOrders ? "¿Qué etapa es?" : "¿Qué se va a analizar?"} <span className="text-red-500">*</span></label>
                    <textarea value={form.comentarios} onChange={e => set("comentarios", e.target.value)}
                      ref={comentariosRef}
                      onKeyDown={onEnter(enterComentarios)}
                      enterKeyHint="done"
                      placeholder="Ej: Revisar viscosidad, color, lote observado en línea 3..." rows={3}
                      className={`${INPUT_CLS} resize-none ${!form.comentarios.trim() ? "border-blue-400 dark:border-blue-500 ring-2 ring-blue-400/20" : "border-green-400 dark:border-green-600"}`}
                    />
                    <p className="mt-1 text-[11px] text-gray-400 dark:text-gray-500">Enter para crear · Shift+Enter para otra línea</p>
                  </div>
                </>
              )}
            </div>
          )}


        </div>

        <div className="flex gap-2 mt-6">
          <button type="button"
            onClick={() => step === 0 ? onClose() : setStep(s => s - 1)}
            className="flex-1 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-300 py-3 rounded-xl text-base font-semibold transition-all">
            {step === 0 ? "Cancelar" : "← Atrás"}
          </button>
          {step < 1 ? (
            <button type="button"
              onClick={() => setStep(s => s + 1)}
              disabled={!canNext[step] || (step === 0 && (ordenBloqueada || verificandoRemota))}
              className="flex-1 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white py-3 rounded-xl text-base font-bold transition-all shadow-md shadow-indigo-500/30">
              Siguiente →
            </button>
          ) : (
            <button type="button" onClick={handleSubmit} disabled={loading || ordenBloqueada || !form.comentarios.trim()}
              className="flex-1 bg-green-600 hover:bg-green-500 disabled:opacity-50 text-white py-3 rounded-xl text-base font-bold transition-all shadow-md shadow-green-500/30 flex items-center justify-center gap-2">
              {loading ? <span className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : null}
              {esNuevaFase ? "Registrar nueva etapa" : "Crear Muestra"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

const STEP_DOT_CFG = {
  passed:      { bg: "bg-green-500",                   icon: Check,       iconColor: "text-white",                          label: "Aprobado",   pulse: false },
  failed:      { bg: "bg-red-500",                     icon: X,           iconColor: "text-white",                          label: "Fallido",    pulse: false },
  in_progress: { bg: "bg-blue-500",                    icon: Loader,      iconColor: "text-white",                          label: "En proceso", pulse: true  },
  skipped:     { bg: "bg-yellow-400",                  icon: SkipForward, iconColor: "text-white",                          label: "Omitido",    pulse: false },
  pending:     { bg: "bg-gray-200 dark:bg-gray-700",   icon: Clock,       iconColor: "text-gray-400 dark:text-gray-500",    label: "Pendiente",  pulse: false },
};

const STEP_TIMELINE = {
  passed: {
    node: "bg-emerald-500 text-white",
    Icon: Check,
    name: "text-slate-700 dark:text-slate-200",
    sub: "text-emerald-500",
    line: "bg-emerald-400",
    label: "Aprobado",
  },
  failed: {
    node: "bg-red-500 text-white",
    Icon: X,
    name: "text-red-500",
    sub: "text-red-500",
    line: "bg-red-400",
    label: "Fallido",
  },
  in_progress: {
    node: "bg-blue-500 text-white",
    Icon: Loader,
    name: "text-blue-600 dark:text-blue-300",
    sub: "text-blue-500",
    line: "bg-blue-400",
    label: "En proceso",
    spin: true,
  },
  skipped: {
    node: "bg-slate-300 text-white dark:bg-slate-600",
    Icon: SkipForward,
    name: "text-slate-500",
    sub: "text-slate-400",
    line: "bg-slate-300 dark:bg-slate-600",
    label: "Omitido",
  },
  pending: {
    node: "bg-slate-200 text-slate-400 dark:bg-slate-700 dark:text-slate-400",
    Icon: Clock,
    name: "text-slate-500 dark:text-slate-400",
    sub: "text-slate-400",
    line: "bg-slate-200 dark:bg-slate-700",
    label: "Pendiente",
  },
};

function stepLine(status, hide) {
  if (hide) return "bg-transparent";
  return (STEP_TIMELINE[status] || STEP_TIMELINE.pending).line;
}

const ALERT_BADGE = {
  passed: "bg-emerald-500",
  failed: "bg-red-500",
  in_progress: "bg-blue-500",
  skipped: "bg-slate-500",
};

/**
 * Línea de pasos de la fila. `alerts` (Map paso → estado) marca los pasos que cambiaron
 * desde la última vez que esta PC los vio: pulsan hasta que el operador los toca (`onAck(paso)`).
 */
function StepsTimeline({ steps, stepNames, alerts, onAck }) {
  const items = (stepNames || []).map(name => {
    const s = (steps || []).find(x => x.step_name === name);
    return { name, status: s?.status || "pending", notes: s?.notes?.trim() || "" };
  });
  if (items.length === 0) return <span className="text-xs text-gray-400">—</span>;

  return (
    <div className="flex items-start w-full min-w-[260px]">
      {items.map((item, i) => {
        const cfg = STEP_TIMELINE[item.status] || STEP_TIMELINE.pending;
        const Icon = cfg.Icon;
        const nextStatus = items[i + 1]?.status;
        const alerted = !!alerts?.has(item.name);
        return (
          <div
            key={item.name}
            className={`flex-1 flex flex-col items-center min-w-0 relative ${alerted ? "step-alert cursor-pointer" : ""}`}
            data-status={alerted ? item.status : undefined}
            role={alerted ? "button" : undefined}
            tabIndex={alerted ? 0 : undefined}
            title={alerted ? `${item.name}: ${cfg.label} · toca para marcar como visto` : undefined}
            aria-label={alerted ? `${item.name} cambió a ${cfg.label}. Marcar como visto` : undefined}
            onClick={alerted ? (e) => { e.stopPropagation(); onAck?.(item.name); } : undefined}
            onKeyDown={alerted ? (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); onAck?.(item.name); } } : undefined}
          >
            <div className="flex items-center w-full h-7">
              <div className={`h-[3px] flex-1 ${stepLine(item.status, i === 0)}`} />
              <div className={`w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 z-[1] ${cfg.node} ${alerted ? "step-alert-node" : ""}`}>
                <Icon size={14} strokeWidth={2.8} className={cfg.spin ? "animate-spin" : ""} />
              </div>
              <div className={`h-[3px] flex-1 ${stepLine(nextStatus, i === items.length - 1)}`} />
            </div>
            {alerted && (
              <span
                className={`step-alert-badge absolute -top-2.5 left-1/2 -translate-x-1/2 z-[2] px-1.5 py-px rounded-full border-2 border-white text-[9px] font-black uppercase tracking-wider text-white shadow ${ALERT_BADGE[item.status] || "bg-indigo-500"}`}
                aria-hidden
              >
                Nuevo
              </span>
            )}
            <p className={`mt-1.5 text-[12px] font-semibold leading-none text-center ${cfg.name}`}>
              {item.name}
            </p>
            {item.notes ? (
              <div className="mt-1 max-w-full text-center">
                <AnalysisResultView
                  notes={usesParamResults(item.name) ? item.notes : ""}
                  status={item.status}
                  compact
                  fallback={(text) => (
                    <span
                      className="max-w-full px-2 py-1 rounded-lg bg-white dark:bg-gray-800 border border-slate-200 dark:border-slate-600 text-[11px] leading-snug text-slate-900 dark:text-white text-center line-clamp-2"
                      title={text || item.notes}
                    >
                      {text || item.notes}
                    </span>
                  )}
                />
              </div>
            ) : (
              <p className={`mt-0.5 text-[11px] leading-none text-center ${cfg.sub}`}>
                {cfg.label}
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}

/* ── Sample Row (tabla) ── */
const ROW_TONE = {
  pending: {
    row: "bg-white dark:bg-gray-900 hover:bg-slate-50 dark:hover:bg-gray-800",
    bar: "bg-slate-300 dark:bg-slate-600",
    ticket: "text-indigo-600 dark:text-indigo-400",
  },
  in_progress: {
    row: "bg-white dark:bg-gray-900 hover:bg-slate-50 dark:hover:bg-gray-800",
    bar: "bg-blue-500",
    ticket: "text-indigo-600 dark:text-indigo-400",
  },
  completed: {
    row: "bg-white dark:bg-gray-900 hover:bg-slate-50 dark:hover:bg-gray-800",
    bar: "bg-emerald-500",
    ticket: "text-indigo-600 dark:text-indigo-400",
  },
  rejected: {
    row: "bg-white dark:bg-gray-900 hover:bg-slate-50 dark:hover:bg-gray-800",
    bar: "bg-rose-500",
    ticket: "text-indigo-600 dark:text-indigo-400",
  },
  cancelled: {
    row: "bg-white dark:bg-gray-900 hover:bg-slate-50 dark:hover:bg-gray-800 grayscale",
    bar: "bg-zinc-400",
    ticket: "text-zinc-500",
  },
};

const EQUIPO_COL_KEYS = ["turno", "operador", "fase"];
const MATERIAL_COL_KEYS = ["reactor", "material"];

function formatTurnoLabel(turno) {
  if (!turno) return null;
  const u = String(turno).toUpperCase();
  return u === "MIXTO" ? "Mixto" : u;
}

function reactorLabel(sample) {
  const nombre = sample.nombre_reactor || sample.codigo_reactor || "";
  const match = String(nombre).match(/\(([^)]+)\)/);
  return match ? match[1] : nombre;
}

const ROW_STATUS_LABEL = {
  pending: {
    label: "Pendiente",
    Icon: Clock,
    chip: "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400",
  },
  in_progress: {
    label: "En proceso",
    Icon: Loader,
    chip: "bg-blue-50 text-blue-500 dark:bg-blue-950/50 dark:text-blue-300",
    spin: true,
  },
  completed: {
    label: "Completado",
    Icon: CheckCircle2,
    chip: "bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-300",
  },
  rejected: {
    label: "Rechazado",
    Icon: XCircle,
    chip: "bg-rose-50 text-rose-500 dark:bg-rose-950/40 dark:text-rose-400",
  },
  cancelled: {
    label: "Cancelado",
    Icon: X,
    chip: "bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400",
  },
};

function RowStatusLabel({ status, label }) {
  const cfg = ROW_STATUS_LABEL[status] || ROW_STATUS_LABEL.pending;
  const Icon = cfg.Icon;
  return (
    <span className={`inline-flex items-center gap-1.5 px-3 py-[7px] rounded-full text-[11px] font-bold uppercase tracking-[0.06em] leading-none ${cfg.chip}`}>
      <Icon
        size={14}
        strokeWidth={2.4}
        className={`flex-shrink-0 ${cfg.spin ? "animate-spin" : ""}`}
      />
      {label || cfg.label}
    </span>
  );
}

const KAO_TEAL = "#00AE8E";
const ACTION_BTN_VER =
  "inline-flex items-center justify-center bg-[#F7F8FE] border border-[#A8B6F5] text-[#3F5EF0] hover:bg-[#EEF1FE] active:scale-[0.98] transition-[background,transform] dark:bg-gray-900 dark:border-indigo-400/70 dark:text-indigo-300 dark:hover:bg-indigo-950/40";
const ACTION_BTN_MENU =
  "inline-flex items-center justify-center bg-white border border-gray-300 text-gray-400 hover:bg-gray-50 hover:text-gray-600 hover:border-gray-400 active:scale-[0.98] transition-[background,transform,color,border-color] dark:bg-gray-900 dark:border-gray-600 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-200";

function ConfirmCta({ onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-2 pl-1.5 pr-3.5 py-1.5 rounded-xl text-sm font-black text-white min-h-[40px] hover:brightness-[0.96] active:scale-[0.98] transition-[filter,transform] animate-confirm-ring"
      style={{ backgroundColor: KAO_TEAL }}
    >
      <span className="w-7 h-7 rounded-lg bg-white/20 flex items-center justify-center flex-shrink-0">
        <CheckCircle2 size={16} strokeWidth={2.6} />
      </span>
      Confirmar
    </button>
  );
}

const LS_CONFIRMED_KEY = "qc_confirmed_ids";
function readConfirmedIds(key = LS_CONFIRMED_KEY) {
  try { return new Set(JSON.parse(localStorage.getItem(key) || "[]")); }
  catch { return new Set(); }
}
function writeConfirmedIds(set, key = LS_CONFIRMED_KEY) {
  try { localStorage.setItem(key, JSON.stringify([...set])); } catch {}
}

function sampleMatchesFocus(sample, focus) {
  if (!focus || !sample) return false;
  const f = String(focus).replace(/^#/, "").trim();
  if (!f) return false;
  const all = sample.grouped_samples?.length ? sample.grouped_samples : [sample];
  return all.some((s) =>
    String(s.ticket || s.id) === f ||
    String(s.codigo_orden || "") === f ||
    String(s.code || "") === f
  );
}

function orderKeyOfSample(sample) {
  if (!sample) return "";
  return String(sample.codigo_orden || sample.code || sample.ticket || sample.id || "");
}

function phaseListOf(sample) {
  if (!sample) return [];
  return sample.grouped_samples?.length ? sample.grouped_samples : [sample];
}

function detailFingerprint(sample) {
  if (!sample) return "";
  return phaseListOf(sample)
    .map((p) => {
      const steps = (p.steps || [])
        .map((st) => `${st.id}:${st.status}:${st.notes || ""}:${st.resultado_porcentaje ?? ""}:${st.completed_at || ""}`)
        .join(",");
      return [
        p.id,
        p.status,
        p.updated_at || "",
        p.attempt || 1,
        p.fase || 1,
        p.aprobacion_resultado || "",
        p.confirmado_operador ?? "",
        p.comentarios || p.description || "",
        steps,
      ].join("~");
    })
    .join("|");
}

function findDetailInGroups(groups, detail) {
  if (!detail || !Array.isArray(groups) || !groups.length) return null;
  const key = orderKeyOfSample(detail);
  if (key) {
    const byKey = groups.find((g) => orderKeyOfSample(g) === key);
    if (byKey) return byKey;
  }
  const ids = new Set(phaseListOf(detail).map((p) => Number(p.id)));
  return groups.find((g) => phaseListOf(g).some((p) => ids.has(Number(p.id)))) || null;
}

const SKELETON_ROWS = 5;

/** Esqueleto de carga con la misma forma que la tabla de la vista de planta. */
function TableSkeleton() {
  const bar = (cls) => <div className={`skeleton-shimmer rounded-md ${cls}`} />;
  return (
    <div
      className="flex-1 min-h-0 bg-white dark:bg-gray-900 border-2 border-gray-200 dark:border-gray-700 rounded-2xl shadow-sm overflow-hidden enter-fade"
      aria-busy="true"
      aria-label="Cargando muestras"
    >
      <div className="flex items-center gap-6 h-11 px-6 bg-gray-50 dark:bg-gray-800 border-b-2 border-gray-200 dark:border-gray-700">
        {["w-12", "w-20", "w-14", "w-20", "w-14", "w-16"].map((w, i) => (
          <div key={i} className={`skeleton-shimmer h-2.5 rounded-full ${w} ${i === 4 ? "ml-auto mr-auto" : ""}`} />
        ))}
      </div>
      {Array.from({ length: SKELETON_ROWS }, (_, i) => (
        <div
          key={i}
          className="flex items-center gap-6 h-[76px] pr-6 border-b border-gray-100 dark:border-gray-800"
          style={{ opacity: 1 - i * 0.14 }}
        >
          <div className="skeleton-shimmer w-3 self-stretch" />
          {bar("w-12 h-7")}
          <div className="flex flex-col gap-2 w-40">
            {bar("w-20 h-5")}
            {bar("w-28 h-3")}
          </div>
          {bar("w-28 h-9 rounded-xl")}
          <div className="flex flex-col gap-2 w-44">
            {bar("w-32 h-4")}
            {bar("w-24 h-3")}
          </div>
          <div className="flex-1 flex items-center justify-center gap-3">
            {[0, 1, 2].map((j) => (
              <div key={j} className="flex items-center gap-3">
                <div className="skeleton-shimmer w-7 h-7 rounded-full" />
                {j < 2 && <div className="skeleton-shimmer w-16 xl:w-24 h-1 rounded-full" />}
              </div>
            ))}
          </div>
          <div className="flex items-center gap-2">
            {bar("w-12 h-8 rounded-lg")}
            {bar("w-8 h-8 rounded-lg")}
            {bar("w-8 h-8 rounded-lg")}
          </div>
        </div>
      ))}
    </div>
  );
}

function SampleRow({ sample, isNew, isFocused, rowRef, enterDelay, onPin, onChat, unreadChat, stepNames, stepAlerts, onAckStep, onRowClick, onDismiss, onNewPhase, onEdit, onDelete, visibleCols = new Set() }) {
  const category = useCategory();
  const hasOrders = category.hasOrders !== false;
  const confirmedKey = category.storageKey(LS_CONFIRMED_KEY);
  const [menuPos, setMenuPos] = useState(null);
  const [choosing, setChoosing] = useState(() => readConfirmedIds(confirmedKey).has(Number(sample.id)));
  const [confirming, setConfirming] = useState(false);
  const [showTerminarConfirm, setShowTerminarConfirm] = useState(false);
  const menuBtnRef = useRef(null);

  const handleConfirm = (e) => {
    if (choosing) return;
    e.stopPropagation();
    if (!hasOrders) {
      // Tanques: sin orden que continuar ni sellar, Confirmar solo lo manda al historial
      setConfirming(true);
      setTimeout(() => onDismiss(sample.id), 700);
      return;
    }
    setChoosing(true);
    const ids = readConfirmedIds(confirmedKey);
    ids.add(Number(sample.id));
    writeConfirmedIds(ids, confirmedKey);
  };

  const handleTerminarClick = (e) => {
    e.stopPropagation();
    setShowTerminarConfirm(true);
  };

  const handleTerminarConfirm = () => {
    setShowTerminarConfirm(false);
    setConfirming(true);
    setChoosing(false);
    const codigo = sample.codigo_orden ? String(sample.codigo_orden).trim() : "";
    const sellar = codigo
      ? axios.post(category.api("/ordenes/sellar"), {
          codigo_orden: codigo,
          planta: sample.planta || "",
          reactor: sample.nombre_reactor || sample.codigo_reactor || null,
        }).catch(() => {})
      : Promise.resolve();
    sellar.finally(() => {
      setTimeout(() => onDismiss(sample.id), 700);
    });
  };

  const handleContinuar = (e) => {
    e.stopPropagation();
    // Continuar = nueva fase. Si hay sello falso, se limpia al abrir el modal.
    if (onNewPhase) onNewPhase(sample);
  };

  const calcPos = useCallback(() => {
    const rect = menuBtnRef.current?.getBoundingClientRect();
    if (rect) setMenuPos({ top: rect.bottom + 4, right: window.innerWidth - rect.right });
  }, []);

  useEffect(() => {
    if (!menuPos) return;
    window.addEventListener("scroll", calcPos, true);
    return () => window.removeEventListener("scroll", calcPos, true);
  }, [!!menuPos, calcPos]);

  const isCompleted = sample.status === "completed";
  const operador = [sample.nombre_empleado?.split(" ")[0], sample.apellido_empleado?.split(" ")[0]].filter(Boolean).join(" ");
  const turnoLabel = formatTurnoLabel(sample.grupo_turno);
  const showEquipoCol = EQUIPO_COL_KEYS.some(k => visibleCols.has(k));
  const showMaterialCol = MATERIAL_COL_KEYS.some(k => visibleCols.has(k));
  const tone = ROW_TONE[sample.status] || ROW_TONE.pending;

  return (
    <>
    <tr
      ref={rowRef}
      style={!isFocused && enterDelay != null ? { "--enter-delay": `${enterDelay}ms` } : undefined}
      className={`${isFocused ? "animate-focus-pulse" : `${tone.row} row-enter`} [&>td]:border-b [&>td]:border-gray-100 dark:[&>td]:border-gray-800 cursor-pointer
        ${!isFocused && isNew ? "ring-2 ring-inset ring-emerald-400" : ""}
      `}
      onClick={onRowClick ? (e) => { if (e.target.closest("button")) return; onRowClick(sample); } : undefined}
    >
      <td className={`p-0 ${tone.bar}`} style={{ width: 12, minWidth: 12 }} aria-hidden="true" />

      {/* Ticket */}
      <td className="px-3 py-3 whitespace-nowrap">
        <p className={`font-mono font-black text-2xl leading-none ${tone.ticket}`}>#{sample.ticket || sample.id}</p>
      </td>

      {/* Reactor + material + orden (columna unificada) */}
      {showMaterialCol && (
        <td className="px-4 py-3 min-w-[160px]">
          <div className="flex flex-col gap-0.5 min-w-0">
            <p className="font-black text-xl text-indigo-900 dark:text-indigo-200 leading-none">
              {category.fixedPlant
                ? (sample.codigo_reactor ? `Lote ${sample.codigo_reactor}` : "—")
                : reactorLabel(sample) || "—"}
            </p>
            <p className="text-sm font-semibold text-slate-500 dark:text-slate-400 leading-tight truncate" title={sample.nombre_material || sample.product_name}>
              {sample.nombre_material || sample.product_name || "—"}
            </p>
            {(sample.codigo_orden || sample.code) ? (
              <p className="text-sm font-semibold text-indigo-400 dark:text-indigo-400 tabular-nums leading-none">
                {sample.codigo_orden || sample.code}
              </p>
            ) : null}
          </div>
        </td>
      )}

      {/* Estado / Confirmar */}
      {visibleCols.has("estado") && <td className="px-3 py-3 whitespace-nowrap">
        {isCompleted && onDismiss ? (
          confirming ? (
            <RowStatusLabel status="completed" label="Listo" />
          ) : choosing ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleContinuar}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 active:scale-[0.98] transition-colors"
                title="Abrir nueva etapa con esta orden"
              >
                <Plus size={15} strokeWidth={2.5} />
                Continuar
              </button>
              <button
                type="button"
                onClick={handleTerminarClick}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-semibold text-white bg-emerald-500 hover:bg-emerald-600 active:scale-[0.98] transition-colors"
                title="Cerrar orden y enviar al historial"
              >
                <CheckCircle2 size={15} strokeWidth={2.5} />
                Terminar
              </button>
            </div>
          ) : (
            <ConfirmCta onClick={handleConfirm} />
          )
        ) : (
          <RowStatusLabel status={sample.status} />
        )}
      </td>}

      {/* Operador + turno + fase (columna unificada) */}
      {showEquipoCol && (
        <td className="px-3 py-3 whitespace-nowrap">
          <div className="flex flex-col gap-1 min-w-0">
            <span className="flex items-center gap-1.5 text-sm font-bold text-indigo-800 dark:text-indigo-200 uppercase tracking-wide leading-none">
              <User size={14} className="text-indigo-300 dark:text-indigo-500 flex-shrink-0" />
              {operador || "—"}
            </span>
            <div className="flex items-center gap-2 pl-0.5 flex-wrap">
              {turnoLabel && (
                <span className="bg-indigo-50 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 font-black text-xs px-2.5 py-0.5 rounded-full">
                  {turnoLabel}
                </span>
              )}
              {hasOrders && (
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold text-slate-500 bg-slate-100 border border-slate-200 dark:text-slate-400 dark:bg-slate-800 dark:border-slate-600">
                  Etapa {sample.fase || 1}
                </span>
              )}
              <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                (sample.attempt || 1) > 1
                  ? "text-amber-700 bg-amber-50 border-amber-200 dark:text-amber-300 dark:bg-amber-950/50 dark:border-amber-700/60"
                  : "text-slate-500 bg-slate-100 border-slate-200 dark:text-slate-400 dark:bg-slate-800 dark:border-slate-600"
              }`}>
                Intento {sample.attempt || 1}
              </span>
            </div>
          </div>
        </td>
      )}

      {/* Pasos — línea conectada */}
      {visibleCols.has("steps") && (
        <td className="px-3 py-3">
          <StepsTimeline
            steps={sample.steps}
            stepNames={stepNames}
            alerts={stepAlerts}
            onAck={onAckStep ? (name) => onAckStep(sample.id, [name]) : undefined}
          />
        </td>
      )}

      {/* Acciones */}
      <td className="px-3 py-3 whitespace-nowrap align-middle" onClick={e => e.stopPropagation()}>
        <div className="inline-flex items-center gap-1.5">
          {onRowClick && (
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); onRowClick(sample); }}
              className={`${ACTION_BTN_VER} h-8 w-14 shrink-0 rounded-md text-xs font-semibold leading-none p-0`}
            >
              Ver
            </button>
          )}
          {sample.status !== "cancelled" && (
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); onChat(sample); }}
              className={`relative ${ACTION_BTN_MENU} h-8 w-8 shrink-0 rounded-md p-0 ${
                unreadChat > 0 ? "!bg-red-500 !text-white !border-red-500" : ""
              }`}
              title="Mensajes"
              aria-label={unreadChat > 0 ? `Mensajes, ${unreadChat} sin leer` : "Mensajes"}
            >
              <MessageSquare size={15} strokeWidth={2.25} className="block" aria-hidden="true" />
              {unreadChat > 0 && (
                <span className="absolute -top-1 -right-1 bg-white text-red-500 text-[10px] font-black px-1 rounded-full border border-red-200 leading-none py-0.5">
                  {unreadChat > 9 ? "9+" : unreadChat}
                </span>
              )}
            </button>
          )}
          <button
            ref={menuBtnRef}
            type="button"
            onClick={(e) => { e.stopPropagation(); if (menuPos) { setMenuPos(null); return; } calcPos(); }}
            className={`relative ${ACTION_BTN_MENU} h-8 w-8 shrink-0 rounded-md p-0`}
            title="Opciones"
            aria-label="Opciones"
          >
            <MoreVertical size={16} strokeWidth={2.25} className="block" aria-hidden="true" />
          </button>
          {menuPos && createPortal(
            <>
              <div className="fixed inset-0" style={{ zIndex: 9998 }} onClick={(e) => { e.stopPropagation(); setMenuPos(null); }} />
              <div className="fixed bg-white dark:bg-gray-900 border-2 border-gray-200 dark:border-gray-700 rounded-2xl shadow-xl overflow-hidden min-w-[160px]"
                style={{ zIndex: 9999, top: menuPos.top, right: menuPos.right }}>
                {sample.status !== "cancelled" && (
                  <button type="button" onClick={(e) => { e.stopPropagation(); setMenuPos(null); onPin(sample.id); }}
                    className="w-full flex items-center gap-3 px-4 py-3 text-base font-semibold text-gray-700 dark:text-gray-300 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 transition-colors">
                    <Pin size={18} className="text-gray-400" /> Fijar
                  </button>
                )}
                {onEdit && (
                  <button type="button" onClick={(e) => { e.stopPropagation(); setMenuPos(null); onEdit(sample); }}
                    className="w-full flex items-center gap-3 px-4 py-3 text-base font-semibold text-gray-700 dark:text-gray-300 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 transition-colors border-t border-gray-100 dark:border-gray-800">
                    <PencilLine size={18} className="text-gray-400" /> Editar ticket
                  </button>
                )}
                {onDelete && isTicketEditable(sample) && (
                  <button type="button" onClick={(e) => { e.stopPropagation(); setMenuPos(null); onDelete(sample); }}
                    className="w-full flex items-center gap-3 px-4 py-3 text-base font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors border-t border-gray-100 dark:border-gray-800">
                    <Trash2 size={18} /> Eliminar ticket
                  </button>
                )}
                {(sample.status === "rejected" || sample.status === "cancelled") && onDismiss && (
                  <button type="button" onClick={(e) => { e.stopPropagation(); setMenuPos(null); onDismiss(sample.id); }}
                    className="w-full flex items-center gap-3 px-4 py-3 text-base font-semibold text-amber-600 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/30 transition-colors border-t border-gray-100 dark:border-gray-800">
                    <Archive size={18} /> Archivar
                  </button>
                )}
              </div>
            </>,
            document.body
          )}
        </div>
      </td>
    </tr>
    {showTerminarConfirm && createPortal(
      <div
        className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
        onClick={(e) => { e.stopPropagation(); setShowTerminarConfirm(false); }}
      >
        <div
          className="w-full max-w-md rounded-2xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 shadow-2xl p-5"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center gap-3 mb-3">
            <div className="w-10 h-10 rounded-xl bg-green-100 dark:bg-green-950/40 text-green-600 dark:text-green-400 flex items-center justify-center shrink-0">
              <CheckCircle2 size={20} />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold text-gray-900 dark:text-white">¿Terminar esta orden?</h3>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5 truncate">
                Ticket #{sample.ticket || sample.id}
                {(sample.codigo_orden || sample.code) ? ` · ${sample.codigo_orden || sample.code}` : ""}
              </p>
            </div>
          </div>
          <p className="text-sm text-gray-600 dark:text-gray-300 mb-5 leading-relaxed">
            Al confirmar, la orden se cerrará y se enviará al historial.
            El código de orden quedará bloqueado y no podrá usarse para nuevas etapas.
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setShowTerminarConfirm(false)}
              className="flex-1 py-2.5 px-3 rounded-xl border border-gray-200 dark:border-gray-700 text-sm font-semibold text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleTerminarConfirm}
              className="flex-1 py-2.5 px-3 rounded-xl bg-green-500 hover:bg-green-600 text-white text-sm font-bold transition-colors"
            >
              Sí, terminar orden
            </button>
          </div>
        </div>
      </div>,
      document.body
    )}
    </>
  );
}

/** Remonta la vista al cambiar de planta (menú de la ruta) para no arrastrar filtros ni datos. */
export default function PublicStatus() {
  const { planta } = useParams();
  return <PublicStatusView key={planta} />;
}

function PublicStatusView() {
  const category = useCategory();
  useDataEpochSync(category);
  const dismissedKey = category.storageKey("qc_dismissed_ids");
  const confirmedAtKey = category.storageKey("qc_confirmed_at");
  const pinnedKey = category.storageKey("qc_pinned_ids_public");
  const { planta: plantaParam } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const decodedPlanta = plantaParam ? decodeURIComponent(plantaParam) : (category.fixedPlant || "");
  const tankPlant = PT_ENABLED && category.id === "op" ? tankPlantFor(decodedPlanta) : null;
  const isMicro = Boolean(category.fixedPlant);
  const isTankCategory = category.hasOrders === false && !isMicro;
  const microAccess = useMicroAccess();
  // Analista en Microbiología: solo consulta (sin solicitudes, confirmar, editar ni chat)
  const viewOnly = isMicro && !!microAccess?.read_only;
  const location = useLocation();
  const backTo = backPathFrom(location.state);
  const switchPlants = category.id === "op"
    ? { opPlant: decodedPlanta, tankPlant }
    : { opPlant: opPlantFor(decodedPlanta, backTo), tankPlant: decodedPlanta };
  const focusKey = (searchParams.get("focus") || "").replace(/^#/, "").trim();
  const [highlightKey, setHighlightKey] = useState(focusKey);
  const [samples, setSamples] = useState([]);
  const [loadingList, setLoadingList] = useState(true);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [showSkeleton, setShowSkeleton] = useState(false);
  const [staggerRows, setStaggerRows] = useState(true);
  const [statusFilter, setStatusFilter] = useState("all");
  const [plantaFilter, setPlantaFilter] = useState(() => {
    if (decodedPlanta) return decodedPlanta;
    try { return localStorage.getItem("qc_planta_filter") || ""; }
    catch { return ""; }
  });
  const [apiSearch, setApiSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [dismissedIds, setDismissedIds] = useState(() => {
    try { return new Set(JSON.parse(localStorage.getItem(dismissedKey) || "[]")); }
    catch { return new Set(); }
  });
  const recentDismissRef = useRef(new Map());
  const liveRef = useRef(null); // createLiveSync de esta vista
  const [latestList] = useState(createLatest);
  const [latestDismissed] = useState(createLatest);
  const dismissedVersionRef = useRef(0); // sube con cada confirmación / restauración recibida
  const [latestUnread] = useState(createLatest);
  const dismissSample = useCallback((id) => {
    recentDismissRef.current.set(Number(id), Date.now());
    setDismissedIds(prev => {
      const next = new Set(prev);
      next.add(Number(id));
      try { localStorage.setItem(dismissedKey, JSON.stringify([...next])); } catch {}
      return next;
    });
    try {
      const dates = JSON.parse(localStorage.getItem(confirmedAtKey) || "{}");
      dates[Number(id)] = new Date().toISOString();
      localStorage.setItem(confirmedAtKey, JSON.stringify(dates));
    } catch {}
    axios.post(category.api(`/samples/${id}/dismiss`)).catch(() => {
      // No llegó al servidor: la siguiente revisión devuelve el ticket a la lista
      recentDismissRef.current.delete(Number(id));
      liveRef.current?.retrySoon();
    });
  }, [category, dismissedKey, confirmedAtKey]);

  const [showModal, setShowModal] = useState(false);
  const [newPhaseOrden, setNewPhaseOrden] = useState("");
  const [newSampleId, setNewSampleId] = useState(null);
  const [zoom, setZoom] = useState(readZoom);

  const changeZoom = useCallback((delta) => {
    setZoom((prev) => {
      const next = Math.round(Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, prev + delta)) * 10) / 10;
      try { localStorage.setItem(ZOOM_KEY, String(next)); } catch {}
      return next;
    });
  }, []);

  const COLS_PUBLIC = [
    { key: "reactor",  label: category.equipoLabel || "Reactor" },
    { key: "material", label: "Material" },
    { key: "estado",   label: "Estado" },
    { key: "turno",    label: "Turno" },
    { key: "operador", label: "Operador" },
    { key: "fase",     label: "Etapa" },
    { key: "steps",    label: "Pasos QC" },
  ];
  const storageKey = `qc_pub_hidden_cols_${decodedPlanta}`;
  const [hiddenCols, setHiddenCols] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || "null");
      if (Array.isArray(saved)) return new Set(saved);
    } catch {}
    return new Set();
  });
  const visibleCols = useMemo(
    () => new Set(COLS_PUBLIC.map(c => c.key).filter(k => !hiddenCols.has(k))),
    [hiddenCols]
  );
  const setVisibleCols = useCallback((updater) => {
    setHiddenCols(prev => {
      const allKeys = COLS_PUBLIC.map(c => c.key);
      const prevVisible = new Set(allKeys.filter(k => !prev.has(k)));
      const nextVisible = typeof updater === "function" ? updater(prevVisible) : updater;
      const nextHidden = new Set(allKeys.filter(k => !nextVisible.has(k)));
      try { localStorage.setItem(storageKey, JSON.stringify([...nextHidden])); } catch {}
      return nextHidden;
    });
  }, [storageKey]);
  const [showColMenu, setShowColMenu] = useState(false);
  const colMenuRef = useRef(null);
  useEffect(() => {
    const h = (e) => { if (colMenuRef.current && !colMenuRef.current.contains(e.target)) setShowColMenu(false); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);
  const [page, setPage] = useState(1);
  const highlightRef = useRef(null);
  const [pinnedIds, setPinnedIds] = useState(() => {
    try { return JSON.parse(localStorage.getItem(pinnedKey) || "[]").map(Number); }
    catch { return []; }
  });
  const [chatSample, setChatSample] = useState(null);
  const [detailSample, setDetailSample] = useState(null);
  const [editSample, setEditSample] = useState(null);
  const [deleteSample, setDeleteSample] = useState(null);
  const [unreadOperatorChat, setUnreadOperatorChat] = useState({});

  const markChatRead = useCallback((id) => {
    setUnreadOperatorChat(prev => ({ ...prev, [id]: 0 }));
  }, []);
  const { dark } = useTheme();
  const { toasts, addToast, removeToast } = useToast();
  usePlantPresence(decodedPlanta);

  const handleFilterChange = useCallback((filters) => {
    setStatusFilter(filters.status || "all");
    if (!decodedPlanta) {
      setPlantaFilter(filters.planta || "");
    }
    setApiSearch(typeof filters.search === "string" ? filters.search : "");
    if (Object.prototype.hasOwnProperty.call(filters, "dateFrom")) {
      setDateFrom(typeof filters.dateFrom === "string" ? filters.dateFrom : "");
    }
    if (Object.prototype.hasOwnProperty.call(filters, "dateTo")) {
      setDateTo(typeof filters.dateTo === "string" ? filters.dateTo : "");
    }
  }, [decodedPlanta]);

  const loadSamples = useCallback(async (opts = {}) => {
    const silent = opts.silent === true;
    const vigente = latestList(); // una respuesta vieja no debe pisar a una más nueva
    if (!silent) setLoadingList(true);
    try {
      // Solo lo que la vista muestra (grupos sin confirmar + el ticket de ?focus=), no todo el historial
      const params = { vista: "activas" };
      if (focusKey) params.focus = focusKey;
      if (apiSearch) params.search = apiSearch;
      if (statusFilter && statusFilter !== "all") params.status = statusFilter;
      if (plantaFilter?.trim()) params.planta = plantaFilter.trim();
      const df = typeof dateFrom === "string" && /^\d{4}-\d{2}-\d{2}$/.test(dateFrom.trim()) ? dateFrom.trim() : "";
      const dt = typeof dateTo === "string" && /^\d{4}-\d{2}-\d{2}$/.test(dateTo.trim()) ? dateTo.trim() : "";
      if (df) params.date_from = df;
      if (dt) params.date_to = dt;
      const r = await axios.get(category.api("/samples/public"), { params });
      if (vigente()) setSamples(r.data);
      return true;
    } catch {
      if (!vigente()) return true;
      if (!silent) setSamples([]);
      liveRef.current?.retrySoon();
      return false;
    } finally {
      if (!silent) setLoadingList(false);
      if (vigente()) setHasLoaded(true);
    }
  }, [apiSearch, statusFilter, plantaFilter, dateFrom, dateTo, focusKey, category, latestList]);

  // El esqueleto solo aparece si la primera carga tarda; si llega rápido se evita el parpadeo.
  useEffect(() => {
    if (hasLoaded) { setShowSkeleton(false); return; }
    const t = setTimeout(() => setShowSkeleton(true), 250);
    return () => clearTimeout(t);
  }, [hasLoaded]);

  // Las filas entran escalonadas solo al abrir la vista; las que llegan después aparecen sin retraso.
  useEffect(() => {
    if (!hasLoaded) return;
    const t = setTimeout(() => setStaggerRows(false), 1200);
    return () => clearTimeout(t);
  }, [hasLoaded]);

  const loadSamplesRef = useRef(loadSamples);
  useEffect(() => { loadSamplesRef.current = loadSamples; }, [loadSamples]);

  const reloadTimerRef = useRef(null);
  const scheduleReload = useCallback((delay = 350) => {
    if (reloadTimerRef.current) clearTimeout(reloadTimerRef.current);
    reloadTimerRef.current = setTimeout(() => {
      reloadTimerRef.current = null;
      loadSamplesRef.current({ silent: true });
    }, delay);
  }, []);

  // La BD manda: los IDs guardados en el navegador pueden ser de tablas ya reiniciadas.
  // Se respetan unos segundos las confirmaciones locales cuyo POST aún no llega al servidor.
  const loadDismissed = useCallback(async () => {
    const vigente = latestDismissed();
    const version = dismissedVersionRef.current;
    let server;
    try { server = await fetchServerDismissed(category); } catch { return false; }
    if (!vigente()) return true; // ya hay otra consulta más nueva en camino
    // Si entretanto llegó una confirmación / restauración, esta lista ya es vieja: se vuelve a pedir
    if (!server || version !== dismissedVersionRef.current) return false;
    const now = Date.now();
    for (const [id, ts] of recentDismissRef.current) {
      if (now - ts < RECENT_DISMISS_MS) server.add(id);
      else recentDismissRef.current.delete(id);
    }
    persistDismissed(category, server);
    setDismissedIds(prev => (sameIdSet(prev, server) ? prev : server));
    return true;
  }, [category, latestDismissed]);

  useEffect(() => {
    loadSamples();
  }, [loadSamples]);

  // Persist pins
  useEffect(() => {
    localStorage.setItem(pinnedKey, JSON.stringify(pinnedIds));
  }, [pinnedIds, pinnedKey]);

  // Actualización automática por sockets (el respaldo está en createLiveSync)
  useEffect(() => {
    const socket = getSocket();

    const patchSample = (s, id, patch) => {
      const withActivity = { ...patch, updated_at: patch.updated_at || new Date().toISOString() };
      if (s.id === id) return { ...s, ...withActivity };
      if (s.grouped_samples?.some(gs => gs.id === id)) {
        return {
          ...s,
          ...(s.id === id ? withActivity : {}),
          updated_at: withActivity.updated_at,
          grouped_samples: s.grouped_samples.map(gs => gs.id === id ? { ...gs, ...withActivity } : gs),
        };
      }
      return s;
    };

    // Parche inmediato + recarga silenciosa (datos completos en todas las PCs)
    const handleStatusChange = ({ id, status }) => {
      setSamples(prev => prev.map(s => patchSample(s, id, { status })));
      setDetailSample(prev => prev ? patchSample(prev, id, { status }) : prev);
      scheduleReload();
    };

    const handleStepsUpdated = ({ sampleId, status, steps, attempt }) => {
      const patch = { status, steps };
      if (attempt != null && Number(attempt) > 0) patch.attempt = Number(attempt);
      setSamples(prev => prev.map(s => patchSample(s, sampleId, patch)));
      setDetailSample(prev => prev ? patchSample(prev, sampleId, patch) : prev);
      scheduleReload();
    };

    const handleNewSample = () => scheduleReload(150);
    const handleAssigned = () => scheduleReload();
    const handleDisplayChanged = (payload) => {
      // Los mensajes de chat no cambian la lista, solo los contadores de sin leer
      if (payload?.type === "chat" || payload?.type === "chat-read") return;
      scheduleReload(200);
    };

    const handleDismissed = ({ id }) => {
      dismissedVersionRef.current += 1;
      setDismissedIds(prev => {
        const next = new Set(prev);
        next.add(Number(id));
        try { localStorage.setItem(dismissedKey, JSON.stringify([...next])); } catch {}
        return next;
      });
      try {
        const dates = JSON.parse(localStorage.getItem(confirmedAtKey) || "{}");
        dates[Number(id)] = new Date().toISOString();
        localStorage.setItem(confirmedAtKey, JSON.stringify(dates));
      } catch {}
      scheduleReload(200);
    };

    const handleRestored = ({ id }) => {
      dismissedVersionRef.current += 1;
      recentDismissRef.current.delete(Number(id));
      setDismissedIds(prev => {
        const next = new Set(prev);
        next.delete(Number(id));
        try { localStorage.setItem(dismissedKey, JSON.stringify([...next])); } catch {}
        return next;
      });
      try {
        const dates = JSON.parse(localStorage.getItem(confirmedAtKey) || "{}");
        delete dates[Number(id)];
        localStorage.setItem(confirmedAtKey, JSON.stringify(dates));
      } catch {}
      scheduleReload(200);
    };

    const listeners = [
      ["sample-status-changed", handleStatusChange],
      ["sample-steps-updated", handleStepsUpdated],
      ["new-sample", handleNewSample],
      ["sample-assigned", handleAssigned],
      ["sample-dismissed", handleDismissed],
      ["sample-restored", handleRestored],
      ["display-changed", handleDisplayChanged],
      ["sample-edited", handleDisplayChanged],
      ["sample-deleted", handleDisplayChanged],
    ];
    listeners.forEach(([name, fn]) => socket.on(category.evt(name), fn));

    return () => {
      listeners.forEach(([name, fn]) => socket.off(category.evt(name), fn));
      if (reloadTimerRef.current) clearTimeout(reloadTimerRef.current);
    };
  }, [scheduleReload, category, dismissedKey, confirmedAtKey]);


  const activityAt = (s) => {
    const t = new Date(s?.updated_at || s?.created_at || 0).getTime();
    return Number.isNaN(t) ? 0 : t;
  };

  const sorted = useMemo(() =>
    [...samples].sort((a, b) => activityAt(b) - activityAt(a) || (b.id - a.id)),
    [samples]
  );

  const isOlderThan24h = useCallback((dateValue) => {
    if (!dateValue) return false;
    const t = new Date(dateValue).getTime();
    if (Number.isNaN(t)) return false;
    return Date.now() - t >= AUTO_HIDE_AFTER_HOURS * 60 * 60 * 1000;
  }, []);

  const groupedSamples = useMemo(() => {
    const groups = new Map();
    const seenIds = new Set();

    for (const sample of sorted) {
      const sampleId = Number(sample.id);
      if (seenIds.has(sampleId)) continue;
      seenIds.add(sampleId);
      const orderKey = String(sample.codigo_orden || sample.code || sample.id);
      const current = groups.get(orderKey);

      if (!current) {
        groups.set(orderKey, { ...sample, grouped_samples: [sample], phase_count: 1 });
        continue;
      }

      const currentFase = Number(current.fase || 1);
      const incomingFase = Number(sample.fase || 1);
      const currentAttempt = Number(current.attempt || 1);
      const incomingAttempt = Number(sample.attempt || 1);
      const currentDate = activityAt(current);
      const incomingDate = activityAt(sample);
      const incomingIsNewer =
        incomingFase > currentFase ||
        (incomingFase === currentFase && (
          incomingAttempt > currentAttempt ||
          (incomingAttempt === currentAttempt && incomingDate > currentDate)
        ));

      if (incomingIsNewer) {
        groups.set(orderKey, {
          ...sample,
          grouped_samples: [sample, ...(current.grouped_samples || [])],
          phase_count: (current.grouped_samples || []).length + 1,
        });
      } else {
        current.grouped_samples = [...(current.grouped_samples || []), sample];
        current.phase_count = current.grouped_samples.length;
        // La actividad del grupo es la más reciente de sus fases
        if (incomingDate > activityAt(current)) {
          current.updated_at = sample.updated_at || sample.created_at;
        }
      }
    }

    return [...groups.values()].sort((a, b) => {
      const aMax = Math.max(...(a.grouped_samples || [a]).map(activityAt));
      const bMax = Math.max(...(b.grouped_samples || [b]).map(activityAt));
      return bMax - aMax || (b.id - a.id);
    });
  }, [sorted]);

  // Modal abierto: sincronizar con la lista fresca (sockets / poll) sin cerrarlo
  useEffect(() => {
    setDetailSample((prev) => {
      if (!prev) return prev;
      const fresh = findDetailInGroups(groupedSamples, prev);
      if (!fresh) return prev;
      if (detailFingerprint(prev) === detailFingerprint(fresh)) return prev;
      return fresh;
    });
  }, [groupedSamples]);

  const visibleSamples = useMemo(() => (
    groupedSamples.filter((sample) => {
      if (sampleMatchesFocus(sample, focusKey)) return true;
      if (dismissedIds.has(Number(sample.id))) return false;
      return true;
    })
  ), [groupedSamples, dismissedIds, focusKey]);

  const pinnedSamples = visibleSamples.filter(s => pinnedIds.includes(Number(s.id)));
  const unpinned = visibleSamples.filter(s => !pinnedIds.includes(Number(s.id)));
  const totalPages = Math.ceil(unpinned.length / PAGE_SIZE);
  const paginated = unpinned.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  useEffect(() => {
    if (focusKey) setHighlightKey(focusKey);
  }, [focusKey]);

  useEffect(() => {
    if (!focusKey || loadingList) return;
    const idx = unpinned.findIndex((s) => sampleMatchesFocus(s, focusKey));
    if (idx < 0) return;
    const nextPage = Math.floor(idx / PAGE_SIZE) + 1;
    setPage((p) => (p === nextPage ? p : nextPage));
  }, [focusKey, loadingList, visibleSamples]);

  useEffect(() => {
    if (!focusKey || loadingList) return;
    const t = setTimeout(() => {
      highlightRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 120);
    return () => clearTimeout(t);
  }, [focusKey, loadingList, page]);

  useEffect(() => {
    if (!highlightKey || loadingList) return;
    const t = setTimeout(() => {
      setHighlightKey("");
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        if (!next.has("focus")) return prev;
        next.delete("focus");
        return next;
      }, { replace: true });
    }, 3100);
    return () => clearTimeout(t);
  }, [highlightKey, loadingList, setSearchParams]);

  // Derive ordered step names from samples (excluding hidden steps)
  // Pasos que cambiaron desde la última vez que esta PC los vio (pulsan hasta que los tocan)
  const { alerts: stepAlerts, ack: ackSteps } = useStepAlerts(
    samples,
    category.storageKey(`qc_step_seen:${decodedPlanta}`),
    hasLoaded
  );
  const openDetail = useCallback((s) => {
    if (s) ackSteps(s.id);
    setDetailSample(s);
  }, [ackSteps]);
  // Con el ticket abierto, lo que cambie ya se está viendo
  useEffect(() => {
    if (detailSample && stepAlerts.has(Number(detailSample.id))) ackSteps(detailSample.id);
  }, [detailSample, stepAlerts, ackSteps]);

  const stepNames = useMemo(() => {
    const seen = new Map(); // name -> order_index
    for (const s of visibleSamples) {
      for (const step of (s.steps || [])) {
        if (!HIDDEN_STEPS.has(step.step_name) && !seen.has(step.step_name)) {
          seen.set(step.step_name, step.order_index ?? 999);
        }
      }
    }
    return [...seen.entries()].sort((a, b) => a[1] - b[1]).map(([name]) => name);
  }, [visibleSamples]);

  const togglePin = useCallback((id) => {
    const numId = Number(id);
    setPinnedIds(prev =>
      prev.includes(numId) ? prev.filter(x => x !== numId) : [...prev, numId]
    );
  }, []);

  // Mensajes sin leer del operador
  const loadUnread = useCallback(async () => {
    const vigente = latestUnread();
    try {
      const r = await axios.get(category.api("/chat/unread-operator/counts"));
      if (!vigente()) return true;
      const map = {};
      r.data.forEach(row => { map[row.muestra_id] = row.count; });
      setUnreadOperatorChat(map);
      return true;
    } catch {
      if (!vigente()) return true;
      liveRef.current?.retrySoon();
      return false;
    }
  }, [category, latestUnread]);

  useEffect(() => {
    const socket = getSocket();
    const onChat = (payload) => {
      // Lo que escribe el operador no cuenta como "sin leer" para el operador
      if (payload?.type === "chat" && payload.sender_role !== "operator") loadUnread();
    };
    const displayEvt = category.evt("display-changed");
    const readEvt = category.evt("chat-read-operator");
    socket.on(displayEvt, onChat);
    socket.on(readEvt, loadUnread);
    return () => {
      socket.off(displayEvt, onChat);
      socket.off(readEvt, loadUnread);
    };
  }, [category, loadUnread]);

  // Respaldo del socket: al reconectar, al volver a la pestaña y de vez en cuando se pide todo otra vez
  useEffect(() => {
    loadDismissed().then((ok) => { if (!ok) liveRef.current?.retrySoon(); });
    loadUnread();
    const live = createLiveSync({
      socket: getSocket(),
      sync: async () => {
        const ok = await Promise.all([loadSamplesRef.current({ silent: true }), loadDismissed(), loadUnread()]);
        return ok.every(Boolean);
      },
    });
    liveRef.current = live;
    return () => {
      live.stop();
      liveRef.current = null;
    };
  }, [loadDismissed, loadUnread]);

  const hasActiveListFilters =
    Boolean(apiSearch) ||
    (statusFilter && statusFilter !== "all") ||
    (Boolean(plantaFilter?.trim()) && plantaFilter.trim() !== decodedPlanta) ||
    Boolean(dateFrom) ||
    Boolean(dateTo);

  useEffect(() => { setPage(1); }, [apiSearch, statusFilter, plantaFilter, dateFrom, dateTo]);

  return (
    <div className="h-screen bg-slate-50 dark:bg-gray-950 flex flex-col overflow-hidden">
      {/* Header */}
      <header
        className={`flex-shrink-0 relative z-30 bg-white dark:bg-gray-900 border-b border-slate-200 dark:border-gray-800 shadow-sm dark:shadow-none ${
          isMicro ? "border-t-4 border-t-teal-500" : isTankCategory ? "border-t-4 border-t-violet-500" : "border-t-4 border-t-indigo-500"
        }`}
      >
        <div className="min-h-16 px-4 py-2.5 flex items-center gap-2 sm:gap-3 max-xl:flex-wrap">

          {/* ── Logo + ruta (Plantas › planta ▾) ── */}
          <Link to="/inicio" className="flex items-center flex-shrink-0 px-1 rounded-lg active:scale-95 transition-transform" title="Inicio">
            <img src="/LogoKao.png" alt="KAO" className={PUBLIC_NAV_LOGO} />
          </Link>
          <span className="hidden sm:block w-px h-7 bg-slate-200 dark:bg-gray-700 flex-shrink-0" aria-hidden="true" />
          {decodedPlanta && <PlantBreadcrumb category={category} planta={decodedPlanta} backTo={backTo} />}

          {/* ── Buscador: fila completa bajo xl para no solaparse ── */}
          <div className="order-last basis-full min-w-0 xl:order-none xl:basis-auto xl:flex-1 xl:min-w-[10rem] xl:max-w-md xl:ml-2">
            <SearchBar
              placeholder={isMicro ? "Buscar ticket, lote o material…" : category.hasOrders === false ? "Buscar ticket o tanque…" : "Buscar ticket u orden…"}
              onFilterChange={handleFilterChange}
              showStatusFilter={true}
              showPlantaFilter={false}
              showDateFilter={true}
              persistFilters={!decodedPlanta}
            />
          </div>

          {/* ── Acciones ── */}
          <div className="flex items-center gap-2 flex-shrink-0 ml-auto flex-nowrap">

            {/* Actualizar · columnas · historial */}
            <div className={NAV_GROUP}>
            <button
              type="button"
              onClick={() => window.location.reload()}
              aria-label="Actualizar página"
              className={NAV_GROUP_BTN}
              title="Actualizar página (Ctrl+F5)"
            >
              <RefreshCw size={17} />
            </button>
            <span className={NAV_GROUP_SEP} aria-hidden="true" />

            {/* Selector de columnas */}
            <div ref={colMenuRef} className="relative">
              <button
                onClick={() => setShowColMenu(v => !v)}
                aria-label="Mostrar u ocultar columnas"
                className={`${NAV_GROUP_BTN} ${showColMenu ? "bg-slate-100 dark:bg-gray-800 text-slate-700 dark:text-gray-200" : ""}`}
                title="Mostrar/ocultar columnas"
              >
                <Columns3 size={17} />
              </button>
              {showColMenu && (
                <div className="absolute right-0 top-full mt-2 w-52 bg-white dark:bg-gray-900 border-2 border-gray-200 dark:border-gray-700 rounded-2xl shadow-xl z-50 overflow-hidden py-1">
                  {COLS_PUBLIC.filter(col => col.key !== "turno" && col.key !== "fase" && col.key !== "reactor").map(col => {
                    const isEquipo = col.key === "operador";
                    const isMaterial = col.key === "material";
                    const checked = isEquipo
                      ? EQUIPO_COL_KEYS.some(k => visibleCols.has(k))
                      : isMaterial
                        ? MATERIAL_COL_KEYS.some(k => visibleCols.has(k))
                        : visibleCols.has(col.key);
                    return (
                    <label key={col.key} className="flex items-center gap-3 px-4 py-3.5 hover:bg-gray-50 dark:hover:bg-gray-800 cursor-pointer transition-colors min-h-[52px]">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => setVisibleCols(prev => {
                          const next = new Set(prev);
                          if (isEquipo) {
                            const on = EQUIPO_COL_KEYS.some(k => next.has(k));
                            EQUIPO_COL_KEYS.forEach(k => (on ? next.delete(k) : next.add(k)));
                          } else if (isMaterial) {
                            const on = MATERIAL_COL_KEYS.some(k => next.has(k));
                            MATERIAL_COL_KEYS.forEach(k => (on ? next.delete(k) : next.add(k)));
                          } else {
                            next.has(col.key) ? next.delete(col.key) : next.add(col.key);
                          }
                          return next;
                        })}
                        className="w-5 h-5 rounded accent-indigo-600 flex-shrink-0"
                      />
                      <span className="text-base font-medium text-gray-700 dark:text-gray-200">{col.label}</span>
                    </label>
                    );
                  })}
                  <div className="border-t border-gray-100 dark:border-gray-800 mt-1 pt-1 px-3 pb-2">
                    <button
                      onClick={() => setVisibleCols(new Set(COLS_PUBLIC.map(c => c.key)))}
                      className="text-sm text-indigo-600 dark:text-indigo-400 font-semibold hover:underline py-1"
                    >
                      Restaurar todo
                    </button>
                  </div>
                </div>
              )}
            </div>

            <span className={NAV_GROUP_SEP} aria-hidden="true" />
            <Link
              to={category.plantPath(decodedPlanta, "/historial")}
              state={backTo ? { backTo } : undefined}
              aria-label="Historial completo"
              className={NAV_GROUP_BTN}
              title="Historial completo"
            >
              <History size={17} />
            </Link>
            </div>

            {/* Zoom − / + */}
            <div className={NAV_GROUP} title="Zoom de la vista">
              <button
                type="button"
                onClick={() => changeZoom(-ZOOM_STEP)}
                disabled={zoom <= ZOOM_MIN}
                aria-label="Alejar"
                className={`${NAV_GROUP_BTN} disabled:opacity-35 disabled:cursor-not-allowed`}
                title="Alejar (−)"
              >
                <Minus size={16} strokeWidth={2.5} />
              </button>
              <button
                type="button"
                onClick={() => { setZoom(1); try { localStorage.setItem(ZOOM_KEY, "1"); } catch {} }}
                className="min-w-[3rem] h-9 px-1 text-center text-xs font-bold tabular-nums text-slate-600 dark:text-gray-300 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors"
                title="Restablecer a 100%"
              >
                {Math.round(zoom * 100)}%
              </button>
              <button
                type="button"
                onClick={() => changeZoom(ZOOM_STEP)}
                disabled={zoom >= ZOOM_MAX}
                aria-label="Acercar"
                className={`${NAV_GROUP_BTN} disabled:opacity-35 disabled:cursor-not-allowed`}
                title="Acercar (+)"
              >
                <Plus size={16} strokeWidth={2.5} />
              </button>
            </div>

            {PT_ENABLED && !isMicro && (
              <PlantTankSwitch
                active={category.id === "op" ? "op" : "tank"}
                opPlant={switchPlants.opPlant}
                tankPlant={switchPlants.tankPlant}
                currentPath={location.pathname + location.search}
              />
            )}

            {viewOnly && (
              <span
                title="Entraste como analista: puedes consultar, pero no registrar ni modificar solicitudes"
                className="flex items-center justify-center gap-1.5 h-10 px-3 rounded-xl border border-slate-200 dark:border-gray-700 bg-slate-50 dark:bg-gray-800 text-slate-600 dark:text-gray-300 text-sm font-bold whitespace-nowrap"
              >
                <Eye size={16} strokeWidth={2.5} aria-hidden />
                Solo vista
              </span>
            )}

            {isMicro && microAccess && (
              <button
                type="button"
                onClick={() => clearMicroAccess()}
                title={`Entró ${microAccess.editor?.name || ""} · acceso hasta las ${fmtTime(microAccess.expires_at)} · clic para bloquear`}
                className="flex items-center justify-center gap-1.5 h-10 px-3 rounded-xl border border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300 hover:bg-teal-100 dark:hover:bg-teal-900/50 active:scale-95 text-sm font-bold whitespace-nowrap transition-all"
              >
                <Lock size={16} strokeWidth={2.5} aria-hidden />
                <span className="hidden xl:inline">Bloquear</span>
              </button>
            )}

            {viewOnly ? null : isMicro ? (
              <button
                onClick={() => setShowModal(true)}
                className="flex items-center justify-center gap-1.5 h-10 px-3 xl:px-4 rounded-xl bg-teal-600 hover:bg-teal-500 active:scale-95 text-white text-sm font-bold whitespace-nowrap shadow-sm shadow-teal-600/25 transition-all"
              >
                <Plus size={17} strokeWidth={2.5} />
                <span className="hidden sm:inline">Nueva solicitud</span>
              </button>
            ) : (
              <button
                onClick={() => setShowModal(true)}
                className="flex items-center justify-center gap-1.5 h-10 px-3 xl:px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 active:scale-95 text-white text-sm font-bold whitespace-nowrap shadow-sm shadow-indigo-600/25 transition-all"
              >
                <Plus size={17} strokeWidth={2.5} />
                <span className="hidden sm:inline">Nueva</span>
                <span className="hidden 2xl:inline">Muestra</span>
              </button>
            )}
          </div>

        </div>
      </header>

      <div className="flex-1 min-h-0 flex flex-col overflow-hidden" style={{ zoom }}>
      <div className="flex-1 min-h-0 flex flex-col w-full px-4 pt-3 pb-2 gap-3 overflow-hidden">

        {/* Pinned cards */}
        {pinnedSamples.length > 0 && (
          <div className="flex-shrink-0 animate-soft-in">
            <div className="flex items-center gap-2 mb-3">
              <Pin size={16} className="text-indigo-500 fill-indigo-500" />
              <span className="text-lg font-bold text-gray-700 dark:text-gray-300">Muestras fijadas</span>
              <span className="text-base text-gray-400 dark:text-gray-600">({pinnedSamples.length})</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
              {pinnedSamples.map(s => (
                <SampleGridCard
                  key={s.id}
                  sample={s}
                  isNew={s.id === newSampleId}
                  isFocused={sampleMatchesFocus(s, highlightKey)}
                  cardRef={sampleMatchesFocus(s, highlightKey) ? highlightRef : undefined}
                  pinned={true}
                  onPin={togglePin}
                  onChat={setChatSample}
                  unreadChat={unreadOperatorChat[s.id] || 0}
                  onCardClick={() => openDetail(s)}
                  onNewPhase={viewOnly ? undefined : (s) => { setNewPhaseOrden(s.codigo_orden || ""); setShowModal(true); }}
                  onDismiss={viewOnly ? undefined : dismissSample}
                />
              ))}
            </div>
            {unpinned.length > 0 && <hr className="mt-4 border-gray-200 dark:border-gray-800" />}
          </div>
        )}

        {/* Esqueleto con la forma de la tabla (solo si la primera carga tarda) */}
        {showSkeleton && !hasLoaded && <TableSkeleton />}

        {/* No results */}
        {hasLoaded && visibleSamples.length === 0 && (
          <div className="flex-1 flex flex-col items-center justify-center text-center py-10 animate-soft-in">
            <AlertCircle size={52} className="mx-auto text-gray-300 dark:text-gray-700 mb-4" />
            <p className="text-gray-600 dark:text-gray-400 font-bold text-2xl mb-2">
              {hasActiveListFilters ? "Sin resultados" : "No hay muestras registradas"}
            </p>
            <p className="text-gray-400 dark:text-gray-600 text-lg">
              {hasActiveListFilters
                ? "Intenta con otra búsqueda"
                : isMicro ? (viewOnly ? "Aquí aparecerán las solicitudes que registre el jefe de turno" : "El jefe de turno registra las solicitudes con \"Nueva solicitud\"") : "Toca \"Nueva Muestra\" para registrar una"}
            </p>
          </div>
        )}

        {/* Tabla: solo el cuerpo hace scroll; navbar y footer fijos */}
        {hasLoaded && unpinned.length > 0 && (
          <>
          <div className={`flex-1 min-h-0 bg-white dark:bg-gray-900 border-2 border-gray-200 dark:border-gray-700 rounded-2xl shadow-sm overflow-auto enter-fade transition-opacity duration-200 ${loadingList ? "opacity-60" : ""}`}>
            <table className="w-full border-separate border-spacing-0">
                <thead>
                  <tr>
                    <th className="sticky top-0 z-20 p-0 bg-gray-50 dark:bg-gray-800 border-b-2 border-gray-200 dark:border-gray-700" style={{ width: 12 }} aria-hidden="true" />
                    <th className="sticky top-0 z-20 px-3 py-3 text-left text-xs font-black text-gray-500 dark:text-gray-400 uppercase tracking-wider bg-gray-50 dark:bg-gray-800 border-b-2 border-gray-200 dark:border-gray-700">Ticket</th>
                    {MATERIAL_COL_KEYS.some(k => visibleCols.has(k)) && <th className="sticky top-0 z-20 px-4 py-3 text-left text-xs font-black text-gray-500 dark:text-gray-400 uppercase tracking-wider bg-gray-50 dark:bg-gray-800 border-b-2 border-gray-200 dark:border-gray-700">Material</th>}
                    {visibleCols.has("estado")   && <th className="sticky top-0 z-20 px-3 py-3 text-left text-xs font-black text-gray-500 dark:text-gray-400 uppercase tracking-wider bg-gray-50 dark:bg-gray-800 border-b-2 border-gray-200 dark:border-gray-700">Estado</th>}
                    {EQUIPO_COL_KEYS.some(k => visibleCols.has(k)) && <th className="sticky top-0 z-20 px-3 py-3 text-left text-xs font-black text-gray-500 dark:text-gray-400 uppercase tracking-wider bg-gray-50 dark:bg-gray-800 border-b-2 border-gray-200 dark:border-gray-700">Operador</th>}
                    {visibleCols.has("steps") && <th className="sticky top-0 z-20 px-3 py-3 text-left text-xs font-black text-gray-500 dark:text-gray-400 uppercase tracking-wider bg-gray-50 dark:bg-gray-800 border-b-2 border-gray-200 dark:border-gray-700">Pasos</th>}
                    <th className="sticky top-0 z-20 px-3 py-3 text-left text-xs font-black text-gray-500 dark:text-gray-400 uppercase tracking-wider bg-gray-50 dark:bg-gray-800 border-b-2 border-gray-200 dark:border-gray-700">Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {paginated.map((s, i) => (
                    <SampleRow
                      key={s.id}
                      sample={s}
                      isNew={s.id === newSampleId}
                      isFocused={sampleMatchesFocus(s, highlightKey)}
                      rowRef={sampleMatchesFocus(s, highlightKey) ? highlightRef : undefined}
                      enterDelay={staggerRows ? Math.min(i, 10) * 45 : 0}
                      onPin={togglePin}
                      onChat={setChatSample}
                      unreadChat={unreadOperatorChat[s.id] || 0}
                      stepNames={stepNames}
                      stepAlerts={stepAlerts.get(Number(s.id))}
                      onAckStep={ackSteps}
                      onRowClick={openDetail}
                      onDismiss={viewOnly ? undefined : dismissSample}
                      onNewPhase={viewOnly ? undefined : (s) => { setNewPhaseOrden(s.codigo_orden || ""); setShowModal(true); }}
                      onEdit={viewOnly ? undefined : setEditSample}
                      onDelete={viewOnly ? undefined : setDeleteSample}
                      visibleCols={visibleCols}
                    />
                  ))}
                </tbody>
              </table>
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex-shrink-0 flex items-center justify-between py-1">
              <span className="text-base font-semibold text-gray-500 dark:text-gray-400">
                Mostrando {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, unpinned.length)} de {unpinned.length}
              </span>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setPage(p => Math.max(1, p - 1))}
                  disabled={page === 1}
                  className="px-5 py-3 text-base font-bold rounded-xl border-2 border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 disabled:opacity-40 disabled:cursor-not-allowed transition-all"
                >
                  ← Anterior
                </button>
                {Array.from({ length: totalPages }, (_, i) => i + 1).map(n => (
                  <button
                    key={n}
                    onClick={() => setPage(n)}
                    className={`w-12 h-12 text-base font-bold rounded-xl transition-all ${
                      n === page
                        ? "bg-indigo-600 text-white shadow-md"
                        : "text-gray-500 dark:text-gray-400 border-2 border-gray-200 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-800"
                    }`}
                  >
                    {n}
                  </button>
                ))}
                <button
                  onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                  disabled={page === totalPages}
                  className="px-5 py-3 text-base font-bold rounded-xl border-2 border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 disabled:opacity-40 disabled:cursor-not-allowed transition-all"
                >
                  Siguiente →
                </button>
              </div>
            </div>
          )}
          </>
        )}
      </div>

      <footer className="flex-shrink-0 text-center text-gray-300 dark:text-gray-700 text-xs py-3 border-t border-gray-200 dark:border-gray-900">
        QC Track · Sistema de Control de Calidad
      </footer>
      </div>

      <ToastContainer toasts={toasts} onRemove={removeToast} />

      {showModal && isMicro && !viewOnly && (
        <MicroRequestModal
          onClose={() => setShowModal(false)}
          onCreated={(newSample) => {
            setShowModal(false);
            setSamples(prev => (
              prev.some(s => Number(s.id) === Number(newSample.id)) ? prev : [newSample, ...prev]
            ));
            setPage(1);
            setNewSampleId(newSample.id);
            setTimeout(() => setNewSampleId(null), 4000);
            addToast("success", `Solicitud #${newSample.ticket || newSample.id} registrada.`, "Microbiología");
          }}
        />
      )}

      {showModal && !isMicro && (
        <NewSampleModal
          onClose={() => { setShowModal(false); setNewPhaseOrden(""); }}
          samples={samples}
          initialCodigoOrden={newPhaseOrden}
          initialPlanta={decodedPlanta}
          onViewSample={(s) => { setShowModal(false); setNewPhaseOrden(""); setDetailSample(s); }}
          onCreated={(newSample) => {
            setShowModal(false);
            setNewPhaseOrden("");
            setSamples(prev => (
              prev.some(s => Number(s.id) === Number(newSample.id)) ? prev : [newSample, ...prev]
            ));
            setPage(1);
            setNewSampleId(newSample.id);
            setTimeout(() => setNewSampleId(null), 4000);
            addToast("success", `Muestra "${newSample.product_name}" creada exitosamente.`, "Muestra registrada");
          }}
        />
      )}

      {/* Row detail modal */}
      {detailSample && (
        <SampleRowModal
          sample={detailSample}
          onClose={() => setDetailSample(null)}
          onPin={togglePin}
          unreadChat={unreadOperatorChat[detailSample.id] || 0}
          pinned={pinnedIds.includes(Number(detailSample.id))}
          onReadChat={markChatRead}
          chatReadOnly={viewOnly}
        />
      )}

      {editSample && <EditTicketModal sample={editSample} onClose={() => setEditSample(null)} />}
      {deleteSample && (
        <DeleteTicketModal
          sample={deleteSample}
          onClose={() => setDeleteSample(null)}
          onDeleted={(data) => {
            addToast("success", `Ticket #${data.ticket || data.id} eliminado`);
            setDetailSample((cur) => (cur && Number(cur.id) === Number(data.id) ? null : cur));
          }}
        />
      )}

      {/* Chat drawer */}
      {chatSample && (
        <>
          <div
            className="fixed inset-0 bg-black/20 dark:bg-black/50 z-40"
            onClick={() => setChatSample(null)}
          />
          <div className="fixed right-0 top-0 bottom-0 w-full max-w-sm z-50 p-4 flex flex-col" style={{ paddingBottom: "calc(1rem + var(--osk-height, 0px))" }}>
            <ChatPanel
              sampleId={chatSample.id}
              sampleCode={chatSample.codigo_orden || chatSample.code}
              senderName={[chatSample.nombre_empleado?.split(" ")[0], chatSample.apellido_empleado?.split(" ")[0]].filter(Boolean).join(" ") || "Operador"}
              senderRole="operator"
              readOnly={viewOnly}
              onClose={() => setChatSample(null)}
              onRead={markChatRead}
              stepNotes={(chatSample.steps || []).filter(s => s.notes).map(s => ({ step_name: s.step_name, notes: s.notes, status: s.status, completed_at: s.completed_at }))}
            />
          </div>
        </>
      )}
    </div>
  );
}
