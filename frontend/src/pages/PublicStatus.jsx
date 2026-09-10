import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import { Link, useParams } from "react-router-dom";
import axios from "axios";
import {
  FlaskConical, AlertCircle,
  X, Plus, Pin, MessageSquare,
  Check, Clock, Loader, SkipForward, User, History, ChevronDown,
  CheckCircle2, XCircle, Archive, ChevronLeft, ChevronRight, Factory, MoreVertical, Columns3, RefreshCw,
} from "lucide-react";
import SearchBar from "../components/SearchBar";
import { getSocket } from "../lib/socket";
import { SampleGridCard, HIDDEN_STEPS } from "../components/SampleGridCard";
import ChatPanel from "../components/ChatPanel";
import SampleStatusBadge from "../components/SampleStatusBadge";
import { useTheme } from "../context/ThemeContext";
import { useToast, ToastContainer } from "../components/Toast";
import { fmtDate, fmtTime } from "../utils/date";

const PAGE_SIZE = 20;
const AUTO_HIDE_AFTER_HOURS = 24;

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

function NewSampleModal({ onClose, onCreated, samples = [], onViewSample, initialCodigoOrden = "", initialPlanta = "" }) {
  const [step, setStep] = useState(0);
  const [createdSample, setCreatedSample] = useState(null);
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

  const ordenDuplicada = useMemo(() => {
    if (!form.codigo_orden || form.codigo_orden.length < 3) return null;
    const matches = samples.filter(s => s.codigo_orden && String(s.codigo_orden) === String(form.codigo_orden));
    if (!matches.length) return null;
    // Devolver la de mayor attempt (fase más reciente)
    return matches.reduce((a, b) => ((a.attempt || 1) >= (b.attempt || 1) ? a : b));
  }, [form.codigo_orden, samples]);

  // Fallback local: Terminar ya pone confirmado_operador=1 (funciona aunque /api/ordenes aún no esté en prod)
  const ordenTerminadaLocal = useMemo(() => {
    if (!form.codigo_orden || form.codigo_orden.length < 3) return null;
    const hit = samples.find(s =>
      String(s.codigo_orden) === String(form.codigo_orden) && s.confirmado_operador
    );
    if (!hit) return null;
    return { planta: hit.planta || "", fecha: hit.confirmado_en || null };
  }, [form.codigo_orden, samples]);

  const ordenCerrada = ordenSellada || ordenTerminadaLocal;

  // Nueva fase: completada y NO terminada con Terminar
  const esNuevaFase = !ordenCerrada && ordenDuplicada?.status === "completed";
  // Orden fijada al abrir desde Continuar (o al detectar nueva fase) — no se puede cambiar
  const ordenFija = Boolean(initialCodigoOrden) || esNuevaFase;
  // Orden bloqueante: fase activa, o ya terminada
  const ordenBloqueada = !!ordenCerrada || (!!ordenDuplicada && !esNuevaFase);

  // Verificar sellado en backend (cuando el endpoint ya esté desplegado)
  useEffect(() => {
    setOrdenSellada(null);
    if (!form.codigo_orden || form.codigo_orden.length !== 8) return;
    let cancelled = false;
    axios.get(`/api/ordenes/verificar/${form.codigo_orden}`)
      .then(r => {
        if (cancelled) return;
        if (r.data?.sellada) setOrdenSellada({ planta: r.data.planta, fecha: r.data.fecha });
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [form.codigo_orden]);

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
    axios.get("/api/ccr/plantas").then(r => setPlantas(r.data)).catch(() => {});
  }, []);

  useEffect(() => {
    setReactores([]);
    setReactorQuery("");
    setMateriales([]);
    setMatSugerencias([]);
    setForm(f => ({ ...f, codigo_reactor: "", nombre_reactor: "", codigo_material: "", nombre_material: "" }));
    if (!form.planta) return;
    axios.get(`/api/ccr/reactores?planta=${encodeURIComponent(form.planta)}`)
      .then(r => setReactores(r.data)).catch(() => {});
  }, [form.planta]);

  useEffect(() => {
    const handler = (e) => { if (reactorRef.current && !reactorRef.current.contains(e.target)) setReactorOpen(false); };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  useEffect(() => {
    setMateriales([]);
    setMatSugerencias([]);
    setForm(f => ({ ...f, codigo_material: "", nombre_material: "" }));
    if (!form.codigo_reactor) return;
    axios.get(`/api/ccr/materiales?reactor=${encodeURIComponent(form.codigo_reactor)}`)
      .then(r => setMateriales(r.data)).catch(() => {});
  }, [form.codigo_reactor]);

  useEffect(() => {
    setEmpleadoBuscado(false); setEmpleadoError(""); setEmpSugerencias([]);
    setForm(f => ({ ...f, nombre_empleado: "", apellido_empleado: "" }));
    if (!form.numero_empleado) return;
    const t = setTimeout(async () => {
      setLoadingEmp(true);
      try {
        const { data } = await axios.get(`/api/ccr/empleados?q=${form.numero_empleado}`);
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
  }, [form.numero_empleado]);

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

  const codigoOrdenValido = form.codigo_orden.length === 8 && form.codigo_orden.startsWith("3");

  const canNext = [
    form.grupo_turno && empleadoBuscado && codigoOrdenValido,
    form.codigo_material && form.nombre_material,
    true,
  ];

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
      const data = await axios.post("/api/new-sample", payload).then(r => r.data);
      setCreatedSample(data);
    } catch (err) {
      setError(err.response?.data?.error || "Error al crear muestra");
    } finally { setLoading(false); }
  };

  if (createdSample) {
    return (
      <div className="fixed inset-0 bg-black/40 dark:bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
        <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-2xl w-full max-w-sm animate-slide-up shadow-2xl overflow-hidden">
          {/* Top accent */}
          <div className="h-1.5 bg-indigo-600" />

          <div className="p-8 flex flex-col items-center text-center gap-5">
            {/* Big ticket badge */}
            <div className="w-20 h-20 rounded-2xl bg-indigo-600 flex items-center justify-center shadow-lg shadow-indigo-500/30">
              <FlaskConical size={36} className="text-white" />
            </div>

            <div>
              <p className="text-xs font-bold uppercase tracking-widest text-gray-400 dark:text-gray-500 mb-2">
                Muestra registrada · Tu ticket es
              </p>
              <p className="font-mono font-black text-6xl text-indigo-600 dark:text-indigo-400 leading-none mb-3">
                #{createdSample.ticket || createdSample.id}
              </p>
              <p className="text-sm font-mono text-gray-500 dark:text-gray-400">{createdSample.codigo_orden || createdSample.code}</p>
              {(createdSample.nombre_material || createdSample.product_name) && (
                <p className="text-sm font-semibold text-gray-700 dark:text-gray-300 mt-1">
                  {createdSample.nombre_material || createdSample.product_name}
                </p>
              )}
              {Number(createdSample.fase) > 1 && (
                <p className="mt-2 inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-bold bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-800">
                  Fase {createdSample.fase} · mismo ticket
                </p>
              )}
            </div>

            <p className="text-xs text-gray-400 dark:text-gray-500 leading-relaxed">
              Guarda este número. Lo usarás para dar seguimiento a tu muestra.
            </p>

            <div className="flex gap-2 w-full">
              <button
                onClick={() => onCreated(createdSample)}
                className="flex-1 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-300 py-4 rounded-xl text-base font-semibold active:scale-95 transition-all"
              >
                Cerrar
              </button>
              <button
                onClick={() => { onCreated(createdSample); onViewSample?.(createdSample); }}
                className="flex-1 bg-indigo-600 hover:bg-indigo-500 text-white py-4 rounded-xl text-base font-bold active:scale-95 transition-all"
              >
                Ver muestra
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 bg-black/40 dark:bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-2xl w-full max-w-lg p-6 animate-slide-up shadow-2xl" onClick={e => e.stopPropagation()}>

        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-bold text-gray-900 dark:text-white">
            {esNuevaFase ? <span className="px-3 py-1 rounded-lg bg-indigo-100 dark:bg-indigo-900/40 text-indigo-600 dark:text-indigo-400 text-lg font-black uppercase tracking-wide">Nueva Fase</span> : "Nueva Muestra"}
          </h3>
          <button onClick={onClose} className="w-11 h-11 flex items-center justify-center rounded-xl text-gray-400 hover:text-gray-700 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-gray-800 active:scale-95 transition-all"><X size={20} /></button>
        </div>

        <StepIndicator current={step} />

        {error && <p className="mb-4 text-sm text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 border border-red-300 dark:border-red-800 rounded-lg px-3 py-2">{error}</p>}

        <div className="min-h-[180px]">

          {step === 0 && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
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
                <div>
                  <label className={LABEL_CLS}>Código de Orden (8 dígitos)</label>
                  <input value={form.codigo_orden}
                    readOnly={ordenFija}
                    onChange={e => {
                      if (ordenFija) return;
                      const val = e.target.value.replace(/\D/g, "").slice(0, 8);
                      if (val.length === 0 || val.startsWith("3")) set("codigo_orden", val);
                    }}
                    placeholder="3XXXXXXX" maxLength={8}
                    className={`${INPUT_CLS} ${
                      ordenFija
                        ? "bg-gray-100 dark:bg-gray-800/80 text-gray-600 dark:text-gray-300 cursor-not-allowed"
                        : ordenCerrada ? "border-red-400 dark:border-red-500 ring-2 ring-red-400/20" :
                      ordenDuplicada ? "border-amber-400 dark:border-amber-500 ring-2 ring-amber-400/20" :
                      form.codigo_orden && (form.codigo_orden.length !== 8 || !form.codigo_orden.startsWith("3"))
                        ? "border-red-400 dark:border-red-500 ring-2 ring-red-400/20" : ""
                    }`}
                  />
                  {ordenFija && (
                    <p className="text-xs text-indigo-600 dark:text-indigo-400 mt-1 font-medium">
                      Orden fija — nueva fase de esta misma orden
                    </p>
                  )}
                  {!ordenFija && form.codigo_orden && !form.codigo_orden.startsWith("3") && (
                    <p className="text-xs text-red-500 dark:text-red-400 mt-1 font-medium">El código debe empezar con 3</p>
                  )}
                  {!ordenFija && form.codigo_orden && form.codigo_orden.startsWith("3") && form.codigo_orden.length < 8 && (
                    <p className="text-xs text-gray-400 dark:text-gray-500 mt-1 font-medium">Te faltan {8 - form.codigo_orden.length} dígitos</p>
                  )}
                </div>
              </div>

              {ordenCerrada ? (
                <div className="rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-300 dark:border-red-700/60 px-4 py-3">
                  <p className="text-xs font-bold text-red-700 dark:text-red-400 mb-0.5">
                    Orden terminada — no se puede volver a registrar
                  </p>
                  <p className="text-[11px] text-red-600/80 dark:text-red-400/70">
                    El número {form.codigo_orden} ya fue cerrado con Terminar
                    {ordenCerrada.planta ? ` (${ordenCerrada.planta})` : ""} y no admite más fases ni registros.
                  </p>
                </div>
              ) : ordenDuplicada && (
                esNuevaFase ? (
                  <div className="rounded-xl bg-indigo-50 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800/50 px-4 py-3">
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <p className="text-xs font-bold text-indigo-700 dark:text-indigo-300">Continuación de orden</p>
                      <div className="flex items-center gap-1.5">
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-gray-200 dark:bg-gray-700 text-gray-500 dark:text-gray-400">
                          Fase {ordenDuplicada.fase || 1}
                        </span>
                        <span className="text-gray-400 text-xs">→</span>
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-indigo-600 text-white">
                          Fase {(ordenDuplicada.fase || 1) + 1}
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
                      Pendiente de confirmación — <span className="font-bold">Fase {ordenDuplicada.fase || 1}</span>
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
                            <button type="button" onClick={() => seleccionarEmpleado(emp)}
                              className="w-full text-left px-3 py-3 hover:bg-indigo-50 dark:hover:bg-indigo-900/20 active:bg-indigo-100 dark:active:bg-indigo-900/40 transition-colors min-h-[48px] flex flex-col justify-center">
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
                          <p className="text-xs font-semibold text-gray-700 dark:text-gray-300 truncate">{value || "—"}</p>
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
                      ¿Qué quieres que se analice? <span className="text-red-500">*</span>
                      {esNuevaFase && ordenDuplicada && (
                        <span className="ml-2 text-base font-black text-indigo-600 dark:text-indigo-400">
                          — Fase {(ordenDuplicada.fase || 1) + 1}
                        </span>
                      )}
                    </label>
                    <textarea value={form.comentarios} onChange={e => set("comentarios", e.target.value)}
                      placeholder="Ej: Segunda revisión de viscosidad, lote observado en línea 3..."
                      rows={3} autoFocus
                      className={`${INPUT_CLS} resize-none ${!form.comentarios.trim() ? "border-blue-400 dark:border-blue-500 ring-2 ring-blue-400/20" : "border-green-400 dark:border-green-600"}`}
                    />
                  </div>
                </>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className={LABEL_CLS}>Planta</label>
                      {initialPlanta
                        ? <div className={`${INPUT_CLS} flex items-center gap-2 cursor-default`}>
                            <span className="w-2 h-2 rounded-full bg-indigo-500 flex-shrink-0" />
                            <span className="font-semibold text-indigo-600 dark:text-indigo-400">{form.planta}</span>
                          </div>
                        : <select value={form.planta} onChange={e => set("planta", e.target.value)} className={INPUT_CLS}>
                            <option value="">— Seleccionar —</option>
                            {plantas.map(p => <option key={p} value={p}>{p}</option>)}
                          </select>
                      }
                    </div>
                    <div ref={reactorRef} className="relative">
                      <label className={LABEL_CLS}>Reactor</label>
                      <div className="relative">
                        <input
                          type="text"
                          readOnly={!form.planta}
                          disabled={!form.planta}
                          value={reactorQuery}
                          placeholder={form.planta ? "Buscar reactor…" : "Selecciona planta primero"}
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
                          {reactores
                            .filter(r => {
                              const prefix = r.nombre?.split(" ")[0] || "";
                              const code = r.nombre?.match(/\(([^)]+)\)/)?.[1] || "";
                              const label = `${prefix} ${code}`.toLowerCase();
                              return !reactorQuery.trim() || label.includes(reactorQuery.toLowerCase());
                            })
                            .map(r => {
                              const prefix = r.nombre?.split(" ")[0] || r.codigo;
                              const code = r.nombre?.match(/\(([^)]+)\)/)?.[1];
                              return (
                                <button key={r.codigo} type="button"
                                  onMouseDown={() => {
                                    const label = code ? `${prefix} (${code})` : r.nombre;
                                    setReactorQuery(label);
                                    setReactorOpen(false);
                                    setForm(f => ({ ...f, codigo_reactor: r.codigo, nombre_reactor: r.nombre, codigo_material: "", nombre_material: "" }));
                                  }}
                                  className="w-full text-left px-4 py-3.5 text-base hover:bg-gray-50 dark:hover:bg-gray-700 active:bg-gray-100 dark:active:bg-gray-600 transition-colors border-b border-gray-50 dark:border-gray-700 last:border-0 flex items-center gap-2 min-h-[52px]">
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
                        placeholder="00000000" maxLength={8} disabled={!form.codigo_reactor} className={INPUT_CLS}
                      />
                      {matSugerencias.length > 0 && (
                        <ul className="absolute z-20 top-full left-0 right-0 mt-1 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg shadow-lg max-h-40 overflow-y-auto text-sm">
                          {matSugerencias.map((m, i) => (
                            <li key={`${m.codigo}-${i}`}>
                              <button type="button" onClick={() => seleccionarMaterial(m)}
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
                    <label className={LABEL_CLS}>¿Qué quieres que se analice? <span className="text-red-500">*</span></label>
                    <textarea value={form.comentarios} onChange={e => set("comentarios", e.target.value)}
                      placeholder="Ej: Revisar viscosidad, color, lote observado en línea 3..." rows={3}
                      className={`${INPUT_CLS} resize-none ${!form.comentarios.trim() ? "border-blue-400 dark:border-blue-500 ring-2 ring-blue-400/20" : "border-green-400 dark:border-green-600"}`}
                    />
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
              disabled={!canNext[step] || (step === 0 && ordenBloqueada)}
              className="flex-1 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white py-3 rounded-xl text-base font-bold transition-all shadow-md shadow-indigo-500/30">
              Siguiente →
            </button>
          ) : (
            <button type="button" onClick={handleSubmit} disabled={loading || ordenBloqueada || !form.comentarios.trim()}
              className="flex-1 bg-green-600 hover:bg-green-500 disabled:opacity-50 text-white py-3 rounded-xl text-base font-bold transition-all shadow-md shadow-green-500/30 flex items-center justify-center gap-2">
              {loading ? <span className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : null}
              {esNuevaFase ? "Registrar nueva fase" : "Crear Muestra"}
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

/* ── Individual step cell ── */
const STEP_CELL_CFG = {
  passed:      { label: "Aprobado",   icon: Check,       bg: "bg-green-50 dark:bg-green-950",    border: "border-2 border-green-400 dark:border-green-500",    iconColor: "text-green-500 dark:text-green-400",    pulse: false },
  failed:      { label: "Fallido",    icon: X,           bg: "bg-red-50 dark:bg-red-950",        border: "border-2 border-red-400 dark:border-red-500",        iconColor: "text-red-500 dark:text-red-400",        pulse: false },
  in_progress: { label: "En Proceso", icon: Loader,      bg: "bg-blue-50 dark:bg-blue-950",      border: "border-2 border-blue-400 dark:border-blue-500",      iconColor: "text-blue-500 dark:text-blue-400",      pulse: true  },
  skipped:     { label: "Omitido",    icon: SkipForward, bg: "bg-yellow-50 dark:bg-yellow-950",  border: "border-2 border-yellow-400 dark:border-yellow-500",  iconColor: "text-yellow-500 dark:text-yellow-400",  pulse: false },
  pending:     { label: "Pendiente",  icon: Clock,       bg: "bg-gray-100 dark:bg-gray-800",     border: "border-2 border-gray-300 dark:border-gray-600",      iconColor: "text-gray-400 dark:text-gray-500",      pulse: false },
};

function StepCell({ steps, stepName }) {
  const s = (steps || []).find(x => x.step_name === stepName);
  const status = s?.status || "pending";
  const cfg = STEP_CELL_CFG[status] || STEP_CELL_CFG.pending;
  const Icon = cfg.icon;
  const notes = s?.notes?.trim();

  if (notes) {
    return (
      <div className={`rounded-lg px-2.5 py-1.5 ${cfg.bg} ${cfg.border} max-w-[140px] min-w-[80px]`}>
        <p className={`text-[10px] font-bold uppercase tracking-wider leading-none mb-1 ${cfg.iconColor}`}>
          {cfg.label}
        </p>
        <p className="text-xs text-gray-700 dark:text-gray-200 leading-snug line-clamp-2">
          {notes}
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-1">
      <div className={`w-9 h-9 rounded-full flex items-center justify-center ${cfg.bg} ${cfg.border}`}>
        <Icon size={16} className={`${cfg.iconColor} ${cfg.pulse ? "animate-spin" : ""}`} />
      </div>
      <span className="text-[10px] text-gray-400 dark:text-gray-500 font-semibold leading-none">{cfg.label}</span>
    </div>
  );
}

/* ── Row detail modal ── */
const BAR_COLORS_MODAL = {
  pending:     "bg-gray-200 dark:bg-gray-700",
  in_progress: "bg-blue-500",
  passed:      "bg-green-500",
  failed:      "bg-red-500",
  skipped:     "bg-gray-400",
};

function mapSampleStatusToWizardStatus(sampleStatus) {
  if (sampleStatus === "completed") return "passed";
  if (sampleStatus === "rejected") return "failed";
  if (sampleStatus === "cancelled") return "skipped";
  if (sampleStatus === "in_progress") return "in_progress";
  return "pending";
}

function getPhaseWizardStatus(phaseSample, idx, total) {
  if (idx < total - 1) return "passed";
  return mapSampleStatusToWizardStatus(phaseSample?.status);
}

const STATUS_MODAL = {
  in_progress: { bar: "bg-blue-500",    badge: "bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 border-blue-300 dark:border-blue-700",    label: "En Proceso", Ic: Loader   },
  completed:   { bar: "bg-emerald-500", badge: "bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700", label: "Completado", Ic: Check    },
  rejected:    { bar: "bg-red-500",     badge: "bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300 border-red-300 dark:border-red-700",             label: "Rechazado",  Ic: X        },
  pending:     { bar: "bg-gray-400",    badge: "bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400 border-gray-200 dark:border-gray-700",          label: "Pendiente",  Ic: Clock    },
  cancelled:   { bar: "bg-gray-400",    badge: "bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400 border-gray-200 dark:border-gray-700",          label: "Cancelado",  Ic: X        },
};

function SampleRowModal({ sample, onClose, onPin, unreadChat, pinned, onReadChat }) {
  const phaseSamples = useMemo(() => {
    const all = Array.isArray(sample.grouped_samples) && sample.grouped_samples.length
      ? sample.grouped_samples
      : [sample];
    return [...all].sort((a, b) => {
      const faseA = Number(a.fase || 1);
      const faseB = Number(b.fase || 1);
      if (faseA !== faseB) return faseA - faseB;
      return new Date(a.created_at) - new Date(b.created_at);
    });
  }, [sample]);

  const [selectedPhaseIndex, setSelectedPhaseIndex] = useState(Math.max(0, phaseSamples.length - 1));
  const [showOrden, setShowOrden] = useState(false);

  useEffect(() => {
    setSelectedPhaseIndex(Math.max(0, phaseSamples.length - 1));
  }, [sample.id, phaseSamples.length]);

  const selectedPhaseSample = phaseSamples[selectedPhaseIndex] || phaseSamples[phaseSamples.length - 1] || sample;
  const selectedStatus = getPhaseWizardStatus(selectedPhaseSample, selectedPhaseIndex, phaseSamples.length);
  const selectedCfg = STEP_DOT_CFG[selectedStatus] || STEP_DOT_CFG.pending;
  const SelectedIcon = selectedCfg.icon;

  const senderName = [sample.nombre_empleado?.split(" ")[0], sample.apellido_empleado?.split(" ")[0]].filter(Boolean).join(" ") || "Operador";

  const operador = [sample.nombre_empleado?.split(" ")[0], sample.apellido_empleado?.split(" ")[0]].filter(Boolean).join(" ") || null;

  const statusMeta = STATUS_MODAL[sample.status] || STATUS_MODAL.pending;
  const StatusIcon = statusMeta.Ic;


  // Analyst result — only from the "Resultado" step
  const resultadoStep = (selectedPhaseSample.steps || []).find(
    s => s.step_name?.toLowerCase() === "resultado"
  );
  const analystFailed = resultadoStep?.status === "failed";
  const analystPassed = resultadoStep?.status === "passed";
  const analystHasVerdict = analystFailed || analystPassed;


  return (
    <div className="fixed inset-0 bg-black/50 dark:bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-4" onClick={onClose}>
      <div className="flex items-stretch gap-3 w-full max-w-5xl h-[90vh]" onClick={e => e.stopPropagation()}>

        {/* ── Detail panel ── */}
        <div className="bg-white dark:bg-gray-900 rounded-2xl flex-1 shadow-2xl flex flex-col min-w-0 overflow-hidden">

          {/* Thick status stripe */}
          <div className={`h-1.5 flex-shrink-0 ${statusMeta.bar}`} />

          {/* ── Header ── */}
          <div className="px-5 sm:px-6 pt-5 pb-4 flex-shrink-0">
            {/* Fila: ticket · orden/material · estado + cerrar */}
            <div className="flex items-start gap-3 sm:gap-4">
              <p className="font-mono font-black text-3xl sm:text-4xl text-indigo-600 dark:text-indigo-400 tracking-tight leading-none flex-shrink-0 select-none pt-0.5">
                #{sample.ticket || sample.id}
              </p>

              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-sm sm:text-base font-bold text-gray-800 dark:text-gray-200 tracking-tight truncate">
                    {sample.codigo_orden || sample.code}
                  </span>
                  {sample.attempt > 1 && (
                    <span className="text-[10px] bg-orange-50 dark:bg-orange-900/40 text-orange-600 dark:text-orange-300 border border-orange-200 dark:border-orange-700 px-2 py-0.5 rounded-md font-bold">
                      Intento {sample.attempt}
                    </span>
                  )}
                  {Number(selectedPhaseSample.fase) > 1 && (
                    <span className="text-[10px] bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-800 px-2 py-0.5 rounded-md font-bold">
                      Fase {selectedPhaseSample.fase}
                    </span>
                  )}
                </div>
                <p className="text-base sm:text-lg font-black text-gray-900 dark:text-white leading-snug tracking-tight truncate mt-0.5">
                  {sample.nombre_material || sample.product_name}
                </p>
                {sample.codigo_material && (
                  <p className="text-xs font-mono text-gray-400 dark:text-gray-500 mt-0.5">
                    {sample.codigo_material}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-2 flex-shrink-0">
                <span className={`hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border ${statusMeta.badge}`}>
                  <StatusIcon size={12} className={sample.status === "in_progress" ? "animate-spin" : ""} />
                  {statusMeta.label}
                </span>
                <button
                  type="button"
                  onClick={onClose}
                  className="w-11 h-11 flex items-center justify-center rounded-xl border border-gray-200 dark:border-gray-700 text-gray-400 hover:text-gray-700 dark:hover:text-white hover:bg-gray-50 dark:hover:bg-gray-800 active:scale-95 transition-all touch-manipulation"
                  aria-label="Cerrar"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* Status badge mobile */}
            <div className="sm:hidden mt-3">
              <span className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border ${statusMeta.badge}`}>
                <StatusIcon size={12} className={sample.status === "in_progress" ? "animate-spin" : ""} />
                {statusMeta.label}
              </span>
            </div>

            {/* Meta row */}
            <div className="mt-4 pt-3 border-t border-indigo-100 dark:border-indigo-900/40 flex flex-wrap items-center gap-x-0 gap-y-1.5 text-[11px]">
              {[
                (sample.nombre_reactor || sample.codigo_reactor) && {
                  key: "reactor",
                  node: (
                    <span className="text-gray-500 dark:text-gray-400">
                      <span className="font-bold text-gray-400 dark:text-gray-500 uppercase tracking-wider mr-1">Reactor</span>
                      {sample.nombre_reactor?.match(/\(([^)]+)\)/)?.[1] || sample.codigo_reactor || sample.nombre_reactor}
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
                operador && {
                  key: "operador",
                  node: (
                    <span className="inline-flex items-center gap-1 text-gray-500 dark:text-gray-400">
                      <User size={11} className="flex-shrink-0" />
                      {operador}
                    </span>
                  ),
                },
              ].filter(Boolean).map((item, i) => (
                <span key={item.key} className="inline-flex items-center">
                  {i > 0 && <span className="mx-2.5 text-gray-300 dark:text-gray-600 select-none" aria-hidden>·</span>}
                  {item.node}
                </span>
              ))}
            </div>

            {/* Phase tabs */}
            {phaseSamples.length > 1 && (
              <div className="flex gap-2 mt-4 flex-wrap">
                {phaseSamples.map((phaseSample, idx) => {
                  const status = getPhaseWizardStatus(phaseSample, idx, phaseSamples.length);
                  const cfg = STEP_DOT_CFG[status] || STEP_DOT_CFG.pending;
                  const Icon = cfg.icon;
                  const isSelected = idx === selectedPhaseIndex;
                  return (
                    <button
                      type="button"
                      key={phaseSample.id}
                      onClick={() => setSelectedPhaseIndex(idx)}
                      className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold active:scale-95 transition-all border min-h-[40px] touch-manipulation ${
                        isSelected
                          ? "border-indigo-400 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400"
                          : "border-gray-200 dark:border-gray-700 text-gray-500 dark:text-gray-400 hover:border-indigo-300 dark:hover:border-indigo-600"
                      }`}
                    >
                      <div className={`w-4 h-4 rounded-full flex items-center justify-center ${cfg.bg}`}>
                        <Icon size={9} className={`${cfg.iconColor} ${cfg.pulse ? "animate-spin" : ""}`} />
                      </div>
                      Fase {phaseSample.fase || idx + 1}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* ── Body ── */}
          <div className="overflow-y-auto flex-1 px-5 sm:px-6 py-4 space-y-3 border-t border-gray-100 dark:border-gray-800">

            {analystHasVerdict && (
              <div className={`rounded-2xl flex items-center gap-4 px-5 py-4 ${
                analystFailed ? "bg-red-500" : "bg-emerald-500"
              }`}>
                <div className="w-12 h-12 rounded-full bg-white/20 ring-2 ring-white/30 flex items-center justify-center flex-shrink-0">
                  {analystFailed
                    ? <XCircle size={24} className="text-white" />
                    : <CheckCircle2 size={24} className="text-white" />
                  }
                </div>
                <div className="min-w-0">
                  <p className="text-white/70 text-[10px] font-bold uppercase tracking-widest mb-0.5">
                    Resultado del analista
                  </p>
                  <p className="text-white font-black text-xl sm:text-2xl leading-tight tracking-tight break-words">
                    {analystFailed ? "NO PASÓ" : "SÍ PASÓ"}
                    {resultadoStep?.notes?.trim() ? (
                      <span className="font-bold">: {resultadoStep.notes.trim()}</span>
                    ) : null}
                  </p>
                </div>
              </div>
            )}

            {selectedPhaseSample.comentarios?.trim() && (
              <div className="rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50/80 dark:bg-gray-800/40 px-4 py-3">
                <p className="text-[10px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-wider mb-1">
                  Comentario
                </p>
                <p className="text-sm text-gray-700 dark:text-gray-200 leading-relaxed whitespace-pre-wrap">
                  {selectedPhaseSample.comentarios.trim()}
                </p>
              </div>
            )}

            <div>
              <button
                type="button"
                onClick={() => setShowOrden(v => !v)}
                className="flex items-center justify-between gap-2 text-sm font-semibold text-gray-500 dark:text-gray-400 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors w-full py-2.5 px-1 rounded-lg active:scale-[0.99] min-h-[44px] touch-manipulation"
              >
                <span className="inline-flex items-center gap-1.5">
                  <ChevronDown size={15} className={`transition-transform ${showOrden ? "rotate-180" : ""}`} />
                  Más detalles
                </span>
              </button>
              {showOrden && (
                <div className="grid grid-cols-2 gap-3 mt-1 p-3 rounded-xl border border-gray-100 dark:border-gray-800 bg-gray-50/50 dark:bg-gray-800/30">
                  {[
                    { label: "Planta",        value: selectedPhaseSample.planta },
                    { label: "Reactor",       value: selectedPhaseSample.nombre_reactor || selectedPhaseSample.codigo_reactor },
                    { label: "Cód. Material", value: selectedPhaseSample.codigo_material },
                    { label: "Material",      value: selectedPhaseSample.nombre_material },
                    { label: "Turno",         value: selectedPhaseSample.grupo_turno },
                    { label: "Operador",      value: operador },
                    { label: "Analista",      value: selectedPhaseSample.assigned_name },
                    { label: "Nº Empleado",   value: selectedPhaseSample.numero_empleado ? `#${selectedPhaseSample.numero_empleado}` : null },
                    { label: "Fecha",         value: selectedPhaseSample.created_at ? `${fmtDate(selectedPhaseSample.created_at)} ${fmtTime(selectedPhaseSample.created_at)}` : null },
                  ].filter(r => r.value).map(({ label, value }) => (
                    <div key={label} className="min-w-0">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400 dark:text-gray-500 mb-0.5">{label}</p>
                      <p className="text-xs font-semibold text-gray-800 dark:text-gray-200 truncate" title={String(value)}>{value}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

        </div>

        {/* ── Chat panel ── */}
        <div className="w-80 flex-shrink-0 flex flex-col">
          <ChatPanel
            sampleId={sample.id}
            sampleCode={sample.codigo_orden || sample.code}
            senderName={senderName}
            senderRole="operator"
            onClose={onClose}
            onRead={onReadChat}
            stepNotes={(selectedPhaseSample.steps || []).filter(s => s.notes).map(s => ({ step_name: s.step_name, notes: s.notes, status: s.status }))}
          />
        </div>
      </div>
    </div>
  );
}

/* ── Sample Row (tabla) ── */
const ROW_BG = {
  pending:     "bg-white dark:bg-gray-900 hover:bg-gray-50 dark:hover:bg-gray-800/60",
  in_progress: "bg-blue-50/30 dark:bg-blue-950/10 hover:bg-blue-50/60 dark:hover:bg-blue-950/20",
  completed:   "bg-green-50/50 dark:bg-green-950/15 hover:bg-green-50 dark:hover:bg-green-950/25",
  rejected:    "bg-red-50/30 dark:bg-red-950/10 hover:bg-red-50/60 dark:hover:bg-red-950/20",
  cancelled:   "bg-white dark:bg-gray-900 opacity-50 grayscale hover:bg-gray-50",
};

const LS_CONFIRMED_KEY = "qc_confirmed_ids";
function readConfirmedIds() {
  try { return new Set(JSON.parse(localStorage.getItem(LS_CONFIRMED_KEY) || "[]")); }
  catch { return new Set(); }
}
function writeConfirmedIds(set) {
  try { localStorage.setItem(LS_CONFIRMED_KEY, JSON.stringify([...set])); } catch {}
}

function SampleRow({ sample, isNew, onPin, onChat, unreadChat, stepNames, onRowClick, onDismiss, onNewPhase, visibleCols = new Set() }) {
  const [menuPos, setMenuPos] = useState(null);
  const [choosing, setChoosing] = useState(() => readConfirmedIds().has(Number(sample.id)));
  const [confirming, setConfirming] = useState(false);
  const [showTerminarConfirm, setShowTerminarConfirm] = useState(false);
  const menuBtnRef = useRef(null);

  const handleConfirm = (e) => {
    if (choosing) return;
    e.stopPropagation();
    setChoosing(true);
    const ids = readConfirmedIds();
    ids.add(Number(sample.id));
    writeConfirmedIds(ids);
  };

  const handleTerminarClick = (e) => {
    e.stopPropagation();
    setShowTerminarConfirm(true);
  };

  const handleTerminarConfirm = () => {
    setShowTerminarConfirm(false);
    setConfirming(true);
    setChoosing(false);
    setTimeout(() => onDismiss(sample.id), 700);
  };

  const handleContinuar = (e) => {
    e.stopPropagation();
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
  const rowBg = ROW_BG[sample.status] || ROW_BG.pending;

  return (
    <>
    <tr
      className={`border-b border-gray-100 dark:border-gray-800 transition-all duration-200 cursor-pointer
        ${rowBg}
        ${isNew ? "outline outline-2 outline-green-400" : ""}
        ${isCompleted && !confirming && !choosing ? "outline outline-2 outline-green-400" : ""}
        ${confirming ? "opacity-50" : ""}
      `}
      onClick={onRowClick ? (e) => { if (e.target.closest("button")) return; onRowClick(sample); } : undefined}
    >
      {/* Ticket */}
      <td className="px-3 py-3 whitespace-nowrap">
        <p className="text-[10px] font-bold text-gray-400 dark:text-gray-500 uppercase leading-none mb-0.5">Ticket</p>
        <p className="font-mono font-black text-2xl text-indigo-600 dark:text-indigo-400 leading-none">#{sample.ticket || sample.id}</p>
      </td>

      {/* Reactor */}
      {visibleCols.has("reactor") && (
        <td className="px-3 py-3 whitespace-nowrap">
          <p className="text-[10px] font-bold text-gray-400 dark:text-gray-500 uppercase leading-none mb-0.5">Reactor</p>
          <p className="font-black text-xl text-gray-900 dark:text-white leading-none">
            {(() => {
              const nombre = sample.nombre_reactor || sample.codigo_reactor || "—";
              const match = nombre.match(/\(([^)]+)\)/);
              return match ? match[1] : nombre;
            })()}
          </p>
        </td>
      )}

      {/* Material */}
      {visibleCols.has("material") && (
        <td className="px-4 py-3 min-w-[180px]">
          <p className="font-bold text-base text-gray-800 dark:text-gray-200 leading-tight">{sample.nombre_material || sample.product_name}</p>
          <p className="font-mono text-sm text-gray-400 dark:text-gray-500">{sample.codigo_orden || sample.code}</p>
        </td>
      )}

      {/* Estado / Confirmar */}
      {visibleCols.has("estado") && <td className="px-3 py-3 whitespace-nowrap">
        {isCompleted && onDismiss ? (
          confirming ? (
            <div className="flex items-center gap-2 px-4 py-2.5 rounded-full font-black text-base bg-green-400 text-white border-2 border-green-400 cursor-default scale-95">
              <CheckCircle2 size={18} className="relative z-10" />
              <span className="relative z-10">✓ Listo</span>
            </div>
          ) : choosing ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleContinuar}
                className="flex items-center gap-1.5 px-3 py-2.5 rounded-full font-black text-sm active:scale-95 border-2 border-indigo-400 bg-indigo-500 text-white hover:bg-indigo-600 transition-all"
                title="Abrir nueva fase con esta orden"
              >
                <Plus size={16} />
                Continuar
              </button>
              <button
                type="button"
                onClick={handleTerminarClick}
                className="flex items-center gap-1.5 px-3 py-2.5 rounded-full font-black text-sm active:scale-95 border-2 border-green-500 bg-green-500 text-white hover:bg-green-600 transition-all"
                title="Cerrar orden y enviar al historial"
              >
                <CheckCircle2 size={16} />
                Terminar
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleConfirm}
              className="relative flex items-center gap-2 px-4 py-2.5 rounded-full font-black text-base active:scale-95 border-2 border-green-400 text-white animate-confirm-pulse"
            >
              <CheckCircle2 size={18} className="relative z-10" />
              <span className="relative z-10">Confirmar</span>
            </button>
          )
        ) : (
          <SampleStatusBadge status={sample.status} size="lg" />
        )}
      </td>}

      {/* Turno */}
      {visibleCols.has("turno") && (
        <td className="px-3 py-3 whitespace-nowrap">
          {sample.grupo_turno
            ? <span className="bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300 font-black text-sm px-3 py-1.5 rounded-xl">{sample.grupo_turno.toUpperCase()}</span>
            : <span className="text-gray-300 dark:text-gray-700">—</span>}
        </td>
      )}

      {/* Operador */}
      {visibleCols.has("operador") && (
        <td className="px-3 py-3 whitespace-nowrap">
          {operador
            ? <span className="flex items-center gap-1.5 text-sm font-semibold text-gray-700 dark:text-gray-300"><User size={13} className="text-gray-400 flex-shrink-0" />{operador}</span>
            : <span className="text-gray-300 dark:text-gray-700">—</span>}
        </td>
      )}

      {/* Fase */}
      {visibleCols.has("fase") && (
        <td className="px-3 py-3 whitespace-nowrap">
          <span className={`text-sm font-bold px-3 py-1.5 rounded-xl border whitespace-nowrap ${
            (sample.fase || 1) > 1
              ? "bg-blue-50 dark:bg-blue-950 border-blue-300 dark:border-blue-700 text-blue-600 dark:text-blue-300"
              : "bg-gray-100 dark:bg-gray-800 border-gray-200 dark:border-gray-700 text-gray-500 dark:text-gray-400"
          }`}>
            Fase {sample.fase || 1}
          </span>
        </td>
      )}

      {/* Pasos — una columna por paso */}
      {visibleCols.has("steps") && stepNames.map(name => (
        <td key={name} className="px-4 py-3 text-center">
          <div className="flex justify-center">
            <StepCell steps={sample.steps} stepName={name} />
          </div>
        </td>
      ))}

      {/* Acciones */}
      <td className="px-3 py-3 whitespace-nowrap" onClick={e => e.stopPropagation()}>
        <div className="flex items-center gap-2">
          <div className="relative">
            <button
              ref={menuBtnRef}
              type="button"
              onClick={(e) => { e.stopPropagation(); if (menuPos) { setMenuPos(null); return; } calcPos(); }}
              className={`relative p-2.5 rounded-xl transition-all ${
                unreadChat > 0 ? "bg-red-500 text-white shadow-md" : "text-gray-400 dark:text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800 hover:text-gray-700"
              }`}
              title="Opciones"
            >
              <MoreVertical size={19} />
              {unreadChat > 0 && (
                <span className="absolute -top-1 -right-1 bg-white text-red-500 text-[10px] font-black px-1 rounded-full border border-red-200 leading-none py-0.5">
                  {unreadChat > 9 ? "9+" : unreadChat}
                </span>
              )}
            </button>
            {menuPos && createPortal(
              <>
                <div className="fixed inset-0" style={{ zIndex: 9998 }} onClick={(e) => { e.stopPropagation(); setMenuPos(null); }} />
                <div className="fixed bg-white dark:bg-gray-900 border-2 border-gray-200 dark:border-gray-700 rounded-2xl shadow-xl overflow-hidden min-w-[160px]"
                  style={{ zIndex: 9999, top: menuPos.top, right: menuPos.right }}>
                  {sample.status !== "cancelled" && (
                    <>
                      <button type="button" onClick={(e) => { e.stopPropagation(); setMenuPos(null); onChat(sample); }}
                        className="w-full flex items-center gap-3 px-4 py-3 text-base font-semibold text-gray-700 dark:text-gray-300 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 transition-colors">
                        <MessageSquare size={18} className="text-gray-400" /> Mensaje
                        {unreadChat > 0 && <span className="ml-auto bg-red-500 text-white text-xs font-black px-2 py-0.5 rounded-full">{unreadChat}</span>}
                      </button>
                      <button type="button" onClick={(e) => { e.stopPropagation(); setMenuPos(null); onPin(sample.id); }}
                        className="w-full flex items-center gap-3 px-4 py-3 text-base font-semibold text-gray-700 dark:text-gray-300 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 transition-colors border-t border-gray-100 dark:border-gray-800">
                        <Pin size={18} className="text-gray-400" /> Fijar
                      </button>
                    </>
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
          {onRowClick && (
            <button type="button" onClick={(e) => { e.stopPropagation(); onRowClick(sample); }}
              className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl font-bold text-sm text-indigo-600 dark:text-indigo-400 border-2 border-indigo-200 dark:border-indigo-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/30 active:scale-95 transition-all min-h-[44px]">
              Detalle <ChevronRight size={15} />
            </button>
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
            El código de orden quedará bloqueado y no podrá usarse para nuevas fases.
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

export default function PublicStatus() {
  const { planta: plantaParam } = useParams();
  const decodedPlanta = plantaParam ? decodeURIComponent(plantaParam) : "";
  const [samples, setSamples] = useState([]);
  const [loadingList, setLoadingList] = useState(true);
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
    try { return new Set(JSON.parse(localStorage.getItem("qc_dismissed_ids") || "[]")); }
    catch { return new Set(); }
  });
  const dismissSample = useCallback((id) => {
    setDismissedIds(prev => {
      const next = new Set(prev);
      next.add(Number(id));
      try { localStorage.setItem("qc_dismissed_ids", JSON.stringify([...next])); } catch {}
      return next;
    });
    try {
      const dates = JSON.parse(localStorage.getItem("qc_confirmed_at") || "{}");
      dates[Number(id)] = new Date().toISOString();
      localStorage.setItem("qc_confirmed_at", JSON.stringify(dates));
    } catch {}
    axios.post(`/api/samples/${id}/dismiss`).catch(() => {});
  }, []);

  const [showModal, setShowModal] = useState(false);
  const [newPhaseOrden, setNewPhaseOrden] = useState("");
  const [newSampleId, setNewSampleId] = useState(null);

  const COLS_PUBLIC = [
    { key: "reactor",  label: "Reactor" },
    { key: "material", label: "Material" },
    { key: "estado",   label: "Estado" },
    { key: "turno",    label: "Turno" },
    { key: "operador", label: "Operador" },
    { key: "fase",     label: "Fase" },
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
  const [pinnedIds, setPinnedIds] = useState(() => {
    try { return JSON.parse(localStorage.getItem("qc_pinned_ids_public") || "[]").map(Number); }
    catch { return []; }
  });
  const [chatSample, setChatSample] = useState(null);
  const [detailSample, setDetailSample] = useState(null);
  const [unreadOperatorChat, setUnreadOperatorChat] = useState({});

  const markChatRead = useCallback((id) => {
    setUnreadOperatorChat(prev => ({ ...prev, [id]: 0 }));
  }, []);
  const { dark } = useTheme();
  const { toasts, addToast, removeToast } = useToast();

  // Heartbeat de presencia: informa al servidor que esta planta está activa
  useEffect(() => {
    if (!decodedPlanta) return;
    const ping = () => axios.post(`/api/presence/${encodeURIComponent(decodedPlanta)}`).catch(() => {});
    ping(); // ping inmediato al entrar
    const id = setInterval(ping, 30000); // cada 30s
    return () => clearInterval(id);
  }, [decodedPlanta]);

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

  const loadSamples = useCallback(async () => {
    setLoadingList(true);
    try {
      const params = {};
      if (apiSearch) params.search = apiSearch;
      if (statusFilter && statusFilter !== "all") params.status = statusFilter;
      if (plantaFilter?.trim()) params.planta = plantaFilter.trim();
      const df = typeof dateFrom === "string" && /^\d{4}-\d{2}-\d{2}$/.test(dateFrom.trim()) ? dateFrom.trim() : "";
      const dt = typeof dateTo === "string" && /^\d{4}-\d{2}-\d{2}$/.test(dateTo.trim()) ? dateTo.trim() : "";
      if (df) params.date_from = df;
      if (dt) params.date_to = dt;
      const r = await axios.get("/api/samples/public", { params });
      setSamples(r.data);
    } catch {
      setSamples([]);
    } finally {
      setLoadingList(false);
    }
  }, [apiSearch, statusFilter, plantaFilter, dateFrom, dateTo]);

  const loadSamplesRef = useRef(loadSamples);
  useEffect(() => { loadSamplesRef.current = loadSamples; }, [loadSamples]);

  // Al montar: obtener IDs confirmados desde el backend para sincronizar entre PCs
  useEffect(() => {
    axios.get("/api/samples/dismissed")
      .then(r => {
        if (Array.isArray(r.data) && r.data.length) {
          setDismissedIds(prev => {
            const next = new Set(prev);
            r.data.forEach(id => next.add(Number(id)));
            try { localStorage.setItem("qc_dismissed_ids", JSON.stringify([...next])); } catch {}
            return next;
          });
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    loadSamples();
  }, [loadSamples]);

  // Persist pins
  useEffect(() => {
    localStorage.setItem("qc_pinned_ids_public", JSON.stringify(pinnedIds));
  }, [pinnedIds]);

  // Actualización en tiempo real — escucha cambios de estado y pasos sin recargar
  useEffect(() => {
    const socket = getSocket();

    // Actualiza un sample dentro de grouped_samples también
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

    // Solo status (cancel, completar)
    const handleStatusChange = ({ id, status }) => {
      setSamples(prev => prev.map(s => patchSample(s, id, { status })));
      setDetailSample(prev => prev ? patchSample(prev, id, { status }) : prev);
      setPage(1);
    };

    // Status + pasos completos (step update, retry)
    const handleStepsUpdated = ({ sampleId, status, steps }) => {
      setSamples(prev => prev.map(s => patchSample(s, sampleId, { status, steps })));
      setDetailSample(prev => prev ? patchSample(prev, sampleId, { status, steps }) : prev);
      setPage(1);
    };

    socket.on("sample-status-changed", handleStatusChange);
    socket.on("sample-steps-updated", handleStepsUpdated);

    const handleNewSample = () => { loadSamplesRef.current(); };
    const handleDismissed = ({ id }) => {
      setDismissedIds(prev => {
        const next = new Set(prev);
        next.add(Number(id));
        try { localStorage.setItem("qc_dismissed_ids", JSON.stringify([...next])); } catch {}
        return next;
      });
      try {
        const dates = JSON.parse(localStorage.getItem("qc_confirmed_at") || "{}");
        dates[Number(id)] = new Date().toISOString();
        localStorage.setItem("qc_confirmed_at", JSON.stringify(dates));
      } catch {}
    };
    const handleRestored = ({ id }) => {
      setDismissedIds(prev => {
        const next = new Set(prev);
        next.delete(Number(id));
        try { localStorage.setItem("qc_dismissed_ids", JSON.stringify([...next])); } catch {}
        return next;
      });
      try {
        const dates = JSON.parse(localStorage.getItem("qc_confirmed_at") || "{}");
        delete dates[Number(id)];
        localStorage.setItem("qc_confirmed_at", JSON.stringify(dates));
      } catch {}
    };
    socket.on("new-sample", handleNewSample);
    socket.on("sample-dismissed", handleDismissed);
    socket.on("sample-restored", handleRestored);
    return () => {
      socket.off("sample-status-changed", handleStatusChange);
      socket.off("sample-steps-updated", handleStepsUpdated);
      socket.off("new-sample", handleNewSample);
      socket.off("sample-dismissed", handleDismissed);
      socket.off("sample-restored", handleRestored);
    };
  }, []);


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

    for (const sample of sorted) {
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

  const visibleSamples = useMemo(() => (
    groupedSamples.filter((sample) => {
      // Ocultar si el operador lo mandó manualmente al historial
      if (dismissedIds.has(Number(sample.id))) return false;
      const allPhases = sample.grouped_samples?.length ? sample.grouped_samples : [sample];
      return true;
    })
  ), [groupedSamples, isOlderThan24h, dismissedIds]);

  const pinnedSamples = visibleSamples.filter(s => pinnedIds.includes(Number(s.id)));
  const unpinned = visibleSamples.filter(s => !pinnedIds.includes(Number(s.id)));
  const totalPages = Math.ceil(unpinned.length / PAGE_SIZE);
  const paginated = unpinned.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  // Derive ordered step names from samples (excluding hidden steps)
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

  // Polling mensajes no leídos
  useEffect(() => {
    const load = () =>
      axios.get("/api/chat/unread-operator/counts")
        .then(r => {
          const map = {};
          r.data.forEach(row => { map[row.muestra_id] = row.count; });
          setUnreadOperatorChat(map);
        })
        .catch(() => {});
    load();
    const id = setInterval(load, 10000);
    return () => clearInterval(id);
  }, []);

  const hasActiveListFilters =
    Boolean(apiSearch) ||
    (statusFilter && statusFilter !== "all") ||
    Boolean(plantaFilter?.trim()) ||
    Boolean(dateFrom) ||
    Boolean(dateTo);

  useEffect(() => { setPage(1); }, [apiSearch, statusFilter, plantaFilter, dateFrom, dateTo]);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-gray-950 flex flex-col">
      {/* Header */}
      <header className="bg-white dark:bg-gray-900 border-b-2 border-gray-200 dark:border-gray-800 sticky top-0 z-10 shadow-sm dark:shadow-none h-16">
        <div className="w-full h-full px-4 flex items-center gap-4 relative">

          {/* ── Izquierda: logo + regresar ── */}
          <div className="flex items-center gap-3 flex-shrink-0">
            <Link
              to="/ordenes"
              className="flex items-center gap-2.5 group px-2 py-2 rounded-xl hover:bg-gray-100 dark:hover:bg-gray-800 active:scale-95 transition-all min-h-[48px]"
              title="Regresar al selector de plantas"
            >
              <img src="/LogoKao.png" alt="KAO" className="h-8 w-auto flex-shrink-0" />
              <div className="hidden sm:flex items-center gap-1 px-3 py-2 rounded-full border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-sm font-medium text-gray-600 dark:text-gray-300">
                <ChevronLeft size={16} /> Regresar
              </div>
            </Link>
          </div>

          {/* ── Centro absoluto: nombre de planta ── */}
          {decodedPlanta && (
            <div className="absolute left-1/2 -translate-x-1/2 flex flex-col items-center pointer-events-none select-none">
              <p className="text-[10px] font-semibold text-gray-400 dark:text-gray-500 uppercase tracking-widest leading-none mb-0.5">Planta</p>
              <p className="font-black text-gray-900 dark:text-white text-xl leading-none tracking-tight">{decodedPlanta}</p>
            </div>
          )}

          {/* ── Centro: buscador ── */}
          <div className="w-64 flex-none">
            <SearchBar
              placeholder="Buscar ticket u orden…"
              onFilterChange={handleFilterChange}
              showStatusFilter={true}
              showPlantaFilter={false}
              showDateFilter={true}
              persistFilters={!decodedPlanta}
            />
          </div>

          {/* ── Derecha: refresh + columnas + historial + nueva muestra ── */}
          <div className="flex items-center gap-3 flex-shrink-0 ml-auto">

            <button
              type="button"
              onClick={() => window.location.reload()}
              className="flex items-center gap-2 px-4 py-3 rounded-xl border-2 border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 font-bold text-base text-gray-600 dark:text-gray-300 hover:border-gray-300 dark:hover:border-gray-600 hover:bg-gray-50 dark:hover:bg-gray-800 active:scale-95 transition-all min-h-[48px]"
              title="Actualizar página (Ctrl+F5)"
            >
              <RefreshCw size={18} className="text-gray-400 dark:text-gray-500" />
              <span className="hidden sm:inline">Actualizar</span>
            </button>

            {/* Selector de columnas */}
            <div ref={colMenuRef} className="relative">
              <button
                onClick={() => setShowColMenu(v => !v)}
                className="flex items-center gap-2 px-4 py-3 rounded-xl border-2 border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 font-bold text-base text-gray-600 dark:text-gray-300 hover:border-gray-300 dark:hover:border-gray-600 hover:bg-gray-50 dark:hover:bg-gray-800 active:scale-95 transition-all min-h-[48px]"
                title="Mostrar/ocultar columnas"
              >
                <Columns3 size={18} className="text-gray-400 dark:text-gray-500" />
                <span className="hidden sm:inline">Columnas</span>
              </button>
              {showColMenu && (
                <div className="absolute right-0 top-full mt-2 w-52 bg-white dark:bg-gray-900 border-2 border-gray-200 dark:border-gray-700 rounded-2xl shadow-xl z-50 overflow-hidden py-1">
                  {COLS_PUBLIC.map(col => (
                    <label key={col.key} className="flex items-center gap-3 px-4 py-3.5 hover:bg-gray-50 dark:hover:bg-gray-800 cursor-pointer transition-colors min-h-[52px]">
                      <input
                        type="checkbox"
                        checked={visibleCols.has(col.key)}
                        onChange={() => setVisibleCols(prev => {
                          const next = new Set(prev);
                          next.has(col.key) ? next.delete(col.key) : next.add(col.key);
                          return next;
                        })}
                        className="w-5 h-5 rounded accent-indigo-600 flex-shrink-0"
                      />
                      <span className="text-base font-medium text-gray-700 dark:text-gray-200">{col.label}</span>
                    </label>
                  ))}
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

            <Link
              to={`/ordenes/${encodeURIComponent(decodedPlanta)}/historial`}
              className="flex items-center gap-2 px-4 py-3 rounded-xl border-2 border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 font-bold text-base text-gray-600 dark:text-gray-300 hover:border-gray-300 dark:hover:border-gray-600 hover:bg-gray-50 dark:hover:bg-gray-800 active:scale-95 transition-all min-h-[48px]"
              title="Historial completo"
            >
              <History size={18} className="text-gray-400 dark:text-gray-500" />
              <span className="hidden sm:inline">Historial</span>
            </Link>

            <button
              onClick={() => setShowModal(true)}
              className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-500 active:scale-95 text-white font-black px-6 py-3 rounded-xl transition-all text-base min-h-[48px]"
            >
              <Plus size={20} /> Nueva Muestra
            </button>
          </div>

        </div>
      </header>

      <div className="flex-1 w-full px-4 py-6">

        {/* Pinned cards */}
        {pinnedSamples.length > 0 && (
          <div className="mb-8">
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
                  pinned={true}
                  onPin={togglePin}
                  onChat={setChatSample}
                  unreadChat={unreadOperatorChat[s.id] || 0}
                  onCardClick={() => setDetailSample(s)}
                  onNewPhase={(s) => { setNewPhaseOrden(s.codigo_orden || ""); setShowModal(true); }}
                  onDismiss={dismissSample}
                />
              ))}
            </div>
            {unpinned.length > 0 && <hr className="mt-8 border-gray-200 dark:border-gray-800" />}
          </div>
        )}

        {/* Loading skeleton */}
        {loadingList && (
          <div className="space-y-4">
            {[1, 2, 3].map(i => (
              <div key={i} className="bg-white dark:bg-gray-900 border-2 border-gray-200 dark:border-gray-800 rounded-2xl overflow-hidden animate-pulse">
                <div className="h-2 bg-gray-200 dark:bg-gray-700" />
                <div className="p-5 space-y-4">
                  <div className="flex justify-between">
                    <div className="flex gap-4">
                      <div className="h-9 w-16 bg-gray-200 dark:bg-gray-700 rounded-xl" />
                      <div className="h-9 w-28 bg-gray-100 dark:bg-gray-800 rounded-xl" />
                    </div>
                    <div className="h-9 w-32 bg-gray-100 dark:bg-gray-800 rounded-full" />
                  </div>
                  <div className="h-7 w-48 bg-gray-200 dark:bg-gray-700 rounded" />
                  <div className="flex gap-3">
                    <div className="h-10 w-24 bg-gray-100 dark:bg-gray-800 rounded-xl" />
                    <div className="h-10 w-32 bg-gray-100 dark:bg-gray-800 rounded-xl" />
                    <div className="h-10 w-20 bg-gray-100 dark:bg-gray-800 rounded-xl" />
                  </div>
                  <div className="flex gap-3">
                    {[1,2,3].map(j => <div key={j} className="w-14 h-14 bg-gray-200 dark:bg-gray-700 rounded-full" />)}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* No results */}
        {!loadingList && visibleSamples.length === 0 && (
          <div className="text-center py-20">
            <AlertCircle size={52} className="mx-auto text-gray-300 dark:text-gray-700 mb-4" />
            <p className="text-gray-600 dark:text-gray-400 font-bold text-2xl mb-2">
              {hasActiveListFilters ? "Sin resultados" : "No hay muestras registradas"}
            </p>
            <p className="text-gray-400 dark:text-gray-600 text-lg">
              {hasActiveListFilters ? "Intenta con otra búsqueda" : "Toca \"Nueva Muestra\" para registrar una"}
            </p>
          </div>
        )}

        {/* Tabla */}
        {!loadingList && unpinned.length > 0 && (
          <>
          <div className="bg-white dark:bg-gray-900 border-2 border-gray-200 dark:border-gray-700 rounded-2xl overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="bg-gray-50 dark:bg-gray-800 border-b-2 border-gray-200 dark:border-gray-700">
                    <th className="px-3 py-3 text-left text-xs font-black text-gray-500 dark:text-gray-400 uppercase tracking-wider">Ticket</th>
                    {visibleCols.has("reactor")  && <th className="px-3 py-3 text-left text-xs font-black text-gray-500 dark:text-gray-400 uppercase tracking-wider">Reactor</th>}
                    {visibleCols.has("material") && <th className="px-4 py-3 text-left text-xs font-black text-gray-500 dark:text-gray-400 uppercase tracking-wider">Material</th>}
                    {visibleCols.has("estado")   && <th className="px-3 py-3 text-left text-xs font-black text-gray-500 dark:text-gray-400 uppercase tracking-wider">Estado</th>}
                    {visibleCols.has("turno")    && <th className="px-3 py-3 text-left text-xs font-black text-gray-500 dark:text-gray-400 uppercase tracking-wider">Turno</th>}
                    {visibleCols.has("operador") && <th className="px-3 py-3 text-left text-xs font-black text-gray-500 dark:text-gray-400 uppercase tracking-wider">Operador</th>}
                    {visibleCols.has("fase")     && <th className="px-3 py-3 text-left text-xs font-black text-gray-500 dark:text-gray-400 uppercase tracking-wider">Fase</th>}
                    {visibleCols.has("steps") && stepNames.map(name => (
                      <th key={name} className="px-4 py-3 text-center text-xs font-black text-gray-500 dark:text-gray-400 uppercase tracking-wider whitespace-nowrap">{name}</th>
                    ))}
                    <th className="px-3 py-3 text-left text-xs font-black text-gray-500 dark:text-gray-400 uppercase tracking-wider">Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {paginated.map((s) => (
                    <SampleRow
                      key={s.id}
                      sample={s}
                      isNew={s.id === newSampleId}
                      onPin={togglePin}
                      onChat={setChatSample}
                      unreadChat={unreadOperatorChat[s.id] || 0}
                      stepNames={stepNames}
                      onRowClick={setDetailSample}
                      onDismiss={dismissSample}
                      onNewPhase={(s) => { setNewPhaseOrden(s.codigo_orden || ""); setShowModal(true); }}
                      visibleCols={visibleCols}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between pt-4">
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

      <footer className="text-center text-gray-300 dark:text-gray-700 text-xs py-4 border-t border-gray-200 dark:border-gray-900">
        QC Track · Sistema de Control de Calidad
      </footer>

      <ToastContainer toasts={toasts} onRemove={removeToast} />

      {showModal && (
        <NewSampleModal
          onClose={() => { setShowModal(false); setNewPhaseOrden(""); }}
          samples={samples}
          initialCodigoOrden={newPhaseOrden}
          initialPlanta={decodedPlanta}
          onViewSample={(s) => { setShowModal(false); setNewPhaseOrden(""); setDetailSample(s); }}
          onCreated={(newSample) => {
            setShowModal(false);
            setNewPhaseOrden("");
            setSamples(prev => [newSample, ...prev]);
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
        />
      )}

      {/* Chat drawer */}
      {chatSample && (
        <>
          <div
            className="fixed inset-0 bg-black/20 dark:bg-black/50 z-40"
            onClick={() => setChatSample(null)}
          />
          <div className="fixed right-0 top-0 bottom-0 w-full max-w-sm z-50 p-4 flex flex-col">
            <ChatPanel
              sampleId={chatSample.id}
              sampleCode={chatSample.codigo_orden || chatSample.code}
              senderName={[chatSample.nombre_empleado?.split(" ")[0], chatSample.apellido_empleado?.split(" ")[0]].filter(Boolean).join(" ") || "Operador"}
              senderRole="operator"
              onClose={() => setChatSample(null)}
              onRead={markChatRead}
              stepNotes={(chatSample.steps || []).filter(s => s.notes).map(s => ({ step_name: s.step_name, notes: s.notes, status: s.status }))}
            />
          </div>
        </>
      )}
    </div>
  );
}
