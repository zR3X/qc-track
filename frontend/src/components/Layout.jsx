import { useState, useEffect } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { NavActionsProvider, useNavActions } from "../context/NavActionsContext";
import { LayoutDashboard, Settings, LogOut, ChevronRight, BarChart2, Menu, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import axios from "axios";
import { shortPersonName } from "../utils/personName";
import { getSocket } from "../lib/socket";
import AnalystShiftGuard from "./AnalystShiftGuard";
import { groupLabel } from "../lib/analyst-shifts";

function getPageTitle(pathname, analysts) {
  if (pathname === "/dashboard") return "Dashboard";
  if (pathname === "/analytics") return "Analítica";
  if (pathname === "/admin") return "Administración";
  if (pathname.startsWith("/dashboard/")) {
    const analystId = pathname.split("/")[2];
    const analyst = analysts.find(a => String(a.id) === analystId);
    return analyst ? analyst.name : "Dashboard";
  }
  if (pathname.startsWith("/samples/") && pathname.endsWith("/history")) return "Historial";
  if (pathname.startsWith("/samples/")) return "Detalle de muestra";
  return "QC Track";
}

function initials(name = "") {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function LayoutInner({ children }) {
  const { user, logout } = useAuth();
  const { navActions, navCenter, navLeading } = useNavActions();
  const location = useLocation();
  const navigate = useNavigate();
  const [analysts, setAnalysts] = useState([]);
  const [activeTickets, setActiveTickets] = useState(0);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => {
    try { return localStorage.getItem("qc_sidebar_collapsed") === "true"; }
    catch { return false; }
  });

  const toggleCollapsed = () => setCollapsed(v => {
    const next = !v;
    try { localStorage.setItem("qc_sidebar_collapsed", String(next)); } catch {}
    return next;
  });

  // Cierra sidebar al navegar en móvil
  useEffect(() => { setSidebarOpen(false); }, [location.pathname]);

  // Contadores del sidebar: carga inicial + actualización por eventos Socket.IO (sin polling)
  useEffect(() => {
    if (!["admin", "analyst"].includes(user?.role)) {
      setAnalysts([]);
      setActiveTickets(0);
      return;
    }
    let cancelled = false;
    let debounceTimer = null;

    const load = async () => {
      try {
        const [analystsRes, samplesRes] = await Promise.all([
          axios.get("/api/users/analysts"),
          axios.get("/api/samples").catch(() => ({ data: [] })),
        ]);
        if (cancelled) return;

        const samples = samplesRes.data || [];
        const counts = {};
        let tickets = 0;
        for (const s of samples) {
          if (!["pending", "in_progress", "rejected"].includes(s.status)) continue;
          // Dashboard: solo los disponibles (sin analista), igual que su pestaña Activas
          if (s.assigned_to == null) {
            tickets += 1;
          } else {
            const key = String(s.assigned_to);
            counts[key] = (counts[key] || 0) + 1;
          }
        }
        setActiveTickets(tickets);

        // Tickets abiertos del analista (pendiente, en proceso y rechazado): igual que la pestaña Activas de su página
        setAnalysts(
          (analystsRes.data || []).map(a => ({
            ...a,
            name: shortPersonName(a.name),
            active_count: Math.max(Number(a.active_count) || 0, counts[String(a.id)] || 0),
          }))
        );
      } catch {
        if (!cancelled) {
          setAnalysts([]);
          setActiveTickets(0);
        }
      }
    };

    const scheduleReload = () => {
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        if (!cancelled) load();
      }, 300);
    };

    // Los mensajes de chat no cambian estos contadores
    const onDisplayChanged = (payload) => {
      if (payload?.type === "chat" || payload?.type === "chat-read") return;
      scheduleReload();
    };

    load();

    const socket = getSocket();
    const events = [
      "new-sample",
      "sample-status-changed",
      "sample-steps-updated",
      "sample-dismissed",
      "sample-restored",
      "sample-assigned",
      "sample-deleted",
    ];
    for (const ev of events) socket.on(ev, scheduleReload);
    socket.on("display-changed", onDisplayChanged);

    return () => {
      cancelled = true;
      clearTimeout(debounceTimer);
      for (const ev of events) socket.off(ev, scheduleReload);
      socket.off("display-changed", onDisplayChanged);
    };
  }, [user?.role]);


  const handleLogout = () => { logout(); navigate("/login"); };

  const pageTitle = getPageTitle(location.pathname, analysts);
  const displayName = shortPersonName(user?.name);
  const isAnalystPage = location.pathname.startsWith("/dashboard/") && location.pathname.split("/").length === 3;
  const totalActive = analysts.reduce((n, a) => n + (Number(a.active_count) || 0), 0);

  // Tu perfil siempre primero; el resto debajo (mismo estilo)
  const sortedAnalysts = (() => {
    if (user?.role !== "analyst" || !user?.id) return analysts;
    const me = analysts.find(a => Number(a.id) === Number(user.id));
    if (!me) return analysts;
    return [me, ...analysts.filter(a => Number(a.id) !== Number(me.id))];
  })();

  const navItem = (active) =>
    `relative flex items-center rounded-xl transition-all duration-150 ${
      active
        ? "bg-indigo-500 text-white shadow-sm shadow-indigo-900/40"
        : "text-slate-300 hover:bg-white/10 hover:text-white"
    }`;

  return (
    <div className="flex h-screen overflow-hidden" style={{ backgroundColor: "#161E34" }}>
      {/* Mobile backdrop */}
      {sidebarOpen && (
        <div className="fixed inset-0 bg-black/40 z-30 lg:hidden" onClick={() => setSidebarOpen(false)} />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 lg:relative lg:z-auto flex-shrink-0 border-r border-white/10 flex flex-col transform transition-all duration-200 ease-in-out
        ${sidebarOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"}
        ${collapsed ? "w-14" : "w-[15.5rem]"}`}
        style={{ backgroundColor: "#161E34" }}
      >

        {/* Brand */}
        <div className={`h-14 flex items-center flex-shrink-0 border-b border-white/10 ${collapsed ? "justify-center px-0" : "px-4"}`}>
          {collapsed
            ? <div className="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0" style={{ backgroundColor: "#00AE8E" }}>
                <span className="text-white font-black text-base leading-none">K</span>
              </div>
            : <img src="/LogoKao.png" alt="KAO" className="h-8 w-auto flex-shrink-0" />
          }
        </div>

        {/* Nav */}
        <nav className={`flex-1 overflow-y-auto scrollbar-thin ${collapsed ? "p-1.5 space-y-1" : "px-2.5 py-3 space-y-0.5"}`}>
          {!collapsed && (
            <p className="px-2.5 mb-1.5 text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400">
              Principal
            </p>
          )}

          <Link to="/dashboard" title={activeTickets > 0 ? `Dashboard · ${activeTickets} ticket${activeTickets === 1 ? "" : "s"} sin tomar` : "Dashboard"}
            className={`${navItem(location.pathname === "/dashboard")} ${collapsed ? "justify-center px-0 py-2.5" : "gap-2.5 px-2.5 py-2.5"}`}
          >
            <span className="relative flex-shrink-0">
              <LayoutDashboard size={18} className="opacity-90" />
              {collapsed && activeTickets > 0 && (
                <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-indigo-500 text-white text-[9px] font-bold flex items-center justify-center leading-none ring-2 ring-[#161E34]">
                  {activeTickets > 99 ? "99+" : activeTickets}
                </span>
              )}
            </span>
            {!collapsed && (
              <>
                <span className="flex-1 text-sm font-semibold tracking-tight">Dashboard</span>
                {activeTickets > 0 && (
                  <span className={`flex-shrink-0 min-w-[22px] h-5 px-1.5 rounded-md text-[11px] font-bold flex items-center justify-center tabular-nums
                    ${location.pathname === "/dashboard"
                      ? "bg-white/25 text-white"
                      : "bg-indigo-500 text-white"}`}>
                    {activeTickets > 99 ? "99+" : activeTickets}
                  </span>
                )}
              </>
            )}
          </Link>

          {sortedAnalysts.length > 0 && (
            <div className={collapsed ? "pt-1 space-y-1" : "pt-4"}>
              {!collapsed && (
                <div className="px-2.5 mb-1.5 flex items-center justify-between gap-2">
                  <p className="text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400">
                    Analistas
                  </p>
                  {totalActive > 0 && (
                    <span className="text-[10px] font-bold tabular-nums text-indigo-300">
                      {totalActive} activas
                    </span>
                  )}
                </div>
              )}

              <div className={collapsed ? "space-y-1" : "space-y-0.5"}>
                {sortedAnalysts.map(a => {
                  const to = `/dashboard/${a.id}`;
                  const active = location.pathname === to;
                  const pending = Number(a.active_count) || 0;
                  return (
                    <Link
                      key={a.id}
                      to={to}
                      title={pending > 0 ? `${a.name} · ${pending} ticket${pending === 1 ? "" : "s"} asignado${pending === 1 ? "" : "s"}` : a.name}
                      className={`relative flex items-center rounded-xl transition-all duration-150
                        ${collapsed ? "justify-center px-0 py-1.5" : "gap-2.5 px-2 py-2"}
                        ${active
                          ? collapsed
                            ? "text-white"
                            : "bg-white/10 text-white ring-1 ring-white/15"
                          : "text-slate-300 hover:bg-white/10 hover:text-white"}`}
                    >
                      {active && !collapsed && (
                        <span className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-5 rounded-r-full bg-indigo-400" />
                      )}
                      <span className={`relative flex-shrink-0 w-8 h-8 rounded-lg flex items-center justify-center text-[11px] font-bold tracking-tight
                        ${active
                          ? collapsed
                            ? "bg-white text-indigo-600 ring-2 ring-indigo-500"
                            : "bg-indigo-500 text-white"
                          : pending > 0
                            ? "bg-indigo-500/25 text-indigo-200"
                            : "bg-white/10 text-slate-300"}`}>
                        {initials(a.name)}
                        {collapsed && pending > 0 && !active && (
                          <span className="absolute -top-1 -right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-indigo-500 text-white text-[9px] font-bold flex items-center justify-center leading-none ring-2 ring-[#161E34]">
                            {pending > 99 ? "99+" : pending}
                          </span>
                        )}
                        {collapsed && pending > 0 && active && (
                          <span className="absolute -top-1 -right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-indigo-600 text-white text-[9px] font-bold flex items-center justify-center leading-none ring-2 ring-[#161E34]">
                            {pending > 99 ? "99+" : pending}
                          </span>
                        )}
                      </span>
                      {!collapsed && (
                        <>
                          <span className="min-w-0 flex-1">
                            <span className={`block text-[13px] truncate leading-tight ${active ? "font-semibold" : "font-medium"}`}>
                              {a.name}
                            </span>
                            <span className={`block text-[10px] mt-0.5 tabular-nums ${
                              pending > 0
                                ? "text-indigo-300 font-medium"
                                : "text-slate-500"
                            }`}>
                              {pending > 0
                                ? `${pending} ticket${pending === 1 ? "" : "s"} asignado${pending === 1 ? "" : "s"}`
                                : "Sin tickets"}
                            </span>
                          </span>
                          {pending > 0 && (
                            <span className="flex-shrink-0 min-w-[22px] h-5 px-1.5 rounded-md text-[11px] font-bold flex items-center justify-center tabular-nums bg-indigo-500 text-white">
                              {pending > 99 ? "99+" : pending}
                            </span>
                          )}
                        </>
                      )}
                    </Link>
                  );
                })}
              </div>
            </div>
          )}

          {user?.role === "admin" && (
            <div className={collapsed ? "pt-1 space-y-1" : "pt-4 space-y-0.5"}>
              {!collapsed && (
                <p className="px-2.5 mb-1.5 text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400">
                  Sistema
                </p>
              )}
              <Link to="/analytics" title="Analítica"
                className={`${navItem(location.pathname === "/analytics")} ${collapsed ? "justify-center px-0 py-2.5" : "gap-2.5 px-2.5 py-2.5"}`}
              >
                <BarChart2 size={18} className="flex-shrink-0 opacity-90" />
                {!collapsed && <span className="text-sm font-semibold tracking-tight">Analítica</span>}
              </Link>
              <Link to="/admin" title="Administración"
                className={`${navItem(location.pathname === "/admin")} ${collapsed ? "justify-center px-0 py-2.5" : "gap-2.5 px-2.5 py-2.5"}`}
              >
                <Settings size={18} className="flex-shrink-0 opacity-90" />
                {!collapsed && <span className="text-sm font-semibold tracking-tight">Administración</span>}
              </Link>
            </div>
          )}
        </nav>

        {/* Footer: collapse */}
        <div className={`flex-shrink-0 border-t border-white/10 ${collapsed ? "p-1.5" : "p-2.5"}`}>
          <button
            onClick={toggleCollapsed}
            title={collapsed ? "Expandir menú" : "Colapsar menú"}
            className={`w-full flex items-center rounded-xl text-slate-400 hover:bg-white/10 hover:text-white transition-all
              ${collapsed ? "justify-center py-2.5" : "gap-2.5 px-2.5 py-2"}`}
          >
            {collapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
            {!collapsed && <span className="text-xs font-medium">Colapsar menú</span>}
          </button>
        </div>
      </aside>

      {/* Main area */}
      <div className="relative flex-1 flex flex-col overflow-hidden">
        <img
          src="/bk-analyst.png"
          alt=""
          className="pointer-events-none absolute inset-0 w-full h-full object-cover object-center"
          width={1672}
          height={941}
          decoding="async"
        />
        <div className="relative z-10 flex-1 flex flex-col overflow-hidden bg-transparent">
        {/* Top navbar */}
        <header className="relative z-30 h-14 flex-shrink-0 bg-white/70 border-b border-gray-200/70 flex items-center gap-2 px-3 sm:px-5 shadow-sm backdrop-blur-sm">
          {/* Hamburger (mobile only) */}
          <button onClick={() => setSidebarOpen(v => !v)}
            className="lg:hidden p-2 rounded-lg text-gray-400 hover:text-gray-700 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-gray-800 transition-all flex-shrink-0">
            <Menu size={18} />
          </button>

          {/* Acciones al inicio (ej. Atrás en detalle) */}
          {navLeading && (
            <div className="flex items-center flex-shrink-0">
              {navLeading}
            </div>
          )}

          {/* Page title / breadcrumb */}
          <div className="flex items-center gap-2 min-w-0 shrink max-w-[38%] sm:max-w-[45%]">
            {isAnalystPage && (
              <>
                <span className="text-sm text-gray-400 dark:text-gray-500 hidden sm:block">Dashboard</span>
                <ChevronRight size={14} className="text-gray-300 dark:text-gray-700 flex-shrink-0 hidden sm:block" />
              </>
            )}
            <h1 className="text-sm font-semibold text-gray-900 dark:text-white truncate">{pageTitle}</h1>
          </div>

          {/* Centro: búsqueda inyectada por página (Dashboard, Admin, etc.) */}
          <div className="flex-1 flex justify-center min-w-0 px-1">
            {navCenter && (
              <div className="w-full max-w-2xl relative">
                {navCenter}
              </div>
            )}
          </div>

          {/* Right: theme + user + logout */}
          <div className="flex items-center gap-1 flex-shrink-0">
            {/* Page-injected actions (e.g. Dashboard refresh, notifications) */}
            {navActions && (
              <>
                {navActions}
                <div className="w-px h-5 bg-gray-200 dark:bg-gray-700 mx-1" />
              </>
            )}

            {/* User info */}
            <div className="flex items-center gap-2.5 px-2">
              <div className="w-7 h-7 rounded-full bg-indigo-600 flex items-center justify-center flex-shrink-0 text-xs font-bold text-white">
                {displayName?.[0]?.toUpperCase() || "?"}
              </div>
              <div className="hidden sm:block leading-tight">
                <p className="text-xs font-semibold text-gray-900 dark:text-white">{displayName}</p>
                <p className="text-[10px] text-gray-400 dark:text-gray-500 capitalize">
                  {user?.role}
                  {user?.role === "analyst" && (user?.analyst_group || user?.analyst_shift)
                    ? ` · ${[user.analyst_group ? groupLabel(user.analyst_group) : null, user.analyst_shift].filter(Boolean).join(" · ")}`
                    : ""}
                </p>
              </div>
            </div>

            {/* Logout */}
            <button onClick={handleLogout}
              className="p-2 rounded-lg transition-all text-gray-400 dark:text-gray-500 hover:text-red-500 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
              title="Cerrar sesión"
            >
              <LogOut size={15} />
            </button>
          </div>
        </header>

        {/* Content */}
        <main className="flex-1 overflow-y-auto scrollbar-thin" style={{ paddingBottom: "var(--osk-height, 0px)" }}>
          {children}
        </main>
        <AnalystShiftGuard />
        </div>
      </div>
    </div>
  );
}

export default function Layout({ children }) {
  return (
    <NavActionsProvider>
      <LayoutInner>{children}</LayoutInner>
    </NavActionsProvider>
  );
}
