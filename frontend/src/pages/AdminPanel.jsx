import { useState, useEffect, useCallback, useRef } from "react";
import axios from "axios";
import {
  Users, ListChecks, Plus, Trash2, Eye, EyeOff, AlertCircle,
  ShieldCheck, Download, ChevronLeft, ChevronRight, ChevronDown, ChevronUp,
  PlusCircle, RefreshCw, Ban, CheckCircle, XCircle, ArrowRight,
  Filter, X, Activity, Calendar, TrendingDown, FlaskConical, User, Pencil, Check,
  Droplets, Package, Beaker, Unlock, PencilLine
} from "lucide-react";
import { useNavActions } from "../context/NavActionsContext";
import SearchBar from "../components/SearchBar";
import TicketEditEvidence from "../components/TicketEditEvidence";
import { fmtDateTime } from "../utils/date";
import { ANALYST_GROUPS, groupLabel } from "../lib/analyst-shifts";

function TabButton({ active, onClick, icon: Icon, label }) {
  return (
    <button onClick={onClick}
      className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium transition-all border
        ${active
          ? "bg-indigo-600 border-indigo-500 text-white"
          : "bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-800 text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white hover:border-gray-300 dark:hover:border-gray-700"}`}>
      <Icon size={14} />
      {label}
    </button>
  );
}

// ─── USERS TAB ────────────────────────────────────────────────────────────────
function UsersTab({ listSearch = "" }) {
  const [users,      setUsers]      = useState([]);
  const [showForm,   setShowForm]   = useState(false);
  const [form,       setForm]       = useState({ name: "", role: "analyst", pin: "", analyst_group: "" });
  const [error,      setError]      = useState("");
  const [loading,    setLoading]    = useState(false);
  const [editingId,  setEditingId]  = useState(null);
  const [editForm,   setEditForm]   = useState({});
  const [editError,  setEditError]  = useState("");
  const [editLoad,   setEditLoad]   = useState(false);
  const [showEditPin, setShowEditPin] = useState(false);

  const fetchUsers = async () => {
    const res = await axios.get("/api/users");
    setUsers(res.data);
  };
  useEffect(() => { fetchUsers(); }, []);

  const startEdit = (u) => {
    setEditingId(u.id);
    setEditForm({
      name: u.name,
      username: u.username,
      role: u.role,
      pin: u.pin || "",
      analyst_group: u.analyst_group || "",
    });
    setEditError("");
    setShowEditPin(false);
  };

  const cancelEdit = () => { setEditingId(null); setEditError(""); };

  const handleEdit = async (e) => {
    e.preventDefault();
    setEditLoad(true); setEditError("");
    try {
      const payload = {
        name: editForm.name,
        username: editForm.username,
        role: editForm.role,
        analyst_group: editForm.role === "analyst" ? (editForm.analyst_group || "") : "",
      };
      if (editForm.pin) payload.pin = String(editForm.pin).trim();
      await axios.put(`/api/users/${editingId}`, payload);
      setEditingId(null);
      fetchUsers();
    } catch (err) { setEditError(err.response?.data?.error || "Error al guardar"); }
    finally { setEditLoad(false); }
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    setLoading(true); setError("");
    try {
      const payload = {
        name: form.name,
        role: form.role,
        analyst_group: form.role === "analyst" ? (form.analyst_group || "") : "",
      };
      if (form.pin.trim()) payload.pin = form.pin.trim();
      await axios.post("/api/users", payload);
      setForm({ name: "", role: "analyst", pin: "", analyst_group: "" });
      setShowForm(false);
      fetchUsers();
    } catch (err) { setError(err.response?.data?.error || "Error"); }
    finally { setLoading(false); }
  };

  const handleToggle = async (user) => {
    await axios.put(`/api/users/${user.id}`, { active: user.active ? 0 : 1 });
    fetchUsers();
  };

  const ROLE_COLORS = {
    admin:      "text-purple-600 dark:text-purple-400 bg-purple-50 dark:bg-purple-950 border-purple-300 dark:border-purple-800",
    analyst:    "text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950 border-blue-300 dark:border-blue-800",
    jefe_turno: "text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950 border-amber-300 dark:border-amber-800",
    gerente:    "text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950 border-emerald-300 dark:border-emerald-800",
  };
  const ROLE_LABELS = { admin: "admin", analyst: "analyst", jefe_turno: "jefe de turno", gerente: "gerente de producción" };

  const q = listSearch.trim().toLowerCase();
  const filteredUsers = q
    ? users.filter(u =>
        (u.name || "").toLowerCase().includes(q) ||
        (u.username || "").toLowerCase().includes(q) ||
        (u.pin || "").toLowerCase().includes(q) ||
        (u.role || "").toLowerCase().includes(q))
    : users;

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <p className="text-sm text-gray-500 dark:text-gray-400">{users.filter(u => u.active).length} usuarios activos</p>
        <button onClick={() => setShowForm(!showForm)}
          className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-500 text-white font-semibold px-3 py-1.5 rounded-lg text-sm transition-all">
          <Plus size={14} /> Nuevo Usuario
        </button>
      </div>

      {showForm && (
        <form onSubmit={handleCreate} className="bg-gray-50 dark:bg-gray-800/50 border border-gray-200 dark:border-gray-700 rounded-xl p-4 mb-4 animate-slide-up">
          <h4 className="text-sm font-semibold text-gray-900 dark:text-white mb-3">Nuevo Usuario</h4>
          <p className="text-xs text-gray-500 dark:text-gray-400 mb-3">
            Si dejas el PIN vacío se asigna automáticamente (admin → 1122 si está libre; resto → siguiente 002, 003…).
          </p>
          {error && <p className="mb-3 text-xs text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 border border-red-300 dark:border-red-800 rounded px-3 py-1.5">{error}</p>}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-gray-500 dark:text-gray-400 block mb-1">Nombre completo *</label>
              <input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="Nombre"
                className="w-full bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-700 text-gray-900 dark:text-white rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-indigo-500 placeholder-gray-400 dark:placeholder-gray-600" />
            </div>
            <div>
              <label className="text-xs text-gray-500 dark:text-gray-400 block mb-1">Rol *</label>
              <select value={form.role} onChange={e => setForm(f => ({ ...f, role: e.target.value, analyst_group: e.target.value === "analyst" ? f.analyst_group : "" }))}
                className="w-full bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-700 text-gray-900 dark:text-white rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-indigo-500">
                <option value="analyst">Analista</option>
                <option value="admin">Administrador</option>
                <option value="jefe_turno">Jefe de turno</option>
                <option value="gerente">Gerente de producción</option>
              </select>
            </div>
            {form.role === "analyst" && (
              <div>
                <label className="text-xs text-gray-500 dark:text-gray-400 block mb-1">Grupo lab (opcional)</label>
                <select value={form.analyst_group} onChange={e => setForm(f => ({ ...f, analyst_group: e.target.value }))}
                  className="w-full bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-700 text-gray-900 dark:text-white rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-indigo-500">
                  <option value="">Lo elige al iniciar sesión</option>
                  {ANALYST_GROUPS.map((g) => (
                    <option key={g.id} value={g.id}>{g.label}</option>
                  ))}
                </select>
                <p className="mt-1 text-[11px] text-gray-400 dark:text-gray-500">El turno (Matutino/Vespertino/Nocturno) se pone solo según la hora.</p>
              </div>
            )}
            <div>
              <label className="text-xs text-gray-500 dark:text-gray-400 block mb-1">PIN <span className="normal-case text-gray-400">(opcional)</span></label>
              <input
                inputMode="numeric"
                value={form.pin}
                onChange={e => setForm(f => ({ ...f, pin: e.target.value.replace(/\D/g, "").slice(0, 8) }))}
                placeholder="Auto"
                className="w-full bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-700 text-gray-900 dark:text-white rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-indigo-500 placeholder-gray-400 dark:placeholder-gray-600 tracking-widest font-semibold"
              />
            </div>
          </div>
          <div className="flex gap-2 mt-3">
            <button type="button" onClick={() => setShowForm(false)} className="flex-1 bg-gray-200 dark:bg-gray-700 hover:bg-gray-300 dark:hover:bg-gray-600 text-gray-700 dark:text-gray-300 py-1.5 rounded-lg text-sm font-medium transition-all">Cancelar</button>
            <button type="submit" disabled={loading || !form.name}
              className="flex-1 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white py-1.5 rounded-lg text-sm font-semibold transition-all flex items-center justify-center gap-2">
              {loading ? <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : null} Crear
            </button>
          </div>
        </form>
      )}

      <div className="space-y-2">
        {filteredUsers.map(u => (
          <div key={u.id} className={`rounded-xl border transition-all overflow-hidden
            ${u.active
              ? "bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-800"
              : "bg-gray-50 dark:bg-gray-900/50 border-gray-200 dark:border-gray-800/50 opacity-60"}`}>

            <div className="flex items-center justify-between p-4">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-full bg-indigo-600 flex items-center justify-center text-sm font-bold text-white flex-shrink-0">
                  {u.name[0].toUpperCase()}
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="font-semibold text-gray-900 dark:text-white text-sm">{u.name}</p>
                    <span className={`text-xs px-1.5 py-0.5 rounded-full border ${ROLE_COLORS[u.role] || "text-gray-600 dark:text-gray-400 bg-gray-100 dark:bg-gray-800 border-gray-200 dark:border-gray-700"}`}>
                      {ROLE_LABELS[u.role] || u.role}
                    </span>
                    {u.role === "analyst" && u.analyst_group && (
                      <span className="text-xs font-semibold px-1.5 py-0.5 rounded-full border border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300">
                        {groupLabel(u.analyst_group)}
                      </span>
                    )}
                    {u.role === "analyst" && u.analyst_shift && (
                      <span className="text-xs font-semibold px-1.5 py-0.5 rounded-full border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                        {u.analyst_shift}
                      </span>
                    )}
                    {u.pin && (
                      <span className="text-xs font-mono font-bold tracking-wider px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                        PIN {u.pin}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-gray-400 dark:text-gray-500">@{u.username}</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button onClick={() => editingId === u.id ? cancelEdit() : startEdit(u)}
                  className={`p-1.5 rounded-lg border transition-all
                    ${editingId === u.id
                      ? "bg-gray-100 dark:bg-gray-800 border-gray-300 dark:border-gray-700 text-gray-500 dark:text-gray-400"
                      : "border-gray-200 dark:border-gray-700 text-gray-400 dark:text-gray-500 hover:text-indigo-600 dark:hover:text-indigo-400 hover:border-indigo-300 dark:hover:border-indigo-700 hover:bg-indigo-50 dark:hover:bg-indigo-950/20"}`}
                  title="Editar usuario">
                  {editingId === u.id ? <X size={13} /> : <Pencil size={13} />}
                </button>
                <button onClick={() => handleToggle(u)}
                  className={`text-xs px-2.5 py-1 rounded-lg border transition-all font-medium
                    ${u.active
                      ? "text-red-500 dark:text-red-400 bg-red-50 dark:bg-red-950/20 border-red-200 dark:border-red-900 hover:bg-red-100 dark:hover:bg-red-950/40"
                      : "text-green-600 dark:text-green-400 bg-green-50 dark:bg-green-950/20 border-green-200 dark:border-green-900 hover:bg-green-100 dark:hover:bg-green-950/40"}`}>
                  {u.active ? "Desactivar" : "Activar"}
                </button>
              </div>
            </div>

            {editingId === u.id && (
              <form onSubmit={handleEdit} className="border-t border-gray-100 dark:border-gray-800 bg-gray-50 dark:bg-gray-800/40 px-4 py-3">
                {editError && (
                  <p className="mb-2 text-xs text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 rounded px-2.5 py-1.5">{editError}</p>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 mb-2">
                  <div>
                    <label className="text-[10px] text-gray-400 dark:text-gray-500 uppercase tracking-wider block mb-1">Nombre</label>
                    <input value={editForm.name} onChange={e => setEditForm(f => ({ ...f, name: e.target.value }))}
                      className="w-full bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-700 text-gray-900 dark:text-white rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:border-indigo-500" />
                  </div>
                  <div>
                    <label className="text-[10px] text-gray-400 dark:text-gray-500 uppercase tracking-wider block mb-1">Usuario (interno)</label>
                    <input value={editForm.username} onChange={e => setEditForm(f => ({ ...f, username: e.target.value }))}
                      className="w-full bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-700 text-gray-900 dark:text-white rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:border-indigo-500" />
                  </div>
                  <div>
                    <label className="text-[10px] text-gray-400 dark:text-gray-500 uppercase tracking-wider block mb-1">Rol</label>
                    <select value={editForm.role} onChange={e => setEditForm(f => ({ ...f, role: e.target.value, analyst_group: e.target.value === "analyst" ? f.analyst_group : "" }))}
                      className="w-full bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-700 text-gray-900 dark:text-white rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:border-indigo-500">
                      <option value="analyst">Analista</option>
                      <option value="admin">Administrador</option>
                      <option value="jefe_turno">Jefe de turno</option>
                      <option value="gerente">Gerente de producción</option>
                    </select>
                  </div>
                  {editForm.role === "analyst" && (
                    <div>
                      <label className="text-[10px] text-gray-400 dark:text-gray-500 uppercase tracking-wider block mb-1">Grupo lab actual</label>
                      <select value={editForm.analyst_group || ""} onChange={e => setEditForm(f => ({ ...f, analyst_group: e.target.value }))}
                        className="w-full bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-700 text-gray-900 dark:text-white rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:border-indigo-500">
                        <option value="">Sin grupo</option>
                        {ANALYST_GROUPS.map((g) => (
                          <option key={g.id} value={g.id}>{g.label}</option>
                        ))}
                      </select>
                    </div>
                  )}
                  <div>
                    <label className="text-[10px] text-gray-400 dark:text-gray-500 uppercase tracking-wider block mb-1">PIN</label>
                    <div className="relative">
                      <input
                        type={showEditPin ? "text" : "password"}
                        inputMode="numeric"
                        value={editForm.pin}
                        onChange={e => setEditForm(f => ({ ...f, pin: e.target.value.replace(/\D/g, "").slice(0, 8) }))}
                        className="w-full bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-700 text-gray-900 dark:text-white rounded-lg px-2.5 py-1.5 pr-7 text-xs focus:outline-none focus:border-indigo-500 tracking-widest font-semibold"
                      />
                      <button type="button" onClick={() => setShowEditPin(v => !v)}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300">
                        {showEditPin ? <EyeOff size={12} /> : <Eye size={12} />}
                      </button>
                    </div>
                  </div>
                </div>
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={cancelEdit}
                    className="text-xs px-3 py-1.5 rounded-lg bg-gray-200 dark:bg-gray-700 hover:bg-gray-300 dark:hover:bg-gray-600 text-gray-700 dark:text-gray-300 font-medium transition-all">
                    Cancelar
                  </button>
                  <button type="submit" disabled={editLoad || !editForm.name || !editForm.username}
                    className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-semibold transition-all">
                    {editLoad
                      ? <span className="w-3 h-3 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                      : <Check size={12} />}
                    Guardar
                  </button>
                </div>
              </form>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── STEPS TAB ────────────────────────────────────────────────────────────────
function StepsTab({ listSearch = "" }) {
  const [steps, setSteps] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const fetchSteps = async () => {
    const res = await axios.get("/api/steps");
    setSteps(res.data);
  };
  useEffect(() => { fetchSteps(); }, []);

  const handleDelete = async (id) => {
    await axios.delete(`/api/steps/${id}`);
    fetchSteps();
  };

  const q = listSearch.trim().toLowerCase();
  const filteredSteps = q
    ? steps.filter(s =>
        (s.name || "").toLowerCase().includes(q) ||
        (s.description || "").toLowerCase().includes(q))
    : steps;

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <p className="text-sm text-gray-500 dark:text-gray-400">{steps.length} pasos configurados</p>
      </div>

      <div className="p-3 bg-blue-50 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-800/30 rounded-xl mb-4">
        <p className="text-xs text-blue-700 dark:text-blue-400 flex items-start gap-2">
          <AlertCircle size={12} className="flex-shrink-0 mt-0.5" />
          Los pasos de control de calidad están definidos: Ingreso, Entrega, Toma de muestra, Análisis, Resultado
        </p>
      </div>

      <div className="space-y-2">
        {filteredSteps.map((step, idx) => (
          <div key={step.id} className="flex items-center gap-3 p-4 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl">
            <span className="text-xs text-gray-400 dark:text-gray-600 w-5 text-center font-mono">{idx + 1}</span>
            <div className="w-3 h-3 rounded-full flex-shrink-0" style={{ backgroundColor: step.color }} />
            <div className="flex-1 min-w-0">
              <p className="font-semibold text-gray-900 dark:text-white text-sm">{step.name}</p>
              {step.description && <p className="text-xs text-gray-400 dark:text-gray-500 truncate">{step.description}</p>}
            </div>
            <button onClick={() => handleDelete(step.id)}
              className="text-gray-300 dark:text-gray-600 hover:text-red-500 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/20 p-1.5 rounded-lg transition-all">
              <Trash2 size={14} />
            </button>
          </div>
        ))}
      </div>

      <div className="mt-4 p-3 bg-amber-50 dark:bg-yellow-950/20 border border-amber-200 dark:border-yellow-800/30 rounded-xl">
        <p className="text-xs text-amber-700 dark:text-yellow-600 flex items-start gap-2">
          <AlertCircle size={12} className="flex-shrink-0 mt-0.5" />
          Los pasos se asignan automáticamente a las nuevas muestras. Eliminar un paso lo oculta pero no afecta muestras existentes.
        </p>
      </div>
    </div>
  );
}

// ─── AUDIT TAB ────────────────────────────────────────────────────────────────
const ACTION_META = {
  muestra_creada:                     { label: "Muestra creada",   color: "bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-400 border-emerald-300 dark:border-emerald-700", Icon: PlusCircle },
  paso_actualizado:                   { label: "Paso actualizado", color: "bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-400 border-blue-300 dark:border-blue-700",                 Icon: RefreshCw },
  resultado_corregido:                { label: "Resultado corregido", color: "bg-violet-100 dark:bg-violet-950 text-violet-700 dark:text-violet-400 border-violet-300 dark:border-violet-700", Icon: Pencil },
  ticket_editado:                     { label: "Ticket editado (jefe/gerente)", color: "bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-700", Icon: PencilLine },
  edicion_desbloqueada:               { label: "Edición desbloqueada", color: "bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-400 border-amber-300 dark:border-amber-700", Icon: Unlock },
  reintento_iniciado:                 { label: "Reintento",        color: "bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-400 border-amber-300 dark:border-amber-700",           Icon: RefreshCw },
  muestra_cancelada:                  { label: "Cancelada",        color: "bg-red-100 dark:bg-red-950 text-red-700 dark:text-red-400 border-red-300 dark:border-red-700",                       Icon: Ban },
  muestra_reactivada:                 { label: "Reactivada",       color: "bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-400 border-indigo-300 dark:border-indigo-700",   Icon: RefreshCw },
  turno_confirmo_aprobacion_analista: { label: "Aprobación JT",   color: "bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-400 border-emerald-300 dark:border-emerald-700", Icon: CheckCircle },
  turno_confirmo_rechazo_analista:    { label: "Rechazo JT",      color: "bg-red-100 dark:bg-red-950 text-red-700 dark:text-red-400 border-red-300 dark:border-red-700",                       Icon: XCircle },
};

const STATE_LABELS = {
  pendiente: "Pendiente", en_proceso: "En proceso", aprobado: "Aprobado",
  fallido: "Fallido", omitido: "Omitido", completada: "Completada",
  rechazada: "Rechazada", cancelada: "Cancelada",
};

const STATE_COLORS = {
  pendiente:  "bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400",
  en_proceso: "bg-blue-100 dark:bg-blue-950 text-blue-600 dark:text-blue-400",
  aprobado:   "bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-400",
  fallido:    "bg-red-100 dark:bg-red-950 text-red-600 dark:text-red-400",
  omitido:    "bg-yellow-100 dark:bg-yellow-950 text-yellow-700 dark:text-yellow-400",
  completada: "bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-400",
  rechazada:  "bg-red-100 dark:bg-red-950 text-red-600 dark:text-red-400",
  cancelada:  "bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400",
};

function StatePill({ value }) {
  if (!value) return <span className="text-gray-300 dark:text-gray-700">—</span>;
  return (
    <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold ${STATE_COLORS[value] || "bg-gray-100 dark:bg-gray-800 text-gray-500"}`}>
      {STATE_LABELS[value] || value}
    </span>
  );
}

function KpiCard({ label, value, sub, color, icon: Icon, loading: isLoading }) {
  const styles = {
    indigo:  "bg-indigo-50  dark:bg-indigo-950/30  border-indigo-200  dark:border-indigo-800  text-indigo-600  dark:text-indigo-400",
    amber:   "bg-amber-50   dark:bg-amber-950/30   border-amber-200   dark:border-amber-800   text-amber-600   dark:text-amber-400",
    red:     "bg-red-50     dark:bg-red-950/30     border-red-200     dark:border-red-800     text-red-600     dark:text-red-400",
    emerald: "bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-600 dark:text-emerald-400",
  };
  return (
    <div className={`rounded-xl border p-4 ${styles[color]}`}>
      <div className="flex items-center gap-2 mb-2">
        <Icon size={14} />
        <span className="text-xs font-semibold opacity-80">{label}</span>
      </div>
      {isLoading
        ? <div className="h-7 w-10 rounded bg-current opacity-10 animate-pulse" />
        : <p className="text-2xl font-black leading-none">{value ?? "—"}</p>
      }
      {sub && !isLoading && (
        <p className="text-[10px] mt-1.5 opacity-60 leading-tight">{sub}</p>
      )}
    </div>
  );
}

function exportToCSV(entries) {
  const headers = [
    "ID", "Ticket", "Etapa", "Acción", "Paso",
    "Estado anterior", "Estado nuevo",
    "Usuario", "Rol usuario",
    "No. Empleado", "Operador", "Planta", "Turno", "Orden de trabajo",
    "Código Material", "Nombre Material",
    "Notas", "Fecha",
  ];
  const rows = entries.map(e => [
    e.id,
    e.ticket || e.muestra_id,
    e.fase || 1,
    ACTION_META[e.accion]?.label || e.accion,
    e.nombre_paso || "",
    STATE_LABELS[e.estado_anterior] || e.estado_anterior || "",
    STATE_LABELS[e.estado_nuevo]    || e.estado_nuevo    || "",
    e.usuario_nombre || "Sistema",
    e.usuario_rol || "",
    e.numero_empleado || "",
    [e.nombre_empleado, e.apellido_empleado].filter(Boolean).join(" "),
    e.planta || "",
    e.grupo_turno || "",
    e.codigo_orden || "",
    e.codigo_material || "",
    e.nombre_material || "",
    (e.notas || "").replace(/"/g, '""'),
    e.realizado_en
      ? new Date(String(e.realizado_en).replace(" ", "T") + "Z")
          .toLocaleString("es-MX", { timeZone: "America/Mexico_City" })
      : "",
  ]);
  const csv = [headers, ...rows].map(r => r.map(v => `"${v}"`).join(",")).join("\n");
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `auditoria_qctrack_${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

const EMPTY_FILTERS = { desde: "", hasta: "", usuario_id: "", accion: "", ticket: "", planta: "" };

function AuditEventRow({ entry }) {
  const meta = ACTION_META[entry.accion] || {
    label: entry.accion,
    color: "bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 border-gray-200 dark:border-gray-700",
    Icon: RefreshCw,
  };
  const ActionIcon = meta.Icon;
  const title =
    entry.accion === "paso_actualizado"
      ? (entry.nombre_paso || "Paso")
      : entry.accion === "resultado_corregido" && entry.nombre_paso
        ? `${meta.label} · ${entry.nombre_paso}`
        : meta.label;
  const who = entry.usuario_nombre || "Sistema";

  return (
    <div className="grid grid-cols-1 sm:grid-cols-[6.5rem_1fr_auto] gap-x-3 gap-y-1 px-3 py-2 hover:bg-indigo-50/40 dark:hover:bg-indigo-950/20 transition-colors">
      <time className="text-[10px] tabular-nums text-gray-400 dark:text-gray-500 leading-snug pt-0.5 order-1 sm:order-none">
        {fmtDateTime(entry.realizado_en)}
      </time>

      <div className="min-w-0 order-3 sm:order-none">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-[12px] font-semibold text-gray-900 dark:text-white leading-tight">
            {title}
          </span>
          {entry.accion === "paso_actualizado" && (
            <span className="inline-flex items-center gap-1 text-[10px] text-gray-400 dark:text-gray-500">
              <ActionIcon size={9} />
              {meta.label}
            </span>
          )}
        </div>

        {(entry.estado_anterior || entry.estado_nuevo) && (
          <div className="flex items-center gap-1 mt-1 flex-wrap">
            <StatePill value={entry.estado_anterior} />
            {entry.estado_anterior && entry.estado_nuevo && (
              <ArrowRight size={9} className="text-gray-300 dark:text-gray-600 flex-shrink-0" />
            )}
            <StatePill value={entry.estado_nuevo} />
          </div>
        )}

        {entry.accion === "ticket_editado" ? (
          <TicketEditEvidence
            notes={entry.notas}
            by={{ name: entry.usuario_nombre, role: entry.usuario_rol }}
            compact
            className="mt-1.5 max-w-2xl"
          />
        ) : entry.notas && (
          <p className="mt-1 text-[11px] text-gray-600 dark:text-gray-300 leading-snug border-l-2 border-indigo-200 dark:border-indigo-800 pl-2">
            {entry.notas}
          </p>
        )}
      </div>

      <div className="text-left sm:text-right flex-shrink-0 pt-0.5 order-2 sm:order-none">
        <p className="text-[11px] font-medium text-gray-700 dark:text-gray-300 leading-none">{who}</p>
        {entry.usuario_rol && (
          <p className="text-[9px] text-gray-400 dark:text-gray-600 capitalize mt-0.5 leading-none">{entry.usuario_rol}</p>
        )}
      </div>
    </div>
  );
}

function AuditTab() {
  const [filters,   setFilters]   = useState(EMPTY_FILTERS);
  const [applied,   setApplied]   = useState(EMPTY_FILTERS);
  const [page,      setPage]      = useState(1);
  const [data,      setData]      = useState({ tickets: [], total: 0, pages: 1, entries: [] });
  const [stats,     setStats]     = useState(null);
  const [users,     setUsers]     = useState([]);
  const [plantas,   setPlantas]   = useState([]);
  const [loading,   setLoading]   = useState(false);
  const [statsLoad, setStatsLoad] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [openTickets, setOpenTickets] = useState(() => new Set());
  const [openPhases,  setOpenPhases]  = useState(() => new Set());
  const abortLog   = useRef(null);
  const abortStats = useRef(null);

  useEffect(() => {
    axios.get("/api/audit/users").then(r => setUsers(r.data)).catch(() => {});
    axios.get("/api/audit/plantas").then(r => setPlantas(r.data)).catch(() => {});
  }, []);

  useEffect(() => {
    if (abortStats.current) abortStats.current.abort();
    abortStats.current = new AbortController();
    setStatsLoad(true);
    const p = {};
    if (applied.desde)      p.desde      = applied.desde;
    if (applied.hasta)      p.hasta      = applied.hasta;
    if (applied.usuario_id) p.usuario_id = applied.usuario_id;
    if (applied.ticket)     p.ticket     = applied.ticket;
    if (applied.planta)     p.planta     = applied.planta;
    axios.get("/api/audit/stats", { params: p, signal: abortStats.current.signal })
      .then(r => setStats(r.data))
      .catch(e => { if (!axios.isCancel(e)) setStats(null); })
      .finally(() => setStatsLoad(false));
  }, [applied]);

  const loadLog = useCallback(async (f, p) => {
    if (abortLog.current) abortLog.current.abort();
    abortLog.current = new AbortController();
    setLoading(true);
    try {
      const params = { page: p, limit: 20 };
      if (f.desde)      params.desde      = f.desde;
      if (f.hasta)      params.hasta      = f.hasta;
      if (f.usuario_id) params.usuario_id = f.usuario_id;
      if (f.accion)     params.accion     = f.accion;
      if (f.ticket)     params.ticket     = f.ticket;
      if (f.planta)     params.planta     = f.planta;
      const res = await axios.get("/api/audit/log", { params, signal: abortLog.current.signal });
      const tickets = res.data.tickets || [];
      setData({
        tickets,
        total: res.data.total || 0,
        pages: res.data.pages || 1,
        entries: res.data.entries || [],
      });
      // Colapsado por defecto para escanear; si hay filtro de ticket, abrir ese
      if (f.ticket && tickets.length > 0) {
        setOpenTickets(new Set(tickets.map(t => t.ticket)));
        setOpenPhases(new Set(
          tickets.flatMap(t => (t.phases || []).map(ph => `${t.ticket}:${ph.fase}`))
        ));
      } else {
        setOpenTickets(new Set());
        setOpenPhases(new Set());
      }    } catch (e) {
      if (!axios.isCancel(e)) console.error(e);
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { loadLog(applied, page); }, [applied, page, loadLog]);

  const applyFilters = () => { setApplied({ ...filters }); setPage(1); };
  const clearFilters = () => { setFilters(EMPTY_FILTERS); setApplied(EMPTY_FILTERS); setPage(1); };
  const activeCount  = Object.values(applied).filter(Boolean).length;

  const toggleTicket = (ticket) => {
    setOpenTickets(prev => {
      const next = new Set(prev);
      if (next.has(ticket)) next.delete(ticket);
      else next.add(ticket);
      return next;
    });
  };

  const togglePhase = (key) => {
    setOpenPhases(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleExport = async () => {
    setExporting(true);
    try {
      const p = { flat: 1, limit: 5000 };
      if (applied.desde)      p.desde      = applied.desde;
      if (applied.hasta)      p.hasta      = applied.hasta;
      if (applied.usuario_id) p.usuario_id = applied.usuario_id;
      if (applied.accion)     p.accion     = applied.accion;
      if (applied.ticket)     p.ticket     = applied.ticket;
      if (applied.planta)     p.planta     = applied.planta;
      // export usa /log/export (plano)
      const res = await axios.get("/api/audit/log/export", { params: p });
      exportToCSV(res.data.entries);
    } catch (e) { console.error(e); }
    finally { setExporting(false); }
  };

  const inputCls = "bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-white rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:border-indigo-500 placeholder-gray-400 dark:placeholder-gray-600 w-full";

  return (
    <div>
      {/* ── KPI Cards ── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
        <KpiCard
          label="Acciones en período" value={stats?.total?.toLocaleString()}
          color="indigo" icon={Activity} loading={statsLoad}
          sub={stats?.usuario_activo ? `Más activo: ${stats.usuario_activo.nombre} (${stats.usuario_activo.cnt})` : undefined}
        />
        <KpiCard
          label="Acciones hoy" value={stats?.hoy?.toLocaleString()}
          color="amber" icon={Calendar} loading={statsLoad}
        />
        <KpiCard
          label="Pasos fallidos" value={stats?.fallidos?.toLocaleString()}
          color="red" icon={TrendingDown} loading={statsLoad}
          sub="en el período seleccionado"
        />
        <KpiCard
          label="Tickets involucrados" value={stats?.muestras?.toLocaleString()}
          color="emerald" icon={FlaskConical} loading={statsLoad}
          sub="muestras distintas en el log"
        />
      </div>

      {/* ── Filtros ── */}
      <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl p-4 mb-4">
        <div className="flex items-center gap-2 mb-3">
          <Filter size={13} className="text-indigo-500" />
          <span className="text-xs font-semibold text-gray-700 dark:text-gray-300">Filtros</span>
          {activeCount > 0 && (
            <span className="ml-1 text-[10px] bg-indigo-100 dark:bg-indigo-900/40 text-indigo-600 dark:text-indigo-400 px-1.5 py-0.5 rounded-full font-semibold">
              {activeCount} activos
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 mb-3">
          <div className="flex flex-col gap-1">
            <label className="text-[10px] text-gray-400 dark:text-gray-500 uppercase tracking-wider">Ticket #</label>
            <input type="number" min="1" placeholder="ej. 12" value={filters.ticket}
              onChange={e => setFilters(f => ({ ...f, ticket: e.target.value }))} className={inputCls} />
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-[10px] text-gray-400 dark:text-gray-500 uppercase tracking-wider">Acción</label>
            <select value={filters.accion} onChange={e => setFilters(f => ({ ...f, accion: e.target.value }))} className={inputCls}>
              <option value="">Todas</option>
              {Object.entries(ACTION_META).map(([k, m]) => <option key={k} value={k}>{m.label}</option>)}
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-[10px] text-gray-400 dark:text-gray-500 uppercase tracking-wider">Usuario</label>
            <select value={filters.usuario_id} onChange={e => setFilters(f => ({ ...f, usuario_id: e.target.value }))} className={inputCls}>
              <option value="">Todos</option>
              {users.map(u => <option key={u.id} value={u.id}>{u.nombre}</option>)}
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-[10px] text-gray-400 dark:text-gray-500 uppercase tracking-wider">Planta</label>
            <select value={filters.planta} onChange={e => setFilters(f => ({ ...f, planta: e.target.value }))} className={inputCls}>
              <option value="">Todas</option>
              {plantas.map(p => <option key={p} value={p}>{p}</option>)}
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-[10px] text-gray-400 dark:text-gray-500 uppercase tracking-wider">Desde</label>
            <input type="date" value={filters.desde} onChange={e => setFilters(f => ({ ...f, desde: e.target.value }))} className={inputCls} />
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-[10px] text-gray-400 dark:text-gray-500 uppercase tracking-wider">Hasta</label>
            <input type="date" value={filters.hasta} onChange={e => setFilters(f => ({ ...f, hasta: e.target.value }))} className={inputCls} />
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button onClick={applyFilters}
            className="bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold px-3 py-1.5 rounded-lg transition-all">
            Aplicar
          </button>
          {activeCount > 0 && (
            <button onClick={clearFilters}
              className="flex items-center gap-1 text-xs text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 transition-all">
              <X size={11} /> Limpiar
            </button>
          )}
          <div className="flex-1" />
          <button onClick={handleExport} disabled={exporting}
            className="flex items-center gap-1.5 text-xs font-medium text-gray-500 dark:text-gray-400 hover:text-indigo-600 dark:hover:text-indigo-400 border border-gray-200 dark:border-gray-700 hover:border-indigo-300 dark:hover:border-indigo-700 px-2.5 py-1.5 rounded-lg transition-all disabled:opacity-50">
            {exporting
              ? <span className="w-3 h-3 border-2 border-gray-300 border-t-indigo-500 rounded-full animate-spin" />
              : <Download size={12} />}
            Exportar CSV
          </button>
        </div>
      </div>

      {/* ── Conteo ── */}
      <div className="flex items-center justify-between mb-2 px-1">
        <p className="text-xs text-gray-400 dark:text-gray-500">
          {loading
            ? "Cargando..."
            : `${data.total.toLocaleString()} ticket${data.total === 1 ? "" : "s"} · clic para ver historial por etapa`}
        </p>
        {data.pages > 1 && (
          <p className="text-xs text-gray-400 dark:text-gray-500">Página {page} de {data.pages}</p>
        )}
      </div>

      {/* ── Lista agrupada Ticket → Fase → Historial ── */}
      <div className={`space-y-2 ${loading ? "opacity-60" : ""}`}>
        {loading && data.tickets.length === 0 ? (
          <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl py-16 text-center text-gray-400 dark:text-gray-600">
            <span className="inline-block w-5 h-5 border-2 border-gray-200 dark:border-gray-700 border-t-indigo-500 rounded-full animate-spin mb-2" />
            <p className="text-sm">Cargando historial…</p>
          </div>
        ) : data.tickets.length === 0 ? (
          <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl py-16 text-center text-sm text-gray-400 dark:text-gray-600">
            Sin registros para los filtros seleccionados
          </div>
        ) : data.tickets.map(ticket => {
          const isOpen = openTickets.has(ticket.ticket);
          const phaseCount = ticket.phases?.length || 0;
          return (
            <article
              key={ticket.ticket}
              className={`bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl overflow-hidden border-l-4 ${
                isOpen ? "border-l-indigo-500" : "border-l-gray-200 dark:border-l-gray-700"
              }`}
            >
              {/* Cabecera ticket — bitácora densa */}
              <button
                type="button"
                onClick={() => {
                  const willOpen = !isOpen;
                  toggleTicket(ticket.ticket);
                  if (willOpen) {
                    setOpenPhases(prev => {
                      const next = new Set(prev);
                      (ticket.phases || []).forEach(ph => next.add(`${ticket.ticket}:${ph.fase}`));
                      return next;
                    });
                  }
                }}
                className="w-full flex items-center gap-3 px-3.5 py-2.5 text-left hover:bg-gray-50/80 dark:hover:bg-gray-800/40 transition-colors"
              >
                <span className={`flex-shrink-0 ${isOpen ? "text-indigo-500" : "text-gray-400"}`}>
                  {isOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                </span>

                <span className="font-mono font-black text-lg text-indigo-600 dark:text-indigo-400 leading-none tracking-tight flex-shrink-0">
                  #{ticket.ticket}
                </span>

                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-2 min-w-0">
                    {ticket.codigo_orden && (
                      <span className="font-mono text-xs font-bold text-gray-800 dark:text-gray-200 truncate">
                        {ticket.codigo_orden}
                      </span>
                    )}
                    {ticket.planta && (
                      <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-gray-400 dark:text-gray-500 flex-shrink-0">
                        {ticket.planta}
                      </span>
                    )}
                  </div>
                  {(ticket.nombre_material || ticket.codigo_material) && (
                    <p className="text-[11px] text-gray-500 dark:text-gray-400 truncate leading-tight mt-0.5">
                      {ticket.nombre_material || "—"}
                      {ticket.codigo_material ? (
                        <span className="font-mono text-gray-400 dark:text-gray-500"> · {ticket.codigo_material}</span>
                      ) : null}
                    </p>
                  )}
                </div>

                <div className="hidden sm:flex items-center gap-2 flex-shrink-0">
                  <span className="text-[10px] tabular-nums text-gray-400 dark:text-gray-500">
                    {fmtDateTime(ticket.last_at)}
                  </span>
                  <span className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/40 px-1.5 py-0.5 rounded">
                    {phaseCount}F
                  </span>
                  <span className="text-[10px] font-semibold text-gray-500 dark:text-gray-400 bg-gray-100 dark:bg-gray-800 px-1.5 py-0.5 rounded">
                    {ticket.entry_count}
                  </span>
                </div>
              </button>

              {/* Fases + timeline */}
              {isOpen && (
                <div className="border-t border-gray-100 dark:border-gray-800">
                  {(ticket.phases || []).map((ph, idx) => {
                    const phaseKey = `${ticket.ticket}:${ph.fase}`;
                    const phaseOpen = openPhases.has(phaseKey);
                    return (
                      <section
                        key={phaseKey}
                        className={idx > 0 ? "border-t border-gray-100 dark:border-gray-800" : ""}
                      >
                        <button
                          type="button"
                          onClick={() => togglePhase(phaseKey)}
                          className="w-full flex items-center gap-2 px-3.5 py-2 bg-gray-50/90 dark:bg-gray-800/50 text-left hover:bg-gray-100/80 dark:hover:bg-gray-800 transition-colors"
                        >
                          {phaseOpen
                            ? <ChevronUp size={12} className="text-indigo-500 flex-shrink-0" />
                            : <ChevronDown size={12} className="text-gray-400 flex-shrink-0" />}
                          <span className="text-[11px] font-black uppercase tracking-[0.14em] text-gray-700 dark:text-gray-200">
                            Etapa {ph.fase}
                          </span>
                          {ph.muestra_codigo && (
                            <span className="text-[10px] font-mono text-gray-400 dark:text-gray-500">
                              {ph.muestra_codigo}
                            </span>
                          )}
                          <span className="ml-auto text-[10px] font-semibold text-gray-400 dark:text-gray-500">
                            {ph.entries.length} evento{ph.entries.length === 1 ? "" : "s"}
                          </span>
                        </button>

                        {phaseOpen && (
                          <div className="divide-y divide-gray-100 dark:divide-gray-800/80">
                            {ph.entries.map(entry => (
                              <AuditEventRow key={entry.id} entry={entry} />
                            ))}
                          </div>
                        )}                      </section>
                    );
                  })}
                </div>
              )}
            </article>
          );
        })}
      </div>

      {/* Paginación por tickets */}
      {data.pages > 1 && (
        <div className="flex items-center justify-between mt-3 px-1">
          <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1}
            className="flex items-center gap-1 text-xs text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-white disabled:opacity-30 disabled:cursor-not-allowed transition-all px-2 py-1 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800">
            <ChevronLeft size={13} /> Anterior
          </button>

          <div className="flex items-center gap-1">
            {Array.from({ length: Math.min(7, data.pages) }, (_, i) => {
              let p;
              if (data.pages <= 7)           p = i + 1;
              else if (page <= 4)            p = i + 1;
              else if (page >= data.pages - 3) p = data.pages - 6 + i;
              else                           p = page - 3 + i;
              return (
                <button key={p} onClick={() => setPage(p)}
                  className={`w-6 h-6 rounded text-[11px] font-medium transition-all
                    ${p === page
                      ? "bg-indigo-600 text-white"
                      : "text-gray-400 dark:text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800 hover:text-gray-700 dark:hover:text-gray-300"}`}>
                  {p}
                </button>
              );
            })}
          </div>

          <button onClick={() => setPage(p => Math.min(data.pages, p + 1))} disabled={page === data.pages}
            className="flex items-center gap-1 text-xs text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-white disabled:opacity-30 disabled:cursor-not-allowed transition-all px-2 py-1 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800">
            Siguiente <ChevronRight size={13} />
          </button>
        </div>
      )}
    </div>
  );
}

// ─── OTRAS MUESTRAS (Tanques / MP / Análisis varios) ───────────────────────────
const OTHER_TIPOS = [
  { id: "tanques", label: "Tanques", endpoint: "/api/tanques", Icon: Droplets },
  { id: "mp", label: "Materias primas", endpoint: "/api/materias-primas", Icon: Package },
  { id: "av", label: "Análisis varios", endpoint: "/api/analisis-varios", Icon: Beaker },
];

const OTHER_ESTADOS = [
  { value: "pendiente", label: "Pendiente" },
  { value: "en_proceso", label: "En proceso" },
  { value: "completada", label: "Completada" },
  { value: "rechazada", label: "Rechazada" },
  { value: "cancelada", label: "Cancelada" },
];

const OTHER_ESTADO_CLS = {
  pendiente:  "bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 border-gray-200 dark:border-gray-700",
  en_proceso: "bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800",
  completada: "bg-green-50 dark:bg-green-950/40 text-green-700 dark:text-green-300 border-green-200 dark:border-green-800",
  rechazada:  "bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border-red-200 dark:border-red-800",
  cancelada:  "bg-zinc-100 dark:bg-zinc-900 text-zinc-500 dark:text-zinc-400 border-zinc-200 dark:border-zinc-700",
};

function OtherSamplesTab({ listSearch = "" }) {
  const [tipo, setTipo] = useState("tanques");
  const [estadoFilter, setEstadoFilter] = useState("");
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [savingId, setSavingId] = useState(null);
  const [error, setError] = useState("");
  const abortRef = useRef(null);

  const cfg = OTHER_TIPOS.find(t => t.id === tipo) || OTHER_TIPOS[0];

  const load = useCallback(async () => {
    if (abortRef.current) abortRef.current.abort();
    abortRef.current = new AbortController();
    setLoading(true);
    setError("");
    try {
      const params = { limit: 300 };
      if (estadoFilter) params.estado = estadoFilter;
      if (listSearch.trim()) params.q = listSearch.trim();
      const res = await axios.get(cfg.endpoint, { params, signal: abortRef.current.signal });
      setRows(Array.isArray(res.data) ? res.data : []);
    } catch (e) {
      if (!axios.isCancel(e)) {
        setError("No se pudo cargar la lista");
        setRows([]);
      }
    } finally {
      setLoading(false);
    }
  }, [cfg.endpoint, estadoFilter, listSearch]);

  useEffect(() => { load(); }, [load]);

  const updateEstado = async (id, estado) => {
    setSavingId(id);
    setError("");
    try {
      const res = await axios.put(`${cfg.endpoint}/${id}`, { estado });
      setRows(prev => prev.map(r => (r.id === id ? res.data : r)));
    } catch (e) {
      setError(e.response?.data?.error || "No se pudo actualizar el estado");
    } finally {
      setSavingId(null);
    }
  };

  const cancelRow = async (id) => {
    if (!window.confirm("¿Cancelar este registro? Pasará a estado cancelada.")) return;
    setSavingId(id);
    setError("");
    try {
      await axios.delete(`${cfg.endpoint}/${id}`);
      setRows(prev => prev.map(r => (r.id === id ? { ...r, estado: "cancelada" } : r)));
    } catch (e) {
      setError(e.response?.data?.error || "No se pudo cancelar");
    } finally {
      setSavingId(null);
    }
  };

  const titleFor = (row) => {
    if (tipo === "tanques") return row.tanque || "—";
    if (tipo === "mp") return row.nombre_material || row.codigo_material || row.lote || "—";
    return row.material || "—";
  };

  const subFor = (row) => {
    if (tipo === "tanques") return [row.planta, row.codigo].filter(Boolean).join(" · ");
    if (tipo === "mp") return [row.tipo, row.lote, row.codigo].filter(Boolean).join(" · ");
    return [row.codigo, row.parametros].filter(Boolean).join(" · ");
  };

  const operador = (row) =>
    [row.nombre_empleado, row.apellido_empleado].filter(Boolean).join(" ") || row.numero_empleado || "—";

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 mb-4">
        {OTHER_TIPOS.map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTipo(id)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all ${
              tipo === id
                ? "bg-indigo-600 border-indigo-500 text-white"
                : "bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-800 text-gray-500 dark:text-gray-400 hover:border-gray-300 dark:hover:border-gray-700"
            }`}
          >
            <Icon size={13} />
            {label}
          </button>
        ))}

        <div className="ml-auto flex items-center gap-2">
          <select
            value={estadoFilter}
            onChange={e => setEstadoFilter(e.target.value)}
            className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 text-gray-700 dark:text-gray-300 rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:border-indigo-500"
          >
            <option value="">Todos los estados</option>
            {OTHER_ESTADOS.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
          <button
            type="button"
            onClick={load}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-gray-200 dark:border-gray-800 text-gray-500 hover:text-indigo-600 hover:border-indigo-300 dark:hover:border-indigo-700 transition-all"
            title="Actualizar"
          >
            <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
          </button>
        </div>
      </div>

      {error && (
        <div className="mb-3 flex items-center gap-2 text-sm text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2">
          <AlertCircle size={14} /> {error}
        </div>
      )}

      <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-100 dark:border-gray-800 text-[10px] uppercase tracking-wider text-gray-400 dark:text-gray-500">
                <th className="px-4 py-2.5 text-left font-semibold">Código</th>
                <th className="px-4 py-2.5 text-left font-semibold">Detalle</th>
                <th className="px-4 py-2.5 text-left font-semibold">Operador</th>
                <th className="px-4 py-2.5 text-left font-semibold">Turno</th>
                <th className="px-4 py-2.5 text-left font-semibold">Creado</th>
                <th className="px-4 py-2.5 text-left font-semibold">Estado</th>
                <th className="px-3 py-2.5 text-right font-semibold">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50 dark:divide-gray-800/60">
              {loading && rows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-14 text-center text-gray-400 dark:text-gray-600">
                    <span className="inline-block w-5 h-5 border-2 border-gray-200 dark:border-gray-700 border-t-indigo-500 rounded-full animate-spin mb-2" />
                    <p className="text-sm">Cargando…</p>
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-14 text-center text-sm text-gray-400 dark:text-gray-600">
                    Sin registros
                  </td>
                </tr>
              ) : rows.map(row => (
                <tr key={row.id} className={`hover:bg-gray-50 dark:hover:bg-gray-800/40 ${savingId === row.id ? "opacity-60" : ""}`}>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">{row.codigo}</span>
                  </td>
                  <td className="px-4 py-3 min-w-[160px]">
                    <p className="font-semibold text-gray-800 dark:text-gray-200 leading-tight">{titleFor(row)}</p>
                    <p className="text-[11px] text-gray-400 dark:text-gray-500 mt-0.5 truncate max-w-[240px]" title={subFor(row)}>{subFor(row)}</p>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap text-xs text-gray-600 dark:text-gray-300">
                    {operador(row)}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    {row.grupo_turno
                      ? <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-300">{String(row.grupo_turno).toUpperCase()}</span>
                      : <span className="text-gray-300">—</span>}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap text-[11px] text-gray-400 dark:text-gray-500">
                    {fmtDateTime(row.creado_en)}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <select
                      value={row.estado || "pendiente"}
                      disabled={savingId === row.id}
                      onChange={e => updateEstado(row.id, e.target.value)}
                      className={`text-[11px] font-semibold rounded-lg border px-2 py-1 focus:outline-none focus:border-indigo-500 ${OTHER_ESTADO_CLS[row.estado] || OTHER_ESTADO_CLS.pendiente}`}
                    >
                      {OTHER_ESTADOS.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
                    </select>
                  </td>
                  <td className="px-3 py-3 text-right">
                    {row.estado !== "cancelada" && (
                      <button
                        type="button"
                        title="Cancelar"
                        disabled={savingId === row.id}
                        onClick={() => cancelRow(row.id)}
                        className="p-1.5 rounded-lg text-gray-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 transition-all"
                      >
                        <Ban size={14} />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="px-4 py-2.5 border-t border-gray-100 dark:border-gray-800 text-[11px] text-gray-400 dark:text-gray-500">
          {rows.length} registro{rows.length === 1 ? "" : "s"} · {cfg.label}
        </div>
      </div>
    </div>
  );
}

// ─── MAIN ─────────────────────────────────────────────────────────────────────
export default function AdminPanel() {
  const [tab, setTab] = useState("users");
  const [listSearch, setListSearch] = useState("");
  const { setNavCenter } = useNavActions();

  const handleFilterChange = useCallback((filters) => {
    setListSearch(filters.search || "");
  }, []);

  useEffect(() => { return () => setNavCenter(null); }, [setNavCenter]);

  useEffect(() => {
    if (tab === "audit") {
      setNavCenter(null);
    } else {
      setNavCenter(
        <SearchBar
          placeholder={
            tab === "otros"
              ? "Buscar código, material, lote, operador..."
              : "Buscar usuario, rol o paso QC..."
          }
          onFilterChange={handleFilterChange}
          showStatusFilter={false}
          showPlantaFilter={false}
          persistFilters={false}
        />
      );
    }
  }, [tab, setNavCenter, handleFilterChange]);

  return (
    <div className="p-4 lg:p-5">
      <div className="flex gap-2 mb-4 flex-wrap">
        <TabButton active={tab === "users"}  onClick={() => setTab("users")}  icon={Users}       label="Usuarios" />
        <TabButton active={tab === "steps"}  onClick={() => setTab("steps")}  icon={ListChecks}  label="Pasos QC" />
        <TabButton active={tab === "otros"}  onClick={() => setTab("otros")}  icon={Package}     label="Otras muestras" />
        <TabButton active={tab === "audit"}  onClick={() => setTab("audit")}  icon={ShieldCheck} label="Auditoría" />
      </div>

      <div className="animate-fade-in">
        {tab === "users" && <div className="max-w-2xl"><UsersTab listSearch={listSearch} /></div>}
        {tab === "steps" && <div className="max-w-2xl"><StepsTab listSearch={listSearch} /></div>}
        {tab === "otros" && <OtherSamplesTab listSearch={listSearch} />}
        {tab === "audit" && <AuditTab />}
      </div>
    </div>
  );
}
