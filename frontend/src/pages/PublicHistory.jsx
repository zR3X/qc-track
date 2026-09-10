import { useEffect, useMemo, useState, useCallback } from "react";
import { Link, useParams } from "react-router-dom";
import axios from "axios";
import {
  FlaskConical, ChevronLeft, History, RotateCcw, X,
  Clock, Loader2, CheckCircle2, XCircle, Ban, ChevronDown, Package,
} from "lucide-react";
import SampleStatusBadge from "../components/SampleStatusBadge";
import { fmtDate, fmtTime } from "../utils/date";
import { useTheme } from "../context/ThemeContext";

const STATUS_CONFIG = {
  pending:     { label: "Pendiente",  bg: "bg-gray-100",   text: "text-gray-600",   border: "border-gray-300",  icon: Clock,        iconColor: "text-gray-400" },
  in_progress: { label: "En proceso", bg: "bg-blue-100",   text: "text-blue-700",   border: "border-blue-300",  icon: Loader2,      iconColor: "text-blue-500" },
  completed:   { label: "Listo ✓",   bg: "bg-green-100",  text: "text-green-700",  border: "border-green-400", icon: CheckCircle2, iconColor: "text-green-500" },
  rejected:    { label: "Rechazada",  bg: "bg-red-100",    text: "text-red-700",    border: "border-red-400",   icon: XCircle,      iconColor: "text-red-500" },
  cancelled:   { label: "Cancelada",  bg: "bg-zinc-100",   text: "text-zinc-500",   border: "border-zinc-300",  icon: Ban,          iconColor: "text-zinc-400" },
};

function sortByDateDesc(items) {
  return [...items].sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
}

/* ── Modal de detalle ── */
function DetailModal({ sample, onClose }) {
  const s = STATUS_CONFIG[sample.status] || STATUS_CONFIG.pending;
  const Icon = s.icon;
  const empleado = [sample.nombre_empleado?.split(" ")[0], sample.apellido_empleado?.split(" ")[0]].filter(Boolean).join(" ") || "—";

  return (
    <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4" onClick={onClose}>
      <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl overflow-hidden" onClick={e => e.stopPropagation()}>

        {/* Barra de color */}
        <div className={`h-2 w-full ${
          sample.status === "completed" ? "bg-green-500" :
          sample.status === "rejected"  ? "bg-red-500"   :
          sample.status === "in_progress" ? "bg-blue-500" : "bg-gray-300"
        }`} />

        {/* Encabezado */}
        <div className="flex items-start justify-between px-6 pt-5 pb-4">
          <div>
            <p className="text-sm text-gray-400 font-semibold mb-1">
              Ticket <span className="font-mono font-black text-indigo-600">#{sample.ticket || sample.id}</span>
            </p>
            <p className="font-black text-gray-900 text-xl leading-tight">
              {sample.codigo_orden || sample.code}
            </p>
            {(sample.nombre_material || sample.product_name) && (
              <p className="text-gray-500 text-base mt-0.5">{sample.nombre_material || sample.product_name}</p>
            )}
          </div>
          <button onClick={onClose}
            className="w-11 h-11 flex items-center justify-center rounded-xl text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-colors flex-shrink-0">
            <X size={22} />
          </button>
        </div>

        {/* Estado */}
        <div className="px-6 pb-4">
          <span className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl border-2 font-black text-base ${s.bg} ${s.text} ${s.border}`}>
            <Icon size={18} className={s.iconColor} />
            {s.label}
          </span>
        </div>

        {/* Datos */}
        <div className="px-6 pb-6 grid grid-cols-2 gap-3">
          {[
            { label: "Planta",      value: sample.planta },
            { label: "Turno",       value: sample.grupo_turno },
            { label: "Empleado",    value: empleado },
            { label: "N° empleado", value: sample.numero_empleado ? `#${sample.numero_empleado}` : null },
            { label: "Reactor",     value: sample.nombre_reactor || sample.codigo_reactor },
            { label: "Fase",        value: sample.fase ? `Fase ${sample.fase}` : null },
          ].filter(r => r.value).map(({ label, value }) => (
            <div key={label} className="bg-gray-50 rounded-2xl px-4 py-3">
              <p className="text-xs text-gray-400 font-semibold mb-0.5">{label}</p>
              <p className="text-base font-bold text-gray-800">{value}</p>
            </div>
          ))}
          <div className="col-span-2 bg-gray-50 rounded-2xl px-4 py-3">
            <p className="text-xs text-gray-400 font-semibold mb-0.5">Registrado</p>
            <p className="text-base font-bold text-gray-800">{fmtDate(sample.created_at)} · {fmtTime(sample.created_at)}</p>
          </div>
        </div>

        {sample.comentarios && (
          <div className="px-6 pb-6">
            <div className="bg-amber-50 border-2 border-amber-200 rounded-2xl px-4 py-3">
              <p className="text-xs font-bold text-amber-700 mb-1">Comentarios</p>
              <p className="text-base text-gray-700">{sample.comentarios}</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/* ── Fila de tabla ── */
function OrderRow({ group, onSelect, onRestore, dismissedIds, confirmedDates }) {
  const { latest, phases } = group;
  const [expanded, setExpanded] = useState(false);
  const hasMultiple = phases.length > 1;
  const s = STATUS_CONFIG[latest.status] || STATUS_CONFIG.pending;
  const Icon = s.icon;
  const isDismissed = dismissedIds.has(Number(latest.id));

  return (
    <>
      <tr
        className="border-b border-gray-100 dark:border-gray-800 hover:bg-indigo-50/40 dark:hover:bg-indigo-950/20 cursor-pointer transition-colors"
        onClick={() => onSelect(latest)}
      >
        {/* Ticket */}
        <td className="px-4 py-4 whitespace-nowrap">
          <p className="font-mono font-black text-xl text-indigo-600 dark:text-indigo-400 leading-none">#{latest.ticket || latest.id}</p>
        </td>

        {/* N° Orden */}
        <td className="px-4 py-4 whitespace-nowrap">
          {(latest.codigo_orden || latest.code) ? (
            <span className="inline-block font-mono font-black text-2xl tracking-tight text-gray-900 dark:text-white bg-amber-100 dark:bg-amber-900/40 border-2 border-amber-300 dark:border-amber-700 px-3 py-1 rounded-xl leading-none">
              {latest.codigo_orden || latest.code}
            </span>
          ) : (
            <span className="text-gray-300 dark:text-gray-700">—</span>
          )}
        </td>

        {/* Estado */}
        <td className="px-4 py-4 whitespace-nowrap">
          <span className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border-2 font-black text-sm ${s.bg} ${s.text} ${s.border}`}>
            <Icon size={15} className={s.iconColor} />
            {s.label}
          </span>
        </td>

        {/* Material */}
        <td className="px-4 py-4 min-w-[180px]">
          <p className="font-bold text-gray-900 dark:text-gray-100 text-base leading-tight">
            {latest.nombre_material || latest.product_name || "—"}
          </p>
        </td>

        {/* Reactor */}
        <td className="px-4 py-4 whitespace-nowrap">
          {(latest.nombre_reactor || latest.codigo_reactor) ? (
            <span className="text-sm font-mono font-semibold text-gray-700 dark:text-gray-300">
              {latest.nombre_reactor?.match(/\(([^)]+)\)/)?.[1] || latest.codigo_reactor}
            </span>
          ) : (
            <span className="text-gray-300 dark:text-gray-700">—</span>
          )}
        </td>

        {/* Turno */}
        <td className="px-4 py-4 whitespace-nowrap">
          {latest.grupo_turno
            ? <span className="bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300 font-black text-sm px-3 py-1.5 rounded-xl">{latest.grupo_turno.toUpperCase()}</span>
            : <span className="text-gray-300 dark:text-gray-700">—</span>}
        </td>

        {/* Fecha */}
        <td className="px-4 py-4 whitespace-nowrap text-sm text-gray-500 dark:text-gray-400">
          <p>{fmtDate(latest.created_at)}</p>
          <p className="text-gray-400 dark:text-gray-500">{fmtTime(latest.created_at)}</p>
        </td>

        {/* Confirmado */}
        <td className="px-4 py-4 whitespace-nowrap">
          {confirmedDates[Number(latest.id)] ? (
            <div className="text-sm">
              <p className="font-semibold text-green-600 dark:text-green-400">{fmtDate(confirmedDates[Number(latest.id)])}</p>
              <p className="text-gray-400 dark:text-gray-500 text-xs">{fmtTime(confirmedDates[Number(latest.id)])}</p>
            </div>
          ) : (
            <span className="text-gray-300 dark:text-gray-700 text-sm">—</span>
          )}
        </td>

        {/* Acciones */}
        <td className="px-4 py-4 whitespace-nowrap" onClick={e => e.stopPropagation()}>
          <div className="flex items-center gap-2">
            {isDismissed && (
              <button
                type="button"
                onClick={() => onRestore(latest.id)}
                className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl text-sm font-bold text-indigo-600 dark:text-indigo-400 border-2 border-indigo-200 dark:border-indigo-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/30 active:scale-95 transition-all min-h-[44px]"
              >
                <RotateCcw size={14} /> Restaurar
              </button>
            )}
            {hasMultiple && (
              <button
                type="button"
                onClick={() => setExpanded(v => !v)}
                className="flex items-center gap-1 px-3 py-2.5 rounded-xl text-sm font-bold text-gray-500 dark:text-gray-400 border-2 border-gray-200 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-800 active:scale-95 transition-all min-h-[44px]"
              >
                <ChevronDown size={14} className={`transition-transform duration-200 ${expanded ? "rotate-180" : ""}`} />
                Fases ({phases.length})
              </button>
            )}
          </div>
        </td>
      </tr>

      {/* Filas de fases adicionales */}
      {expanded && phases.slice(1).map(phase => {
        const ps = STATUS_CONFIG[phase.status] || STATUS_CONFIG.pending;
        const PIcon = ps.icon;
        return (
          <tr
            key={phase.id}
            className="bg-gray-50 dark:bg-gray-800/50 border-b border-gray-100 dark:border-gray-800 hover:bg-indigo-50/30 dark:hover:bg-indigo-950/10 cursor-pointer transition-colors"
            onClick={() => onSelect(phase)}
          >
            <td className="pl-8 pr-4 py-3 whitespace-nowrap">
              <p className="font-mono font-bold text-base text-indigo-400 dark:text-indigo-500">#{phase.ticket || phase.id}</p>
              <p className="text-xs text-gray-400 dark:text-gray-600">Fase {phase.fase || "—"}</p>
            </td>
            <td className="px-4 py-3 whitespace-nowrap" />
            <td className="px-4 py-3 whitespace-nowrap">
              <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-xl border font-bold text-sm ${ps.bg} ${ps.text} ${ps.border}`}>
                <PIcon size={13} className={ps.iconColor} />
                {ps.label}
              </span>
            </td>
            <td className="px-4 py-3 text-gray-500 dark:text-gray-400 text-sm" colSpan={2}>
              {phase.nombre_material || phase.product_name || "—"}
            </td>
            <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-400 dark:text-gray-500">
              <p>{fmtDate(phase.created_at)}</p>
              <p>{fmtTime(phase.created_at)}</p>
            </td>
            <td />
            <td />
          </tr>
        );
      })}
    </>
  );
}

export default function PublicHistory() {
  const { planta: plantaParam } = useParams();
  const decodedPlanta = plantaParam ? decodeURIComponent(plantaParam) : "";
  const [samples, setSamples]           = useState([]);
  const [loading, setLoading]           = useState(true);
  const [selectedSample, setSelectedSample] = useState(null);
  const [searchText, setSearchText]     = useState("");
  const { dark } = useTheme();

  const [dismissedIds, setDismissedIds] = useState(() => {
    try { return new Set(JSON.parse(localStorage.getItem("qc_dismissed_ids") || "[]")); }
    catch { return new Set(); }
  });

  const confirmedDates = useMemo(() => {
    try { return JSON.parse(localStorage.getItem("qc_confirmed_at") || "{}"); }
    catch { return {}; }
  }, []);

  const restoreSample = useCallback((id) => {
    setDismissedIds(prev => {
      const next = new Set(prev);
      next.delete(Number(id));
      try { localStorage.setItem("qc_dismissed_ids", JSON.stringify([...next])); } catch {}
      return next;
    });
    try {
      const dates = JSON.parse(localStorage.getItem("qc_confirmed_at") || "{}");
      delete dates[Number(id)];
      localStorage.setItem("qc_confirmed_at", JSON.stringify(dates));
    } catch {}
    axios.post(`/api/samples/${id}/restore`).catch(() => {});
  }, []);

  useEffect(() => {
    axios.get("/api/samples/public")
      .then(r => setSamples(Array.isArray(r.data) ? r.data : []))
      .catch(() => setSamples([]))
      .finally(() => setLoading(false));
  }, []);

  const plantaSamples = useMemo(() => {
    return samples.filter(s =>
      (s.status === "completed" || (["rejected", "cancelled"].includes(s.status) && dismissedIds.has(Number(s.id)))) &&
      (!decodedPlanta || s.planta === decodedPlanta)
    );
  }, [samples, decodedPlanta, dismissedIds]);

  const sorted = useMemo(() => sortByDateDesc(plantaSamples), [plantaSamples]);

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
    if (!q) return grouped;
    return grouped.filter(({ phases }) =>
      phases.some(s => {
        const hay = [s.codigo_orden, s.code, s.nombre_material, s.product_name, s.codigo_material, s.numero_empleado]
          .filter(Boolean).join(" ").toLowerCase();
        return hay.includes(q);
      })
    );
  }, [grouped, searchText]);

  return (
    <div className={`min-h-screen bg-gray-100 dark:bg-gray-950 ${dark ? "dark" : ""} flex flex-col`}>

      {/* ── Header ── */}
      <header className="bg-white dark:bg-gray-900 border-b-2 border-gray-200 dark:border-gray-800 sticky top-0 z-20 shadow-sm h-16">
        <div className="w-full h-full px-4 flex items-center gap-4 relative">

          {/* Logo */}
          <img src="/LogoKao.png" alt="KAO" className="h-8 w-auto flex-shrink-0" />

          {/* Regresar */}
          <Link
            to={decodedPlanta ? `/ordenes/${encodeURIComponent(decodedPlanta)}` : "/ordenes"}
            className="flex items-center gap-1 px-3 py-2 rounded-full border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-sm font-medium text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 active:scale-95 transition-all flex-shrink-0 min-h-[44px]"
          >
            <ChevronLeft size={16} /> Regresar
          </Link>

          {/* Título centrado */}
          {decodedPlanta && (
            <div className="absolute left-1/2 -translate-x-1/2 flex flex-col items-center pointer-events-none select-none">
              <p className="text-[10px] font-semibold text-gray-400 dark:text-gray-500 uppercase tracking-widest leading-none mb-0.5">Historial</p>
              <p className="font-black text-gray-900 dark:text-white text-xl leading-none tracking-tight">{decodedPlanta}</p>
            </div>
          )}

          {/* Buscador — derecha */}
          <div className="ml-auto w-72 relative flex-shrink-0">
            <input
              type="text"
              value={searchText}
              onChange={e => setSearchText(e.target.value)}
              placeholder="Buscar orden, material…"
              className="w-full border-2 border-gray-200 dark:border-gray-700 rounded-xl px-4 py-2.5 text-base bg-gray-50 dark:bg-gray-800 text-gray-900 dark:text-white placeholder-gray-400 focus:outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-400/20 transition-all min-h-[48px]"
            />
            {searchText && (
              <button
                onClick={() => setSearchText("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 transition-colors"
              >
                <X size={15} />
              </button>
            )}
          </div>

        </div>
      </header>

      {/* ── Contenido ── */}
      <div className="flex-1 w-full px-4 py-6">

        {/* Loading */}
        {loading && (
          <div className="flex flex-col items-center justify-center py-16 gap-4">
            <div className="w-10 h-10 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin" />
            <p className="text-gray-500 font-semibold text-lg">Cargando historial…</p>
          </div>
        )}

        {/* Sin resultados */}
        {!loading && filteredGrouped.length === 0 && (
          <div className="text-center py-16">
            <Package size={56} className="mx-auto mb-4 text-gray-300" />
            <p className="font-bold text-gray-500 dark:text-gray-400 text-xl">
              {searchText ? `Sin resultados para "${searchText}"` : "No hay registros en el historial"}
            </p>
            {searchText && (
              <button onClick={() => setSearchText("")} className="mt-3 text-indigo-600 font-bold text-base hover:underline">
                Limpiar búsqueda
              </button>
            )}
          </div>
        )}

        {/* Tabla */}
        {!loading && filteredGrouped.length > 0 && (
          <>
            <p className="text-gray-500 dark:text-gray-400 text-base font-semibold mb-4">
              {filteredGrouped.length} {filteredGrouped.length === 1 ? "orden" : "órdenes"} encontradas
            </p>
            <div className="bg-white dark:bg-gray-900 border-2 border-gray-200 dark:border-gray-700 rounded-2xl overflow-hidden shadow-sm">
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="bg-gray-50 dark:bg-gray-800 border-b-2 border-gray-200 dark:border-gray-700">
                      <th className="px-4 py-3 text-left text-xs font-black text-gray-500 dark:text-gray-400 uppercase tracking-wider">Ticket</th>
                      <th className="px-4 py-3 text-left text-xs font-black text-gray-500 dark:text-gray-400 uppercase tracking-wider">N° Orden</th>
                      <th className="px-4 py-3 text-left text-xs font-black text-gray-500 dark:text-gray-400 uppercase tracking-wider">Estado</th>
                      <th className="px-4 py-3 text-left text-xs font-black text-gray-500 dark:text-gray-400 uppercase tracking-wider">Material</th>
                      <th className="px-4 py-3 text-left text-xs font-black text-gray-500 dark:text-gray-400 uppercase tracking-wider">Reactor</th>
                      <th className="px-4 py-3 text-left text-xs font-black text-gray-500 dark:text-gray-400 uppercase tracking-wider">Turno</th>
                      <th className="px-4 py-3 text-left text-xs font-black text-gray-500 dark:text-gray-400 uppercase tracking-wider">Fecha</th>
                      <th className="px-4 py-3 text-left text-xs font-black text-gray-500 dark:text-gray-400 uppercase tracking-wider">Confirmado</th>
                      <th className="px-4 py-3 text-left text-xs font-black text-gray-500 dark:text-gray-400 uppercase tracking-wider">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                    {filteredGrouped.map(group => (
                      <OrderRow
                        key={group.key}
                        group={group}
                        onSelect={setSelectedSample}
                        onRestore={restoreSample}
                        dismissedIds={dismissedIds}
                        confirmedDates={confirmedDates}
                      />
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}
      </div>

      <footer className="text-center text-gray-400 text-sm py-4 border-t border-gray-200 dark:border-gray-800">
        QC Track · Sistema de Control de Calidad
      </footer>

      {selectedSample && (
        <DetailModal sample={selectedSample} onClose={() => setSelectedSample(null)} />
      )}
    </div>
  );
}
