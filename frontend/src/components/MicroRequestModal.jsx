import { useEffect, useMemo, useState } from "react";
import axios from "axios";
import { X, Microscope, AlertTriangle, Loader2, ShieldCheck, Send } from "lucide-react";
import { useUpdateHold } from "../hooks/useAppUpdate";
import { useCategory } from "../context/CategoryContext";
import { useMicroAccess } from "../hooks/useMicroAccess";
import { clearMicroAccess } from "../lib/micro-access";

const TURNOS = ["T1", "T2", "T3", "Mixto"];
const INPUT_CLS = "w-full min-h-[48px] bg-gray-50 dark:bg-gray-800 border border-gray-300 dark:border-gray-700 text-gray-900 dark:text-white rounded-xl px-3 py-2.5 text-base focus:outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20 transition-all placeholder-gray-400 dark:placeholder-gray-600";
const LABEL_CLS = "block text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1";
const LOTE_RE = /^3\d{7}$/;

function RequestForm({ auth, onCreated, onExpired }) {
  const category = useCategory();
  const [form, setForm] = useState({ grupo_turno: "", numero_empleado: "", codigo_material: "", lote: "", comentarios: "" });
  const [empleado, setEmpleado] = useState({ status: "empty", nombre: "" });
  const [materiales, setMateriales] = useState([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const set = (key, val) => setForm((f) => ({ ...f, [key]: val }));

  useEffect(() => {
    axios.get(category.api("/ccr/materiales")).then((r) => setMateriales(r.data || [])).catch(() => {});
  }, [category]);

  useEffect(() => {
    if (!form.numero_empleado) { setEmpleado({ status: "empty", nombre: "" }); return; }
    setEmpleado({ status: "loading", nombre: "" });
    let alive = true;
    const t = setTimeout(async () => {
      try {
        const { data } = await axios.get(category.api(`/ccr/empleado/${form.numero_empleado}`));
        if (alive) setEmpleado({ status: "ok", nombre: [data.nombre, data.apellido].filter(Boolean).join(" ") });
      } catch {
        if (alive) setEmpleado({ status: "invalid", nombre: "" });
      }
    }, 350);
    return () => { alive = false; clearTimeout(t); };
  }, [category, form.numero_empleado]);

  const material = useMemo(
    () => materiales.find((m) => String(m.codigo).trim() === form.codigo_material) || null,
    [materiales, form.codigo_material]
  );
  const sugerencias = useMemo(() => {
    if (!form.codigo_material || material) return [];
    return materiales.filter((m) => String(m.codigo).trim().startsWith(form.codigo_material)).slice(0, 6);
  }, [materiales, form.codigo_material, material]);

  const problems = [
    !TURNOS.includes(form.grupo_turno) && "Elige el turno",
    empleado.status !== "ok" && "Captura un número de empleado válido",
    !material && "Captura un material del catálogo (8 dígitos)",
    !LOTE_RE.test(form.lote) && "El lote debe tener 8 dígitos y empezar con 3",
  ].filter(Boolean);
  const canSubmit = problems.length === 0 && !saving;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!canSubmit) return;
    setSaving(true);
    setError("");
    try {
      const { data } = await axios.post(
        category.api("/new-sample"),
        {
          grupo_turno: form.grupo_turno,
          numero_empleado: form.numero_empleado,
          codigo_material: material.codigo,
          nombre_material: material.nombre,
          product_name: material.nombre,
          batch: material.codigo,
          lote: form.lote,
          comentarios: form.comentarios.trim() || null,
        },
        { headers: { "X-Request-Token": auth.token } }
      );
      onCreated(data);
    } catch (err) {
      if (err.response?.status === 401) { onExpired(err.response.data?.error); return; }
      setError(err.response?.data?.error || "No se pudo crear la solicitud");
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col min-h-0">
      <div className="px-5 py-4 space-y-4 overflow-y-auto">
        <p className="flex items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-lg px-3 py-2">
          <ShieldCheck size={15} aria-hidden /> Solicita {auth.editor?.name} · {auth.editor?.role}
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <span className={LABEL_CLS}>Turno *</span>
            <div className="flex gap-2" role="radiogroup" aria-label="Turno">
              {TURNOS.map((t) => (
                <button
                  key={t}
                  type="button"
                  role="radio"
                  aria-checked={form.grupo_turno === t}
                  onClick={() => set("grupo_turno", t)}
                  className={`flex-1 min-h-[48px] rounded-xl text-base font-bold border-2 transition-all ${
                    form.grupo_turno === t
                      ? "bg-teal-600 border-teal-600 text-white"
                      : "bg-gray-50 dark:bg-gray-800 border-gray-300 dark:border-gray-700 text-gray-600 dark:text-gray-400 hover:border-teal-400"
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label htmlFor="micro-emp" className={LABEL_CLS}>Código de empleado *</label>
            <input
              id="micro-emp"
              inputMode="numeric"
              autoComplete="off"
              maxLength={4}
              value={form.numero_empleado}
              onChange={(e) => set("numero_empleado", e.target.value.replace(/\D/g, "").slice(0, 4))}
              placeholder="0000"
              className={`${INPUT_CLS} tabular-nums`}
            />
            <p className={`mt-1 text-xs font-semibold truncate ${empleado.status === "invalid" ? "text-rose-600 dark:text-rose-400" : "text-gray-500 dark:text-gray-400"}`}>
              {empleado.status === "loading" ? "Buscando…"
                : empleado.status === "invalid" ? "Empleado no encontrado o dado de baja"
                : empleado.nombre || "Hasta 4 dígitos"}
            </p>
          </div>

          <div className="relative">
            <label htmlFor="micro-material" className={LABEL_CLS}>Material a revisar *</label>
            <input
              id="micro-material"
              inputMode="numeric"
              autoComplete="off"
              maxLength={8}
              value={form.codigo_material}
              onChange={(e) => set("codigo_material", e.target.value.replace(/\D/g, "").slice(0, 8))}
              placeholder="Código de 8 dígitos"
              className={`${INPUT_CLS} tabular-nums`}
            />
            <p className={`mt-1 text-xs font-semibold truncate ${
              !material && form.codigo_material.length === 8 ? "text-rose-600 dark:text-rose-400" : "text-gray-500 dark:text-gray-400"
            }`} title={material?.nombre}>
              {material?.nombre || (form.codigo_material.length === 8 ? "Material no encontrado en el catálogo" : "8 dígitos")}
            </p>
            {sugerencias.length > 0 && (
              <ul className="absolute left-0 right-0 top-[4.75rem] z-10 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl shadow-xl overflow-hidden">
                {sugerencias.map((m) => (
                  <li key={m.codigo}>
                    <button
                      type="button"
                      onClick={() => set("codigo_material", String(m.codigo).trim())}
                      className="w-full flex items-baseline gap-2 px-3 py-2.5 text-left hover:bg-teal-50 dark:hover:bg-teal-950/30 transition-colors"
                    >
                      <span className="font-mono font-bold text-sm text-teal-700 dark:text-teal-300">{m.codigo}</span>
                      <span className="text-xs text-gray-600 dark:text-gray-300 truncate">{m.nombre}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div>
            <label htmlFor="micro-lote" className={LABEL_CLS}>Lote *</label>
            <input
              id="micro-lote"
              inputMode="numeric"
              autoComplete="off"
              maxLength={8}
              value={form.lote}
              onChange={(e) => set("lote", e.target.value.replace(/\D/g, "").slice(0, 8))}
              placeholder="3XXXXXXX"
              className={`${INPUT_CLS} tabular-nums`}
            />
            <p className={`mt-1 text-xs font-semibold ${
              form.lote && !LOTE_RE.test(form.lote) && (form.lote.length === 8 || !form.lote.startsWith("3"))
                ? "text-rose-600 dark:text-rose-400"
                : "text-gray-500 dark:text-gray-400"
            }`}>
              8 dígitos, empezando con 3
            </p>
          </div>
        </div>

        <div>
          <label htmlFor="micro-coment" className={LABEL_CLS}>Comentarios</label>
          <textarea
            id="micro-coment"
            rows={3}
            maxLength={1000}
            value={form.comentarios}
            onChange={(e) => set("comentarios", e.target.value)}
            placeholder="Opcional: qué se necesita revisar"
            className={`${INPUT_CLS} resize-none`}
          />
        </div>

        {error && (
          <p role="alert" className="flex items-start gap-2 text-sm font-semibold text-rose-600 dark:text-rose-400">
            <AlertTriangle size={16} className="flex-shrink-0 mt-0.5" aria-hidden />
            {error}
          </p>
        )}
      </div>

      <div className="flex items-center justify-between gap-3 px-5 py-4 border-t border-gray-100 dark:border-gray-800">
        <p className="text-xs font-semibold text-gray-400 dark:text-gray-500 truncate">{problems[0] || "Listo para enviar"}</p>
        <button
          type="submit"
          disabled={!canSubmit}
          className="btn-tap min-h-[48px] px-6 bg-teal-600 hover:bg-teal-500 disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-xl text-base font-bold inline-flex items-center gap-2 flex-shrink-0 touch-manipulation"
        >
          {saving ? <Loader2 size={18} className="animate-spin" aria-hidden /> : <Send size={18} aria-hidden />}
          Enviar solicitud
        </button>
      </div>
    </form>
  );
}

function CreatedTicket({ sample, onClose }) {
  return (
    <div className="px-6 py-7 flex flex-col items-center text-center">
      <div className="w-20 h-20 rounded-full bg-teal-600 flex items-center justify-center shadow-lg shadow-teal-500/40 mb-4">
        <Microscope size={34} className="text-white" aria-hidden />
      </div>
      <h2 className="text-2xl font-extrabold text-gray-800 dark:text-white tracking-tight">Solicitud registrada</h2>
      <p className="mt-2 text-sm font-medium text-gray-600 dark:text-gray-400">El ticket es</p>
      <div className="mt-3 mb-3 min-w-[11rem] px-10 py-5 rounded-2xl bg-teal-50 dark:bg-teal-950/50">
        <p className="font-black text-6xl text-teal-600 dark:text-teal-400 leading-none tracking-tight">#{sample.ticket || sample.id}</p>
      </div>
      <p className="text-sm font-semibold text-gray-600 dark:text-gray-400 tabular-nums">Lote {sample.codigo_reactor}</p>
      <p className="text-sm font-bold text-gray-800 dark:text-gray-200 mt-0.5 uppercase">{sample.nombre_material || sample.product_name}</p>
      <button
        type="button"
        autoFocus
        onClick={onClose}
        className="mt-6 w-full bg-teal-600 hover:bg-teal-500 text-white py-4 rounded-2xl text-base font-bold shadow-lg shadow-teal-500/30 active:scale-[0.98] transition-all"
      >
        Cerrar
      </button>
    </div>
  );
}

/** Nueva solicitud de Microbiología con el acceso del jefe de turno / gerente que abrió la vista. */
export default function MicroRequestModal({ onClose, onCreated }) {
  const category = useCategory();
  const auth = useMicroAccess();
  const [created, setCreated] = useState(null);
  useUpdateHold(!created);

  const close = () => (created ? onCreated(created) : onClose());

  return (
    <div className="fixed inset-0 bg-black/50 dark:bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-backdrop-in">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="micro-request-title"
        className={`bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700/80 rounded-2xl w-full ${created ? "max-w-sm" : "max-w-3xl"} max-h-[calc(100dvh-2rem)] flex flex-col shadow-2xl overflow-hidden animate-modal-in`}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100 dark:border-gray-800 flex-shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 flex-shrink-0 rounded-xl bg-teal-50 dark:bg-teal-950/40 text-teal-600 dark:text-teal-400 flex items-center justify-center">
              <Microscope size={20} aria-hidden />
            </span>
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-widest text-gray-400 dark:text-gray-500 mb-0.5">{category.label}</p>
              <h3 id="micro-request-title" className="font-bold text-gray-900 dark:text-white text-sm">Nueva solicitud</h3>
            </div>
          </div>
          <button type="button" onClick={close} aria-label="Cerrar" className="w-11 h-11 flex-shrink-0 flex items-center justify-center rounded-xl text-gray-400 hover:text-gray-700 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors touch-manipulation">
            <X size={20} />
          </button>
        </div>

        {created ? (
          <CreatedTicket sample={created} onClose={() => onCreated(created)} />
        ) : auth && (
          <RequestForm
            auth={auth}
            onCreated={setCreated}
            onExpired={(msg) => clearMicroAccess(msg || "Tu acceso venció. Ingresa el PIN otra vez.")}
          />
        )}
      </div>
    </div>
  );
}
