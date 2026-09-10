import { useState, useEffect } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import { NavActionsProvider, useNavActions } from "../context/NavActionsContext";
import { LayoutDashboard, Settings, LogOut, Sun, Moon, ChevronRight, BarChart2, Menu, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import axios from "axios";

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
  const { dark, toggle } = useTheme();
  const { navActions, navCenter } = useNavActions();
  const location = useLocation();
  const navigate = useNavigate();
  const [analysts, setAnalysts] = useState([]);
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

  useEffect(() => {
    if (!["admin", "analyst"].includes(user?.role)) { setAnalysts([]); return; }
    let cancelled = false;

    const load = async () => {
      try {
        const [analystsRes, samplesRes] = await Promise.all([
          axios.get("/api/users/analysts"),
          axios.get("/api/samples").catch(() => ({ data: [] })),
        ]);
        if (cancelled) return;

        const counts = {};
        for (const s of samplesRes.data || []) {
          if (
            (s.status === "pending" || s.status === "in_progress") &&
            s.assigned_to != null
          ) {
            const key = String(s.assigned_to);
            counts[key] = (counts[key] || 0) + 1;
          }
        }

        setAnalysts(
          (analystsRes.data || []).map(a => ({
            ...a,
            active_count: Number(a.active_count) || counts[String(a.id)] || 0,
          }))
        );
      } catch {
        if (!cancelled) setAnalysts([]);
      }
    };

    load();
    const interval = setInterval(load, 20000);
    return () => { cancelled = true; clearInterval(interval); };
  }, [user?.role, location.pathname]);


  const handleLogout = () => { logout(); navigate("/login"); };

  const pageTitle = getPageTitle(location.pathname, analysts);
  const isAnalystPage = location.pathname.startsWith("/dashboard/") && location.pathname.split("/").length === 3;
  const totalActive = analysts.reduce((n, a) => n + (Number(a.active_count) || 0), 0);

  const navItem = (active) =>
    `relative flex items-center rounded-xl transition-all duration-150 ${
      active
        ? "bg-indigo-600 text-white shadow-sm shadow-indigo-600/25"
        : "text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800/80 hover:text-gray-900 dark:hover:text-white"
    }`;

  return (
    <div className="flex h-screen bg-slate-50 dark:bg-gray-950 overflow-hidden">
      {/* Mobile backdrop */}
      {sidebarOpen && (
        <div className="fixed inset-0 bg-black/40 z-30 lg:hidden" onClick={() => setSidebarOpen(false)} />
      )}

      {/* Sidebar */}
      <aside className={`fixed inset-y-0 left-0 z-40 lg:relative lg:z-auto flex-shrink-0 bg-white dark:bg-gray-900 border-r border-gray-200/80 dark:border-gray-800 flex flex-col transform transition-all duration-200 ease-in-out
        ${sidebarOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"}
        ${collapsed ? "w-14" : "w-[15.5rem]"}`}>

        {/* Brand */}
        <div className={`h-14 flex items-center flex-shrink-0 border-b border-gray-100 dark:border-gray-800/80 ${collapsed ? "justify-center px-0" : "px-4"}`}>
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
            <p className="px-2.5 mb-1.5 text-[10px] font-bold uppercase tracking-[0.08em] text-gray-400 dark:text-gray-500">
              Principal
            </p>
          )}

          <Link to="/dashboard" title="Dashboard"
            className={`${navItem(location.pathname === "/dashboard")} ${collapsed ? "justify-center px-0 py-2.5" : "gap-2.5 px-2.5 py-2.5"}`}
          >
            <LayoutDashboard size={18} className="flex-shrink-0 opacity-90" />
            {!collapsed && <span className="flex-1 text-sm font-semibold tracking-tight">Dashboard</span>}
          </Link>

          {analysts.length > 0 && (
            <div className={collapsed ? "pt-1 space-y-1" : "pt-4"}>
              {!collapsed && (
                <div className="px-2.5 mb-1.5 flex items-center justify-between gap-2">
                  <p className="text-[10px] font-bold uppercase tracking-[0.08em] text-gray-400 dark:text-gray-500">
                    Analistas
                  </p>
                  {totalActive > 0 && (
                    <span className="text-[10px] font-bold tabular-nums text-indigo-600 dark:text-indigo-400">
                      {totalActive} activas
                    </span>
                  )}
                </div>
              )}

              <div className={collapsed ? "space-y-1" : "space-y-0.5"}>
                {analysts.map(a => {
                  const to = `/dashboard/${a.id}`;
                  const active = location.pathname === to;
                  const pending = Number(a.active_count) || 0;
                  return (
                    <Link
                      key={a.id}
                      to={to}
                      title={pending > 0 ? `${a.name} · ${pending} en proceso` : a.name}
                      className={`relative flex items-center rounded-xl transition-all duration-150
                        ${collapsed ? "justify-center px-0 py-2" : "gap-2.5 px-2 py-2"}
                        ${active
                          ? "bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 ring-1 ring-indigo-200/80 dark:ring-indigo-800/60"
                          : "text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-800/70 hover:text-gray-900 dark:hover:text-gray-200"}`}
                    >
                      {active && !collapsed && (
                        <span className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-5 rounded-r-full bg-indigo-600" />
                      )}
                      <span className={`relative flex-shrink-0 w-8 h-8 rounded-lg flex items-center justify-center text-[11px] font-bold tracking-tight
                        ${active
                          ? "bg-indigo-600 text-white"
                          : pending > 0
                            ? "bg-indigo-100 dark:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300"
                            : "bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400"}`}>
                        {initials(a.name)}
                        {collapsed && pending > 0 && (
                          <span className="absolute -top-1 -right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-indigo-600 text-white text-[9px] font-bold flex items-center justify-center leading-none ring-2 ring-white dark:ring-gray-900">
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
                                ? "text-indigo-600/80 dark:text-indigo-400/80 font-medium"
                                : "text-gray-400 dark:text-gray-500"
                            }`}>
                              {pending > 0
                                ? `${pending} pendiente${pending === 1 ? "" : "s"}`
                                : "Sin pendientes"}
                            </span>
                          </span>
                          {pending > 0 && (
                            <span className="flex-shrink-0 min-w-[22px] h-5 px-1.5 rounded-md text-[11px] font-bold flex items-center justify-center tabular-nums bg-indigo-600 text-white">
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
                <p className="px-2.5 mb-1.5 text-[10px] font-bold uppercase tracking-[0.08em] text-gray-400 dark:text-gray-500">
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
        <div className={`flex-shrink-0 border-t border-gray-100 dark:border-gray-800/80 ${collapsed ? "p-1.5" : "p-2.5"}`}>
          <button
            onClick={toggleCollapsed}
            title={collapsed ? "Expandir menú" : "Colapsar menú"}
            className={`w-full flex items-center rounded-xl text-gray-400 dark:text-gray-500 hover:bg-gray-50 dark:hover:bg-gray-800 hover:text-gray-700 dark:hover:text-gray-300 transition-all
              ${collapsed ? "justify-center py-2.5" : "gap-2.5 px-2.5 py-2"}`}
          >
            {collapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
            {!collapsed && <span className="text-xs font-medium">Colapsar menú</span>}
          </button>
        </div>
      </aside>

      {/* Main area */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Top navbar */}
        <header className="h-14 flex-shrink-0 bg-white dark:bg-gray-900 border-b border-gray-200 dark:border-gray-800 flex items-center gap-2 px-3 sm:px-5 shadow-sm dark:shadow-none">
          {/* Hamburger (mobile only) */}
          <button onClick={() => setSidebarOpen(v => !v)}
            className="lg:hidden p-2 rounded-lg text-gray-400 hover:text-gray-700 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-gray-800 transition-all flex-shrink-0">
            <Menu size={18} />
          </button>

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

            {/* Theme toggle */}
            <button onClick={toggle}
              className="p-2 rounded-lg transition-all text-gray-400 dark:text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800 hover:text-gray-700 dark:hover:text-gray-300"
              title={dark ? "Modo claro" : "Modo oscuro"}
            >
              {dark
                ? <Sun size={16} className="text-amber-400" />
                : <Moon size={16} className="text-indigo-500" />
              }
            </button>

            <div className="w-px h-5 bg-gray-200 dark:bg-gray-700 mx-1" />

            {/* User info */}
            <div className="flex items-center gap-2.5 px-2">
              <div className="w-7 h-7 rounded-full bg-indigo-600 flex items-center justify-center flex-shrink-0 text-xs font-bold text-white">
                {user?.name?.[0]?.toUpperCase()}
              </div>
              <div className="hidden sm:block leading-tight">
                <p className="text-xs font-semibold text-gray-900 dark:text-white">{user?.name}</p>
                <p className="text-[10px] text-gray-400 dark:text-gray-500 capitalize">{user?.role}</p>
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
        <main className="flex-1 overflow-y-auto scrollbar-thin">
          {children}
        </main>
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
