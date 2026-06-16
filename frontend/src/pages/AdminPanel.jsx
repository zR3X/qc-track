import { useState, useEffect, useCallback, useRef } from "react";
import axios from "axios";
import {
  Users, ListChecks, Plus, Trash2, Eye, EyeOff, AlertCircle,
  ShieldCheck, Download, ChevronLeft, ChevronRight, ChevronDown, ChevronUp,
  PlusCircle, RefreshCw, Ban, CheckCircle, XCircle, ArrowRight,
  Filter, X, Activity, Calendar, TrendingDown, FlaskConical, User, Pencil, Check
} from "lucide-react";
import { useNavActions } from "../context/NavActionsContext";
import SearchBar from "../components/SearchBar";
import { fmtDateTime } from "../utils/date";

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
  const [form,       setForm]       = useState({ username: "", password: "", role: "analyst", name: "" });
  const [error,      setError]      = useState("");
  const [loading,    setLoading]    = useState(false);
  const [showPw,     setShowPw]     = useState(false);
  const [editingId,  setEditingId]  = useState(null);
  const [editForm,   setEditForm]   = useState({});
  const [editError,  setEditError]  = useState("");
  const [editLoad,   setEditLoad]   = useState(false);
  const [showEditPw, setShowEditPw] = useState(false);

  const fetchUsers = async () => {
    const res = await axios.get("/api/users");
    setUsers(res.data);
  };
  useEffect(() => { fetchUsers(); }, []);

  const startEdit = (u) => {
    setEditingId(u.id);
    setEditForm({ name: u.name, username: u.username, role: u.role, password: "" });
    setEditError("");
    setShowEditPw(false);
  };

  const cancelEdit = () => { setEditingId(null); setEditError(""); };

  const handleEdit = async (e) => {
    e.preventDefault();
    setEditLoad(true); setEditError("");
    try {
      const payload = { name: editForm.name, username: editForm.username, role: editForm.role };
      if (editForm.password) payload.password = editForm.password;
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
      await axios.post("/api/users", form);
      setForm({ username: "", password: "", role: "analyst", name: "" });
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
    jefe_turno: "text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950 border-amber-300 dark:border-amber-800",
  };

  const q = listSearch.trim().toLowerCase();
  const filteredUsers = q
    ? users.filter(u =>
        (u.name || "").toLowerCase().includes(q) ||
        (u.username || "").toLowerCase().includes(q) ||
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
          {error && <p className="mb-3 text-xs text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 border border-red-300 dark:border-red-800 rounded px-3 py-1.5">{error}</p>}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-gray-500 dark:text-gray-400 block mb-1">Nombre completo *</label>
              <input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="Nombre"
                className="w-full bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-700 text-gray-900 dark:text-white rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-indigo-500 placeholder-gray-400 dark:placeholder-gray-600" />
            </div>
            <div>
              <label className="text-xs text-gray-500 dark:text-gray-400 block mb-1">Usuario *</label>
              <input value={form.username} onChange={e => setForm(f => ({ ...f, username: e.target.value }))} placeholder="username"
                className="w-full bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-700 text-gray-900 dark:text-white rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-indigo-500 placeholder-gray-400 dark:placeholder-gray-600" />
            </div>
            <div>
              <label className="text-xs text-gray-500 dark:text-gray-400 block mb-1">Contraseña *</label>
              <div className="relative">
                <input type={showPw ? "text" : "password"} value={form.password} onChange={e => setForm(f => ({ ...f, password: e.target.value }))} placeholder="••••••••"
                  className="w-full bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-700 text-gray-900 dark:text-white rounded-lg px-3 py-2 pr-8 text-sm focus:outline-none focus:border-indigo-500 placeholder-gray-400 dark:placeholder-gray-600" />
                <button type="button" onClick={() => setShowPw(!showPw)} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300">
                  {showPw ? <EyeOff size={14} /> : <Eye size={14} />}
                </button>
              </div>
            </div>
            <div>
              <label className="text-xs text-gray-500 dark:text-gray-400 block mb-1">Rol *</label>
              <select value={form.role} onChange={e => setForm(f => ({ ...f, role: e.target.value }))}
                className="w-full bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-700 text-gray-900 dark:text-white rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-indigo-500">
                <option value="analyst">Analista</option>
                <option value="jefe_turno">Jefe de turno</option>
                <option value="admin">Administrador</option>
              </select>
            </div>
          </div>
          <div className="flex gap-2 mt-3">
            <button type="button" onClick={() => setShowForm(false)} className="flex-1 bg-gray-200 dark:bg-gray-700 hover:bg-gray-300 dark:hover:bg-gray-600 text-gray-700 dark:text-gray-300 py-1.5 rounded-lg text-sm font-medium transition-all">Cancelar</button>
            <button type="submit" disabled={loading || !form.name || !form.username || !form.password}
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

            {/* Fila principal */}
            <div className="flex items-center justify-between p-4">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-full bg-indigo-600 flex items-center justify-center text-sm font-bold text-white flex-shrink-0">
                  {u.name[0].toUpperCase()}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <p className="font-semibold text-gray-900 dark:text-white text-sm">{u.name}</p>
                    <span className={`text-xs px-1.5 py-0.5 rounded-full border ${ROLE_COLORS[u.role] || "text-gray-600 dark:text-gray-400 bg-gray-100 dark:bg-gray-800 border-gray-200 dark:border-gray-700"}`}>
                      {u.role}
                    </span>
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

            {/* Formulario de edición inline */}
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
                    <label className="text-[10px] text-gray-400 dark:text-gray-500 uppercase tracking-wider block mb-1">Usuario</label>
                    <input value={editForm.username} onChange={e => setEditForm(f => ({ ...f, username: e.target.value }))}
                      className="w-full bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-700 text-gray-900 dark:text-white rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:border-indigo-500" />
                  </div>
                  <div>
                    <label className="text-[10px] text-gray-400 dark:text-gray-500 uppercase tracking-wider block mb-1">Rol</label>
                    <select value={editForm.role} onChange={e => setEditForm(f => ({ ...f, role: e.target.value }))}
                      className="w-full bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-700 text-gray-900 dark:text-white rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:border-indigo-500">
                      <option value="analyst">Analista</option>
                      <option value="jefe_turno">Jefe de turno</option>
                      <option value="admin">Administrador</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[10px] text-gray-400 dark:text-gray-500 uppercase tracking-wider block mb-1">Nueva contraseña <span className="normal-case">(opcional)</span></label>
                    <div className="relative">
                      <input type={showEditPw ? "text" : "password"} value={editForm.password}
                        onChange={e => setEditForm(f => ({ ...f, password: e.target.value }))}
                        placeholder="Sin cambios"
                        className="w-full bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-700 text-gray-900 dark:text-white rounded-lg px-2.5 py-1.5 pr-7 text-xs focus:outline-none focus:border-indigo-500 placeholder-gray-400 dark:placeholder-gray-600" />
                      <button type="button" onClick={() => setShowEditPw(v => !v)}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300">
                        {showEditPw ? <EyeOff size={12} /> : <Eye size={12} />}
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
  reintento_iniciado:                 { label: "Reintento",        color: "bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-400 border-amber-300 dark:border-amber-700",           Icon: RefreshCw },
  muestra_cancelada:                  { label: "Cancelada",        color: "bg-red-100 dark:bg-red-950 text-red-700 dark:text-red-400 border-red-300 dark:border-red-700",                       Icon: Ban },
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
    "ID", "Ticket", "Acción", "Paso",
    "Estado anterior", "Estado nuevo",
    "Usuario", "Rol usuario",
    "No. Empleado", "Operador", "Planta", "Turno", "Orden de trabajo",
    "Código Material", "Nombre Material",
    "Notas", "Fecha",
  ];
  const rows = entries.map(e => [
    e.id,
    e.muestra_id,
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

const EMPTY_FILTERS = { desde: "", hasta: "", usuario_id: "", accion: "", muestra_id: "", planta: "" };

function AuditTab() {
  const [filters,   setFilters]   = useState(EMPTY_FILTERS);
  const [applied,   setApplied]   = useState(EMPTY_FILTERS);
  const [page,      setPage]      = useState(1);
  const [data,      setData]      = useState({ entries: [], total: 0, pages: 1 });
  const [stats,     setStats]     = useState(null);
  const [users,     setUsers]     = useState([]);
  const [plantas,   setPlantas]   = useState([]);
  const [loading,   setLoading]   = useState(false);
  const [statsLoad, setStatsLoad] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [expanded,  setExpanded]  = useState(null);
  const abortLog   = useRef(null);
  const abortStats = useRef(null);

  // Cargar usuarios y plantas una vez
  useEffect(() => {
    axios.get("/api/audit/users").then(r => setUsers(r.data)).catch(() => {});
    axios.get("/api/audit/plantas").then(r => setPlantas(r.data)).catch(() => {});
  }, []);

  // Cargar KPIs cuando cambian filtros aplicados
  useEffect(() => {
    if (abortStats.current) abortStats.current.abort();
    abortStats.current = new AbortController();
    setStatsLoad(true);
    const p = {};
    if (applied.desde)      p.desde      = applied.desde;
    if (applied.hasta)      p.hasta      = applied.hasta;
    if (applied.usuario_id) p.usuario_id = applied.usuario_id;
    if (applied.muestra_id) p.muestra_id = applied.muestra_id;
    if (applied.planta)     p.planta     = applied.planta;
    axios.get("/api/audit/stats", { params: p, signal: abortStats.current.signal })
      .then(r => setStats(r.data))
      .catch(e => { if (!axios.isCancel(e)) setStats(null); })
      .finally(() => setStatsLoad(false));
  }, [applied]);

  // Cargar log cuando cambian filtros o página
  const loadLog = useCallback(async (f, p) => {
    if (abortLog.current) abortLog.current.abort();
    abortLog.current = new AbortController();
    setLoading(true);
    try {
      const params = { page: p, limit: 50 };
      if (f.desde)      params.desde      = f.desde;
      if (f.hasta)      params.hasta      = f.hasta;
      if (f.usuario_id) params.usuario_id = f.usuario_id;
      if (f.accion)     params.accion     = f.accion;
      if (f.muestra_id) params.muestra_id = f.muestra_id;
      if (f.planta)     params.planta     = f.planta;
      const res = await axios.get("/api/audit/log", { params, signal: abortLog.current.signal });
      setData(res.data);
      setExpanded(null);
    } catch (e) {
      if (!axios.isCancel(e)) console.error(e);
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { loadLog(applied, page); }, [applied, page, loadLog]);

  const applyFilters = () => { setApplied({ ...filters }); setPage(1); };
  const clearFilters = () => { setFilters(EMPTY_FILTERS); setApplied(EMPTY_FILTERS); setPage(1); };
  const activeCount  = Object.values(applied).filter(Boolean).length;

  const handleExport = async () => {
    setExporting(true);
    try {
      const p = {};
      if (applied.desde)      p.desde      = applied.desde;
      if (applied.hasta)      p.hasta      = applied.hasta;
      if (applied.usuario_id) p.usuario_id = applied.usuario_id;
      if (applied.accion)     p.accion     = applied.accion;
      if (applied.muestra_id) p.muestra_id = applied.muestra_id;
      if (applied.planta)     p.planta     = applied.planta;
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
          label="Muestras involucradas" value={stats?.muestras?.toLocaleString()}
          color="emerald" icon={FlaskConical} loading={statsLoad}
          sub="tickets distintos"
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
            <input type="number" min="1" placeholder="ID..." value={filters.muestra_id}
              onChange={e => setFilters(f => ({ ...f, muestra_id: e.target.value }))} className={inputCls} />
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
          {loading ? "Cargando..." : `${data.total.toLocaleString()} registros`}
        </p>
        {data.pages > 1 && (
          <p className="text-xs text-gray-400 dark:text-gray-500">Página {page} de {data.pages}</p>
        )}
      </div>

      {/* ── Tabla ── */}
      <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-gray-100 dark:border-gray-800">
                <th className="px-4 py-3 text-left text-[10px] font-semibold uppercase tracking-wider text-gray-400 dark:text-gray-500 w-[130px]">Fecha</th>
                <th className="px-4 py-3 text-left text-[10px] font-semibold uppercase tracking-wider text-indigo-500 w-[110px]">Ticket</th>
                <th className="px-4 py-3 text-left text-[10px] font-semibold uppercase tracking-wider text-gray-400 dark:text-gray-500">Acción</th>
                <th className="px-4 py-3 text-left text-[10px] font-semibold uppercase tracking-wider text-gray-400 dark:text-gray-500 hidden md:table-cell">Paso</th>
                <th className="px-4 py-3 text-left text-[10px] font-semibold uppercase tracking-wider text-gray-400 dark:text-gray-500 hidden sm:table-cell">Estado</th>
                <th className="px-4 py-3 text-left text-[10px] font-semibold uppercase tracking-wider text-gray-400 dark:text-gray-500">Usuario</th>
                <th className="px-3 py-3 w-8" />
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50 dark:divide-gray-800/60">
              {loading && data.entries.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-16 text-center text-gray-400 dark:text-gray-600">
                    <span className="inline-block w-5 h-5 border-2 border-gray-200 dark:border-gray-700 border-t-indigo-500 rounded-full animate-spin mb-2" />
                    <p className="text-sm">Cargando registros...</p>
                  </td>
                </tr>
              ) : data.entries.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-16 text-center text-sm text-gray-400 dark:text-gray-600">
                    Sin registros para los filtros seleccionados
                  </td>
                </tr>
              ) : data.entries.map(entry => {
                const meta = ACTION_META[entry.accion] || { label: entry.accion, color: "bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 border-gray-200 dark:border-gray-700", Icon: RefreshCw };
                const ActionIcon = meta.Icon;
                const isExpanded = expanded === entry.id;

                // ¿Tiene datos extra para mostrar?
                const hasContext = entry.nombre_empleado || entry.apellido_empleado ||
                                   entry.planta || entry.grupo_turno || entry.codigo_orden ||
                                   entry.codigo_material || entry.notas;

                return (
                  <>
                    <tr key={entry.id}
                      className={`transition-colors ${loading ? "opacity-50" : ""} ${isExpanded ? "bg-indigo-50/40 dark:bg-indigo-950/10" : "hover:bg-gray-50 dark:hover:bg-gray-800/40"}`}>

                      {/* Fecha */}
                      <td className="px-4 py-3 text-[11px] text-gray-400 dark:text-gray-500 whitespace-nowrap">
                        {fmtDateTime(entry.realizado_en)}
                      </td>

                      {/* Ticket + Material */}
                      <td className="px-4 py-3">
                        <span className="font-mono font-black text-sm text-indigo-600 dark:text-indigo-400">
                          #{entry.muestra_id}
                        </span>
                        {entry.codigo_material && (
                          <p className="text-[10px] font-mono text-gray-500 dark:text-gray-400 leading-none mt-0.5">
                            {entry.codigo_material}
                          </p>
                        )}
                        {entry.nombre_material && (
                          <p className="text-[10px] text-gray-400 dark:text-gray-500 leading-tight mt-0.5 max-w-[100px] truncate" title={entry.nombre_material}>
                            {entry.nombre_material}
                          </p>
                        )}
                      </td>

                      {/* Acción */}
                      <td className="px-4 py-3">
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${meta.color}`}>
                          <ActionIcon size={9} />
                          {meta.label}
                        </span>
                      </td>

                      {/* Paso */}
                      <td className="px-4 py-3 hidden md:table-cell text-gray-600 dark:text-gray-400">
                        {entry.nombre_paso || <span className="text-gray-300 dark:text-gray-700">—</span>}
                      </td>

                      {/* Estado ant → nuevo */}
                      <td className="px-4 py-3 hidden sm:table-cell">
                        {entry.estado_anterior || entry.estado_nuevo ? (
                          <div className="flex items-center gap-1 flex-wrap">
                            <StatePill value={entry.estado_anterior} />
                            {entry.estado_anterior && entry.estado_nuevo && (
                              <ArrowRight size={9} className="text-gray-300 dark:text-gray-700 flex-shrink-0" />
                            )}
                            <StatePill value={entry.estado_nuevo} />
                          </div>
                        ) : <span className="text-gray-300 dark:text-gray-700">—</span>}
                      </td>

                      {/* Usuario */}
                      <td className="px-4 py-3">
                        {entry.usuario_nombre ? (
                          <div>
                            <p className="font-medium text-gray-800 dark:text-gray-200 text-[11px]">{entry.usuario_nombre}</p>
                            <p className="text-[10px] text-gray-400 dark:text-gray-600 capitalize">{entry.usuario_rol}</p>
                          </div>
                        ) : (
                          <span className="text-[10px] text-gray-300 dark:text-gray-700">Sistema</span>
                        )}
                      </td>

                      {/* Expand toggle */}
                      <td className="px-3 py-3">
                        {hasContext && (
                          <button
                            onClick={() => setExpanded(isExpanded ? null : entry.id)}
                            className={`p-1 rounded-md transition-all ${isExpanded
                              ? "bg-indigo-100 dark:bg-indigo-900/40 text-indigo-600 dark:text-indigo-400"
                              : "text-gray-300 dark:text-gray-700 hover:text-gray-500 dark:hover:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800"}`}>
                            {isExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                          </button>
                        )}
                      </td>
                    </tr>

                    {/* Fila expandida */}
                    {isExpanded && (
                      <tr key={`${entry.id}-expand`} className="bg-indigo-50/30 dark:bg-indigo-950/10">
                        <td colSpan={7} className="px-6 py-4 border-b border-indigo-100 dark:border-indigo-900/20">
                          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-x-8 gap-y-3">

                            {(entry.nombre_empleado || entry.apellido_empleado) && (
                              <div>
                                <p className="text-[10px] text-gray-400 dark:text-gray-500 uppercase tracking-wider mb-0.5 flex items-center gap-1">
                                  <User size={9} /> Operador
                                </p>
                                <p className="text-xs font-semibold text-gray-800 dark:text-gray-200">
                                  {[entry.nombre_empleado, entry.apellido_empleado].filter(Boolean).join(" ")}
                                </p>
                              </div>
                            )}

                            {entry.planta && (
                              <div>
                                <p className="text-[10px] text-gray-400 dark:text-gray-500 uppercase tracking-wider mb-0.5">Planta</p>
                                <p className="text-xs font-semibold text-gray-800 dark:text-gray-200">{entry.planta}</p>
                              </div>
                            )}

                            {entry.grupo_turno && (
                              <div>
                                <p className="text-[10px] text-gray-400 dark:text-gray-500 uppercase tracking-wider mb-0.5">Turno</p>
                                <p className="text-xs font-semibold text-gray-800 dark:text-gray-200">{entry.grupo_turno}</p>
                              </div>
                            )}

                            {entry.codigo_orden && (
                              <div>
                                <p className="text-[10px] text-gray-400 dark:text-gray-500 uppercase tracking-wider mb-0.5">Orden de trabajo</p>
                                <p className="text-xs font-mono font-semibold text-gray-800 dark:text-gray-200">{entry.codigo_orden}</p>
                              </div>
                            )}

                            {entry.notas && (
                              <div className="col-span-2 sm:col-span-3 lg:col-span-4">
                                <p className="text-[10px] text-gray-400 dark:text-gray-500 uppercase tracking-wider mb-0.5">Notas</p>
                                <p className="text-xs text-gray-700 dark:text-gray-300 italic bg-white dark:bg-gray-800/60 rounded-lg px-3 py-2 border border-gray-100 dark:border-gray-700">
                                  "{entry.notas}"
                                </p>
                              </div>
                            )}
                          </div>
                        </td>
                      </tr>
                    )}
                  </>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Paginación */}
        {data.pages > 1 && (
          <div className="flex items-center justify-between px-4 py-3 border-t border-gray-100 dark:border-gray-800">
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
          placeholder="Buscar usuario, rol o paso QC..."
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
        <TabButton active={tab === "audit"}  onClick={() => setTab("audit")}  icon={ShieldCheck} label="Auditoría" />
      </div>

      <div className="animate-fade-in">
        {tab === "users" && <div className="max-w-2xl"><UsersTab listSearch={listSearch} /></div>}
        {tab === "steps" && <div className="max-w-2xl"><StepsTab listSearch={listSearch} /></div>}
        {tab === "audit" && <AuditTab />}
      </div>
    </div>
  );
}
