import { useState, useEffect, useCallback, useMemo } from "react";
import { Link } from "react-router-dom";
import axios from "axios";
import {
  FlaskConical, AlertCircle,
  LogIn, Sun, Moon, X, Plus, Pin, MessageSquare,
  Check, Clock, Loader, SkipForward, ShieldCheck, User, Calendar, History, ChevronDown,
  CheckCircle2, XCircle, Archive,
} from "lucide-react";
import SearchBar from "../components/SearchBar";
import { SampleGridCard, HIDDEN_STEPS } from "../components/SampleGridCard";
import ChatPanel from "../components/ChatPanel";
import SampleStatusBadge from "../components/SampleStatusBadge";
import { useTheme } from "../context/ThemeContext";
import { useToast, ToastContainer } from "../components/Toast";
import { fmtDate, fmtTime } from "../utils/date";

const PAGE_SIZE = 20;
const AUTO_HIDE_AFTER_HOURS = 24;

const INPUT_CLS = "w-full bg-gray-50 dark:bg-gray-800 border border-gray-300 dark:border-gray-700 text-gray-900 dark:text-white rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 transition-all placeholder-gray-400 dark:placeholder-gray-600 disabled:opacity-50";
const LABEL_CLS = "block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1";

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
          <div className="flex flex-col items-center gap-1">
            <div className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold transition-all ${
              i < current ? "bg-indigo-600 text-white" :
              i === current ? "bg-indigo-600 text-white ring-4 ring-indigo-100 dark:ring-indigo-900/40" :
              "bg-gray-100 dark:bg-gray-800 text-gray-400 dark:text-gray-600"
            }`}>
              {i < current ? "✓" : i + 1}
            </div>
            <span className={`text-[10px] font-medium whitespace-nowrap ${i === current ? "text-indigo-600 dark:text-indigo-400" : "text-gray-400 dark:text-gray-600"}`}>
              {s.label}
            </span>
          </div>
          {i < STEPS.length - 1 && (
            <div className={`flex-1 h-0.5 mx-1 mb-4 transition-all ${i < current ? "bg-indigo-500" : "bg-gray-200 dark:bg-gray-700"}`} />
          )}
        </div>
      ))}
    </div>
  );
}

function NewSampleModal({ onClose, onCreated, samples = [], onViewSample, initialCodigoOrden = "" }) {
  const [step, setStep] = useState(0);
  const [createdSample, setCreatedSample] = useState(null);
  const [form, setForm] = useState({
    product_name: "", batch: "", description: "",
    grupo_turno: "", codigo_orden: initialCodigoOrden,
    numero_empleado: "", nombre_empleado: "", apellido_empleado: "",
    planta: "", codigo_reactor: "", nombre_reactor: "",
    codigo_material: "", nombre_material: "",
    fases: "", comentarios: "",
  });
  const [plantas, setPlantas] = useState([]);
  const [reactores, setReactores] = useState([]);
  const [materiales, setMateriales] = useState([]);
  const [matSugerencias, setMatSugerencias] = useState([]);
  const [empSugerencias, setEmpSugerencias] = useState([]);
  const [empleadoBuscado, setEmpleadoBuscado] = useState(false);
  const [empleadoError, setEmpleadoError] = useState("");
  const [loadingEmp, setLoadingEmp] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const set = (key, val) => setForm(f => ({ ...f, [key]: val }));

  const ordenDuplicada = useMemo(() => {
    if (!form.codigo_orden || form.codigo_orden.length < 3) return null;
    const matches = samples.filter(s => s.codigo_orden && String(s.codigo_orden) === String(form.codigo_orden));
    if (!matches.length) return null;
    // Devolver la de mayor attempt (fase más reciente)
    return matches.reduce((a, b) => ((a.attempt || 1) >= (b.attempt || 1) ? a : b));
  }, [form.codigo_orden, samples]);

  // Nueva fase: la orden más reciente está completada Y ya fue confirmada por el jefe de turno
  const esNuevaFase = ordenDuplicada?.status === "completed" && !!ordenDuplicada?.approval_result;
  // Orden bloqueante: existe una fase activa que aún no fue confirmada por el jefe de turno
  const ordenBloqueada = !!ordenDuplicada && !esNuevaFase;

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
    setMateriales([]);
    setMatSugerencias([]);
    setForm(f => ({ ...f, codigo_reactor: "", nombre_reactor: "", codigo_material: "", nombre_material: "" }));
    if (!form.planta) return;
    axios.get(`/api/ccr/reactores?planta=${encodeURIComponent(form.planta)}`)
      .then(r => setReactores(r.data)).catch(() => {});
  }, [form.planta]);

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
                #{createdSample.id}
              </p>
              <p className="text-sm font-mono text-gray-500 dark:text-gray-400">{createdSample.codigo_orden || createdSample.code}</p>
              {(createdSample.nombre_material || createdSample.product_name) && (
                <p className="text-sm font-semibold text-gray-700 dark:text-gray-300 mt-1">
                  {createdSample.nombre_material || createdSample.product_name}
                </p>
              )}
            </div>

            <p className="text-xs text-gray-400 dark:text-gray-500 leading-relaxed">
              Guarda este número. Lo usarás para dar seguimiento a tu muestra.
            </p>

            <div className="flex gap-2 w-full">
              <button
                onClick={() => onCreated(createdSample)}
                className="flex-1 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-300 py-2.5 rounded-xl text-sm font-semibold transition-all"
              >
                Cerrar
              </button>
              <button
                onClick={() => { onCreated(createdSample); onViewSample?.(createdSample); }}
                className="flex-1 bg-indigo-600 hover:bg-indigo-500 text-white py-2.5 rounded-xl text-sm font-bold transition-all"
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
          <h3 className="text-lg font-bold text-gray-900 dark:text-white">Nueva Muestra</h3>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 dark:hover:text-white transition-colors"><X size={18} /></button>
        </div>

        <StepIndicator current={step} />

        {error && <p className="mb-4 text-sm text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 border border-red-300 dark:border-red-800 rounded-lg px-3 py-2">{error}</p>}

        <div className="min-h-[180px]">

          {step === 0 && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={LABEL_CLS}>Turno *</label>
                  <div className="flex gap-1.5">
                    {["A", "B", "C", "D"].map(t => (
                      <button key={t} type="button" onClick={() => set("grupo_turno", t)}
                        className={`flex-1 py-3 rounded-lg text-sm font-bold border transition-all ${
                          form.grupo_turno === t
                            ? "bg-indigo-600 border-indigo-600 text-white"
                            : "bg-gray-50 dark:bg-gray-800 border-gray-300 dark:border-gray-700 text-gray-600 dark:text-gray-400 hover:border-indigo-400"
                        }`}>{t}</button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className={LABEL_CLS}>Código de Orden</label>
                  <input value={form.codigo_orden}
                    onChange={e => {
                      const val = e.target.value.replace(/\D/g, "").slice(0, 8);
                      if (val.length === 0 || val.startsWith("3")) set("codigo_orden", val);
                    }}
                    placeholder="3XXXXXXX" maxLength={8}
                    className={`${INPUT_CLS} ${
                      ordenDuplicada ? "border-amber-400 dark:border-amber-500 ring-2 ring-amber-400/20" :
                      form.codigo_orden && (form.codigo_orden.length !== 8 || !form.codigo_orden.startsWith("3"))
                        ? "border-red-400 dark:border-red-500 ring-2 ring-red-400/20" : ""
                    }`}
                  />
                  {form.codigo_orden && !form.codigo_orden.startsWith("3") && (
                    <p className="text-[11px] text-red-500 dark:text-red-400 mt-1">El código debe empezar con 3</p>
                  )}
                  {form.codigo_orden && form.codigo_orden.startsWith("3") && form.codigo_orden.length < 8 && (
                    <p className="text-[11px] text-gray-400 dark:text-gray-500 mt-1">{8 - form.codigo_orden.length} dígitos restantes</p>
                  )}
                </div>
              </div>

              {ordenDuplicada && (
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
                      placeholder="Ej: 1234" maxLength={4} autoComplete="off" className={INPUT_CLS}
                    />
                    {loadingEmp && (
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 border-2 border-indigo-300 border-t-indigo-600 rounded-full animate-spin" />
                    )}
                    {empSugerencias.length > 0 && (
                      <ul className="absolute z-20 top-full left-0 right-0 mt-1 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg shadow-lg max-h-48 overflow-y-auto text-sm">
                        {empSugerencias.map((emp, i) => (
                          <li key={`${emp.numero}-${i}`}>
                            <button type="button" onClick={() => seleccionarEmpleado(emp)}
                              className="w-full text-left px-3 py-2.5 hover:bg-indigo-50 dark:hover:bg-indigo-900/20 transition-colors">
                              <span className="font-mono text-xs text-indigo-600 dark:text-indigo-400">{emp.numero}</span>
                              <span className="ml-2 text-xs text-gray-700 dark:text-gray-300">{emp.nombre} {emp.apellido}</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <button type="button" onClick={confirmarEmpleado} disabled={!empleadoBuscado}
                    className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white rounded-lg text-sm font-bold transition-all flex-shrink-0">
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
                      Indica qué fase o aspecto debe revisarse en esta nueva muestra. Este campo es <strong>obligatorio</strong>.
                    </p>
                  </div>
                  {/* Comentario obligatorio */}
                  <div>
                    <label className={LABEL_CLS}>
                      Descripción de la fase a revisar <span className="text-red-500">*</span>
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
                      <select value={form.planta} onChange={e => set("planta", e.target.value)} className={INPUT_CLS}>
                        <option value="">— Seleccionar —</option>
                        {plantas.map(p => <option key={p} value={p}>{p}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className={LABEL_CLS}>Reactor</label>
                      <select value={form.codigo_reactor} onChange={handleReactorChange} disabled={!form.planta} className={INPUT_CLS}>
                        <option value="">— Seleccionar —</option>
                        {reactores.map(r => <option key={r.codigo} value={r.codigo}>{r.nombre}</option>)}
                      </select>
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
                                className="w-full text-left px-3 py-2 hover:bg-indigo-50 dark:hover:bg-indigo-900/20 text-gray-800 dark:text-gray-200 transition-colors">
                                <span className="font-mono text-xs text-indigo-600 dark:text-indigo-400">{m.codigo}</span>
                                <span className="ml-2 truncate text-xs text-gray-500 dark:text-gray-400">{m.nombre}</span>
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
                    <label className={LABEL_CLS}>Comentarios</label>
                    <textarea value={form.comentarios} onChange={e => set("comentarios", e.target.value)}
                      placeholder="Observaciones opcionales..." rows={2}
                      className={`${INPUT_CLS} resize-none`}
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
            className="flex-1 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-300 py-2 rounded-lg text-sm font-medium transition-all">
            {step === 0 ? "Cancelar" : "← Atrás"}
          </button>
          {step < 1 ? (
            <button type="button"
              onClick={() => setStep(s => s + 1)}
              disabled={!canNext[step] || (step === 0 && ordenBloqueada)}
              className="flex-1 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white py-2 rounded-lg text-sm font-semibold transition-all">
              Siguiente →
            </button>
          ) : (
            <button type="button" onClick={handleSubmit} disabled={loading || ordenBloqueada || (esNuevaFase && !form.comentarios.trim())}
              className="flex-1 bg-green-600 hover:bg-green-500 disabled:opacity-50 text-white py-2 rounded-lg text-sm font-semibold transition-all flex items-center justify-center gap-2">
              {loading ? <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : null}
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
function StepCell({ steps, stepName }) {
  const s = (steps || []).find(x => x.step_name === stepName);
  const status = s?.status || "pending";
  const cfg = STEP_DOT_CFG[status] || STEP_DOT_CFG.pending;
  const Icon = cfg.icon;
  return (
    <div className="flex flex-col items-center gap-1">
      <div className={`w-8 h-8 rounded-full flex items-center justify-center ${cfg.bg} ${cfg.pulse ? "animate-pulse" : ""}`}>
        <Icon size={14} className={`${cfg.iconColor} ${cfg.pulse ? "animate-spin" : ""}`} />
      </div>
      <span className="text-[9px] text-gray-400 dark:text-gray-500 leading-none">{cfg.label}</span>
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
  const [showPersonal, setShowPersonal] = useState(false);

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

  // JT confirmed result
  const hasJTResult = selectedPhaseSample.approval_result === "aprobado" || selectedPhaseSample.approval_result === "rechazado";
  const isJTApproved = selectedPhaseSample.approval_result === "aprobado";

  // Analyst result — only from the "Resultado" step
  const resultadoStep = (selectedPhaseSample.steps || []).find(
    s => s.step_name?.toLowerCase() === "resultado"
  );
  const analystFailed = resultadoStep?.status === "failed";
  const analystPassed = resultadoStep?.status === "passed";
  const analystHasVerdict = analystFailed || analystPassed;

  // keep old alias for clarity
  const hasResult = hasJTResult;
  const isApproved = isJTApproved;

  return (
    <div className="fixed inset-0 bg-black/50 dark:bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-4" onClick={onClose}>
      <div className="flex items-stretch gap-3 w-full max-w-5xl" onClick={e => e.stopPropagation()}>

        {/* ── Detail panel ── */}
        <div className="bg-white dark:bg-gray-900 rounded-2xl flex-1 shadow-2xl flex flex-col max-h-[90vh] min-w-0 overflow-hidden">

          {/* Thick status stripe */}
          <div className={`h-2 flex-shrink-0 ${statusMeta.bar}`} />

          {/* ── Header ── */}
          <div className="px-6 pt-5 pb-4 flex-shrink-0">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                {/* Order number */}
                <p className="text-xs font-mono font-black text-indigo-500 dark:text-indigo-400 uppercase tracking-widest leading-none mb-2 select-none">Ticket <span className="text-lg">#{sample.id}</span></p>
                <div className="flex items-baseline gap-2.5 flex-wrap mb-1">
                  <span className="font-black text-3xl text-gray-900 dark:text-white font-mono tracking-tight leading-none">
                    {sample.codigo_orden || sample.code}
                  </span>
                  {sample.attempt > 1 && (
                    <span className="text-sm bg-orange-100 dark:bg-orange-900/40 text-orange-600 dark:text-orange-300 border border-orange-200 dark:border-orange-700 px-2 py-0.5 rounded-full font-bold">
                      Intento {sample.attempt}
                    </span>
                  )}
                </div>
                {/* Material code + name */}
                <div className="flex items-baseline gap-2 flex-wrap">
                  {sample.codigo_material && (
                    <span className="text-xs font-mono font-bold text-indigo-500 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 px-1.5 py-0.5 rounded flex-shrink-0">
                      {sample.codigo_material}
                    </span>
                  )}
                  <p className="text-base font-semibold text-gray-600 dark:text-gray-300 leading-snug">
                    {sample.nombre_material || sample.product_name}
                  </p>
                </div>
                {/* Reactor */}
                {(sample.nombre_reactor || sample.codigo_reactor) && (
                  <p className="text-xs text-gray-400 dark:text-gray-500 mt-0.5">
                    {sample.nombre_reactor || sample.codigo_reactor}
                  </p>
                )}
              </div>

              {/* Status pill + close */}
              <div className="flex items-center gap-2 flex-shrink-0 pt-0.5">
                <span className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border ${statusMeta.badge}`}>
                  <StatusIcon size={11} className={sample.status === "in_progress" ? "animate-spin" : ""} />
                  {statusMeta.label}
                </span>
                <button onClick={onClose} className="p-1.5 rounded-lg text-gray-400 hover:text-gray-600 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors">
                  <X size={16} />
                </button>
              </div>
            </div>

            {/* Phase tabs — only when multiple phases */}
            {phaseSamples.length > 1 && (
              <div className="flex gap-1.5 mt-4 flex-wrap">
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
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all border ${
                        isSelected
                          ? "border-indigo-400 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400"
                          : "border-gray-200 dark:border-gray-700 text-gray-500 dark:text-gray-400 hover:border-gray-300 dark:hover:border-gray-600"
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

          {/* Divider */}
          <div className="h-px bg-gray-100 dark:bg-gray-800 flex-shrink-0" />

          {/* ── Body ── */}
          <div className="overflow-y-auto flex-1 px-6 py-5 space-y-4">

            {/* RESULT — the most important thing, operator-first */}

            {/* Analyst verdict — shown whenever analyst has submitted (pending JT or already confirmed) */}
            {analystHasVerdict && (
              <div className={`rounded-2xl overflow-hidden shadow-lg flex flex-col ${
                analystFailed ? "shadow-red-500/40" : "shadow-emerald-500/40"
              }`}>
                {/* Top: verdict */}
                <div className={`px-6 py-6 flex flex-col items-center gap-3 text-center ${
                  analystFailed ? "bg-red-500" : "bg-emerald-500"
                }`}>
                  <div className="w-14 h-14 rounded-full bg-white/20 ring-4 ring-white/30 flex items-center justify-center flex-shrink-0">
                    {analystFailed
                      ? <XCircle size={30} className="text-white" />
                      : <CheckCircle2 size={30} className="text-white" />
                    }
                  </div>
                  <div>
                    <p className="text-white/70 text-[10px] font-bold uppercase tracking-widest mb-1">
                      Resultado del analista
                    </p>
                    <p className="text-white font-black text-3xl leading-tight tracking-tight">
                      {analystFailed ? "NO PASÓ" : "SÍ PASÓ"}
                    </p>
                  </div>
                </div>

                {/* Bottom: observation */}
                {resultadoStep?.notes && (
                  <div className={`px-6 py-4 flex items-start gap-3 ${
                    analystFailed ? "bg-red-600/70" : "bg-emerald-600/70"
                  }`}>
                    <div className={`w-px self-stretch ${analystFailed ? "bg-red-400/40" : "bg-emerald-400/40"}`} />
                    <div>
                      <p className="text-[10px] font-black uppercase tracking-widest text-white/50 mb-1">Observación</p>
                      <p className="text-white text-sm leading-snug">{resultadoStep.notes}</p>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* JT status — pending or confirmed */}
            {selectedPhaseSample.approval_pending && !hasJTResult && (
              <div className="rounded-2xl border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/30 px-5 py-4 flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-amber-400 flex items-center justify-center flex-shrink-0 animate-pulse">
                  <Clock size={16} className="text-white" />
                </div>
                <div>
                  <p className="text-xs font-bold text-amber-700 dark:text-amber-300 uppercase tracking-wider mb-0.5">Jefe de turno</p>
                  <p className="text-sm font-semibold text-amber-800 dark:text-amber-200">Pendiente de confirmación</p>
                </div>
              </div>
            )}
            {hasJTResult && (
              <div className={`rounded-xl px-4 py-3 flex items-center gap-3 border ${
                isJTApproved
                  ? "bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800"
                  : "bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-800"
              }`}>
                <span className={`w-2 h-2 rounded-full flex-shrink-0 ${isJTApproved ? "bg-emerald-500" : "bg-red-500"}`} />
                <div>
                  <p className={`text-[10px] font-bold uppercase tracking-wider mb-0.5 ${isJTApproved ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400"}`}>Jefe de turno</p>
                  <p className={`text-sm font-semibold ${isJTApproved ? "text-emerald-800 dark:text-emerald-200" : "text-red-800 dark:text-red-200"}`}>
                    {isJTApproved ? "Confirmado — Conforme" : "Confirmado — No conforme"}
                  </p>
                </div>
              </div>
            )}

            {/* Operator comments */}
            {selectedPhaseSample.comentarios && (
              <div className="pl-3 border-l-2 border-amber-300 dark:border-amber-700">
                <p className="text-[10px] font-bold text-amber-500 uppercase tracking-widest mb-1">Operador</p>
                <p className="text-sm text-gray-700 dark:text-gray-200 leading-relaxed">{selectedPhaseSample.comentarios}</p>
              </div>
            )}

            {/* Analyst notes */}
            {(selectedPhaseSample.steps || []).filter(s => s.notes).length > 0 && (
              <div className="pl-3 border-l-2 border-indigo-300 dark:border-indigo-700 space-y-2">
                <p className="text-[10px] font-bold text-indigo-500 uppercase tracking-widest">Analista</p>
                {(selectedPhaseSample.steps || []).filter(s => s.notes).map(s => (
                  <div key={s.id}>
                    <span className="text-[10px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-wide">{s.step_name}</span>
                    <p className="text-sm text-gray-700 dark:text-gray-200 leading-relaxed">{s.notes}</p>
                  </div>
                ))}
              </div>
            )}

            {/* Details collapsible — single, merged */}
            <div className="border-t border-gray-100 dark:border-gray-800 pt-3">
              <button
                type="button"
                onClick={() => setShowOrden(v => !v)}
                className="flex items-center gap-1.5 text-[11px] font-semibold text-gray-400 dark:text-gray-500 hover:text-gray-600 dark:hover:text-gray-300 transition-colors w-full"
              >
                <ChevronDown size={13} className={`transition-transform ${showOrden ? "rotate-180" : ""}`} />
                Detalles
              </button>
              {showOrden && (
                <div className="grid grid-cols-2 gap-2 mt-3">
                  {[
                    { label: "Planta",        value: selectedPhaseSample.planta },
                    { label: "Reactor",       value: selectedPhaseSample.nombre_reactor || selectedPhaseSample.codigo_reactor },
                    { label: "Cód. Material", value: selectedPhaseSample.codigo_material },
                    { label: "Material",      value: selectedPhaseSample.nombre_material },
                    { label: "Turno",         value: selectedPhaseSample.grupo_turno },
                    { label: "Analista",      value: selectedPhaseSample.assigned_name },
                    { label: "Fecha",         value: selectedPhaseSample.created_at ? `${fmtDate(selectedPhaseSample.created_at)} ${fmtTime(selectedPhaseSample.created_at)}` : null },
                    { label: "Nº Empleado",   value: selectedPhaseSample.numero_empleado ? `#${selectedPhaseSample.numero_empleado}` : null },
                  ].filter(r => r.value).map(({ label, value }) => (
                    <div key={label} className="min-w-0">
                      <p className="text-[10px] text-gray-400 dark:text-gray-500">{label}</p>
                      <p className="text-xs font-semibold text-gray-700 dark:text-gray-200 truncate">{value}</p>
                    </div>
                  ))}
                  {/* Turno + Operador as a full-width row */}
                  {(sample.grupo_turno || operador) && (
                    <div className="col-span-2 min-w-0">
                      <p className="text-[10px] text-gray-400 dark:text-gray-500">Turno · Operador</p>
                      <p className="text-xs font-semibold text-gray-700 dark:text-gray-200 truncate">
                        {[sample.grupo_turno ? `Turno ${sample.grupo_turno}` : null, operador].filter(Boolean).join(" · ")}
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* ── Footer ── */}
          {sample.status !== "cancelled" && (
            <div className="flex items-center justify-end gap-2 px-6 py-3 border-t border-gray-100 dark:border-gray-800 flex-shrink-0">
              <button
                type="button"
                onClick={() => onPin(sample.id)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  pinned
                    ? "text-indigo-600 dark:text-indigo-400"
                    : "text-gray-400 dark:text-gray-500 hover:text-gray-600 dark:hover:text-gray-300"
                }`}
              >
                <Pin size={13} className={pinned ? "fill-current" : ""} />
                {pinned ? "Quitar pin" : "Fijar card"}
              </button>
            </div>
          )}
        </div>

        {/* ── Chat panel ── */}
        <div className="w-80 flex-shrink-0 flex flex-col max-h-[90vh]">
          <ChatPanel
            sampleId={sample.id}
            sampleCode={sample.codigo_orden || sample.code}
            senderName={senderName}
            senderRole="operator"
            onClose={onClose}
            onRead={onReadChat}
          />
        </div>
      </div>
    </div>
  );
}

/* ── Table row ── */
function SampleTableRow({ sample, isNew, onPin, onChat, unreadChat, stepNames, onRowClick, rowIndex, onDismiss }) {
  const stepMap = useMemo(() => {
    const m = {};
    (sample.steps || []).forEach(s => { if (s.step_name) m[s.step_name] = s; });
    return m;
  }, [sample.steps]);

  return (
    <tr
      className={`border-b border-gray-100 dark:border-gray-800/60 transition-colors group ${onRowClick ? "cursor-pointer" : ""}
        ${sample.status === "cancelled" ? "opacity-40 grayscale" : ""}
        ${isNew ? "bg-emerald-50 dark:bg-emerald-950/20" : "hover:bg-indigo-50/40 dark:hover:bg-indigo-950/10"}
      `}
      onClick={onRowClick ? (e) => { if (e.target.closest("button")) return; onRowClick(sample); } : undefined}
    >

      {/* Ticket */}
      <td className="px-4 py-3 whitespace-nowrap">
        <span className="font-mono font-black text-sm text-indigo-600 dark:text-indigo-400 group-hover:text-indigo-700 dark:group-hover:text-indigo-300 transition-colors">#{sample.id}</span>
      </td>

      {/* Orden */}
      <td className="px-4 py-3 whitespace-nowrap">
        <div className="flex items-center gap-1.5">
          <span className="font-mono font-bold text-sm text-gray-700 dark:text-gray-300 group-hover:text-gray-900 dark:group-hover:text-white transition-colors">
            {sample.codigo_orden || sample.code}
          </span>
          {sample.approval_pending && (
            <span title="Pendiente de confirmación" className="w-4 h-4 rounded-full bg-amber-400 flex items-center justify-center flex-shrink-0">
              <ShieldCheck size={9} className="text-white" />
            </span>
          )}
        </div>
      </td>

      {/* Material */}
      <td className="px-4 py-3 max-w-[180px]">
        <span className="text-sm font-medium text-gray-800 dark:text-gray-200 truncate block" title={sample.nombre_material || sample.product_name}>
          {sample.nombre_material || sample.product_name}
        </span>
        {sample.codigo_material && (
          <span className="text-xs text-gray-400 dark:text-gray-500 font-mono">{sample.codigo_material}</span>
        )}
      </td>

      {/* Turno */}
      <td className="px-4 py-3 whitespace-nowrap text-center">
        {sample.grupo_turno ? (
          <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300 font-black text-sm">
            {sample.grupo_turno}
          </span>
        ) : <span className="text-gray-300 dark:text-gray-700">—</span>}
      </td>

      {/* Operador */}
      <td className="px-4 py-3 whitespace-nowrap">
        {(sample.nombre_empleado || sample.apellido_empleado) ? (
          <span className="text-sm font-medium text-gray-800 dark:text-gray-200 truncate block max-w-[120px]">
            {[sample.nombre_empleado?.split(" ")[0], sample.apellido_empleado?.split(" ")[0]].filter(Boolean).join(" ")}
          </span>
        ) : <span className="text-gray-300 dark:text-gray-700">—</span>}
      </td>

      {/* Analista */}
      <td className="px-4 py-3 whitespace-nowrap">
        {sample.assigned_name ? (
          <span className="text-sm text-gray-500 dark:text-gray-400 truncate block max-w-[100px]">
            {sample.assigned_name?.split(" ")[0]}
          </span>
        ) : (
          <span className="text-gray-300 dark:text-gray-700">—</span>
        )}
      </td>

      {/* Estado */}
      <td className="px-4 py-3 whitespace-nowrap">
        <SampleStatusBadge status={sample.status} />
      </td>

      {/* Fase */}
      <td className="px-4 py-3 whitespace-nowrap text-center">
        <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-xs font-semibold ${
          (sample.fase || 1) > 1
            ? "bg-blue-50 dark:bg-blue-950 border-blue-400 dark:border-blue-500 text-blue-600 dark:text-blue-300"
            : "bg-gray-100 dark:bg-gray-800 border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-300"
        }`}>
          <span className={`w-1.5 h-1.5 rounded-full ${(sample.fase || 1) > 1 ? "bg-blue-500" : "bg-current"}`} />
          Fase {sample.fase || 1}
        </span>
      </td>

      {/* Intentos */}
      <td className="px-4 py-3 whitespace-nowrap text-center">
        <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-xs font-semibold ${
          (sample.attempt || 1) > 1
            ? "bg-orange-50 dark:bg-orange-950 border-orange-400 dark:border-orange-500 text-orange-600 dark:text-orange-300"
            : "bg-gray-100 dark:bg-gray-800 border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-300"
        }`}>
          <span className={`w-1.5 h-1.5 rounded-full ${(sample.attempt || 1) > 1 ? "bg-orange-500" : "bg-current"}`} />
          {sample.attempt || 1}
        </span>
      </td>

      {/* Comentarios */}
      <td className="px-4 py-3 max-w-[200px]">
        {sample.comentarios ? (
          <span className="text-xs text-gray-500 dark:text-gray-400 italic truncate block" title={sample.comentarios}>
            {sample.comentarios}
          </span>
        ) : <span className="text-gray-200 dark:text-gray-800">—</span>}
      </td>

      {/* Paso columns (dynamic) */}
      {stepNames.map(name => (
        <td key={name} className="px-4 py-3 whitespace-nowrap text-center">
          <StepCell steps={sample.steps} stepName={name} />
        </td>
      ))}

      {/* Fecha · Hora */}
      <td className="px-4 py-3 whitespace-nowrap">
        <span className="text-xs font-medium text-gray-600 dark:text-gray-400 block">{fmtDate(sample.created_at)}</span>
        <span className="text-xs text-gray-400 dark:text-gray-600 font-mono">{fmtTime(sample.created_at)}</span>
      </td>

      {/* Acciones */}
      <td className="px-4 py-3 whitespace-nowrap">
        <div className="flex items-center gap-1">
          {sample.status !== "cancelled" && (
            <>
              <button
                type="button"
                onClick={() => onChat(sample)}
                className={`relative p-1.5 rounded-lg transition-all ${
                  unreadChat > 0
                    ? "bg-red-100 dark:bg-red-900/40 text-red-600 dark:text-red-400"
                    : "text-gray-400 dark:text-gray-500 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 hover:text-indigo-500"
                }`}
                title="Abrir chat"
              >
                <MessageSquare size={13} />
                {unreadChat > 0 && (
                  <span className="absolute -top-1 -right-1 w-3.5 h-3.5 bg-red-500 text-white text-[8px] font-bold rounded-full flex items-center justify-center leading-none">
                    {unreadChat > 9 ? "9+" : unreadChat}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => onPin(sample.id)}
                className="p-1.5 rounded-lg text-gray-400 dark:text-gray-500 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 hover:text-indigo-500 transition-all"
                title="Fijar como card"
              >
                <Pin size={13} />
              </button>
            </>
          )}
          {(sample.status === "completed" || sample.status === "rejected" || sample.status === "cancelled") && onDismiss && (
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); onDismiss(sample.id); }}
              className="p-1.5 rounded-lg text-gray-400 dark:text-gray-500 hover:bg-amber-50 dark:hover:bg-amber-950/30 hover:text-amber-500 dark:hover:text-amber-400 transition-all"
              title="Enviar al historial"
            >
              <Archive size={13} />
            </button>
          )}
        </div>
      </td>
    </tr>
  );
}

export default function PublicStatus() {
  const [samples, setSamples] = useState([]);
  const [loadingList, setLoadingList] = useState(true);
  const [statusFilter, setStatusFilter] = useState("all");
  const [plantaFilter, setPlantaFilter] = useState(() => {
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
  }, []);

  const [showModal, setShowModal] = useState(false);
  const [newPhaseOrden, setNewPhaseOrden] = useState("");
  const [newSampleId, setNewSampleId] = useState(null);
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
  const { dark, toggle } = useTheme();
  const { toasts, addToast, removeToast } = useToast();

  const handleFilterChange = useCallback((filters) => {
    setStatusFilter(filters.status || "all");
    setPlantaFilter(filters.planta || "");
    setApiSearch(typeof filters.search === "string" ? filters.search : "");
    if (Object.prototype.hasOwnProperty.call(filters, "dateFrom")) {
      setDateFrom(typeof filters.dateFrom === "string" ? filters.dateFrom : "");
    }
    if (Object.prototype.hasOwnProperty.call(filters, "dateTo")) {
      setDateTo(typeof filters.dateTo === "string" ? filters.dateTo : "");
    }
  }, []);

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

  useEffect(() => {
    loadSamples();
  }, [loadSamples]);

  // Persist pins
  useEffect(() => {
    localStorage.setItem("qc_pinned_ids_public", JSON.stringify(pinnedIds));
  }, [pinnedIds]);


  const sorted = useMemo(() =>
    [...samples].sort((a, b) => new Date(b.created_at) - new Date(a.created_at)),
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
      const currentDate = new Date(current.created_at).getTime();
      const incomingDate = new Date(sample.created_at).getTime();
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
      }
    }

    return [...groups.values()].sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  }, [sorted]);

  const visibleSamples = useMemo(() => (
    groupedSamples.filter((sample) => {
      // Ocultar si el operador lo mandó manualmente al historial
      if (dismissedIds.has(Number(sample.id))) return false;
      const allPhases = sample.grouped_samples?.length ? sample.grouped_samples : [sample];
      // Ocultar si todas las fases tienen pendiente expirado (>24h sin confirmar)
      const allExpired = allPhases.every(s =>
        s.approval_pending && isOlderThan24h(s.updated_at || s.created_at)
      );
      return !allExpired;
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
      <header className="bg-white dark:bg-gray-900 border-b border-gray-200 dark:border-gray-800 sticky top-0 z-10 shadow-sm dark:shadow-none">
        <div className="w-full px-4 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 flex-shrink-0">
            <div className="w-7 h-7 bg-indigo-600 rounded-lg flex items-center justify-center">
              <FlaskConical size={14} className="text-white" />
            </div>
            <span className="font-bold text-gray-900 dark:text-white text-sm">QC Track</span>
            <button onClick={() => setShowModal(true)}
              className="flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-500 text-white font-semibold px-3 py-1.5 rounded-lg transition-all text-sm">
              <Plus size={14} /> Nueva Muestra
            </button>
          </div>

          <div className="flex-1 min-w-0 flex justify-center px-2">
            <div className="w-full max-w-2xl flex items-center gap-2">
              <Link
                to="/publicstatus/history"
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-xs font-medium text-gray-700 dark:text-gray-300 hover:border-gray-300 dark:hover:border-gray-600 hover:bg-gray-50 dark:hover:bg-gray-800 transition-all flex-shrink-0"
                title="Historial completo"
              >
                <History size={13} className="text-gray-400 dark:text-gray-500" />
                <span>Historial</span>
              </Link>
              <div className="min-w-0 flex-1">
              <SearchBar
                placeholder="Buscar código, producto o lote..."
                onFilterChange={handleFilterChange}
                showStatusFilter
                showPlantaFilter
                persistFilters={true}
              />
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-shrink-0">
            <button onClick={toggle}
              className="p-1.5 rounded-lg text-gray-400 dark:text-gray-500 hover:text-gray-700 dark:hover:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 transition-all">
              {dark ? <Sun size={15} className="text-amber-400" /> : <Moon size={15} className="text-indigo-500" />}
            </button>
            <Link to="/login"
              className="flex items-center gap-1.5 text-sm text-gray-500 dark:text-gray-400 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors"
              title="Acceso analistas">
              <LogIn size={14} />
              <span className="hidden sm:inline">Acceso analistas</span>
            </Link>
          </div>
        </div>
      </header>

      <div className="flex-1 w-full px-4 py-6">

        {/* Pinned cards */}
        {pinnedSamples.length > 0 && (
          <div className="mb-8">
            <div className="flex items-center gap-2 mb-3">
              <Pin size={13} className="text-indigo-500 fill-indigo-500" />
              <span className="text-sm font-semibold text-gray-700 dark:text-gray-300">Fijadas</span>
              <span className="text-xs text-gray-400 dark:text-gray-600">({pinnedSamples.length})</span>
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
          <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl overflow-hidden animate-pulse">
            <div className="h-10 bg-gray-50 dark:bg-gray-800 border-b border-gray-200 dark:border-gray-800" />
            {[1, 2, 3, 4, 5].map(i => (
              <div key={i} className="flex items-center gap-4 px-4 py-3 border-b border-gray-100 dark:border-gray-800 last:border-0">
                <div className="h-4 w-24 bg-gray-200 dark:bg-gray-700 rounded" />
                <div className="h-4 w-40 bg-gray-100 dark:bg-gray-800 rounded flex-1" />
                <div className="h-4 w-20 bg-gray-100 dark:bg-gray-800 rounded" />
                <div className="h-5 w-20 bg-gray-100 dark:bg-gray-800 rounded-full" />
                <div className="flex gap-1">
                  {[1,2,3].map(j => <div key={j} className="w-2.5 h-2.5 bg-gray-200 dark:bg-gray-700 rounded-full" />)}
                </div>
                <div className="h-4 w-24 bg-gray-100 dark:bg-gray-800 rounded" />
                <div className="h-6 w-16 bg-gray-100 dark:bg-gray-800 rounded" />
              </div>
            ))}
          </div>
        )}

        {/* No results */}
        {!loadingList && visibleSamples.length === 0 && (
          <div className="text-center py-16">
            <AlertCircle size={32} className="mx-auto text-gray-300 dark:text-gray-700 mb-3" />
            <p className="text-gray-500 dark:text-gray-400 font-medium">
              {hasActiveListFilters ? "Sin resultados con los filtros o la búsqueda actuales" : "No hay muestras registradas"}
            </p>
          </div>
        )}

        {/* Table */}
        {!loadingList && unpinned.length > 0 && (
          <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl overflow-hidden shadow-sm dark:shadow-none">
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead>
                  <tr className="border-b border-gray-200 dark:border-gray-800">
                    <th className="px-4 py-3 text-[11px] font-semibold text-indigo-400 dark:text-indigo-500 uppercase tracking-wider whitespace-nowrap">Ticket</th>
                    <th className="px-4 py-3 text-[11px] font-semibold text-gray-400 dark:text-gray-500 uppercase tracking-wider whitespace-nowrap">Orden</th>
                    <th className="px-4 py-3 text-[11px] font-semibold text-gray-400 dark:text-gray-500 uppercase tracking-wider">Material</th>
                    <th className="px-4 py-3 text-[11px] font-semibold text-gray-400 dark:text-gray-500 uppercase tracking-wider text-center">Turno</th>
                    <th className="px-4 py-3 text-[11px] font-semibold text-gray-400 dark:text-gray-500 uppercase tracking-wider whitespace-nowrap">Operador</th>
                    <th className="px-4 py-3 text-[11px] font-semibold text-gray-400 dark:text-gray-500 uppercase tracking-wider whitespace-nowrap">Analista</th>
                    <th className="px-4 py-3 text-[11px] font-semibold text-gray-400 dark:text-gray-500 uppercase tracking-wider">Estado</th>
                    <th className="px-4 py-3 text-[11px] font-semibold text-gray-400 dark:text-gray-500 uppercase tracking-wider text-center whitespace-nowrap">Fase</th>
                    <th className="px-4 py-3 text-[11px] font-semibold text-gray-400 dark:text-gray-500 uppercase tracking-wider text-center whitespace-nowrap">Intentos</th>
                    <th className="px-4 py-3 text-[11px] font-semibold text-gray-400 dark:text-gray-500 uppercase tracking-wider whitespace-nowrap">Comentarios</th>
                    {stepNames.map(name => (
                      <th key={name} className="px-4 py-3 text-[11px] font-semibold text-gray-400 dark:text-gray-500 uppercase tracking-wider whitespace-nowrap text-center">{name}</th>
                    ))}
                    <th className="px-4 py-3 text-[11px] font-semibold text-gray-400 dark:text-gray-500 uppercase tracking-wider whitespace-nowrap">Registro</th>
                    <th className="px-4 py-3"></th>
                  </tr>
                </thead>
                <tbody>
                  {paginated.map((s, idx) => (
                    <SampleTableRow
                      key={s.id}
                      sample={s}
                      rowIndex={unpinned.length - ((page - 1) * PAGE_SIZE + idx)}
                      isNew={s.id === newSampleId}
                      onPin={togglePin}
                      onChat={setChatSample}
                      unreadChat={unreadOperatorChat[s.id] || 0}
                      stepNames={stepNames}
                      onRowClick={setDetailSample}
                      onDismiss={dismissSample}
                    />
                  ))}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="flex items-center justify-between px-4 py-3 border-t border-gray-100 dark:border-gray-800">
                <span className="text-xs text-gray-400 dark:text-gray-600">
                  {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, unpinned.length)} de {unpinned.length}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => setPage(p => Math.max(1, p - 1))}
                    disabled={page === 1}
                    className="px-2.5 py-1 text-xs rounded-lg border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-800 disabled:opacity-40 disabled:cursor-not-allowed transition-all"
                  >
                    ←
                  </button>
                  {Array.from({ length: totalPages }, (_, i) => i + 1).map(n => (
                    <button
                      key={n}
                      onClick={() => setPage(n)}
                      className={`w-7 h-7 text-xs rounded-lg transition-all ${
                        n === page
                          ? "bg-indigo-600 text-white font-semibold"
                          : "text-gray-500 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-800"
                      }`}
                    >
                      {n}
                    </button>
                  ))}
                  <button
                    onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                    disabled={page === totalPages}
                    className="px-2.5 py-1 text-xs rounded-lg border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-800 disabled:opacity-40 disabled:cursor-not-allowed transition-all"
                  >
                    →
                  </button>
                </div>
              </div>
            )}
          </div>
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
            />
          </div>
        </>
      )}
    </div>
  );
}
