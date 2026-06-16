import { useEffect, useMemo, useState, useCallback } from "react";
import { Link } from "react-router-dom";
import axios from "axios";
import { FlaskConical, ArrowLeft, History, LogIn, ChevronDown, Package, Sun, Moon, RotateCcw, X } from "lucide-react";
import SampleStatusBadge from "../components/SampleStatusBadge";
import SearchBar from "../components/SearchBar";
import { fmtDate, fmtTime } from "../utils/date";
import { useTheme } from "../context/ThemeContext";

const AUTO_HIDE_AFTER_HOURS = 24;

function sortByDateDesc(items) {
  return [...items].sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
}

function isOlderThan24h(dateValue) {
  if (!dateValue) return false;
  const t = new Date(dateValue).getTime();
  if (Number.isNaN(t)) return false;
  return Date.now() - t >= AUTO_HIDE_AFTER_HOURS * 60 * 60 * 1000;
}

function getClosureInfo(sample) {
  if (sample?.approved_at) {
    return {
      label: "Confirmada",
      classes: "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800",
    };
  }
  const stalePending = sample?.approval_pending && isOlderThan24h(sample.updated_at || sample.created_at);
  if (stalePending) {
    return {
      label: "Expirada",
      classes: "bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800",
    };
  }
  return {
    label: "Abierta",
    classes: "bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400 border-gray-200 dark:border-gray-700",
  };
}

function DetailModal({ sample, onClose }) {
  const closure = getClosureInfo(sample);
  return (
    <div
      className="fixed inset-0 bg-black/40 dark:bg-black/70 z-50 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl shadow-2xl overflow-hidden"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-gray-100 dark:border-gray-800 flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="flex-shrink-0 w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-100 dark:border-indigo-800 flex items-center justify-center">
              <FlaskConical size={15} className="text-indigo-500 dark:text-indigo-400" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 mb-0.5">
                <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400 text-sm">
                  {sample.codigo_orden || sample.code}
                </span>
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-900/40 text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-700">
                  Fase {sample.fase || 1}
                </span>
              </div>
              <p className="text-sm font-semibold text-gray-900 dark:text-white truncate">
                {sample.nombre_material || sample.product_name}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="flex-shrink-0 w-8 h-8 flex items-center justify-center rounded-lg text-gray-400 hover:text-gray-700 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
          >
            <X size={15} />
          </button>
        </div>

        {/* Badges */}
        <div className="px-5 pt-4 flex items-center gap-2 flex-wrap">
          <SampleStatusBadge status={sample.status} />
          <span className={`inline-flex items-center px-2 py-1 rounded-lg border text-[11px] font-semibold ${closure.classes}`}>
            {closure.label}
          </span>
        </div>

        {/* Grid */}
        <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-2">
          <div className="bg-gray-50 dark:bg-gray-800/60 rounded-xl px-3.5 py-2.5">
            <p className="text-[10px] font-semibold text-gray-400 dark:text-gray-500 uppercase tracking-wide mb-0.5">Fecha registro</p>
            <p className="text-sm font-semibold text-gray-800 dark:text-gray-100">
              {fmtDate(sample.created_at)} · {fmtTime(sample.created_at)}
            </p>
          </div>
          <div className="bg-gray-50 dark:bg-gray-800/60 rounded-xl px-3.5 py-2.5">
            <p className="text-[10px] font-semibold text-gray-400 dark:text-gray-500 uppercase tracking-wide mb-0.5">Última actualización</p>
            <p className="text-sm font-semibold text-gray-800 dark:text-gray-100">
              {fmtDate(sample.updated_at || sample.created_at)} · {fmtTime(sample.updated_at || sample.created_at)}
            </p>
          </div>
          <div className="bg-gray-50 dark:bg-gray-800/60 rounded-xl px-3.5 py-2.5">
            <p className="text-[10px] font-semibold text-gray-400 dark:text-gray-500 uppercase tracking-wide mb-0.5">Turno</p>
            <p className="text-sm font-semibold text-gray-800 dark:text-gray-100">{sample.grupo_turno || "—"}</p>
          </div>
          <div className="bg-gray-50 dark:bg-gray-800/60 rounded-xl px-3.5 py-2.5">
            <p className="text-[10px] font-semibold text-gray-400 dark:text-gray-500 uppercase tracking-wide mb-0.5">N° empleado</p>
            <p className="text-sm font-semibold text-gray-800 dark:text-gray-100">
              {sample.numero_empleado ? `#${sample.numero_empleado}` : "—"}
            </p>
          </div>
          <div className="bg-gray-50 dark:bg-gray-800/60 rounded-xl px-3.5 py-2.5">
            <p className="text-[10px] font-semibold text-gray-400 dark:text-gray-500 uppercase tracking-wide mb-0.5">Operador</p>
            <p className="text-sm font-semibold text-gray-800 dark:text-gray-100">
              {[sample.nombre_empleado?.split(" ")[0], sample.apellido_empleado?.split(" ")[0]].filter(Boolean).join(" ") || "—"}
            </p>
          </div>
          <div className="bg-gray-50 dark:bg-gray-800/60 rounded-xl px-3.5 py-2.5">
            <p className="text-[10px] font-semibold text-gray-400 dark:text-gray-500 uppercase tracking-wide mb-0.5">Planta</p>
            <p className="text-sm font-semibold text-gray-800 dark:text-gray-100">{sample.planta || "—"}</p>
          </div>
          {(sample.nombre_reactor || sample.codigo_reactor) && (
            <div className="bg-gray-50 dark:bg-gray-800/60 rounded-xl px-3.5 py-2.5 sm:col-span-2">
              <p className="text-[10px] font-semibold text-gray-400 dark:text-gray-500 uppercase tracking-wide mb-0.5">Reactor</p>
              <p className="text-sm font-semibold text-gray-800 dark:text-gray-100">
                {sample.nombre_reactor || sample.codigo_reactor}
              </p>
            </div>
          )}
        </div>

        {sample.comentarios && (
          <div className="px-5 pb-5">
            <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 rounded-xl px-4 py-3">
              <p className="text-[10px] font-semibold text-amber-700 dark:text-amber-400 uppercase tracking-wide mb-1">Comentarios del operador</p>
              <p className="text-sm text-gray-700 dark:text-gray-300">{sample.comentarios}</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function PublicHistory() {
  const [samples, setSamples] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedSample, setSelectedSample] = useState(null);
  const [expandedOrders, setExpandedOrders] = useState(new Set());
  const [searchText, setSearchText] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [plantaFilter, setPlantaFilter] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const { dark, toggle } = useTheme();

  const [dismissedIds, setDismissedIds] = useState(() => {
    try { return new Set(JSON.parse(localStorage.getItem("qc_dismissed_ids") || "[]")); }
    catch { return new Set(); }
  });

  const restoreSample = useCallback((id) => {
    setDismissedIds(prev => {
      const next = new Set(prev);
      next.delete(Number(id));
      try { localStorage.setItem("qc_dismissed_ids", JSON.stringify([...next])); } catch {}
      return next;
    });
  }, []);

  const handleFilterChange = useCallback((filters) => {
    setSearchText(typeof filters.search === "string" ? filters.search : "");
    setStatusFilter(filters.status || "all");
    setPlantaFilter(filters.planta || "");
    if (Object.prototype.hasOwnProperty.call(filters, "dateFrom")) setDateFrom(filters.dateFrom || "");
    if (Object.prototype.hasOwnProperty.call(filters, "dateTo")) setDateTo(filters.dateTo || "");
  }, []);

  useEffect(() => {
    axios.get("/api/samples/public")
      .then(r => setSamples(Array.isArray(r.data) ? r.data : []))
      .catch(() => setSamples([]))
      .finally(() => setLoading(false));
  }, []);

  const sorted = useMemo(() => sortByDateDesc(samples), [samples]);

  const grouped = useMemo(() => {
    const map = new Map();
    for (const s of sorted) {
      const key = s.codigo_orden || s.code || s.id;
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(s);
    }
    return Array.from(map.entries()).map(([key, phases]) => ({
      key,
      latest: phases[0],
      phases,
    }));
  }, [sorted]);

  const filteredGrouped = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    const planta = plantaFilter.trim().toUpperCase();
    const df = dateFrom ? new Date(dateFrom + "T00:00:00") : null;
    const dt = dateTo   ? new Date(dateTo   + "T23:59:59") : null;

    return grouped.filter(({ phases }) =>
      phases.some(s => {
        if (q) {
          const hay = [s.codigo_orden, s.code, s.nombre_material, s.product_name, s.codigo_material]
            .filter(Boolean).join(" ").toLowerCase();
          if (!hay.includes(q)) return false;
        }
        if (statusFilter && statusFilter !== "all" && s.status !== statusFilter) return false;
        if (planta && (s.planta || "").toUpperCase() !== planta) return false;
        if (df || dt) {
          const created = s.created_at ? new Date(s.created_at) : null;
          if (!created) return false;
          if (df && created < df) return false;
          if (dt && created > dt) return false;
        }
        return true;
      })
    );
  }, [grouped, searchText, statusFilter, plantaFilter, dateFrom, dateTo]);

  const toggleOrder = key => {
    setExpandedOrders(prev => {
      const next = new Set(prev);
      next.has(key) ? next.delete(key) : next.add(key);
      return next;
    });
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-gray-950 flex flex-col">
      {/* Header */}
      <header className="bg-white dark:bg-gray-900 border-b border-gray-200 dark:border-gray-800 sticky top-0 z-20 shadow-sm dark:shadow-none">
        <div className="w-full px-4 h-14 flex items-center justify-between gap-4">

          {/* Left: brand + page badge */}
          <div className="flex items-center gap-2.5 flex-shrink-0">
            <div className="w-7 h-7 bg-indigo-600 rounded-lg flex items-center justify-center">
              <FlaskConical size={14} className="text-white" />
            </div>
            <span className="font-bold text-gray-900 dark:text-white text-sm">QC Track</span>
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 px-2 py-1 rounded-lg">
              <History size={12} /> Historial
            </span>
          </div>

          {/* Center: search + filters */}
          <div className="flex-1 min-w-0 flex justify-center px-2">
            <div className="w-full max-w-2xl">
              <SearchBar
                placeholder="Buscar por orden o material…"
                onFilterChange={handleFilterChange}
                showStatusFilter
                showPlantaFilter
                showDateFilter
                persistFilters={false}
              />
            </div>
          </div>

          {/* Right: theme toggle + nav links */}
          <div className="flex items-center gap-2 flex-shrink-0">
            <button
              onClick={toggle}
              className="p-1.5 rounded-lg text-gray-400 dark:text-gray-500 hover:text-gray-700 dark:hover:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 transition-all"
            >
              {dark ? <Sun size={15} className="text-amber-400" /> : <Moon size={15} className="text-indigo-500" />}
            </button>
            <Link to="/"
              className="flex items-center gap-1.5 text-sm text-gray-500 dark:text-gray-400 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors"
              title="Volver al estado público"
            >
              <ArrowLeft size={14} />
              <span className="hidden sm:inline">Volver</span>
            </Link>
            <Link to="/login"
              className="flex items-center gap-1.5 text-sm text-gray-500 dark:text-gray-400 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors"
              title="Acceso analistas"
            >
              <LogIn size={14} />
              <span className="hidden sm:inline">Acceso analistas</span>
            </Link>
          </div>

        </div>
      </header>

      <div className="flex-1 w-full px-4 py-6 space-y-4">

        {/* Table */}
        {loading ? (
          <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl overflow-hidden animate-pulse">
            <div className="h-10 border-b border-gray-200 dark:border-gray-800" />
            {[1, 2, 3, 4, 5].map(i => (
              <div key={i} className="flex items-center gap-4 px-4 py-3 border-b border-gray-100 dark:border-gray-800 last:border-0">
                <div className="h-4 w-24 bg-gray-200 dark:bg-gray-700 rounded" />
                <div className="h-4 w-40 bg-gray-100 dark:bg-gray-800 rounded flex-1" />
                <div className="h-5 w-20 bg-gray-100 dark:bg-gray-800 rounded-full" />
              </div>
            ))}
          </div>
        ) : filteredGrouped.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 gap-3 text-center">
            <div className="w-12 h-12 rounded-2xl bg-gray-100 dark:bg-gray-800 flex items-center justify-center">
              <Package size={22} className="text-gray-400 dark:text-gray-600" />
            </div>
            <p className="text-sm font-medium text-gray-500 dark:text-gray-400">
              {searchText ? `Sin resultados para "${searchText}"` : "Sin resultados con los filtros actuales"}
            </p>
          </div>
        ) : (
          <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl overflow-hidden shadow-sm dark:shadow-none">
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead className="sticky top-0 z-10">
                  <tr className="border-b border-gray-200 dark:border-gray-800">
                    <th className="w-8" />
                    <th className="px-4 py-3 text-[11px] font-semibold text-indigo-400 dark:text-indigo-500 uppercase tracking-wider whitespace-nowrap">Ticket</th>
                    <th className="px-4 py-3 text-[11px] font-semibold text-gray-400 dark:text-gray-500 uppercase tracking-wider whitespace-nowrap">
                      Orden
                      <span className="ml-2 text-[10px] font-bold text-indigo-500 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-900/40 border border-indigo-200 dark:border-indigo-700 rounded px-1.5 py-0.5 normal-case tracking-normal">
                        {filteredGrouped.length}
                      </span>
                    </th>
                    <th className="px-4 py-3 text-[11px] font-semibold text-gray-400 dark:text-gray-500 uppercase tracking-wider text-center whitespace-nowrap">Fase</th>
                    <th className="px-4 py-3 text-[11px] font-semibold text-gray-400 dark:text-gray-500 uppercase tracking-wider">Material</th>
                    <th className="px-4 py-3 text-[11px] font-semibold text-gray-400 dark:text-gray-500 uppercase tracking-wider whitespace-nowrap">Estado</th>
                    <th className="px-4 py-3 text-[11px] font-semibold text-gray-400 dark:text-gray-500 uppercase tracking-wider whitespace-nowrap">Cierre</th>
                    <th className="px-4 py-3 text-[11px] font-semibold text-gray-400 dark:text-gray-500 uppercase tracking-wider whitespace-nowrap">Registro</th>
                    <th className="px-4 py-3 w-10" />
                  </tr>
                </thead>
                <tbody>
                  {filteredGrouped.map(({ key, latest, phases }) => {
                    const isExpanded = expandedOrders.has(key);
                    const hasMultiple = phases.length > 1;
                    const rows = isExpanded ? phases : [latest];
                    return rows.map((sample, i) => {
                      const closure = getClosureInfo(sample);
                      const isFirst = i === 0;
                      const isSubRow = isExpanded && !isFirst;
                      return (
                        <tr
                          key={sample.id}
                          className={`border-b border-gray-100 dark:border-gray-800/60 last:border-0 cursor-pointer transition-colors group ${
                            isSubRow
                              ? "bg-indigo-50/30 dark:bg-indigo-950/10 hover:bg-indigo-50/60 dark:hover:bg-indigo-950/20 border-l-2 border-l-indigo-300 dark:border-l-indigo-700"
                              : "hover:bg-indigo-50/40 dark:hover:bg-indigo-950/10"
                          }`}
                          onClick={() => setSelectedSample(sample)}
                        >
                          {/* Expand toggle */}
                          <td className="w-8 pl-3 text-center" onClick={e => e.stopPropagation()}>
                            {isFirst && hasMultiple ? (
                              <button
                                onClick={() => toggleOrder(key)}
                                className="w-6 h-6 rounded flex items-center justify-center mx-auto hover:bg-indigo-100 dark:hover:bg-indigo-900/40 transition-colors"
                                title={isExpanded ? "Colapsar" : `Ver ${phases.length} fases`}
                              >
                                <ChevronDown size={13} className={`text-indigo-500 transition-transform duration-200 ${isExpanded ? "rotate-180" : ""}`} />
                              </button>
                            ) : null}
                          </td>

                          {/* Ticket */}
                          <td className="px-4 py-3 whitespace-nowrap">
                            <span className={`font-mono font-black text-sm transition-colors ${isSubRow ? "text-indigo-400 dark:text-indigo-500 opacity-60" : "text-indigo-600 dark:text-indigo-400 group-hover:text-indigo-700 dark:group-hover:text-indigo-300"}`}>#{sample.id}</span>
                          </td>

                          {/* Orden */}
                          <td className="px-4 py-3 whitespace-nowrap">
                            <div className="flex items-center gap-1.5">
                              <span className={`font-mono font-bold text-sm group-hover:text-gray-900 dark:group-hover:text-white transition-colors ${isSubRow ? "text-gray-400 dark:text-gray-500 opacity-60" : "text-gray-700 dark:text-gray-300"}`}>
                                {sample.codigo_orden || sample.code}
                              </span>
                              {isFirst && hasMultiple && !isExpanded && (
                                <span className="text-[10px] font-bold text-indigo-400 dark:text-indigo-500 bg-indigo-50 dark:bg-indigo-900/30 border border-indigo-200 dark:border-indigo-700 rounded px-1">
                                  ×{phases.length}
                                </span>
                              )}
                            </div>
                          </td>

                          {/* Fase */}
                          <td className="px-4 py-3 whitespace-nowrap text-center">
                            <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-xs font-semibold ${
                              (sample.fase || 1) > 1
                                ? "bg-blue-50 dark:bg-blue-950 border-blue-400 dark:border-blue-500 text-blue-600 dark:text-blue-300"
                                : "bg-gray-100 dark:bg-gray-800 border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-300"
                            }`}>
                              <span className={`w-1.5 h-1.5 rounded-full ${(sample.fase || 1) > 1 ? "bg-blue-500" : "bg-current"}`} />
                              F{sample.fase || 1}
                            </span>
                          </td>

                          {/* Material */}
                          <td className="px-4 py-3 text-sm text-gray-800 dark:text-gray-200 max-w-[180px] truncate font-medium">
                            {sample.nombre_material || sample.product_name}
                          </td>

                          {/* Estado */}
                          <td className="px-4 py-3 whitespace-nowrap">
                            <SampleStatusBadge status={sample.status} />
                          </td>

                          {/* Cierre */}
                          <td className="px-4 py-3 whitespace-nowrap">
                            <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-xs font-semibold ${closure.classes}`}>
                              <span className="w-1.5 h-1.5 rounded-full bg-current" />
                              {closure.label}
                            </span>
                          </td>

                          {/* Registro (fecha + hora) */}
                          <td className="px-4 py-3 whitespace-nowrap">
                            <span className="text-xs font-medium text-gray-600 dark:text-gray-400 block">{fmtDate(sample.created_at)}</span>
                            <span className="text-xs text-gray-400 dark:text-gray-600 font-mono">{fmtTime(sample.created_at)}</span>
                          </td>

                          {/* Restaurar */}
                          <td className="px-2 py-3 whitespace-nowrap" onClick={e => e.stopPropagation()}>
                            {dismissedIds.has(Number(sample.id)) && (
                              <button
                                type="button"
                                onClick={() => restoreSample(sample.id)}
                                className="p-1.5 rounded-lg text-gray-400 dark:text-gray-500 hover:bg-indigo-50 dark:hover:bg-indigo-950/30 hover:text-indigo-500 dark:hover:text-indigo-400 transition-all"
                                title="Restaurar en PublicStatus"
                              >
                                <RotateCcw size={13} />
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    });
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {selectedSample && (
        <DetailModal sample={selectedSample} onClose={() => setSelectedSample(null)} />
      )}

      <footer className="text-center text-gray-300 dark:text-gray-700 text-xs py-4 border-t border-gray-200 dark:border-gray-900">
        QC Track · Sistema de Control de Calidad
      </footer>
    </div>
  );
}
