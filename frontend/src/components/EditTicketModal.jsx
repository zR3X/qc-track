import { useEffect, useMemo, useState } from "react";
import axios from "axios";
import { X, PencilLine, AlertTriangle, CheckCircle2, Save, Loader2, ShieldCheck, Info } from "lucide-react";
import { useUpdateHold } from "../hooks/useAppUpdate";
import { useCategory } from "../context/CategoryContext";
import PinPrompt from "./PinPrompt";
import TicketEditEvidence from "./TicketEditEvidence";

const STATUS_LABEL = {
  pending: "Pendiente", in_progress: "En proceso", completed: "Completado", rejected: "Rechazado", cancelled: "Cancelado",
};

const TURNOS = ["T1", "T2", "T3", "Mixto"];
// Plantas que reciben órdenes que no empiezan con 3 (igual que backend/routes/ticket-edit.js)
const PLANTAS_ORDEN_LIBRE = ["ENVASADOS"];
const INPUT_CLS = "w-full min-h-[44px] bg-gray-50 dark:bg-gray-800 border border-gray-300 dark:border-gray-700 text-gray-900 dark:text-white rounded-xl px-3 py-2.5 text-base focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 transition-all disabled:opacity-60 disabled:cursor-not-allowed";
const LABEL_CLS = "flex items-center gap-2 text-sm font-semibold text-gray-700 dark:text-gray-300 mb-1";

const str = (v) => (v == null ? "" : String(v).trim());

function initialForm(sample) {
  return {
    grupo_turno: str(sample.grupo_turno).toUpperCase() === "MIXTO" ? "Mixto" : str(sample.grupo_turno).toUpperCase(),
    numero_empleado: str(sample.numero_empleado),
    codigo_orden: str(sample.codigo_orden),
    planta: str(sample.planta),
    codigo_reactor: str(sample.codigo_reactor),
    codigo_material: str(sample.codigo_material),
    comentarios: str(sample.comentarios),
  };
}

function ChangedTag({ show }) {
  if (!show) return null;
  return (
    <span className="px-1.5 py-0.5 rounded-md bg-amber-100 dark:bg-amber-900/50 text-amber-700 dark:text-amber-300 text-[10px] font-extrabold uppercase tracking-wide">
      Cambiado
    </span>
  );
}

function PinStep({ sampleId, onAuthorized, initialError }) {
  const category = useCategory();
  const request = async (pin) => {
    const { data } = await axios.post(category.api(`/samples/public/${sampleId}/edit-auth`), { pin });
    return data;
  };
  return (
    <PinPrompt
      description={
        <>
          Para corregir los datos de este ticket se necesita el PIN de un <strong>jefe de turno</strong> o del <strong>gerente de producción</strong>. Queda registrado como evidencia quién lo editó, qué había antes y qué quedó.
        </>
      }
      request={request}
      onAuthorized={onAuthorized}
      initialError={initialError}
    />
  );
}

function EditForm({ sample, auth, onSaved, onExpired }) {
  const category = useCategory();
  const hasOrders = category.hasOrders !== false;
  // Microbiología: sin planta; el lote (3XXXXXXX) va en codigo_reactor
  const isMicro = Boolean(category.fixedPlant);
  const equipoLabel = category.equipoLabel || "Reactor";
  const original = useMemo(() => initialForm(sample), [sample]);
  const [form, setForm] = useState(original);
  const [empleado, setEmpleado] = useState({
    status: "ok",
    nombre: [sample.nombre_empleado, sample.apellido_empleado].filter(Boolean).join(" "),
  });
  const [plantas, setPlantas] = useState([]);
  const [reactores, setReactores] = useState([]);
  const [materiales, setMateriales] = useState([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const set = (key, val) => setForm((f) => ({ ...f, [key]: val }));
  const changed = (key) => form[key] !== original[key];

  useEffect(() => {
    if (isMicro) return;
    axios.get(category.api("/ccr/plantas")).then((r) => setPlantas(r.data || [])).catch(() => {});
  }, [category, isMicro]);

  useEffect(() => {
    if (!form.planta || isMicro) { setReactores([]); return; }
    let alive = true;
    axios.get(category.api(`/ccr/reactores?planta=${encodeURIComponent(form.planta)}`))
      .then((r) => { if (alive) setReactores(r.data || []); })
      .catch(() => {});
    return () => { alive = false; };
  }, [category, form.planta, isMicro]);

  // Tanques: catálogo completo (no depende del tanque), se pide una vez
  const materialKey = hasOrders ? form.codigo_reactor : "all";
  useEffect(() => {
    if (!materialKey) { setMateriales([]); return; }
    let alive = true;
    const url = hasOrders ? `/ccr/materiales?reactor=${encodeURIComponent(materialKey)}` : "/ccr/materiales";
    axios.get(category.api(url))
      .then((r) => { if (alive) setMateriales(r.data || []); })
      .catch(() => {});
    return () => { alive = false; };
  }, [category, hasOrders, materialKey]);

  useEffect(() => {
    if (form.numero_empleado === original.numero_empleado) {
      setEmpleado({ status: "ok", nombre: [sample.nombre_empleado, sample.apellido_empleado].filter(Boolean).join(" ") });
      return;
    }
    if (!/^\d{1,4}$/.test(form.numero_empleado)) { setEmpleado({ status: "invalid", nombre: "" }); return; }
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
  }, [category, form.numero_empleado, original.numero_empleado, sample.nombre_empleado, sample.apellido_empleado]);

  const plantaOptions = useMemo(() => {
    const list = plantas.map((p) => (typeof p === "string" ? p : p.planta)).filter(Boolean);
    return original.planta && !list.includes(original.planta) ? [original.planta, ...list] : list;
  }, [plantas, original.planta]);

  const reactorOptions = useMemo(() => {
    const list = reactores.map((r) => ({ codigo: str(r.codigo), nombre: r.nombre || r.codigo }));
    if (form.codigo_reactor && !list.some((r) => r.codigo === form.codigo_reactor) && form.codigo_reactor === original.codigo_reactor) {
      list.unshift({ codigo: original.codigo_reactor, nombre: sample.nombre_reactor || original.codigo_reactor });
    }
    return list;
  }, [reactores, form.codigo_reactor, original.codigo_reactor, sample.nombre_reactor]);

  const materialOptions = useMemo(() => {
    const list = materiales.map((m) => ({ codigo: str(m.codigo), nombre: m.nombre || "" }));
    if (form.codigo_material && !list.some((m) => m.codigo === form.codigo_material) && form.codigo_material === original.codigo_material) {
      list.unshift({ codigo: original.codigo_material, nombre: sample.nombre_material || "" });
    }
    return list;
  }, [materiales, form.codigo_material, original.codigo_material, sample.nombre_material]);

  const materialName = useMemo(
    () => materialOptions.find((m) => m.codigo === form.codigo_material)?.nombre || "",
    [materialOptions, form.codigo_material]
  );

  const inicioLibre = PLANTAS_ORDEN_LIBRE.includes(original.planta.toUpperCase());
  const ordenValida = (inicioLibre ? /^\d{8}$/ : /^3\d{7}$/).test(form.codigo_orden);
  const ordenRegla = inicioLibre ? "8 dígitos" : "8 dígitos, empezando con 3";
  const changedKeys = Object.keys(form).filter(changed);
  const problems = [
    !TURNOS.includes(form.grupo_turno) && "Elige el turno",
    changed("numero_empleado") && empleado.status !== "ok" && "Número de empleado no válido",
    hasOrders && changed("codigo_orden") && !ordenValida && `El código de orden debe tener ${ordenRegla}`,
    isMicro && changed("codigo_reactor") && !/^3\d{7}$/.test(form.codigo_reactor) && "El lote debe tener 8 dígitos y empezar con 3",
    (changed("planta") || changed("codigo_reactor") || changed("codigo_material")) && !form.codigo_reactor && `Selecciona el ${equipoLabel.toLowerCase()}`,
    (changed("planta") || changed("codigo_reactor") || changed("codigo_material")) && !form.codigo_material && "Selecciona el material",
    !hasOrders && changed("codigo_material") && !materialName && "Material no encontrado en el catálogo",
  ].filter(Boolean);
  const canSave = changedKeys.length > 0 && problems.length === 0 && empleado.status !== "loading" && !saving;

  const handleSave = async () => {
    if (!canSave) return;
    setSaving(true);
    setError("");
    const payload = Object.fromEntries(changedKeys.filter((k) => k !== "planta").map((k) => [k, form[k]]));
    if (changed("planta") && !changed("codigo_reactor")) payload.codigo_reactor = form.codigo_reactor;
    if (changed("planta") && hasOrders) payload.planta = form.planta;
    try {
      const { data } = await axios.put(
        category.api(`/samples/public/${sample.id}/edit`),
        payload,
        { headers: { "X-Edit-Token": auth.token } }
      );
      onSaved(data.changes || []);
    } catch (err) {
      if (err.response?.status === 401) { onExpired(err.response.data?.error); return; }
      setError(err.response?.data?.error || "No se pudo guardar");
      setSaving(false);
    }
  };

  return (
    <>
      <div className="px-5 py-4 space-y-4 overflow-y-auto">
        <p className="flex items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-lg px-3 py-2">
          <ShieldCheck size={15} aria-hidden /> Editando como {auth.editor?.name} · {auth.editor?.role}
          <span className="ml-auto text-emerald-600/80 dark:text-emerald-400/80">
            {hasOrders ? `Etapa ${sample.fase || 1} · ` : ""}{STATUS_LABEL[sample.status] || sample.status}
          </span>
        </p>
        {hasOrders && !!original.codigo_orden && (
          <p className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-gray-800/60 border border-slate-200 dark:border-gray-700 rounded-lg px-3 py-2">
            <Info size={14} className="flex-shrink-0 mt-px text-slate-400" aria-hidden />
            <span>
              <strong>Orden, planta, reactor y material</strong> son de la orden: si tiene varias etapas, se cambian en todas.
              {" "}<strong>Turno, empleado y comentarios</strong> solo en esta etapa.
            </span>
          </p>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <span className={LABEL_CLS}>Turno <ChangedTag show={changed("grupo_turno")} /></span>
            <div className="flex gap-2" role="radiogroup" aria-label="Turno">
              {TURNOS.map((t) => (
                <button
                  key={t}
                  type="button"
                  role="radio"
                  aria-checked={form.grupo_turno === t}
                  onClick={() => set("grupo_turno", t)}
                  className={`flex-1 min-h-[44px] rounded-xl text-base font-bold border-2 transition-all ${
                    form.grupo_turno === t
                      ? "bg-indigo-600 border-indigo-600 text-white"
                      : "bg-gray-50 dark:bg-gray-800 border-gray-300 dark:border-gray-700 text-gray-600 dark:text-gray-400 hover:border-indigo-400"
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label htmlFor="edit-emp" className={LABEL_CLS}>Número de empleado <ChangedTag show={changed("numero_empleado")} /></label>
            <input
              id="edit-emp"
              inputMode="numeric"
              maxLength={4}
              value={form.numero_empleado}
              onChange={(e) => set("numero_empleado", e.target.value.replace(/\D/g, "").slice(0, 4))}
              className={INPUT_CLS}
            />
            <p className={`mt-1 text-xs font-semibold ${empleado.status === "invalid" ? "text-rose-600 dark:text-rose-400" : "text-gray-500 dark:text-gray-400"}`}>
              {empleado.status === "loading" ? "Buscando…" : empleado.status === "invalid" ? "Empleado no encontrado o dado de baja" : empleado.nombre || "—"}
            </p>
          </div>

          {hasOrders && (
          <div>
            <label htmlFor="edit-orden" className={LABEL_CLS}>Código de orden <ChangedTag show={changed("codigo_orden")} /></label>
            <input
              id="edit-orden"
              inputMode="numeric"
              maxLength={8}
              value={form.codigo_orden}
              onChange={(e) => set("codigo_orden", e.target.value.replace(/\D/g, "").slice(0, 8))}
              placeholder={inicioLibre ? "XXXXXXXX" : "3XXXXXXX"}
              className={`${INPUT_CLS} tabular-nums`}
            />
            {changed("codigo_orden") && !ordenValida && (
              <p className="mt-1 text-xs font-semibold text-rose-600 dark:text-rose-400">{ordenRegla}</p>
            )}
          </div>
          )}

          {!isMicro && (
          <div>
            <label htmlFor="edit-planta" className={LABEL_CLS}>Planta <ChangedTag show={changed("planta")} /></label>
            <select
              id="edit-planta"
              value={form.planta}
              disabled={!hasOrders}
              onChange={(e) => setForm((f) => ({ ...f, planta: e.target.value, codigo_reactor: "", codigo_material: "" }))}
              className={INPUT_CLS}
            >
              {plantaOptions.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          </div>
          )}

          <div>
            <label htmlFor="edit-reactor" className={LABEL_CLS}>{equipoLabel} <ChangedTag show={changed("codigo_reactor")} /></label>
            {isMicro ? (
              <>
                <input
                  id="edit-reactor"
                  inputMode="numeric"
                  maxLength={8}
                  value={form.codigo_reactor}
                  onChange={(e) => set("codigo_reactor", e.target.value.replace(/\D/g, "").slice(0, 8))}
                  placeholder="3XXXXXXX"
                  className={`${INPUT_CLS} tabular-nums`}
                />
                {changed("codigo_reactor") && !/^3\d{7}$/.test(form.codigo_reactor) && (
                  <p className="mt-1 text-xs font-semibold text-rose-600 dark:text-rose-400">8 dígitos, empezando con 3</p>
                )}
              </>
            ) : (
            <select
              id="edit-reactor"
              value={form.codigo_reactor}
              onChange={(e) => setForm((f) => ({ ...f, codigo_reactor: e.target.value, codigo_material: hasOrders ? "" : f.codigo_material }))}
              className={INPUT_CLS}
            >
              {!form.codigo_reactor && <option value="">Selecciona…</option>}
              {reactorOptions.map((r) => <option key={r.codigo} value={r.codigo}>{r.nombre}</option>)}
            </select>
            )}
          </div>

          <div>
            <label htmlFor="edit-material" className={LABEL_CLS}>Material <ChangedTag show={changed("codigo_material")} /></label>
            {hasOrders ? (
              <select
                id="edit-material"
                value={form.codigo_material}
                disabled={!form.codigo_reactor}
                onChange={(e) => set("codigo_material", e.target.value)}
                className={INPUT_CLS}
              >
                {!form.codigo_material && <option value="">Selecciona…</option>}
                {materialOptions.map((m) => <option key={m.codigo} value={m.codigo}>{m.codigo} — {m.nombre}</option>)}
              </select>
            ) : (
              <>
                <input
                  id="edit-material"
                  inputMode="numeric"
                  maxLength={8}
                  value={form.codigo_material}
                  onChange={(e) => set("codigo_material", e.target.value.replace(/\D/g, "").slice(0, 8))}
                  placeholder="00000000"
                  className={`${INPUT_CLS} tabular-nums`}
                />
                <p className={`mt-1 text-xs font-semibold truncate ${materialName ? "text-gray-500 dark:text-gray-400" : "text-rose-600 dark:text-rose-400"}`}>
                  {materialName || (form.codigo_material.length === 8 ? "Material no encontrado" : "8 dígitos")}
                </p>
              </>
            )}
          </div>
        </div>

        <div>
          <label htmlFor="edit-coment" className={LABEL_CLS}>Comentarios <ChangedTag show={changed("comentarios")} /></label>
          <textarea
            id="edit-coment"
            rows={3}
            maxLength={1000}
            value={form.comentarios}
            onChange={(e) => set("comentarios", e.target.value)}
            className={`${INPUT_CLS} resize-none`}
          />
        </div>

        {(error || (changedKeys.length > 0 && problems.length > 0)) && (
          <p role="alert" className="flex items-start gap-2 text-sm font-semibold text-rose-600 dark:text-rose-400">
            <AlertTriangle size={16} className="flex-shrink-0 mt-0.5" aria-hidden />
            {error || problems[0]}
          </p>
        )}
      </div>

      <div className="flex justify-end gap-2 px-5 py-4 border-t border-gray-100 dark:border-gray-800">
        <button
          type="button"
          onClick={handleSave}
          disabled={!canSave}
          className="btn-tap min-h-[48px] px-6 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-xl text-base font-bold inline-flex items-center gap-2 touch-manipulation"
        >
          {saving ? <Loader2 size={18} className="animate-spin" aria-hidden /> : <Save size={18} aria-hidden />}
          Guardar cambios
        </button>
      </div>
    </>
  );
}

/**
 * Corrección de datos del ticket por jefe de turno / gerente (PIN), en cualquier etapa y estado.
 * `onSaved(changes)` avisa a la vista que lo abrió (p. ej. para recargar el historial).
 */
export default function EditTicketModal({ sample, onClose, onSaved }) {
  useUpdateHold();
  const [auth, setAuth] = useState(null);
  const [pinError, setPinError] = useState("");
  const [savedChanges, setSavedChanges] = useState(null);
  const handleSaved = (changes) => {
    setSavedChanges(changes);
    onSaved?.(changes);
  };
  const ticket = sample.ticket || sample.id;

  return (
    <div className="fixed inset-0 bg-black/50 dark:bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-backdrop-in">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-ticket-title"
        className={`bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700/80 rounded-2xl w-full ${auth && !savedChanges ? "max-w-3xl" : savedChanges ? "max-w-xl" : "max-w-sm"} max-h-[calc(100dvh-2rem)] flex flex-col shadow-2xl overflow-hidden animate-modal-in`}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100 dark:border-gray-800 flex-shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 flex-shrink-0 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
              <PencilLine size={20} aria-hidden />
            </span>
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-widest text-gray-400 dark:text-gray-500 mb-0.5">
                Ticket #{ticket}
              </p>
              <h3 id="edit-ticket-title" className="font-bold text-gray-900 dark:text-white text-sm">Corregir datos del ticket</h3>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Cerrar" className="w-11 h-11 flex-shrink-0 flex items-center justify-center rounded-xl text-gray-400 hover:text-gray-700 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors touch-manipulation">
            <X size={20} />
          </button>
        </div>

        {savedChanges ? (
          <div className="px-5 py-5 space-y-4 overflow-y-auto">
            <p className="flex items-center gap-2 text-base font-bold text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 size={20} aria-hidden /> Ticket corregido · quedó registrado en el historial
            </p>
            <TicketEditEvidence notes={savedChanges.join("\n")} by={auth?.editor} />
            <button
              type="button"
              autoFocus
              onClick={onClose}
              className="btn-tap w-full min-h-[48px] bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-base font-bold touch-manipulation"
            >
              Cerrar
            </button>
          </div>
        ) : auth ? (
          <EditForm
            sample={sample}
            auth={auth}
            onSaved={handleSaved}
            onExpired={(msg) => { setPinError(msg || "El permiso venció. Ingresa el PIN otra vez."); setAuth(null); }}
          />
        ) : (
          <PinStep sampleId={sample.id} initialError={pinError} onAuthorized={setAuth} />
        )}
      </div>
    </div>
  );
}
