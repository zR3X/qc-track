import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import { ChevronLeft, Package, Plus, X, Clock, Loader2, CheckCircle2, XCircle, Ban, Sun, Moon } from "lucide-react";
import LookupField from "../components/LookupField";
import { useTheme } from "../context/ThemeContext";

const TURNOS = ["T1", "T2", "T3", "Mixto"];

const STATUS_CONFIG = {
  pendiente:  { label: "Pendiente",  bg: "bg-gray-100 dark:bg-gray-700",       text: "text-gray-600 dark:text-gray-300",   border: "border-gray-300 dark:border-gray-600",   icon: Clock,        iconColor: "text-gray-400" },
  en_proceso: { label: "En proceso", bg: "bg-blue-100 dark:bg-blue-900/40",    text: "text-blue-700 dark:text-blue-300",   border: "border-blue-300 dark:border-blue-700",   icon: Loader2,      iconColor: "text-blue-500" },
  completada: { label: "Listo ✓",   bg: "bg-green-100 dark:bg-green-900/40",  text: "text-green-700 dark:text-green-300", border: "border-green-400 dark:border-green-700", icon: CheckCircle2, iconColor: "text-green-500" },
  rechazada:  { label: "Rechazada",  bg: "bg-red-100 dark:bg-red-900/40",      text: "text-red-700 dark:text-red-300",     border: "border-red-400 dark:border-red-700",     icon: XCircle,      iconColor: "text-red-500" },
  cancelada:  { label: "Cancelada",  bg: "bg-zinc-100 dark:bg-zinc-800",       text: "text-zinc-500 dark:text-zinc-400",   border: "border-zinc-300 dark:border-zinc-600",   icon: Ban,          iconColor: "text-zinc-400" },
};

const TIPO_LABEL = { bulk: "Bulk", embasado: "Embasado" };

function fmtDate(d) {
  if (!d) return "—";
  return new Date(d).toLocaleDateString("es-MX", {
    day: "2-digit", month: "short", year: "numeric",
    hour: "2-digit", minute: "2-digit",
  });
}

const EMPTY = { tipo: "", lote: "", codigo_material: "", nombre_material: "", numero_empleado: "", nombre_empleado: "", apellido_empleado: "", grupo_turno: "" };
const EMPTY_DISPLAY = { materialDisplay: "", empleadoDisplay: "" };

export default function MateriasPrimasPublic() {
  const navigate = useNavigate();
  const { dark, toggle } = useTheme();
  const [tickets, setTickets]         = useState([]);
  const [loading, setLoading]         = useState(true);
  const [showModal, setShowModal]     = useState(false);
  const [form, setForm]               = useState(EMPTY);
  const [display, setDisplay]         = useState(EMPTY_DISPLAY);
  const [saving, setSaving]           = useState(false);
  const [error, setError]             = useState("");
  const [successCode, setSuccessCode] = useState("");

  const load = () => {
    setLoading(true);
    axios.get("/api/materias-primas").then(r => setTickets(r.data)).catch(() => {}).finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, []);

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const handleCloseModal = () => { setShowModal(false); setForm(EMPTY); setDisplay(EMPTY_DISPLAY); setError(""); };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setSaving(true);
    try {
      const res = await axios.post("/api/materias-primas", form);
      setSuccessCode(res.data.codigo);
      setForm(EMPTY);
      setDisplay(EMPTY_DISPLAY);
      setShowModal(false);
      load();
    } catch (err) {
      setError(err.response?.data?.error || "Hubo un problema. Intenta de nuevo.");
    } finally { setSaving(false); }
  };

  return (
    <div className={`min-h-screen bg-slate-100 dark:bg-gray-950 ${dark ? "dark" : ""}`}>
      {/* ─── Header ─────────────────────────────────────────────── */}
      <header className="bg-white dark:bg-gray-900 border-b-2 border-gray-200 dark:border-gray-700 shadow-sm sticky top-0 z-10">
        <div className="max-w-3xl mx-auto px-4 py-4 flex items-center gap-4">
          <button onClick={() => navigate("/")}
            className="flex items-center gap-1 px-3 py-2 rounded-full border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-sm font-medium text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 active:scale-95 transition-all min-h-[44px]">
            <ChevronLeft size={16} /> Inicio
          </button>
          <div className="w-10 h-10 rounded-xl bg-emerald-600 flex items-center justify-center flex-shrink-0">
            <Package size={20} className="text-white" />
          </div>
          <h1 className="font-black text-gray-900 dark:text-gray-50 text-xl flex-1">Materias Primas</h1>
          <button onClick={toggle} className="p-3 rounded-xl border-2 border-gray-200 dark:border-gray-700 text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 active:scale-95 transition-all min-w-[48px] min-h-[48px] flex items-center justify-center">
            {dark ? <Sun size={20} className="text-amber-400" /> : <Moon size={20} className="text-indigo-500" />}
          </button>
          <button onClick={() => { setShowModal(true); setError(""); setSuccessCode(""); }}
            className="flex items-center gap-2 px-5 py-3 bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white rounded-2xl text-base font-bold transition-all shadow-md min-h-[48px]">
            <Plus size={20} /> Nueva solicitud
          </button>
        </div>
      </header>

      {/* ─── Content ────────────────────────────────────────────── */}
      <div className="max-w-3xl mx-auto px-4 py-6 space-y-4">

        {/* Éxito */}
        {successCode && (
          <div className="bg-green-50 dark:bg-green-950/40 border-2 border-green-400 dark:border-green-700 rounded-2xl px-5 py-4 flex items-center justify-between gap-4">
            <div>
              <p className="text-green-800 dark:text-green-300 font-black text-lg">¡Solicitud enviada!</p>
              <p className="text-green-700 dark:text-green-300 font-mono font-bold text-base mt-0.5">Código: {successCode}</p>
            </div>
            <button onClick={() => setSuccessCode("")}
              className="w-12 h-12 flex items-center justify-center rounded-xl text-green-500 hover:bg-green-100 active:scale-95 transition-all flex-shrink-0">
              <X size={22} />
            </button>
          </div>
        )}

        {/* Loading */}
        {loading && (
          <div className="flex flex-col items-center justify-center py-16 gap-4">
            <div className="w-10 h-10 border-4 border-emerald-500 border-t-transparent rounded-full animate-spin" />
            <p className="text-gray-500 font-semibold text-lg">Cargando…</p>
          </div>
        )}

        {/* Sin solicitudes */}
        {!loading && tickets.length === 0 && (
          <div className="text-center py-16">
            <Package size={56} className="mx-auto mb-4 text-gray-300" />
            <p className="font-bold text-gray-500 dark:text-gray-500 text-xl">No hay solicitudes</p>
            <p className="text-gray-400 dark:text-gray-500 text-base mt-1">Presiona "Nueva solicitud" para empezar</p>
          </div>
        )}

        {/* Tarjetas */}
        {!loading && tickets.map(t => {
          const s = STATUS_CONFIG[t.estado] || STATUS_CONFIG.pendiente;
          const Icon = s.icon;
          const empleado = [t.nombre_empleado, t.apellido_empleado].filter(Boolean).join(" ") || t.numero_empleado;
          return (
            <div key={t.id} className="bg-white dark:bg-gray-800 border-2 border-gray-200 dark:border-gray-700 rounded-2xl p-5 shadow-sm">
              {/* Fila superior: estado + código */}
              <div className="flex items-center justify-between mb-3">
                <span className={`inline-flex items-center gap-2 px-4 py-1.5 rounded-xl border-2 font-black text-base ${s.bg} ${s.text} ${s.border}`}>
                  <Icon size={18} className={s.iconColor} />
                  {s.label}
                </span>
                <span className="font-mono font-bold text-emerald-600 text-base">{t.codigo}</span>
              </div>

              {/* Info principal */}
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <p className="text-gray-900 dark:text-gray-50 font-bold text-lg">
                    {t.codigo_material}
                    {t.nombre_material && <span className="font-normal text-gray-500 dark:text-gray-400 text-base ml-1">— {t.nombre_material}</span>}
                  </p>
                  {t.tipo && (
                    <span className={`px-2.5 py-0.5 rounded-lg text-sm font-bold ${t.tipo === "bulk" ? "bg-amber-100 text-amber-700" : "bg-sky-100 text-sky-700"}`}>
                      {TIPO_LABEL[t.tipo] || t.tipo}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap gap-x-6 gap-y-1 text-gray-500 dark:text-gray-400 text-base">
                  {t.lote && <span><span className="font-semibold text-gray-700 dark:text-gray-300">Lote:</span> {t.lote}</span>}
                  <span><span className="font-semibold text-gray-700 dark:text-gray-300">Turno:</span> {t.grupo_turno}</span>
                </div>
                <p className="text-gray-500 dark:text-gray-400 text-base">
                  <span className="font-semibold text-gray-700 dark:text-gray-300">Empleado:</span> {empleado}
                </p>
                <p className="text-gray-400 dark:text-gray-500 text-sm">{fmtDate(t.creado_en)}</p>
              </div>
            </div>
          );
        })}
      </div>

      {/* ─── Modal ──────────────────────────────────────────────── */}
      {showModal && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4"
          onClick={handleCloseModal}>
          <div className="bg-white dark:bg-gray-900 rounded-3xl w-full max-w-md shadow-2xl flex flex-col max-h-[90vh]"
            onClick={e => e.stopPropagation()}>

            <div className="h-2 w-full bg-emerald-600 rounded-t-3xl flex-shrink-0" />

            <div className="flex items-center justify-between px-6 pt-5 pb-4 flex-shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-600 flex items-center justify-center">
                  <Package size={18} className="text-white" />
                </div>
                <h2 className="font-black text-gray-900 dark:text-gray-50 text-lg">Nueva solicitud</h2>
              </div>
              <button onClick={handleCloseModal}
                className="w-11 h-11 flex items-center justify-center rounded-xl text-gray-400 dark:text-gray-500 hover:text-gray-700 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors">
                <X size={22} />
              </button>
            </div>

            <div className="overflow-y-auto px-6 pb-6 flex-1">
              {error && (
                <div className="mb-5 bg-red-50 dark:bg-red-950/40 border-2 border-red-300 dark:border-red-700 rounded-2xl px-4 py-3 text-base font-semibold text-red-700 dark:text-red-400">
                  {error}
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-5">
                {/* Tipo */}
                <div>
                  <label className="text-base font-bold text-gray-700 dark:text-gray-200 block mb-2">Tipo *</label>
                  <div className="flex gap-3">
                    {["bulk", "embasado"].map(t => (
                      <button key={t} type="button" onClick={() => set("tipo", t)}
                        className={`flex-1 py-4 rounded-2xl text-base font-bold border-2 active:scale-95 transition-all ${
                          form.tipo === t
                            ? "bg-emerald-600 border-emerald-600 text-white"
                            : "bg-gray-50 dark:bg-gray-800 border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:border-emerald-400"
                        }`}>{t.charAt(0).toUpperCase() + t.slice(1)}</button>
                    ))}
                  </div>
                </div>

                {/* Lote */}
                <div>
                  <label className="text-base font-bold text-gray-700 dark:text-gray-200 block mb-2">Lote *</label>
                  <input value={form.lote} onChange={e => set("lote", e.target.value)} required
                    className="w-full border-2 border-gray-300 dark:border-gray-600 rounded-2xl px-4 py-3 text-base bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 placeholder:text-gray-400 dark:placeholder-gray-500 focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                    placeholder="Ej. LOT-2024-001" />
                </div>

                {/* Material */}
                <div>
                  <label className="text-base font-bold text-gray-700 dark:text-gray-200 block mb-2">Material *</label>
                  <LookupField
                    type="materiales"
                    color="emerald"
                    required
                    value={display.materialDisplay}
                    placeholder="Buscar por código o nombre…"
                    onChange={item => {
                      setForm(f => ({ ...f, codigo_material: item.codigo_material || "", nombre_material: item.nombre_material || "" }));
                      setDisplay(d => ({ ...d, materialDisplay: item.codigo_material ? `${item.codigo_material}${item.nombre_material ? " — " + item.nombre_material : ""}` : "" }));
                    }}
                  />
                </div>

                {/* Empleado */}
                <div>
                  <label className="text-base font-bold text-gray-700 dark:text-gray-200 block mb-2">Empleado *</label>
                  <LookupField
                    type="empleados"
                    color="emerald"
                    required
                    value={display.empleadoDisplay}
                    placeholder="Buscar por número o nombre…"
                    onChange={item => {
                      setForm(f => ({ ...f, numero_empleado: item.numero_empleado || "", nombre_empleado: item.nombre_empleado || "", apellido_empleado: item.apellido_empleado || "" }));
                      const name = [item.nombre_empleado, item.apellido_empleado].filter(Boolean).join(" ");
                      setDisplay(d => ({ ...d, empleadoDisplay: item.numero_empleado ? `${item.numero_empleado}${name ? " — " + name : ""}` : "" }));
                    }}
                  />
                </div>

                {/* Turno */}
                <div>
                  <label className="text-base font-bold text-gray-700 dark:text-gray-200 block mb-2">Turno *</label>
                  <div className="flex gap-2">
                    {TURNOS.map(t => (
                      <button key={t} type="button" onClick={() => set("grupo_turno", t)}
                        className={`flex-1 py-4 rounded-2xl text-base font-bold border-2 active:scale-95 transition-all ${
                          form.grupo_turno === t
                            ? "bg-emerald-600 border-emerald-600 text-white"
                            : "bg-gray-50 dark:bg-gray-800 border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:border-emerald-400"
                        }`}>{t}</button>
                    ))}
                  </div>
                </div>

                <div className="flex gap-3 pt-2">
                  <button type="button" onClick={handleCloseModal}
                    className="flex-1 py-4 rounded-2xl border-2 border-gray-300 dark:border-gray-600 text-base font-bold text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 transition-all">
                    Cancelar
                  </button>
                  <button type="submit"
                    disabled={saving || !form.tipo || !form.lote || !form.codigo_material || !form.numero_empleado || !form.grupo_turno}
                    className="flex-1 py-4 rounded-2xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-base font-black transition-all flex items-center justify-center gap-2">
                    {saving && <span className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />}
                    Enviar
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
