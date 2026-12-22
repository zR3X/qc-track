import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { Link, useParams, useNavigate, useSearchParams } from "react-router-dom";
import axios from "axios";
import { useAuth } from "../context/AuthContext";
import { useNavActions } from "../context/NavActionsContext";
import { FlaskConical, Clock, Loader2, CheckCircle2, XCircle, RefreshCw, Ban, Bell, Globe, Target, Timer, RotateCcw, TrendingUp, MessageSquare, Pin, AlertCircle, X, List, Check, Loader, SkipForward, Columns3, ChevronDown, ChevronLeft, ChevronRight, Tablet, Delete, UserRoundCog, LayoutDashboard, Cylinder, Microscope } from "lucide-react";
import { fmtTime, fmtDate } from "../utils/date";
import { shortPersonName } from "../utils/personName";
import MiniProgress from "../components/MiniProgress";
import { useToast, ToastContainer } from "../components/Toast";
import { SampleGridCard, HIDDEN_STEPS } from "../components/SampleGridCard";
import SampleStatusBadge from "../components/SampleStatusBadge";
import ChatPanel from "../components/ChatPanel";
import SearchBar from "../components/SearchBar";
import ReassignModal from "../components/ReassignModal";
import { getSocket } from "../lib/socket";
import { createLatest, createLiveSync, shouldRetry } from "../lib/live-sync";
import { parseActiveList } from "../lib/dashboard-list";
import { createNotificationTracker, toNotification } from "../lib/notifications";
import { CATEGORY_LIST, getCategory } from "../lib/categories";
import { DASHBOARD_CATEGORY_IDS } from "../config/featureFlags";

const DASHBOARD_CATEGORIES = CATEGORY_LIST.filter((c) => DASHBOARD_CATEGORY_IDS.includes(c.id));
import { CategoryProvider, useCategory } from "../context/CategoryContext";
import { useDataEpochSync } from "../hooks/useDataEpochSync";

const STEP_NAMES_TABLE = ["Entrega", "Análisis", "Resultado"];
const STEP_DOT_CFG = {
  passed:      { bg: "bg-green-50 dark:bg-green-950",    border: "border-2 border-green-400 dark:border-green-500",    icon: Check,       iconColor: "text-green-500 dark:text-green-400",    label: "Aprobado",   pulse: false },
  failed:      { bg: "bg-red-50 dark:bg-red-950",        border: "border-2 border-red-400 dark:border-red-500",        icon: X,           iconColor: "text-red-500 dark:text-red-400",        label: "Fallido",    pulse: false },
  in_progress: { bg: "bg-blue-50 dark:bg-blue-950",      border: "border-2 border-blue-400 dark:border-blue-500",      icon: Loader,      iconColor: "text-blue-500 dark:text-blue-400",      label: "En proceso", pulse: true  },
  skipped:     { bg: "bg-yellow-50 dark:bg-yellow-950",  border: "border-2 border-yellow-400 dark:border-yellow-500",  icon: SkipForward, iconColor: "text-yellow-500 dark:text-yellow-400",  label: "Omitido",    pulse: false },
  pending:     { bg: "bg-gray-100 dark:bg-gray-800",     border: "border-2 border-gray-300 dark:border-gray-600",      icon: Clock,       iconColor: "text-gray-400 dark:text-gray-500",      label: "Pendiente",  pulse: false },
};

function StepCell({ steps, stepName }) {
  const s = (steps || []).find(x => x.step_name === stepName);
  const status = s?.status || "pending";
  const cfg = STEP_DOT_CFG[status] || STEP_DOT_CFG.pending;
  const Icon = cfg.icon;
  const ts = s?.completed_at || s?.started_at || null;

  return (
    <div className="flex flex-col items-center gap-1">
      <div className={`w-9 h-9 rounded-full flex items-center justify-center ${cfg.bg} ${cfg.border}`}>
        <Icon size={15} className={`${cfg.iconColor} ${cfg.pulse ? "animate-spin" : ""}`} />
      </div>
      {ts
        ? <span className="text-[9px] text-gray-400 dark:text-gray-500 font-mono tabular-nums leading-none">{fmtTime(ts)}</span>
        : <span className="text-[9px] text-gray-400 dark:text-gray-500 leading-none">{cfg.label}</span>
      }
    </div>
  );
}

const ALL_COLUMNS = [
  { key: "num",          label: "#" },
  { key: "orden",        label: "Orden" },
  { key: "material",     label: "Material" },
  { key: "reactor",      label: "Reactor" },
  { key: "turno",        label: "Turno" },
  { key: "operador",     label: "Operador" },
  { key: "analista",     label: "Analista" },
  { key: "estado",       label: "Estado" },
  { key: "fase",         label: "Etapa" },
  { key: "intentos",     label: "Intentos" },
  { key: "entrega",      label: "Entrega" },
  { key: "analisis",     label: "Análisis" },
  { key: "resultado",    label: "Resultado" },
  { key: "fecha",        label: "Fecha" },
  { key: "hora",         label: "Hora" },
];
const DEFAULT_VISIBLE = new Set(ALL_COLUMNS.map(c => c.key));
const ORDER_ONLY_COLUMNS = new Set(["orden", "fase"]);

const TOUCH_ACTIVE_STATUSES = ["pending", "in_progress", "rejected"];
const isTouchActive = (s) => TOUCH_ACTIVE_STATUSES.includes(s.status);

const TOUCH_GAP = 12;
const TOUCH_CARD_W = 220;
const TOUCH_CARD_H = 172;
const TOUCH_GRID_PAD = 8; // pt-2 / pr-2 del grid (deja lugar al chip de mensajes)
const TOUCH_PAGINATION_H = 52;

const STATS_CONFIG = [
  { key: "all",         label: "Total",        icon: FlaskConical, color: "text-indigo-600 dark:text-indigo-400",  bg: "bg-indigo-50 dark:bg-indigo-900/20 border-indigo-200 dark:border-indigo-800/50" },
  { key: "pending",     label: "Pendientes",   icon: Clock,        color: "text-gray-600 dark:text-gray-400",     bg: "bg-gray-50 dark:bg-gray-800/50 border-gray-200 dark:border-gray-700/50" },
  { key: "in_progress", label: "En Proceso",   icon: Loader2,      color: "text-blue-600 dark:text-blue-400",     bg: "bg-blue-50 dark:bg-blue-900/20 border-blue-200 dark:border-blue-800/50" },
  { key: "completed",   label: "Completadas",  icon: CheckCircle2, color: "text-green-600 dark:text-green-400",   bg: "bg-green-50 dark:bg-green-900/20 border-green-200 dark:border-green-800/50" },
  { key: "rejected",    label: "Rechazadas",   icon: XCircle,      color: "text-red-600 dark:text-red-400",       bg: "bg-red-50 dark:bg-red-900/20 border-red-200 dark:border-red-800/50" },
  { key: "cancelled",   label: "Canceladas",   icon: Ban,          color: "text-zinc-500 dark:text-zinc-400",     bg: "bg-zinc-50 dark:bg-zinc-900/20 border-zinc-200 dark:border-zinc-800/50" },
];

const CATEGORY_CARD_INFO = {
  op: { icon: FlaskConical, desc: "Muestras de las órdenes de producción por reactor" },
  pt: { icon: Cylinder, desc: "Muestras de los tanques de producto por planta" },
  micro: { icon: Microscope, desc: "Solicitudes de microbiología del jefe de turno" },
};

const CATEGORY_CARD_STATS = [
  { key: "unassigned",  label: "Sin asignar", dot: "bg-amber-500" },
  { key: "pending",     label: "Pendientes",  dot: "bg-gray-400" },
  { key: "in_progress", label: "En proceso",  dot: "bg-blue-500" },
];

/** Tarjetas de categoría: la activa vive en ?cat= (sin estado local). */
function CategoryTabs({ activeId }) {
  const [, setSearchParams] = useSearchParams();
  const [counts, setCounts] = useState({});

  useEffect(() => {
    let timer = null;
    let live = null;
    const latest = createLatest();
    const load = () => {
      const vigente = latest();
      return Promise.all(
        DASHBOARD_CATEGORIES.map((c) =>
          axios
            .get(c.api("/samples/active-count"))
            .then((r) => [c.id, {
              count: Number(r.data?.count) || 0,
              unassigned: Number(r.data?.unassigned) || 0,
              pending: Number(r.data?.pending) || 0,
              in_progress: Number(r.data?.in_progress) || 0,
            }])
            .catch((e) => [c.id, null, shouldRetry(e)])
        )
      ).then((entries) => {
        if (!vigente()) return true;
        // Si una consulta falla se conserva el último conteo y se reintenta
        const ok = entries.filter(([, v]) => v);
        setCounts((prev) => ({ ...prev, ...Object.fromEntries(ok) }));
        if (!entries.some(([, , retry]) => retry)) return true;
        live?.retrySoon();
        return false;
      });
    };
    const schedule = () => {
      clearTimeout(timer);
      timer = setTimeout(load, 400);
    };

    load();
    const socket = getSocket();
    const events = DASHBOARD_CATEGORIES.flatMap((c) =>
      ["new-sample", "sample-status-changed", "sample-steps-updated", "sample-assigned", "sample-deleted"].map(c.evt)
    );
    events.forEach((e) => socket.on(e, schedule));
    live = createLiveSync({ socket, sync: load });
    return () => {
      clearTimeout(timer);
      live.stop();
      events.forEach((e) => socket.off(e, schedule));
    };
  }, []);

  const select = (id) => {
    if (id === activeId) return;
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (id === "op") next.delete("cat");
      else next.set("cat", id);
      return next;
    }, { replace: true });
  };

  return (
    <div role="tablist" aria-label="Categoría de muestras" className="mb-5 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
      {DASHBOARD_CATEGORIES.map((c, i) => {
        const active = c.id === activeId;
        const info = CATEGORY_CARD_INFO[c.id] || CATEGORY_CARD_INFO.op;
        const Icon = info.icon;
        const stats = counts[c.id];
        return (
          <button
            key={c.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => select(c.id)}
            style={{ "--enter-delay": `${i * 45}ms`, ...(active ? { borderColor: c.accent } : {}) }}
            className={`enter-up relative overflow-hidden text-left rounded-2xl border-2 p-5 touch-manipulation transition-all duration-200 active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40 ${
              active
                ? "bg-white dark:bg-gray-900 shadow-[0_12px_32px_rgba(15,23,42,0.09)] dark:shadow-none cursor-default"
                : "bg-white/60 dark:bg-gray-900/40 border-gray-200/80 dark:border-gray-800 shadow-[0_10px_32px_rgba(15,23,42,0.05)] dark:shadow-none hover:-translate-y-0.5 hover:bg-white dark:hover:bg-gray-900 hover:shadow-[0_16px_40px_rgba(15,23,42,0.11)]"
            }`}
          >
            <span
              className="absolute inset-x-0 top-0 h-1"
              style={{ background: c.accent, opacity: active ? 1 : 0.25 }}
            />

            <div className="flex items-start gap-4">
              <div
                className="flex-shrink-0 w-12 h-12 rounded-xl flex items-center justify-center"
                style={{ background: active ? c.accent : `${c.accent}1a` }}
              >
                <Icon size={24} strokeWidth={2} style={{ color: active ? "#fff" : c.accent }} />
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <h2 className={`text-base font-bold truncate ${active ? "text-gray-900 dark:text-white" : "text-gray-700 dark:text-gray-200"}`}>
                    {c.label}
                  </h2>
                  {active && (
                    <span
                      className="flex-shrink-0 text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full text-white"
                      style={{ background: c.accent }}
                    >
                      Viendo
                    </span>
                  )}
                </div>
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5 truncate">{info.desc}</p>
              </div>

              <div className="flex-shrink-0 text-right">
                <p
                  className="text-3xl font-extrabold tabular-nums leading-none text-gray-800 dark:text-gray-100"
                  style={{ color: active ? c.accent : undefined }}
                >
                  {stats ? stats.count : "—"}
                </p>
                <p className="text-[11px] font-semibold text-gray-500 dark:text-gray-400 mt-1">
                  {stats?.count === 1 ? "activo" : "activos"}
                </p>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-3 gap-2">
              {CATEGORY_CARD_STATS.map(({ key, label, dot }) => (
                <div key={key} className="rounded-lg bg-gray-50 dark:bg-gray-800/60 px-3 py-2">
                  <p className="flex items-center gap-1.5 text-[11px] font-semibold text-gray-500 dark:text-gray-400 truncate">
                    <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${dot}`} />
                    {label}
                  </p>
                  <p className="text-lg font-bold tabular-nums text-gray-900 dark:text-white leading-tight mt-0.5">
                    {stats ? stats[key] : "—"}
                  </p>
                </div>
              ))}
            </div>
          </button>
        );
      })}
    </div>
  );
}

export default function Dashboard() {
  const [searchParams] = useSearchParams();
  const requested = getCategory(searchParams.get("cat")).id;
  const categoryId = DASHBOARD_CATEGORY_IDS.includes(requested) ? requested : "op";
  return (
    <div className="p-4 lg:p-5">
      {/* Fuera del provider con key: no se remontan al cambiar de categoría y conservan sus conteos */}
      {DASHBOARD_CATEGORIES.length > 1 && <CategoryTabs activeId={categoryId} />}
      <CategoryProvider key={categoryId} category={categoryId}>
        <DashboardContent />
      </CategoryProvider>
    </div>
  );
}

function DashboardContent() {
  const category = useCategory();
  useDataEpochSync(category);
  const pinnedKey = category.storageKey("qc_pinned_ids");
  const { analystId } = useParams();
  const [samples, setSamples] = useState([]); // todas menos las completadas
  const [completedSamples, setCompletedSamples] = useState(null); // se piden al abrir su pestaña (null = sin pedir)
  const [completedCount, setCompletedCount] = useState({ total: 0, mine: 0 });
  const [loadingActive, setLoading] = useState(true);
  const [filter, setFilter] = useState("all");
  const [activeTab, setActiveTab] = useState("active"); // "active" | "recientes"
  const [plantaFilter, setPlantaFilter] = useState(() => {
    try { return localStorage.getItem("qc_planta_filter") || ""; }
    catch { return ""; }
  });
  /** Texto de búsqueda (debounced) que envía `SearchBar` vía `onFilterChange`. */
  const [apiSearch, setApiSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [notifications, setNotifications] = useState([]);
  const [newSampleIds, setNewSampleIds] = useState(new Set());
  const [showNotifs, setShowNotifs] = useState(false);
  const [analystName, setAnalystName] = useState("");
  const [analystStats, setAnalystStats] = useState(null);
  const [unreadChat, setUnreadChat] = useState({});
  const notifRef = useRef(null);
  const navigate = useNavigate();
  const { user } = useAuth();
  const { setNavActions, setNavCenter } = useNavActions();
  const { toasts, addToast, removeToast } = useToast();
  const [chatSample, setChatSample] = useState(null);
  const [viewMode, setViewMode] = useState(() => {
    const saved = localStorage.getItem("qc_dash_view") || "table";
    return saved === "cards" ? "table" : saved;
  });
  const [reassignMode, setReassignMode] = useState(null); // "reassign" | "release" | null
  const [reassignAnalysts, setReassignAnalysts] = useState([]);
  const [touchQuery, setTouchQuery] = useState("");
  const [touchPage, setTouchPage] = useState(1);
  const [touchPageSize, setTouchPageSize] = useState(8);
  const touchGridRef = useRef(null);
  const [colPrefs, setVisibleCols] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("qc_dash_cols") || "null");
      if (saved) {
        // Merge: keep saved prefs but add any new columns that didn't exist before
        const merged = new Set(saved);
        ALL_COLUMNS.forEach(c => { if (!saved.includes(c.key)) merged.add(c.key); });
        return merged;
      }
      return new Set(DEFAULT_VISIBLE);
    } catch { return new Set(DEFAULT_VISIBLE); }
  });
  const [showColMenu, setShowColMenu] = useState(false);
  const [pinnedIds, setPinnedIds] = useState(() => {
    try { return new Set(JSON.parse(localStorage.getItem(pinnedKey) || "[]")); }
    catch { return new Set(); }
  });

  const markChatRead = useCallback((id) => {
    setUnreadChat(prev => ({ ...prev, [id]: 0 }));
  }, []);

  const getSampleId = useCallback((sample) => String(sample?.id ?? ""), []);

  useEffect(() => {
    localStorage.setItem(pinnedKey, JSON.stringify([...pinnedIds]));
  }, [pinnedIds, pinnedKey]);

  useEffect(() => {
    localStorage.setItem("qc_dash_view", viewMode);
  }, [viewMode]);

  useEffect(() => {
    localStorage.setItem("qc_dash_cols", JSON.stringify([...colPrefs]));
  }, [colPrefs]);

  // Tanques no tienen orden ni etapas: se ocultan esas columnas sin tocar la preferencia guardada
  const hasOrders = category.hasOrders !== false;
  const columns = useMemo(
    () => hasOrders
      ? ALL_COLUMNS
      : ALL_COLUMNS
          .filter((c) => !ORDER_ONLY_COLUMNS.has(c.key))
          .map((c) => (c.key === "reactor" ? { ...c, label: category.equipoLabel } : c)),
    [hasOrders, category.equipoLabel]
  );
  const visibleCols = useMemo(
    () => (hasOrders ? colPrefs : new Set([...colPrefs].filter((k) => !ORDER_ONLY_COLUMNS.has(k)))),
    [colPrefs, hasOrders]
  );

  useEffect(() => {
    if (!showColMenu) return;
    const handler = (e) => { if (!e.target.closest("[data-col-menu]")) setShowColMenu(false); };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [showColMenu]);

  useEffect(() => {
    if (!showNotifs) return;
    const handler = (e) => { if (notifRef.current && !notifRef.current.contains(e.target)) setShowNotifs(false); };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [showNotifs]);

  const togglePin = useCallback((id) => {
    setPinnedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }, []);


  // Cargar nombre y stats del analista cuando hay analystId
  useEffect(() => {
    if (!analystId) { setAnalystName(""); setAnalystStats(null); return; }
    if (!["admin", "analyst"].includes(user?.role)) { setAnalystName(""); setAnalystStats(null); return; }
    axios.get("/api/users/analysts").then(r => {
      const found = r.data.find(a => String(a.id) === String(analystId));
      setAnalystName(shortPersonName(found?.name || ""));
    }).catch(() => {});
    if (user?.role === "admin") {
      axios.get(category.api(`/samples/analyst-stats/${analystId}`))
        .then(r => setAnalystStats(r.data))
        .catch(() => {});
    }
  }, [analystId, user, category]);

  const liveRef = useRef(null); // createLiveSync del panel
  const [latestList] = useState(createLatest);
  const [latestCompleted] = useState(createLatest);
  const [latestUnread] = useState(createLatest);
  const [latestNotifs] = useState(createLatest);
  const trackerRef = useRef(null);

  // No enviar status al API — filtramos en cliente para tener conteos correctos
  const listParams = useMemo(() => {
    const params = {};
    if (analystId) params.assigned_to = analystId;
    if (plantaFilter?.trim()) params.planta = plantaFilter.trim();
    if (apiSearch) params.search = apiSearch;
    const df = typeof dateFrom === "string" && /^\d{4}-\d{2}-\d{2}$/.test(dateFrom.trim()) ? dateFrom.trim() : "";
    const dt = typeof dateTo === "string" && /^\d{4}-\d{2}-\d{2}$/.test(dateTo.trim()) ? dateTo.trim() : "";
    if (df) params.date_from = df;
    if (dt) params.date_to = dt;
    return params;
  }, [analystId, plantaFilter, apiSearch, dateFrom, dateTo]);

  const fetchActive = useCallback(async (opts = {}) => {
    const silent = opts === true || opts?.silent === true;
    const vigente = latestList(); // una respuesta vieja no debe pisar a una más nueva
    if (!silent) setLoading(true);
    try {
      const res = await axios.get(category.api("/samples"), { params: { ...listParams, vista: "activas" } });
      if (vigente()) {
        const { samples: activas, completed } = parseActiveList(res.data, user?.id);
        setSamples(activas);
        setCompletedCount(completed);
      }
      return true;
    } catch (e) {
      console.error(e);
      if (!vigente() || !shouldRetry(e)) return true;
      liveRef.current?.retrySoon();
      return false;
    }
    finally { if (!silent) setLoading(false); }
  }, [listParams, category, latestList, user?.id]);

  // Son miles: solo se bajan con su pestaña abierta
  const fetchCompleted = useCallback(async () => {
    const vigente = latestCompleted();
    try {
      const res = await axios.get(category.api("/samples"), { params: { ...listParams, vista: "completadas" } });
      if (vigente()) setCompletedSamples(res.data);
      return true;
    } catch (e) {
      console.error(e);
      if (!vigente()) return true;
      setCompletedSamples(prev => prev || []);
      if (!shouldRetry(e)) return true;
      liveRef.current?.retrySoon();
      return false;
    }
  }, [listParams, category, latestCompleted]);

  const fetchSamples = useCallback(async (opts = {}) => {
    const ok = await Promise.all([fetchActive(opts), activeTab === "recientes" ? fetchCompleted() : true]);
    return ok.every(Boolean);
  }, [fetchActive, fetchCompleted, activeTab]);

  useEffect(() => { fetchActive(); }, [fetchActive]);
  // Con otros filtros la lista guardada ya no sirve
  useEffect(() => { setCompletedSamples(null); }, [fetchCompleted]);
  useEffect(() => { if (activeTab === "recientes") fetchCompleted(); }, [activeTab, fetchCompleted]);
  const loading = loadingActive || (activeTab === "recientes" && completedSamples === null);

  // Persistir filtro de planta
  useEffect(() => {
    try { localStorage.setItem("qc_planta_filter", plantaFilter); } catch { /* silent */ }
  }, [plantaFilter]);

  // Ref para acceder a fetchSamples y addToast sin recrear intervalos
  const fetchSamplesRef = useRef(fetchSamples);
  const addToastRef = useRef(addToast);
  useEffect(() => { fetchSamplesRef.current = fetchSamples; }, [fetchSamples]);
  useEffect(() => { addToastRef.current = addToast; }, [addToast]);

  // ── Mensajes sin leer del operador ───────────────────────────────────────
  const loadUnread = useCallback(async () => {
    const vigente = latestUnread();
    try {
      const res = await axios.get(category.api("/chat/unread/counts"));
      if (!vigente()) return true;
      const map = {};
      res.data.forEach(r => { map[r.muestra_id] = r.count; });
      setUnreadChat(map);
      return true;
    } catch (e) {
      if (!vigente() || !shouldRetry(e)) return true;
      liveRef.current?.retrySoon();
      return false;
    }
  }, [category, latestUnread]);

  // ── Campana: muestras nuevas sin leer (noti=1 en la BD) ───────────────────
  const loadNotifications = useCallback(async () => {
    if (user?.role !== "analyst") return true;
    const vigente = latestNotifs();
    try {
      const { data } = await axios.get(category.api("/ccr/notificaciones"));
      if (!vigente()) return true;
      // Avisa solo de las que el socket no avisó (llegaron durante un corte)
      trackerRef.current?.unseen(data).forEach(n =>
        addToastRef.current("info", `Nueva muestra: ${n.product_name}`, "Nueva muestra recibida")
      );
      setNotifications(data.map(toNotification));
      setNewSampleIds(new Set(data.map(s => s.id)));
      return true;
    } catch (e) {
      if (!vigente() || !shouldRetry(e)) return true;
      liveRef.current?.retrySoon();
      return false;
    }
  }, [user?.role, category, latestNotifs]);

  // Carga inicial y respaldo del socket (al reconectar, al volver a la pestaña y cada 5 min)
  useEffect(() => {
    trackerRef.current = createNotificationTracker();
    loadUnread();
    loadNotifications();
    const live = createLiveSync({
      socket: getSocket(),
      focusEveryMs: 60_000, // con "Completadas" abierta la lista es pesada
      sync: async () => {
        const ok = await Promise.all([fetchSamplesRef.current({ silent: true }), loadUnread(), loadNotifications()]);
        return ok.every(Boolean);
      },
    });
    liveRef.current = live;
    return () => {
      live.stop();
      liveRef.current = null;
    };
  }, [loadUnread, loadNotifications]);

  // ── Tiempo real: Socket.IO (Touch / cards / table) ───────────────────────
  useEffect(() => {
    const socket = getSocket();
    let debounceTimer = null;
    let chatTimer = null;

    const refreshSilent = () => {
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        fetchSamplesRef.current({ silent: true });
      }, 350);
    };

    const refreshChatCounts = () => {
      clearTimeout(chatTimer);
      chatTimer = setTimeout(loadUnread, 200);
    };

    // Parche local inmediato (sin esperar red) + refetch silencioso de respaldo
    const onStatusChanged = (payload) => {
      const id = Number(payload?.id);
      const status = payload?.status;
      if (id && status) {
        setSamples(prev => {
          const exists = prev.some(s => Number(s.id) === id);
          if (!exists) return prev;
          return prev.map(s => Number(s.id) === id
            ? { ...s, status, updated_at: new Date().toISOString() }
            : s
          );
        });
      }
      refreshSilent();
    };

    const onStepsUpdated = (payload) => {
      const id = Number(payload?.sampleId ?? payload?.id);
      if (!id) { refreshSilent(); return; }
      setSamples(prev => {
        const exists = prev.some(s => Number(s.id) === id);
        if (!exists) return prev;
        return prev.map(s => {
          if (Number(s.id) !== id) return s;
          return {
            ...s,
            status: payload.status || s.status,
            steps: Array.isArray(payload.steps) ? payload.steps : s.steps,
            attempt:
              payload.attempt != null && Number(payload.attempt) > 0
                ? Number(payload.attempt)
                : s.attempt,
            updated_at: new Date().toISOString(),
          };
        });
      });
      refreshSilent();
    };

    const onNewSample = (payload) => {
      // Lista incompleta en el evento → refetch; marca “nuevo” si llega id
      if (payload?.id) {
        setNewSampleIds(prev => new Set([...prev, Number(payload.id)]));
      }
      refreshSilent();
      loadNotifications();
      if (user?.role === "analyst" && payload?.product_name && trackerRef.current?.announce(payload.id)) {
        addToastRef.current(
          "info",
          `Nueva muestra: ${payload.product_name}`,
          "Nueva muestra recibida"
        );
      }
    };

    const onListChanged = () => refreshSilent();
    // Un ticket editado o eliminado también puede estar en la campana
    const onTicketChanged = () => { refreshSilent(); loadNotifications(); };

    const onDisplayChanged = (payload) => {
      // Lo que escribe el analista no cuenta como "sin leer" para el analista
      if (payload?.type === "chat-read" || (payload?.type === "chat" && payload.sender_role !== "analyst")) {
        refreshChatCounts();
      }
    };

    const listeners = [
      ["new-sample", onNewSample],
      ["sample-status-changed", onStatusChanged],
      ["sample-steps-updated", onStepsUpdated],
      ["sample-dismissed", onListChanged],
      ["sample-restored", onListChanged],
      ["sample-assigned", onListChanged],
      ["sample-edited", onTicketChanged],
      ["sample-deleted", onTicketChanged],
      ["notifications-read", loadNotifications],
      ["display-changed", onDisplayChanged],
    ];
    listeners.forEach(([name, fn]) => socket.on(category.evt(name), fn));

    return () => {
      clearTimeout(debounceTimer);
      clearTimeout(chatTimer);
      listeners.forEach(([name, fn]) => socket.off(category.evt(name), fn));
    };
  }, [user?.role, category, loadUnread, loadNotifications]);

  // ── Helper: marcar IDs como leídas en la BD ──────────────────────────────
  const markRead = async (ids) => {
    if (!ids.length) return;
    try { await axios.put(category.api("/ccr/notificaciones/leer"), { ids }); }
    catch { liveRef.current?.retrySoon(); } // no se guardó: la campana vuelve a mostrarlas
  };

  /** El analista cerró con al menos un paso en fallido (no conformidad). */
  const sampleShowsAnalystRejection = (s) => (s?.steps || []).some(st => st.status === "failed");

  // Handle filter changes from SearchBar
  const handleFilterChange = useCallback((filters) => {
    setFilter(filters.status || "all");
    setPlantaFilter(filters.planta || "");
    setApiSearch(typeof filters.search === "string" ? filters.search : "");
    if (Object.prototype.hasOwnProperty.call(filters, "dateFrom")) {
      setDateFrom(typeof filters.dateFrom === "string" ? filters.dateFrom : "");
    }
    if (Object.prototype.hasOwnProperty.call(filters, "dateTo")) {
      setDateTo(typeof filters.dateTo === "string" ? filters.dateTo : "");
    }
  }, []);

  // Barra de búsqueda centrada en la navbar (cleanup solo al salir de la página)
  useEffect(() => {
    return () => setNavCenter(null);
  }, [setNavCenter]);

  useEffect(() => {
    setNavCenter(
      <SearchBar
        placeholder="Buscar código, producto o lote..."
        onFilterChange={handleFilterChange}
        showStatusFilter={true}
        showPlantaFilter={true}
        persistFilters={true}
      />
    );
  }, [setNavCenter, handleFilterChange]);

  // Inyectar acciones en el navbar
  useEffect(() => {
    setNavActions(
      <>
        {/* Selector de vista */}
        <div className="flex items-center bg-gray-100 dark:bg-gray-800 rounded-xl p-1 gap-0.5">
          <button
            type="button"
            onClick={() => setViewMode("table")}
            className={`p-2 min-h-[36px] min-w-[36px] rounded-lg transition-all touch-manipulation flex items-center justify-center ${viewMode === "table" ? "bg-white dark:bg-gray-700 shadow-sm text-indigo-600 dark:text-indigo-400" : "text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"}`}
            title="Vista tabla"
          >
            <List size={15} />
          </button>
          <button
            type="button"
            onClick={() => { setViewMode("touch"); setFilter("all"); }}
            className={`px-2.5 min-h-[36px] rounded-lg transition-all touch-manipulation flex items-center gap-1.5 text-xs font-bold ${viewMode === "touch" ? "bg-indigo-600 text-white shadow-sm" : "text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"}`}
            title="Vista touch — entrada rápida"
          >
            <Tablet size={14} />
            <span className="hidden sm:inline">Touch</span>
          </button>
        </div>

        <Link to={category.basePath}
          className="p-2 text-gray-400 hover:text-gray-700 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg transition-all"
          title="Ver estado público">
          <Globe size={16} />
        </Link>
        <button onClick={fetchSamples} title="Actualizar muestras" className="p-2 text-gray-400 hover:text-gray-700 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg transition-all">
          <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
        </button>
        {user?.role === "analyst" && (
          <div className="relative" ref={notifRef}>
            <button
              onClick={() => setShowNotifs(v => !v)}
              className={`p-2 rounded-lg transition-all relative ${notifications.length > 0 ? "text-red-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20" : "text-gray-400 hover:text-gray-700 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-gray-800"}`}>
              <Bell size={16} />
              {notifications.length > 0 && (
                <span className="absolute -top-1 -right-1 w-5 h-5 bg-red-500 text-white text-xs font-bold rounded-full flex items-center justify-center animate-bounce">
                  {notifications.length > 9 ? "9+" : notifications.length}
                </span>
              )}
            </button>

            {showNotifs && (
              <div className="absolute right-0 top-10 w-80 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl shadow-xl z-50 overflow-hidden animate-slide-up">
                <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100 dark:border-gray-800">
                  <span className="text-sm font-semibold text-gray-800 dark:text-white">Notificaciones</span>
                  {notifications.length > 0 && (
                    <button onClick={() => {
                      const ids = notifications.map(n => n.id);
                      markRead(ids);
                      setNotifications([]);
                      setNewSampleIds(new Set());
                      setShowNotifs(false);
                    }}
                      className="text-xs text-indigo-500 hover:text-indigo-700 dark:hover:text-indigo-300 transition-colors">
                      Marcar todas leídas
                    </button>
                  )}
                </div>
                {notifications.length === 0 ? (
                  <div className="px-4 py-8 text-center text-gray-400 dark:text-gray-600 text-sm">
                    Sin notificaciones nuevas
                  </div>
                ) : (
                  <ul className="max-h-72 overflow-y-auto divide-y divide-gray-50 dark:divide-gray-800">
                    {notifications.map(n => (
                      <li key={n.id}>
                        <button
                          onClick={() => {
                            markRead([n.id]);
                            setNotifications(prev => prev.filter(x => x.id !== n.id));
                            setNewSampleIds(prev => { const s = new Set(prev); s.delete(n.id); return s; });
                          }}
                          className="w-full text-left px-4 py-3 hover:bg-amber-50 dark:hover:bg-amber-900/10 transition-colors">
                          <div className="flex items-center gap-2">
                            <span className="w-2 h-2 rounded-full bg-amber-400 flex-shrink-0" />
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-gray-800 dark:text-white truncate">{n.product_name}</p>
                              <p className="text-xs text-gray-400 dark:text-gray-500">{n.codigo_orden || n.code} · {fmtTime(n.created_at)}</p>
                            </div>
                          </div>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        )}
      </>
    );
    return () => setNavActions(null);
  }, [loading, notifications, showNotifs, user, fetchSamples, setNavActions, viewMode]);

  const displaySamples = useMemo(() => {
    if (activeTab === "recientes") {
      return (completedSamples || [])
        .filter(s => s.status === "completed")
        .sort((a, b) => new Date(b.updated_at || b.created_at) - new Date(a.updated_at || a.created_at));
    }
    let base = (filter === "all" ? samples : samples.filter(s => s.status === filter))
      .filter(s => s.status !== "completed");
    // Dashboard general: solo sin asignar (la búsqueda sí incluye asignados)
    if (!analystId && !apiSearch?.trim()) {
      base = base.filter(s => s.assigned_to == null);
    }
    return [...base].sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  }, [samples, completedSamples, filter, activeTab, analystId, apiSearch]);

  const counts = useMemo(() => {
    let active = samples.filter(s => s.status !== "completed");
    if (!analystId && !apiSearch?.trim()) {
      active = active.filter(s => s.assigned_to == null);
    }
    return {
      all:         active.length,
      pending:     active.filter(s => s.status === "pending").length,
      in_progress: active.filter(s => s.status === "in_progress").length,
      rejected:    active.filter(s => s.status === "rejected").length,
      cancelled:   active.filter(s => s.status === "cancelled").length,
    };
  }, [samples, analystId, apiSearch]);

  const { pinnedSamples, unpinnedSamples } = useMemo(() => ({
    pinnedSamples:   displaySamples.filter(s => pinnedIds.has(s.id)),
    unpinnedSamples: displaySamples.filter(s => !pinnedIds.has(s.id)),
  }), [displaySamples, pinnedIds]);

  // Solo en la página de un analista: sus tickets abiertos (el analista solo puede reasignar los propios)
  const myReassignable = useMemo(() => {
    if (!analystId) return [];
    const canReassign =
      user?.role === "admin" ||
      (user?.role === "analyst" && Number(analystId) === Number(user.id));
    if (!canReassign) return [];
    return samples.filter(
      (s) =>
        Number(s.assigned_to) === Number(analystId) &&
        ["pending", "in_progress", "rejected"].includes(s.status)
    );
  }, [samples, user, analystId]);

  const openReassign = useCallback((mode = "reassign") => {
    if (mode === "reassign") {
      axios
        .get("/api/users/analysts")
        .then((r) =>
          setReassignAnalysts(
            (r.data || []).map((a) => ({
              ...a,
              name: shortPersonName(a.name),
            }))
          )
        )
        .catch(() => setReassignAnalysts([]));
    }
    setReassignMode(mode);
  }, []);

  const [expandedOrders, setExpandedOrders] = useState(new Set());
  const toggleOrder = (key) => setExpandedOrders(prev => {
    const next = new Set(prev); next.has(key) ? next.delete(key) : next.add(key); return next;
  });

  const groupedRecientes = useMemo(() => {
    if (activeTab !== "recientes") return null;
    const map = new Map();
    for (const s of displaySamples) {
      const key = s.codigo_orden || s.code || s.id;
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(s);
    }
    return Array.from(map.entries()).map(([key, phases]) => ({ key, latest: phases[0], phases }));
  }, [displaySamples, activeTab]);

  const touchSamples = useMemo(() => {
    const q = touchQuery.trim();
    let list;
    if (activeTab === "recientes") {
      list = displaySamples.filter(s => s.status === "completed");
      if (user?.role === "analyst" && !analystId) {
        list = list.filter(s => Number(s.assigned_to) === Number(user.id));
      }
    } else if (q && !analystId) {
      // Con teclado numérico: buscar en todos (incl. asignados)
      list = samples.filter(isTouchActive);
    } else {
      list = displaySamples.filter(isTouchActive);
    }
    if (q) {
      list = list.filter(s => {
        const ticket = String(s.ticket || s.id);
        const orden = String(s.codigo_orden || "");
        return ticket.includes(q) || orden.includes(q);
      });
    }
    return list;
  }, [displaySamples, samples, touchQuery, activeTab, user, analystId]);

  const touchExactMatch = useMemo(() => {
    const q = touchQuery.trim();
    if (!q) return null;
    return touchSamples.find(s => String(s.ticket || s.id) === q) || null;
  }, [touchSamples, touchQuery]);

  const touchTotalPages = Math.max(1, Math.ceil(touchSamples.length / touchPageSize));
  const touchSafePage = Math.min(touchPage, touchTotalPages);
  const touchPageItems = useMemo(() => {
    const start = (touchSafePage - 1) * touchPageSize;
    return touchSamples.slice(start, start + touchPageSize);
  }, [touchSamples, touchSafePage, touchPageSize]);

  useEffect(() => {
    setTouchPage(1);
  }, [activeTab, touchQuery]);

  useEffect(() => {
    if (touchPage > touchTotalPages) setTouchPage(touchTotalPages);
  }, [touchPage, touchTotalPages]);

  const hasTouchItems = touchSamples.length > 0;
  useEffect(() => {
    if (viewMode !== "touch" || loading || !hasTouchItems) return;
    const el = touchGridRef.current;
    if (!el) return;

    // El contenedor tiene alto fijo y las tarjetas medidas fijas (TOUCH_CARD_*), así el cálculo no depende de las tarjetas pintadas
    const measure = () => {
      const w = el.clientWidth - TOUCH_GRID_PAD;
      const h = Math.max(el.clientHeight - TOUCH_PAGINATION_H - TOUCH_GRID_PAD, TOUCH_CARD_H);
      if (w < 40) return;
      const cols = Math.max(1, Math.floor((w + TOUCH_GAP) / (TOUCH_CARD_W + TOUCH_GAP)));
      const rows = Math.max(1, Math.floor((h + TOUCH_GAP) / (TOUCH_CARD_H + TOUCH_GAP)));
      const next = Math.max(1, cols * rows);
      setTouchPageSize(prev => (prev === next ? prev : next));
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [viewMode, loading, hasTouchItems]);

  const appendTouchDigit = (digit) => {
    setTouchQuery(prev => (prev + digit).slice(0, 12));
  };
  const backspaceTouch = () => setTouchQuery(prev => prev.slice(0, -1));
  const clearTouch = () => setTouchQuery("");
  const openTouchTicket = () => {
    if (touchExactMatch) navigate(category.samplePath(touchExactMatch.id));
    else if (touchSamples.length === 1) navigate(category.samplePath(touchSamples[0].id));
  };



  return (
    <div className="animate-soft-in">
      <ToastContainer toasts={toasts} onRemove={removeToast} />

      {/* Pestañas Activas / Completadas */}
      <div className="flex items-center gap-1 mb-4 border-b border-gray-200 dark:border-gray-800">
        {[
          {
            key: "active",
            label: "Activas",
            Icon: Clock,
            count: (() => {
              // Touch no lista cancelados; la tabla sí (filtro "Canceladas")
              let list = samples.filter(viewMode === "touch" ? isTouchActive : (s => s.status !== "completed"));
              if (!analystId && !apiSearch?.trim()) {
                list = list.filter(s => s.assigned_to == null);
              }
              return list.length;
            })(),
          },
          {
            key: "recientes",
            label: "Completadas",
            Icon: CheckCircle2,
            count: user?.role === "analyst" && !analystId ? completedCount.mine : completedCount.total,
          },
        ].map(({ key, label, Icon, count }) => {
          const active = activeTab === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => setActiveTab(key)}
              className={`px-4 py-2.5 text-sm border-b-2 transition-all -mb-px flex items-center gap-2 ${
                active
                  ? "border-indigo-500 text-indigo-600 dark:text-indigo-400 font-semibold"
                  : "border-transparent text-gray-500 dark:text-gray-400 font-medium hover:text-gray-700 dark:hover:text-gray-300"
              }`}
            >
              <Icon size={15} strokeWidth={2.25} className={active ? "text-indigo-500 dark:text-indigo-400" : "text-gray-400 dark:text-gray-500"} />
              {label}
              <span className={`text-xs px-1.5 py-0.5 rounded-md tabular-nums font-semibold ${
                active
                  ? "bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400"
                  : "bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400"
              }`}>
                {count}
              </span>
            </button>
          );
        })}
        {viewMode !== "touch" && (
          <div className="ml-auto mb-1 flex items-center gap-2">
            {myReassignable.length > 0 && activeTab === "active" && (
              <>
                <button
                  type="button"
                  onClick={() => openReassign("reassign")}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-100 dark:border-indigo-800/50 hover:bg-indigo-100 dark:hover:bg-indigo-900/40 px-2.5 py-1.5 rounded-lg transition-all"
                  title="Reasignar a otro analista"
                >
                  <UserRoundCog size={13} />
                  Reasignar ({myReassignable.length})
                </button>
                <button
                  type="button"
                  onClick={() => openReassign("release")}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 border border-amber-100 dark:border-amber-800/50 hover:bg-amber-100 dark:hover:bg-amber-900/40 px-2.5 py-1.5 rounded-lg transition-all"
                  title="Soltar al dashboard (sin asignar)"
                >
                  <LayoutDashboard size={13} />
                  Soltar ({myReassignable.length})
                </button>
              </>
            )}
            <div className="relative" data-col-menu>
              <button
                type="button"
                onClick={() => setShowColMenu(v => !v)}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-all ${
                  showColMenu
                    ? "bg-indigo-50 dark:bg-indigo-900/30 border-indigo-300 dark:border-indigo-700 text-indigo-600 dark:text-indigo-400"
                    : "bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400 hover:border-gray-300 dark:hover:border-gray-600"
                }`}
                title="Mostrar/ocultar columnas"
              >
                <Columns3 size={13} />
                Columnas
              </button>
              {showColMenu && (
                <div className="absolute right-0 top-full mt-1.5 z-50 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl shadow-lg p-3 min-w-[160px]">
                  <p className="text-[10px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-widest mb-2">Columnas visibles</p>
                  <div className="flex flex-col gap-1">
                    {columns.map(col => (
                      <label key={col.key} className="flex items-center gap-2 cursor-pointer group">
                        <input
                          type="checkbox"
                          checked={visibleCols.has(col.key)}
                          onChange={() => setVisibleCols(prev => {
                            const next = new Set(prev);
                            if (next.has(col.key)) next.delete(col.key); else next.add(col.key);
                            return next;
                          })}
                          className="w-3.5 h-3.5 accent-indigo-600"
                        />
                        <span className="text-xs text-gray-700 dark:text-gray-300 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">
                          {col.label}
                        </span>
                      </label>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => setVisibleCols(new Set(DEFAULT_VISIBLE))}
                    className="mt-3 w-full text-[10px] text-gray-400 dark:text-gray-500 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors text-center"
                  >
                    Restablecer todo
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {viewMode !== "touch" && (
      <div className={`flex flex-wrap gap-2 mb-5 ${activeTab === "recientes" ? "hidden" : ""}`}>
        {STATS_CONFIG.filter(({ key }) => key !== "completed").map(({ key, label, icon: Icon, color, bg }) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(key)}
            className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl text-sm font-medium border transition-all ${
              filter === key ? `${bg} ring-2 ring-indigo-500/40` : "bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-800 text-gray-600 dark:text-gray-400 hover:border-gray-300 dark:hover:border-gray-700"
            }`}
          >
            <Icon size={15} className={filter === key ? color : "text-gray-400 dark:text-gray-500"} />
            <span className={filter === key ? "text-gray-900 dark:text-white" : ""}>{label}</span>
            <span className={`text-xs tabular-nums px-1.5 py-0.5 rounded-md ${filter === key ? "bg-white/60 dark:bg-black/20" : "bg-gray-100 dark:bg-gray-800 text-gray-500"}`}>
              {counts[key] ?? 0}
            </span>
          </button>
        ))}
      </div>
      )}

      {/* Métricas de analista — solo admin en /dashboard/:analystId */}
      {viewMode !== "touch" && analystId && user?.role === "admin" && analystStats && (
        <div className="mb-4 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl p-4">
          <p className="text-xs font-semibold text-gray-400 dark:text-gray-500 uppercase tracking-wider mb-4">Rendimiento</p>

          {/* Fila principal de métricas */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
            <div className="flex flex-col gap-1">
              <span className="text-xs text-gray-400 dark:text-gray-500 flex items-center gap-1"><FlaskConical size={11} /> Total asignadas</span>
              <span className="text-2xl font-bold text-gray-900 dark:text-white">{analystStats.total}</span>
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-xs text-gray-400 dark:text-gray-500 flex items-center gap-1"><CheckCircle2 size={11} className="text-green-500" /> Completadas</span>
              <span className="text-2xl font-bold text-green-600 dark:text-green-400">{analystStats.completed}</span>
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-xs text-gray-400 dark:text-gray-500 flex items-center gap-1"><XCircle size={11} className="text-red-500" /> Rechazadas</span>
              <span className="text-2xl font-bold text-red-500 dark:text-red-400">{analystStats.rejected}</span>
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-xs text-gray-400 dark:text-gray-500 flex items-center gap-1"><Target size={11} className="text-indigo-500" /> Tasa aprobación</span>
              <span className={`text-2xl font-bold ${analystStats.approval_rate === null ? "text-gray-400" : analystStats.approval_rate >= 80 ? "text-green-600 dark:text-green-400" : analystStats.approval_rate >= 60 ? "text-amber-500" : "text-red-500"}`}>
                {analystStats.approval_rate !== null ? `${analystStats.approval_rate}%` : "—"}
              </span>
            </div>
          </div>

          {/* Fila secundaria */}
          <div className="flex flex-wrap items-center gap-4 pt-3 border-t border-gray-100 dark:border-gray-800">
            <span className="text-xs text-gray-400 dark:text-gray-500 flex items-center gap-1.5">
              <Timer size={12} />
              Tiempo promedio: <span className="font-semibold text-gray-700 dark:text-gray-300">
                {analystStats.avg_minutes != null
                  ? analystStats.avg_minutes < 60
                    ? `${analystStats.avg_minutes} min`
                    : `${Math.round(analystStats.avg_minutes / 60 * 10) / 10} h`
                  : "—"}
              </span>
            </span>
            <span className="text-xs text-gray-400 dark:text-gray-500 flex items-center gap-1.5">
              <RotateCcw size={12} />
              Reintentos: <span className="font-semibold text-amber-600 dark:text-amber-400">{analystStats.retried}</span>
            </span>
            {analystStats.by_turno.length > 0 && (
              <span className="text-xs text-gray-400 dark:text-gray-500 flex items-center gap-1.5 flex-wrap">
                <TrendingUp size={12} />
                Por turno:
                {analystStats.by_turno.map(t => (
                  <span key={t.turno} className="bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 px-2 py-0.5 rounded-full text-xs font-semibold">
                    {t.turno?.toUpperCase()}: {t.count}
                  </span>
                ))}
              </span>
)}
            </div>
          </div>
        )}

      {/* ── Skeleton ── */}
      {loading && viewMode === "cards" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-4">
          {[1, 2, 3, 4, 5, 6].map(i => (
            <div key={i} className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 border-l-4 border-l-gray-200 dark:border-l-gray-700 rounded-2xl p-5 animate-pulse">
              <div className="flex justify-between mb-3">
                <div className="space-y-2 flex-1">
                  <div className="h-4 w-32 bg-gray-200 dark:bg-gray-700 rounded" />
                  <div className="h-3 w-48 bg-gray-100 dark:bg-gray-800 rounded" />
                </div>
                <div className="h-6 w-20 bg-gray-100 dark:bg-gray-800 rounded-full" />
              </div>
              <div className="h-1.5 w-full bg-gray-100 dark:bg-gray-800 rounded-full mb-4" />
              <div className="flex gap-2">
                {[1, 2, 3].map(j => <div key={j} className="flex-1 h-14 bg-gray-100 dark:bg-gray-800 rounded-full" />)}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ── Vista Touch — entrada rápida ── */}
      {!loading && viewMode === "touch" && (
        <div className="flex flex-col xl:flex-row gap-5 xl:h-[calc(100vh-12.5rem)] xl:min-h-[560px]">
          {/* Teclado numérico */}
          <div className="xl:w-[340px] flex-shrink-0">
            <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl p-5 shadow-sm sticky top-4">
              <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-gray-400 dark:text-gray-500 mb-2">
                Número de ticket
              </p>
              <div className="mb-4 min-h-[64px] rounded-xl border-2 border-indigo-200 dark:border-indigo-700 bg-indigo-50/50 dark:bg-indigo-950/30 px-4 flex items-center justify-between gap-3">
                <span className="font-mono font-black text-4xl text-indigo-600 dark:text-indigo-400 tracking-tight tabular-nums">
                  {touchQuery || <span className="text-indigo-300 dark:text-indigo-700">#</span>}
                </span>
                {touchQuery && (
                  <button
                    type="button"
                    onClick={clearTouch}
                    className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 hover:bg-white/60 dark:hover:bg-gray-800 touch-manipulation"
                    aria-label="Limpiar"
                  >
                    <X size={20} />
                  </button>
                )}
              </div>

              <div className="grid grid-cols-3 gap-2.5 mb-3">
                {["1","2","3","4","5","6","7","8","9","","0","⌫"].map((key, i) => {
                  if (key === "") return <div key={`empty-${i}`} />;
                  const isBack = key === "⌫";
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => isBack ? backspaceTouch() : appendTouchDigit(key)}
                      className="btn-tap min-h-[56px] rounded-xl text-xl font-bold bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-800 dark:text-gray-100 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 hover:border-indigo-300 dark:hover:border-indigo-600 touch-manipulation flex items-center justify-center"
                    >
                      {isBack ? <Delete size={22} /> : key}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={openTouchTicket}
                disabled={!touchExactMatch && touchSamples.length !== 1}
                className="btn-tap w-full min-h-[52px] rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 disabled:cursor-not-allowed text-white font-bold text-base touch-manipulation shadow-lg shadow-indigo-600/20"
              >
                {touchExactMatch
                  ? `Abrir ticket #${touchExactMatch.ticket || touchExactMatch.id}`
                  : touchSamples.length === 1
                    ? `Abrir ticket #${touchSamples[0].ticket || touchSamples[0].id}`
                    : "Ingresar ticket"}
              </button>
              <p className="mt-3 text-center text-[11px] text-gray-400 dark:text-gray-500">
                O toca un ticket de la lista →
              </p>
            </div>
          </div>

          {/* Grid de tickets grandes */}
          <div className="flex-1 min-w-0 flex flex-col h-[560px] xl:h-auto xl:min-h-0">
            <div className="flex items-center gap-2 mb-3 flex-shrink-0">
              <h2 className="text-sm font-bold text-gray-700 dark:text-gray-300">
                {activeTab === "recientes"
                  ? "Mis tickets terminados"
                  : touchQuery.trim()
                    ? "Resultados de búsqueda"
                    : "Tickets"}
              </h2>
              <span className={`text-xs font-bold tabular-nums px-2.5 py-1 rounded-lg border ${
                activeTab === "recientes"
                  ? "text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 border-emerald-100 dark:border-emerald-800/50"
                  : "text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/40 border-indigo-100 dark:border-indigo-800/50"
              }`}>
                {touchSamples.length}
              </span>
              {myReassignable.length > 0 && activeTab === "active" && (
                <>
                  <button
                    type="button"
                    onClick={() => openReassign("reassign")}
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-100 dark:border-indigo-800/50 hover:bg-indigo-100 dark:hover:bg-indigo-900/40 px-2.5 py-1.5 rounded-lg transition-all"
                    title="Reasignar a otro analista"
                  >
                    <UserRoundCog size={13} />
                    Reasignar ({myReassignable.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => openReassign("release")}
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 border border-amber-100 dark:border-amber-800/50 hover:bg-amber-100 dark:hover:bg-amber-900/40 px-2.5 py-1.5 rounded-lg transition-all"
                    title="Soltar al dashboard (sin asignar)"
                  >
                    <LayoutDashboard size={13} />
                    Soltar ({myReassignable.length})
                  </button>
                </>
              )}
            </div>

            {touchSamples.length === 0 ? (
              <div className="text-center py-16 rounded-2xl border border-dashed border-gray-200 dark:border-gray-800 bg-gray-50/50 dark:bg-gray-900/30">
                <AlertCircle className="mx-auto text-gray-300 dark:text-gray-600 mb-3" size={36} />
                <p className="text-gray-600 dark:text-gray-400 font-medium">
                  {touchQuery
                    ? `No hay ticket #${touchQuery}`
                    : activeTab === "recientes"
                      ? "No tienes tickets terminados"
                      : analystId ? "No hay tickets" : "No hay tickets sin asignar"}
                </p>
              </div>
            ) : (
              <div ref={touchGridRef} className="flex-1 min-h-0 flex flex-col">
                <div
                  key={touchSafePage}
                  className="flex-1 min-h-0 grid content-start overflow-hidden pt-2 pr-2"
                  style={{
                    gap: TOUCH_GAP,
                    gridTemplateColumns: `repeat(auto-fill, ${TOUCH_CARD_W}px)`,
                    gridAutoRows: TOUCH_CARD_H,
                  }}
                >
                  {touchPageItems.map((s, idx) => {
                    const ticketNum = s.ticket || s.id;
                    const isMatch = touchQuery && String(ticketNum) === touchQuery.trim();
                    const isDone = s.status === "completed";
                    const unread = unreadChat[s.id] || 0;
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => navigate(category.samplePath(s.id))}
                        aria-label={unread > 0 ? `Ticket #${ticketNum}, ${unread} mensaje${unread === 1 ? "" : "s"} sin leer` : undefined}
                        className={`relative btn-tap w-full h-full min-w-0 flex flex-col text-left rounded-2xl border-2 p-3.5 touch-manipulation animate-soft-in ${
                          isMatch
                            ? "border-indigo-500 bg-indigo-50 dark:bg-indigo-950/40 shadow-md shadow-indigo-500/15 ring-2 ring-indigo-500/30"
                            : isDone
                              ? "border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/60 dark:bg-emerald-950/20 hover:border-emerald-400 dark:hover:border-emerald-600 hover:shadow-sm"
                              : "border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 hover:border-indigo-300 dark:hover:border-indigo-600 hover:shadow-sm"
                        }`}
                        style={{ animationDelay: `${Math.min(idx, 8) * 30}ms` }}
                      >
                        {unread > 0 && (
                          <span
                            className="absolute -top-2 -right-2 inline-flex items-center gap-1 pl-1.5 pr-2 py-1 rounded-full bg-red-500 text-white text-[11px] font-bold leading-none shadow-md shadow-red-500/30 ring-2 ring-white dark:ring-gray-900 animate-chip-in"
                            aria-hidden="true"
                          >
                            <MessageSquare size={12} strokeWidth={2.5} />
                            {unread > 9 ? "9+" : unread}
                          </span>
                        )}
                        <p className={`font-mono font-black text-3xl sm:text-4xl tracking-tight leading-none mb-1.5 ${
                          isDone ? "text-emerald-600 dark:text-emerald-400" : "text-indigo-600 dark:text-indigo-400"
                        }`}>
                          #{ticketNum}
                        </p>
                        <p className="text-sm font-bold text-gray-900 dark:text-white leading-snug truncate" title={s.nombre_material || s.product_name}>
                          {s.nombre_material || s.product_name}
                        </p>
                        <p className="text-xs font-mono text-gray-400 dark:text-gray-500 mt-0.5 truncate">
                          {s.codigo_orden || s.code}
                        </p>
                        <div className="mt-auto pt-2 flex items-center gap-1.5 flex-wrap">
                          <SampleStatusBadge status={s.status} />
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-semibold whitespace-nowrap ${
                            (s.fase || 1) > 1
                              ? "bg-blue-50 dark:bg-blue-950 border-blue-400 dark:border-blue-500 text-blue-600 dark:text-blue-300"
                              : "bg-gray-100 dark:bg-gray-800 border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-300"
                          }`}>
                            <span className={`w-1.5 h-1.5 rounded-full ${(s.fase || 1) > 1 ? "bg-blue-500" : "bg-current"}`} />
                            {hasOrders ? `Etapa ${s.fase || 1}` : s.codigo_reactor || "—"}
                          </span>
                          {(s.attempt || 1) > 1 && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-semibold whitespace-nowrap bg-orange-50 dark:bg-orange-950 border-orange-400 dark:border-orange-500 text-orange-600 dark:text-orange-300">
                              <span className="w-1.5 h-1.5 rounded-full bg-orange-500" />
                              Intento #{s.attempt}
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {touchTotalPages > 1 && (
                  <div className="flex-shrink-0 pt-3 flex items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => setTouchPage(p => Math.max(1, p - 1))}
                      disabled={touchSafePage <= 1}
                      className="btn-tap min-h-[40px] min-w-[40px] rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-600 dark:text-gray-300 hover:border-indigo-300 dark:hover:border-indigo-600 disabled:opacity-35 disabled:cursor-not-allowed touch-manipulation flex items-center justify-center"
                      aria-label="Página anterior"
                    >
                      <ChevronLeft size={18} />
                    </button>
                    <div className="flex items-center gap-1.5 px-1">
                      {Array.from({ length: touchTotalPages }, (_, i) => i + 1)
                        .filter(p => {
                          if (touchTotalPages <= 7) return true;
                          if (p === 1 || p === touchTotalPages) return true;
                          return Math.abs(p - touchSafePage) <= 1;
                        })
                        .reduce((acc, p, idx, arr) => {
                          if (idx > 0 && p - arr[idx - 1] > 1) acc.push("…");
                          acc.push(p);
                          return acc;
                        }, [])
                        .map((p, idx) => (
                          p === "…" ? (
                            <span key={`e-${idx}`} className="px-1 text-xs text-gray-400">…</span>
                          ) : (
                            <button
                              key={p}
                              type="button"
                              onClick={() => setTouchPage(p)}
                              className={`min-h-[36px] min-w-[36px] rounded-lg text-xs font-bold tabular-nums transition-all touch-manipulation ${
                                p === touchSafePage
                                  ? "bg-indigo-600 text-white shadow-sm shadow-indigo-600/20"
                                  : "bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:border-indigo-300 dark:hover:border-indigo-600"
                              }`}
                            >
                              {p}
                            </button>
                          )
                        ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => setTouchPage(p => Math.min(touchTotalPages, p + 1))}
                      disabled={touchSafePage >= touchTotalPages}
                      className="btn-tap min-h-[40px] min-w-[40px] rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-600 dark:text-gray-300 hover:border-indigo-300 dark:hover:border-indigo-600 disabled:opacity-35 disabled:cursor-not-allowed touch-manipulation flex items-center justify-center"
                      aria-label="Página siguiente"
                    >
                      <ChevronRight size={18} />
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {!loading && viewMode !== "touch" && displaySamples.length === 0 && (
        <div className="text-center py-20 rounded-2xl border border-dashed border-gray-200 dark:border-gray-800 bg-gray-50/50 dark:bg-gray-900/30">
          <AlertCircle className="mx-auto text-gray-300 dark:text-gray-600 mb-3" size={36} />
          <p className="text-gray-600 dark:text-gray-400 font-medium">No hay muestras con los filtros actuales</p>
          <p className="text-sm text-gray-400 dark:text-gray-500 mt-1">Prueba otro estado o limpia la búsqueda</p>
        </div>
      )}

      {/* ── Vista Cards ── */}
      {!loading && viewMode === "cards" && (
        <>
          {pinnedSamples.length > 0 && (
            <div className="mb-6">
              <div className="flex items-center gap-2 mb-3">
                <Pin size={14} className="text-indigo-500 fill-indigo-500" />
                <span className="text-sm font-semibold text-gray-700 dark:text-gray-300">Fijadas</span>
                <span className="text-xs text-gray-400 dark:text-gray-600">({pinnedSamples.length})</span>
              </div>
              <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-4">
                {pinnedSamples.map(s => (
                  <SampleGridCard
                    key={s.id}
                    sample={s}
                    isNew={newSampleIds.has(s.id)}
                    pinned
                    onPin={togglePin}
                    onChat={setChatSample}
                    unreadChat={unreadChat[s.id] || 0}
                    onCardClick={() => navigate(category.samplePath(s.id))}
                  />
                ))}
              </div>
            </div>
          )}
          {unpinnedSamples.length > 0 && (
            <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-4">
              {unpinnedSamples.map(s => (
                <SampleGridCard
                  key={s.id}
                  sample={s}
                  isNew={newSampleIds.has(s.id)}
                  pinned={false}
                  onPin={togglePin}
                  onChat={setChatSample}
                  unreadChat={unreadChat[s.id] || 0}
                  onCardClick={() => navigate(category.samplePath(s.id))}
                />
              ))}
            </div>
          )}
        </>
      )}

      {/* ── Vista Tabla ── */}
      {!loading && viewMode === "table" && displaySamples.length > 0 && (
        <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl overflow-hidden shadow-sm dark:shadow-none">
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-gray-200 dark:border-gray-800">
                  {visibleCols.has("num")      && <th className="px-4 py-3 text-[11px] font-semibold text-indigo-400 dark:text-indigo-500 uppercase tracking-wider whitespace-nowrap">Ticket</th>}
                  {visibleCols.has("orden")    && <th className="px-4 py-3 text-[11px] font-semibold text-gray-400 dark:text-gray-500 uppercase tracking-wider whitespace-nowrap">Orden</th>}
                  {visibleCols.has("material") && <th className="px-4 py-3 text-[11px] font-semibold text-gray-400 dark:text-gray-500 uppercase tracking-wider">Material</th>}
                  {visibleCols.has("reactor")  && <th className="px-4 py-3 text-[11px] font-semibold text-gray-400 dark:text-gray-500 uppercase tracking-wider whitespace-nowrap">{category.equipoLabel || "Reactor"}</th>}
                  {visibleCols.has("turno")    && <th className="px-4 py-3 text-[11px] font-semibold text-gray-400 dark:text-gray-500 uppercase tracking-wider text-center whitespace-nowrap">Turno</th>}
                  {visibleCols.has("operador") && <th className="px-4 py-3 text-[11px] font-semibold text-gray-400 dark:text-gray-500 uppercase tracking-wider whitespace-nowrap">Operador</th>}
                  {visibleCols.has("analista") && <th className="px-4 py-3 text-[11px] font-semibold text-gray-400 dark:text-gray-500 uppercase tracking-wider whitespace-nowrap">Analista</th>}
                  {visibleCols.has("estado")   && <th className="px-4 py-3 text-[11px] font-semibold text-gray-400 dark:text-gray-500 uppercase tracking-wider">Estado</th>}
                  {visibleCols.has("fase")     && <th className="px-4 py-3 text-[11px] font-semibold text-gray-400 dark:text-gray-500 uppercase tracking-wider text-center whitespace-nowrap">Etapa</th>}
                  {visibleCols.has("intentos") && <th className="px-4 py-3 text-[11px] font-semibold text-gray-400 dark:text-gray-500 uppercase tracking-wider text-center whitespace-nowrap">Intentos</th>}
                  {visibleCols.has("entrega")  && <th className="px-4 py-3 text-[11px] font-semibold text-gray-400 dark:text-gray-500 uppercase tracking-wider text-center whitespace-nowrap">Entrega</th>}
                  {visibleCols.has("analisis") && <th className="px-4 py-3 text-[11px] font-semibold text-gray-400 dark:text-gray-500 uppercase tracking-wider text-center whitespace-nowrap">Análisis</th>}
                  {visibleCols.has("resultado")    && <th className="px-4 py-3 text-[11px] font-semibold text-gray-400 dark:text-gray-500 uppercase tracking-wider text-center whitespace-nowrap">Resultado</th>}
                  {visibleCols.has("fecha")        && <th className="px-4 py-3 text-[11px] font-semibold text-gray-400 dark:text-gray-500 uppercase tracking-wider whitespace-nowrap">Fecha</th>}
                  {visibleCols.has("hora")     && <th className="px-4 py-3 text-[11px] font-semibold text-gray-400 dark:text-gray-500 uppercase tracking-wider whitespace-nowrap">Hora</th>}
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody>
                {(groupedRecientes
                  ? groupedRecientes.flatMap(({ key, latest, phases }) => {
                      const isExpanded = expandedOrders.has(key);
                      const hasMultiple = phases.length > 1;
                      return (isExpanded ? phases : [latest]).map((s, i) => ({ s, isFirst: i === 0, isExpanded, hasMultiple, key, phases }));
                    })
                  : displaySamples.map((s, idx) => ({ s, isFirst: true, isExpanded: false, hasMultiple: false, key: null, phases: [], idx }))
                ).map(({ s, isFirst, isExpanded, hasMultiple, key, phases, idx }, flatIdx) => {
                  const isPinned = pinnedIds.has(s.id);
                  const isNew = newSampleIds.has(s.id);
                  const rowNum = displaySamples.length - (idx ?? flatIdx);
                  return (
                    <tr
                      key={s.id}
                      className={`border-b border-gray-100 dark:border-gray-800/60 transition-colors cursor-pointer group ${
                        s.status === "cancelled" ? "opacity-40 grayscale" : ""
                      } ${isExpanded && !isFirst ? "bg-indigo-50/30 dark:bg-indigo-950/10 hover:bg-indigo-50 dark:hover:bg-indigo-950/20" : isNew ? "bg-emerald-50 dark:bg-emerald-950/20" : "hover:bg-indigo-50/40 dark:hover:bg-indigo-950/10"}`}
                      onClick={(e) => { if (e.target.closest("button")) return; navigate(category.samplePath(s.id)); }}
                    >
                      {visibleCols.has("num") && (
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span className="font-mono font-black text-sm text-indigo-600 dark:text-indigo-400 group-hover:text-indigo-700 dark:group-hover:text-indigo-300 transition-colors">#{s.ticket || s.id}</span>
                        </td>
                      )}
                      {visibleCols.has("orden") && (
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {groupedRecientes && isFirst && hasMultiple && (
                              <button
                                onClick={e => { e.stopPropagation(); toggleOrder(key); }}
                                className="w-5 h-5 rounded flex items-center justify-center hover:bg-indigo-100 dark:hover:bg-indigo-900/40 transition-colors flex-shrink-0"
                                title={isExpanded ? "Colapsar" : `Ver ${phases.length} etapas`}
                              >
                                <ChevronDown size={12} className={`text-indigo-500 transition-transform ${isExpanded ? "rotate-180" : ""}`} />
                              </button>
                            )}
                            <span className="font-mono font-bold text-sm text-gray-700 dark:text-gray-300 group-hover:text-gray-900 dark:group-hover:text-white transition-colors">
                              {s.codigo_orden || s.code}
                            </span>
                            {groupedRecientes && isFirst && hasMultiple && !isExpanded && (
                              <span className="text-[10px] font-bold text-indigo-400 dark:text-indigo-500 bg-indigo-50 dark:bg-indigo-900/30 border border-indigo-200 dark:border-indigo-700 rounded px-1">×{phases.length}</span>
                            )}
                            {isPinned && <Pin size={10} className="text-indigo-400 fill-indigo-400 flex-shrink-0" />}
                          </div>
                        </td>
                      )}
                      {visibleCols.has("material") && (
                        <td className="px-4 py-3 max-w-[180px]">
                          <span className="text-sm font-medium text-gray-800 dark:text-gray-200 truncate block" title={s.nombre_material || s.product_name}>
                            {s.nombre_material || s.product_name}
                          </span>
                          {s.codigo_material && (
                            <span className="text-xs text-gray-400 dark:text-gray-500 font-mono">{s.codigo_material}</span>
                          )}
                        </td>
                      )}
                      {visibleCols.has("reactor") && (
                        <td className="px-4 py-3 whitespace-nowrap">
                          {(s.nombre_reactor || s.codigo_reactor) ? (
                            <span className="text-sm font-mono font-semibold text-gray-600 dark:text-gray-300">
                              {s.nombre_reactor?.match(/\(([^)]+)\)/)?.[1] || s.codigo_reactor}
                            </span>
                          ) : <span className="text-gray-300 dark:text-gray-700">—</span>}
                        </td>
                      )}
                      {visibleCols.has("turno") && (
                        <td className="px-4 py-3 whitespace-nowrap text-center">
                          {s.grupo_turno ? (
                            <span className="inline-flex items-center justify-center px-2.5 py-1 rounded-lg bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300 font-black text-sm min-w-[2rem]">
                              {s.grupo_turno.toUpperCase()}
                            </span>
                          ) : <span className="text-gray-300 dark:text-gray-700">—</span>}
                        </td>
                      )}
                      {visibleCols.has("operador") && (
                        <td className="px-4 py-3 whitespace-nowrap">
                          {(s.nombre_empleado || s.apellido_empleado) ? (
                            <span className="text-sm font-medium text-gray-800 dark:text-gray-200 truncate block max-w-[140px]">
                              {[s.nombre_empleado?.split(" ")[0], s.apellido_empleado?.split(" ")[0]].filter(Boolean).join(" ").toLowerCase().replace(/\b\w/g, c => c.toUpperCase())}
                            </span>
                          ) : <span className="text-gray-300 dark:text-gray-700">—</span>}
                        </td>
                      )}
                      {visibleCols.has("analista") && (
                        <td className="px-4 py-3 whitespace-nowrap">
                          {s.assigned_name
                            ? <span className="text-sm text-gray-500 dark:text-gray-400 truncate block max-w-[140px]">{s.assigned_name}</span>
                            : <span className="text-gray-300 dark:text-gray-700">—</span>}
                        </td>
                      )}
                      {visibleCols.has("estado") && (
                        <td className="px-4 py-3 whitespace-nowrap">
                          <SampleStatusBadge status={s.status} />
                        </td>
                      )}
                      {visibleCols.has("fase") && (
                        <td className="px-4 py-3 whitespace-nowrap text-center">
                          <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-xs font-semibold ${
                            (s.fase || 1) > 1
                              ? "bg-blue-50 dark:bg-blue-950 border-blue-400 dark:border-blue-500 text-blue-600 dark:text-blue-300"
                              : "bg-gray-100 dark:bg-gray-800 border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-300"
                          }`}>
                            <span className={`w-1.5 h-1.5 rounded-full ${(s.fase || 1) > 1 ? "bg-blue-500" : "bg-current"}`} />
                            Etapa {s.fase || 1}
                          </span>
                        </td>
                      )}
                      {visibleCols.has("intentos") && (
                        <td className="px-4 py-3 whitespace-nowrap text-center">
                          <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-xs font-semibold ${
                            (s.attempt || 1) > 1
                              ? "bg-orange-50 dark:bg-orange-950 border-orange-400 dark:border-orange-500 text-orange-600 dark:text-orange-300"
                              : "bg-gray-100 dark:bg-gray-800 border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-300"
                          }`}>
                            <span className={`w-1.5 h-1.5 rounded-full ${(s.attempt || 1) > 1 ? "bg-orange-500" : "bg-current"}`} />
                            {s.attempt || 1}
                          </span>
                        </td>
                      )}
                      {visibleCols.has("entrega") && (
                        <td className="px-4 py-3 whitespace-nowrap text-center">
                          <StepCell steps={s.steps} stepName="Entrega" />
                        </td>
                      )}
                      {visibleCols.has("analisis") && (
                        <td className="px-4 py-3 whitespace-nowrap text-center">
                          <StepCell steps={s.steps} stepName="Análisis" />
                        </td>
                      )}
                      {visibleCols.has("resultado") && (
                        <td className="px-4 py-3 whitespace-nowrap text-center">
                          <StepCell steps={s.steps} stepName="Resultado" />
                        </td>
                      )}
                      {visibleCols.has("fecha") && (
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span className="text-sm font-medium text-gray-600 dark:text-gray-400">{fmtDate(s.created_at)}</span>
                        </td>
                      )}
                      {visibleCols.has("hora") && (
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span className="text-xs text-gray-400 dark:text-gray-600 font-mono">{fmtTime(s.created_at)}</span>
                        </td>
                      )}

                      {/* Acciones */}
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="flex items-center gap-1">
                          {s.status !== "cancelled" && (
                            <>
                              <button
                                type="button"
                                onClick={(e) => { e.stopPropagation(); setChatSample(s); }}
                                className={`relative p-1.5 rounded-lg transition-all ${
                                  (unreadChat[s.id] || 0) > 0
                                    ? "bg-red-100 dark:bg-red-900/40 text-red-600 dark:text-red-400"
                                    : "text-gray-400 dark:text-gray-500 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 hover:text-indigo-500"
                                }`}
                              >
                                <MessageSquare size={13} />
                                {(unreadChat[s.id] || 0) > 0 && (
                                  <span className="absolute -top-1 -right-1 w-3.5 h-3.5 bg-red-500 text-white text-[8px] font-bold rounded-full flex items-center justify-center leading-none">
                                    {unreadChat[s.id] > 9 ? "9+" : unreadChat[s.id]}
                                  </span>
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={(e) => { e.stopPropagation(); togglePin(s.id); }}
                                className={`p-1.5 rounded-lg transition-all ${
                                  isPinned
                                    ? "text-indigo-600 dark:text-indigo-400"
                                    : "text-gray-400 dark:text-gray-500 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 hover:text-indigo-500"
                                }`}
                              >
                                <Pin size={13} className={isPinned ? "fill-current" : ""} />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}




      {reassignMode && myReassignable.length > 0 && (
        <ReassignModal
          mode={reassignMode}
          samples={myReassignable}
          analysts={reassignAnalysts}
          currentUserId={Number(analystId)}
          onClose={() => setReassignMode(null)}
          onDone={(result) => {
            const n = result.reassigned;
            const msg = result.unassigned
              ? `${n} ticket${n === 1 ? "" : "s"} soltado${n === 1 ? "" : "s"} al dashboard (sin asignar)`
              : `${n} ticket${n === 1 ? "" : "s"} reasignado${n === 1 ? "" : "s"} a ${shortPersonName(result.to_analyst_name)}`;
            addToast("success", msg);
            fetchSamples({ silent: true });
          }}
        />
      )}

      {chatSample && (
        <>
          <div className="fixed inset-0 bg-black/20 dark:bg-black/50 z-40" onClick={() => setChatSample(null)} aria-hidden />
          <div className="fixed right-0 top-0 bottom-0 w-full max-w-sm z-50 p-4 flex flex-col pointer-events-none" style={{ paddingBottom: "calc(1rem + var(--osk-height, 0px))" }}>
            <div className="pointer-events-auto flex-1 min-h-0">
              <ChatPanel
                sampleId={chatSample.id}
                sampleCode={chatSample.codigo_orden || chatSample.code}
                senderName={user?.name?.split(" ").slice(0, 2).join(" ") || "Analista"}
                senderRole={user?.role === "admin" ? "analyst" : (user?.role || "analyst")}
                onClose={() => setChatSample(null)}
                onRead={markChatRead}
              />
            </div>
          </div>
        </>
      )}
    </div>
  );
}
