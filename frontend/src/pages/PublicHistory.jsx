import { useEffect, useMemo, useRef, useState, useCallback } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import axios from "axios";
import {
  ChevronLeft, RotateCcw, X, Clock, Loader, CheckCircle2, XCircle,
  Package, User, Minus, Plus, ChevronDown, Search, History, PencilLine,
} from "lucide-react";
import EditTicketModal from "../components/EditTicketModal";
import { getSocket } from "../lib/socket";
import { fmtDate, fmtTime } from "../utils/date";
import PlantTitle, { PlantDetail } from "../components/PlantTitle";
import { useTheme } from "../context/ThemeContext";
import { usePlantPresence } from "../hooks/usePlantPresence";
import { useCategory } from "../context/CategoryContext";
import { useMicroAccess } from "../hooks/useMicroAccess";
import { useDataEpochSync } from "../hooks/useDataEpochSync";
import { fetchServerDismissed, persistDismissed, sameIdSet } from "../lib/dismissed-sync";
import { backPathFrom } from "../lib/tank-plants";
import { PUBLIC_NAV_HEADER, PUBLIC_NAV_INNER, PUBLIC_NAV_LOGO, PUBLIC_NAV_CTRL } from "../lib/publicNavbar";
const ZOOM_KEY = "qc_ordenes_zoom";
const ZOOM_MIN = 0.75;
const ZOOM_MAX = 1.5;
const ZOOM_STEP = 0.1;

function readZoom() {
  try {
    const v = parseFloat(localStorage.getItem(ZOOM_KEY));
    if (Number.isFinite(v) && v >= ZOOM_MIN && v <= ZOOM_MAX) return Math.round(v * 10) / 10;
  } catch {}
  return 1;
}

const ROW_TONE = {
  pending:     { row: "bg-white dark:bg-gray-900 hover:bg-slate-50 dark:hover:bg-gray-800", bar: "bg-slate-300", ticket: "text-indigo-600 dark:text-indigo-400" },
  in_progress: { row: "bg-white dark:bg-gray-900 hover:bg-slate-50 dark:hover:bg-gray-800", bar: "bg-blue-500", ticket: "text-indigo-600 dark:text-indigo-400" },
  completed:   { row: "bg-white dark:bg-gray-900 hover:bg-slate-50 dark:hover:bg-gray-800", bar: "bg-emerald-500", ticket: "text-indigo-600 dark:text-indigo-400" },
  rejected:    { row: "bg-white dark:bg-gray-900 hover:bg-slate-50 dark:hover:bg-gray-800", bar: "bg-rose-500", ticket: "text-indigo-600 dark:text-indigo-400" },
  cancelled:   { row: "bg-white dark:bg-gray-900 hover:bg-slate-50 dark:hover:bg-gray-800 grayscale", bar: "bg-zinc-400", ticket: "text-zinc-500" },
};

const ROW_STATUS_LABEL = {
  pending:     { label: "Pendiente",   Icon: Clock,        chip: "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400" },
  in_progress: { label: "En proceso", Icon: Loader,       chip: "bg-blue-50 text-blue-500 dark:bg-blue-950/50 dark:text-blue-300", spin: true },
  completed:   { label: "Completado",  Icon: CheckCircle2, chip: "bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-300" },
  rejected:    { label: "Rechazado",   Icon: XCircle,      chip: "bg-rose-50 text-rose-500 dark:bg-rose-950/40 dark:text-rose-400" },
  cancelled:   { label: "Cancelado",   Icon: X,            chip: "bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400" },
};

const ACTION_BTN_VER =
  "inline-flex items-center justify-center bg-[#F7F8FE] border border-[#A8B6F5] text-[#3F5EF0] hover:bg-[#EEF1FE] active:scale-[0.98] transition-[background,transform] dark:bg-gray-900 dark:border-indigo-400/70 dark:text-indigo-300 dark:hover:bg-indigo-950/40";

function RowStatusLabel({ status, label }) {
  const cfg = ROW_STATUS_LABEL[status] || ROW_STATUS_LABEL.pending;
  const Icon = cfg.Icon;
  return (
    <span className={`inline-flex items-center gap-1.5 px-3 py-[7px] rounded-full text-[11px] font-bold uppercase tracking-[0.06em] leading-none ${cfg.chip}`}>
      <Icon size={14} strokeWidth={2.4} className={`flex-shrink-0 ${cfg.spin ? "animate-spin" : ""}`} />
      {label || cfg.label}
    </span>
  );
}

function formatTurnoLabel(turno) {
  if (!turno) return null;
  const u = String(turno).toUpperCase();
  return u === "MIXTO" ? "Mixto" : u;
}

function reactorLabel(sample) {
  const nombre = sample.nombre_reactor || sample.codigo_reactor || "";
  const match = String(nombre).match(/\(([^)]+)\)/);
  return match ? match[1] : nombre;
}

function historyDateIso(sample, confirmedDates = {}) {
  return (
    confirmedDates[Number(sample.id)] ||
    sample.confirmado_en ||
    sample.updated_at ||
    sample.created_at ||
    null
  );
}

function historyTimestamp(sample, confirmedDates = {}) {
  const t = new Date(historyDateIso(sample, confirmedDates) || 0).getTime();
  return Number.isFinite(t) ? t : (Number(sample.id) || 0);
}

/** Más reciente en historial primero (cuando se movió / completó / confirmó). */
function sortByHistoryDesc(items, confirmedDates = {}) {
  return [...items].sort((a, b) => {
    const diff = historyTimestamp(b, confirmedDates) - historyTimestamp(a, confirmedDates);
    if (diff !== 0) return diff;
    return Number(b.id || 0) - Number(a.id || 0);
  });
}

function sortByPhaseDesc(items) {
  return [...items].sort((a, b) =>
    (Number(b.fase || 1) - Number(a.fase || 1)) || (Number(b.id || 0) - Number(a.id || 0))
  );
}

function isHistoryClosed(sample, dismissedIds) {
  if (sample.status === "completed") return true;
  return ["rejected", "cancelled"].includes(sample.status) && dismissedIds.has(Number(sample.id));
}

/** ?focus= del buscador: ticket visible u orden de alguna etapa del grupo. */
function groupMatchesFocus(group, focus) {
  if (!focus) return false;
  return group.phases.some((s) =>
    String(s.ticket || s.id) === focus || String(s.codigo_orden || "") === focus
  );
}

function OrderRow({ group, onSelect, onRestore, onEdit, dismissedIds, confirmedDates, isFocused, rowRef }) {
  const category = useCategory();
  const hasOrders = category?.hasOrders !== false;
  const { latest, phases, activePhase } = group;
  const [expanded, setExpanded] = useState(false);
  const hasMultiple = phases.length > 1;
  const isDismissed = !activePhase && dismissedIds.has(Number(latest.id));
  const tone = ROW_TONE[latest.status] || ROW_TONE.pending;
  const operador = [latest.nombre_empleado?.split(" ")[0], latest.apellido_empleado?.split(" ")[0]].filter(Boolean).join(" ");
  const turnoLabel = formatTurnoLabel(latest.grupo_turno);

  return (
    <>
      <tr
        ref={rowRef}
        className={`${isFocused ? "animate-focus-pulse" : tone.row} [&>td]:border-b [&>td]:border-gray-100 dark:[&>td]:border-gray-800 cursor-pointer`}
        onClick={(e) => { if (e.target.closest("button")) return; onSelect(latest); }}
      >
        <td className={`p-0 ${tone.bar}`} style={{ width: 12, minWidth: 12 }} aria-hidden="true" />

        <td className="px-3 py-3 whitespace-nowrap">
          <p className={`font-mono font-black text-2xl leading-none ${tone.ticket}`}>#{latest.ticket || latest.id}</p>
        </td>

        <td className="px-4 py-3 min-w-[160px]">
          <div className="flex flex-col gap-0.5 min-w-0">
            <p className="font-black text-xl text-indigo-900 dark:text-indigo-200 leading-none">
              {category?.fixedPlant
                ? (latest.codigo_reactor ? `Lote ${latest.codigo_reactor}` : "—")
                : reactorLabel(latest) || "—"}
            </p>
            <p className="text-sm font-semibold text-slate-500 dark:text-slate-400 leading-tight truncate" title={latest.nombre_material || latest.product_name}>
              {latest.nombre_material || latest.product_name || "—"}
            </p>
            {(latest.codigo_orden || latest.code) ? (
              <p className="text-sm font-semibold text-indigo-400 dark:text-indigo-400 tabular-nums leading-none">
                {latest.codigo_orden || latest.code}
              </p>
            ) : null}
          </div>
        </td>

        <td className="px-3 py-3 whitespace-nowrap">
          <div className="flex flex-col items-start gap-1.5">
            <RowStatusLabel status={latest.status} />
            {activePhase && (
              <span
                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold text-blue-600 bg-blue-50 border border-blue-200 dark:text-blue-300 dark:bg-blue-950/50 dark:border-blue-800"
                title="La orden sigue en la vista de la planta"
              >
                <Loader size={11} strokeWidth={2.6} />
                Etapa {activePhase.fase || 1} en curso
              </span>
            )}
          </div>
        </td>

        <td className="px-3 py-3 whitespace-nowrap">
          <div className="flex flex-col gap-1 min-w-0">
            <span className="flex items-center gap-1.5 text-sm font-bold text-indigo-800 dark:text-indigo-200 uppercase tracking-wide leading-none">
              <User size={14} className="text-indigo-300 dark:text-indigo-500 flex-shrink-0" />
              {operador || "—"}
            </span>
            <div className="flex items-center gap-2 pl-0.5 flex-wrap">
              {turnoLabel && (
                <span className="bg-indigo-50 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 font-black text-xs px-2.5 py-0.5 rounded-full">
                  {turnoLabel}
                </span>
              )}
              {hasOrders && (
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold text-slate-500 bg-slate-100 border border-slate-200 dark:text-slate-400 dark:bg-slate-800 dark:border-slate-600">
                  Etapa {latest.fase || 1}
                </span>
              )}
              <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                (latest.attempt || 1) > 1
                  ? "text-amber-700 bg-amber-50 border-amber-200 dark:text-amber-300 dark:bg-amber-950/50 dark:border-amber-700/60"
                  : "text-slate-500 bg-slate-100 border-slate-200 dark:text-slate-400 dark:bg-slate-800 dark:border-slate-600"
              }`}>
                Intento {latest.attempt || 1}
              </span>
            </div>
          </div>
        </td>

        <td className="px-3 py-3 whitespace-nowrap text-sm text-gray-500 dark:text-gray-400">
          {(() => {
            const when = historyDateIso(latest, confirmedDates);
            return when ? (
              <>
                <p className="font-semibold text-gray-700 dark:text-gray-300">{fmtDate(when)}</p>
                <p className="text-xs text-gray-400 dark:text-gray-500">{fmtTime(when)}</p>
              </>
            ) : (
              <span className="text-gray-300">—</span>
            );
          })()}
        </td>

        <td className="px-3 py-3 whitespace-nowrap">
          {confirmedDates[Number(latest.id)] ? (
            <div className="text-sm">
              <p className="font-semibold text-emerald-600 dark:text-emerald-400">{fmtDate(confirmedDates[Number(latest.id)])}</p>
              <p className="text-xs text-gray-400 dark:text-gray-500">{fmtTime(confirmedDates[Number(latest.id)])}</p>
            </div>
          ) : (
            <span className="text-gray-300 dark:text-gray-600 text-sm">—</span>
          )}
        </td>

        <td className="px-3 py-3 whitespace-nowrap align-middle" onClick={e => e.stopPropagation()}>
          <div className="inline-flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onSelect(latest)}
              className={`${ACTION_BTN_VER} h-8 w-14 shrink-0 rounded-md text-xs font-semibold leading-none p-0`}
            >
              Ver
            </button>
            {onEdit && (
              <button
                type="button"
                onClick={() => onEdit(latest)}
                className="inline-flex items-center gap-1 h-8 px-2.5 rounded-md text-xs font-semibold text-amber-700 dark:text-amber-300 border border-amber-300 dark:border-amber-700 hover:bg-amber-50 dark:hover:bg-amber-950/30 active:scale-[0.98] transition-all"
                title="Editar datos del ticket (PIN de jefe de turno o gerente)"
              >
                <PencilLine size={13} /> Editar
              </button>
            )}
            {isDismissed && onRestore && (
              <button
                type="button"
                onClick={() => onRestore(latest.id)}
                className="inline-flex items-center gap-1 h-8 px-2.5 rounded-md text-xs font-semibold text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-700 hover:bg-indigo-50 dark:hover:bg-indigo-950/30 active:scale-[0.98] transition-all"
                title="Restaurar a lista activa"
              >
                <RotateCcw size={13} /> Restaurar
              </button>
            )}
            {hasMultiple && (
              <button
                type="button"
                onClick={() => setExpanded(v => !v)}
                className="inline-flex items-center gap-1 h-8 px-2.5 rounded-md text-xs font-semibold text-gray-500 dark:text-gray-400 border border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800 active:scale-[0.98] transition-all"
              >
                <ChevronDown size={13} className={`transition-transform ${expanded ? "rotate-180" : ""}`} />
                Etapas ({phases.length})
              </button>
            )}
          </div>
        </td>
      </tr>

      {expanded && phases.slice(1).map(phase => {
        const pTone = ROW_TONE[phase.status] || ROW_TONE.pending;
        const pOperador = [phase.nombre_empleado?.split(" ")[0], phase.apellido_empleado?.split(" ")[0]].filter(Boolean).join(" ");
        return (
          <tr
            key={phase.id}
            className="bg-slate-50/80 dark:bg-gray-800/40 [&>td]:border-b [&>td]:border-gray-100 dark:[&>td]:border-gray-800 cursor-pointer hover:bg-indigo-50/40 dark:hover:bg-indigo-950/20"
            onClick={() => onSelect(phase)}
          >
            <td className={`p-0 ${pTone.bar}`} style={{ width: 12, minWidth: 12 }} aria-hidden="true" />
            <td className="px-3 py-2.5 whitespace-nowrap pl-5">
              <p className="font-mono font-bold text-base text-indigo-400">#{phase.ticket || phase.id}</p>
            </td>
            <td className="px-4 py-2.5">
              <p className="text-sm font-semibold text-slate-500 dark:text-slate-400 truncate">
                {phase.nombre_material || phase.product_name || "—"}
              </p>
              {(phase.codigo_orden || phase.code) && (
                <p className="text-xs font-semibold text-indigo-400 tabular-nums">{phase.codigo_orden || phase.code}</p>
              )}
            </td>
            <td className="px-3 py-2.5 whitespace-nowrap">
              <RowStatusLabel status={phase.status} />
            </td>
            <td className="px-3 py-2.5 whitespace-nowrap">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-bold text-indigo-800 dark:text-indigo-200 uppercase">{pOperador || "—"}</span>
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold text-slate-500 bg-slate-100 border border-slate-200 dark:bg-slate-800 dark:border-slate-600">
                  Etapa {phase.fase || 1}
                </span>
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold text-slate-500 bg-slate-100 border border-slate-200 dark:bg-slate-800 dark:border-slate-600">
                  Intento {phase.attempt || 1}
                </span>
              </div>
            </td>
            <td className="px-3 py-2.5 whitespace-nowrap text-xs text-gray-400">
              {(() => {
                const when = historyDateIso(phase, confirmedDates);
                return when ? (
                  <>
                    <p>{fmtDate(when)}</p>
                    <p>{fmtTime(when)}</p>
                  </>
                ) : "—";
              })()}
            </td>
            <td className="px-3 py-2.5" />
            <td className="px-3 py-2.5 whitespace-nowrap" onClick={e => e.stopPropagation()}>
              <div className="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onSelect(phase)}
                  className={`${ACTION_BTN_VER} h-8 w-14 shrink-0 rounded-md text-xs font-semibold leading-none p-0`}
                >
                  Ver
                </button>
                {onEdit && (
                  <button
                    type="button"
                    onClick={() => onEdit(phase)}
                    className="inline-flex items-center gap-1 h-8 px-2.5 rounded-md text-xs font-semibold text-amber-700 dark:text-amber-300 border border-amber-300 dark:border-amber-700 hover:bg-amber-50 dark:hover:bg-amber-950/30 active:scale-[0.98] transition-all"
                    title="Editar datos del ticket (PIN de jefe de turno o gerente)"
                  >
                    <PencilLine size={13} /> Editar
                  </button>
                )}
              </div>
            </td>
          </tr>
        );
      })}
    </>
  );
}

export default function PublicHistory() {
  const category = useCategory();
  useDataEpochSync(category);
  const dismissedKey = category.storageKey("qc_dismissed_ids");
  const confirmedAtKey = category.storageKey("qc_confirmed_at");
  const { planta: plantaParam } = useParams();
  const decodedPlanta = plantaParam ? decodeURIComponent(plantaParam) : (category.fixedPlant || "");
  const isMicro = Boolean(category.fixedPlant);
  const microAccess = useMicroAccess();
  // Analista en Microbiología: solo consulta (sin Restaurar)
  const viewOnly = isMicro && !!microAccess?.read_only;
  const placeTitle = isMicro ? category.label : decodedPlanta;
  const backTo = backPathFrom(useLocation().state);
  const [searchParams, setSearchParams] = useSearchParams();
  const focusKey = (searchParams.get("focus") || "").replace(/^#/, "").trim();
  const focusRef = useRef(null);
  const [samples, setSamples] = useState([]);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();
  const openTrace = useCallback((sample) => {
    const planta = decodedPlanta || sample.planta || "-";
    navigate(category.plantPath(planta, `/historial/${sample.id}`));
  }, [navigate, category, decodedPlanta]);
  const [searchText, setSearchText] = useState("");
  const [zoom, setZoom] = useState(readZoom);
  const { dark } = useTheme();
  usePlantPresence(decodedPlanta);

  useEffect(() => {
    const prev = document.title;
    document.title = `Historial${placeTitle ? ` · ${placeTitle}` : ""} - QC Track`;
    return () => { document.title = prev; };
  }, [placeTitle]);

  const changeZoom = useCallback((delta) => {
    setZoom((prev) => {
      const next = Math.round(Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, prev + delta)) * 10) / 10;
      try { localStorage.setItem(ZOOM_KEY, String(next)); } catch {}
      return next;
    });
  }, []);

  const [dismissedIds, setDismissedIds] = useState(() => {
    try { return new Set(JSON.parse(localStorage.getItem(dismissedKey) || "[]")); }
    catch { return new Set(); }
  });

  const [confirmedDates, setConfirmedDates] = useState(() => {
    try { return JSON.parse(localStorage.getItem(confirmedAtKey) || "{}"); }
    catch { return {}; }
  });

  const restoreSample = useCallback((id) => {
    setDismissedIds(prev => {
      const next = new Set(prev);
      next.delete(Number(id));
      try { localStorage.setItem(dismissedKey, JSON.stringify([...next])); } catch {}
      return next;
    });
    setConfirmedDates(prev => {
      const next = { ...prev };
      delete next[Number(id)];
      try { localStorage.setItem(confirmedAtKey, JSON.stringify(next)); } catch {}
      return next;
    });
    axios.post(category.api(`/samples/${id}/restore`)).catch(() => {});
  }, [category, dismissedKey, confirmedAtKey]);

  // La BD manda: descarta IDs guardados de tablas ya reiniciadas.
  useEffect(() => {
    let cancelled = false;
    const sync = async () => {
      let server;
      try { server = await fetchServerDismissed(category); } catch { return; }
      if (cancelled || !server) return;
      const dates = persistDismissed(category, server);
      setDismissedIds(prev => (sameIdSet(prev, server) ? prev : server));
      if (dates) setConfirmedDates(prev => (JSON.stringify(prev) === JSON.stringify(dates) ? prev : dates));
    };
    sync();
    const id = setInterval(sync, 20000);
    return () => { cancelled = true; clearInterval(id); };
  }, [category]);

  const [editSample, setEditSample] = useState(null);
  // Solo la planta abierta y sin pasos (el historial no los usa): antes bajaba todas las plantas
  const loadSamples = useCallback(() => (
    axios.get(category.api("/samples/public"), {
      params: decodedPlanta ? { vista: "historial", planta: decodedPlanta } : { vista: "historial" },
    })
      .then(r => setSamples(Array.isArray(r.data) ? r.data : []))
      .catch(() => setSamples((prev) => prev))
      .finally(() => setLoading(false))
  ), [category, decodedPlanta]);

  useEffect(() => { loadSamples(); }, [loadSamples]);

  // Una edición de ticket (aquí o en otra PC) cambia orden, material, etc.: se recarga la lista
  useEffect(() => {
    const socket = getSocket();
    const evt = category.evt("sample-edited");
    socket.on(evt, loadSamples);
    return () => { socket.off(evt, loadSamples); };
  }, [category, loadSamples]);

  // Se listan las etapas ya cerradas de cada orden; si la orden tiene una etapa en curso
  // se marca con activePhase (sigue en la vista de la planta y no se puede restaurar).
  const grouped = useMemo(() => {
    const map = new Map();
    for (const s of samples) {
      if (decodedPlanta && s.planta !== decodedPlanta) continue;
      const key = s.codigo_orden || s.code || s.id;
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(s);
    }
    const groups = [];
    for (const [key, list] of map) {
      const all = sortByPhaseDesc(list);
      const phases = all.filter(s => isHistoryClosed(s, dismissedIds));
      if (!phases.length) continue;
      const activePhase = isHistoryClosed(all[0], dismissedIds) ? null : all[0];
      groups.push({ key, latest: phases[0], phases, activePhase });
    }
    const latestSorted = sortByHistoryDesc(groups.map(g => g.latest), confirmedDates);
    const rank = new Map(latestSorted.map((s, i) => [Number(s.id), i]));
    return groups.sort((a, b) => rank.get(Number(a.latest.id)) - rank.get(Number(b.latest.id)));
  }, [samples, decodedPlanta, dismissedIds, confirmedDates]);

  const filteredGrouped = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    if (!q) return grouped;
    return grouped.filter(({ phases }) =>
      phases.some(s => {
        const hay = [
          s.codigo_orden, s.code, s.nombre_material, s.product_name,
          s.codigo_material, s.codigo_reactor, s.numero_empleado, s.ticket, s.id,
          s.nombre_empleado, s.apellido_empleado,
        ].filter(Boolean).join(" ").toLowerCase();
        return hay.includes(q);
      })
    );
  }, [grouped, searchText]);

  // Llegada desde el buscador: centra la orden, la resalta unos segundos y quita ?focus=.
  useEffect(() => {
    if (!focusKey || loading) return;
    const scroll = setTimeout(() => {
      focusRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 120);
    const clear = setTimeout(() => {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        next.delete("focus");
        return next;
      }, { replace: true });
    }, 3100);
    return () => { clearTimeout(scroll); clearTimeout(clear); };
  }, [focusKey, loading, setSearchParams]);

  const hasOrders = category.hasOrders !== false;
  const countLabel = hasOrders
    ? (filteredGrouped.length === 1 ? "1 orden encontrada" : `${filteredGrouped.length} órdenes encontradas`)
    : (filteredGrouped.length === 1 ? "1 ticket encontrado" : `${filteredGrouped.length} tickets encontrados`);

  return (
    <div className={`h-screen bg-slate-50 dark:bg-gray-950 flex flex-col overflow-hidden ${dark ? "dark" : ""}`}>
      <header className={`${PUBLIC_NAV_HEADER} border-t-4 border-t-amber-400`}>
        <div className={`${PUBLIC_NAV_INNER} max-xl:h-auto max-xl:min-h-16 max-xl:py-2 max-xl:flex-wrap`}>
          <div className="flex items-center gap-2 flex-shrink-0">
            <Link
              to={decodedPlanta ? category.plantPath(decodedPlanta) : category.basePath}
              state={backTo ? { backTo } : undefined}
              className={`flex items-center gap-2 group px-1 sm:px-1.5 rounded-xl hover:bg-gray-100 dark:hover:bg-gray-800 active:scale-95 transition-all ${PUBLIC_NAV_CTRL}`}
              title="Regresar a la planta"
            >
              <img src="/LogoKao.png" alt="KAO" className={PUBLIC_NAV_LOGO} />
              <div className="hidden lg:flex items-center gap-1 px-3 h-9 rounded-full border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-sm font-medium text-gray-600 dark:text-gray-300">
                <ChevronLeft size={16} /> Regresar
              </div>
            </Link>
          </div>

          {decodedPlanta && (
            <div className="hidden sm:flex items-center gap-2.5 min-w-0 flex-1 xl:flex-none xl:max-w-[26rem] select-none">
              <span className="w-9 h-9 rounded-xl bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300 flex items-center justify-center flex-shrink-0">
                <History size={19} strokeWidth={2.4} />
              </span>
              <div className="min-w-0">
                <p className="text-[10px] font-black text-amber-600 dark:text-amber-400 uppercase tracking-widest leading-none mb-0.5">
                  Historial{isMicro ? "" : hasOrders ? <PlantDetail planta={decodedPlanta} /> : ` · ${category.label}`}
                </p>
                <p className="font-black text-gray-900 dark:text-white text-sm sm:text-base xl:text-lg leading-tight tracking-tight truncate" title={placeTitle}>
                  {isMicro ? category.label : hasOrders ? <PlantTitle planta={decodedPlanta} inlineDetailClass={null} /> : `Planta ${decodedPlanta}`}
                </p>
              </div>
            </div>
          )}

          <div className="order-last basis-full min-w-0 relative xl:order-none xl:basis-auto xl:flex-1 xl:min-w-[12rem] xl:max-w-md">
            <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
            <input
              type="text"
              value={searchText}
              onChange={e => setSearchText(e.target.value)}
              placeholder={isMicro ? "Buscar ticket, lote, material…" : hasOrders ? "Buscar ticket, orden, material…" : "Buscar ticket, tanque, material…"}
              className="w-full bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-white rounded-lg pl-9 pr-9 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500 transition-all placeholder-gray-400 dark:placeholder-gray-600"
            />
            {searchText && (
              <button
                type="button"
                onClick={() => setSearchText("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-md text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
              >
                <X size={13} />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1 sm:gap-2 flex-shrink-0 ml-auto flex-nowrap">
            <div
              className={`flex items-center gap-0.5 ${PUBLIC_NAV_CTRL} px-1 rounded-xl border-2 border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900`}
              title="Zoom de la vista"
            >
              <button
                type="button"
                onClick={() => changeZoom(-ZOOM_STEP)}
                disabled={zoom <= ZOOM_MIN}
                aria-label="Alejar"
                className="flex items-center justify-center w-8 h-8 rounded-lg text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800 disabled:opacity-35 disabled:cursor-not-allowed active:scale-95 transition-all"
                title="Alejar (−)"
              >
                <Minus size={16} strokeWidth={2.5} />
              </button>
              <button
                type="button"
                onClick={() => { setZoom(1); try { localStorage.setItem(ZOOM_KEY, "1"); } catch {} }}
                className="min-w-[2.75rem] px-1 text-center text-xs font-bold tabular-nums text-gray-600 dark:text-gray-300 hover:text-indigo-600 transition-colors"
                title="Restablecer a 100%"
              >
                {Math.round(zoom * 100)}%
              </button>
              <button
                type="button"
                onClick={() => changeZoom(ZOOM_STEP)}
                disabled={zoom >= ZOOM_MAX}
                aria-label="Acercar"
                className="flex items-center justify-center w-8 h-8 rounded-lg text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800 disabled:opacity-35 disabled:cursor-not-allowed active:scale-95 transition-all"
                title="Acercar (+)"
              >
                <Plus size={16} strokeWidth={2.5} />
              </button>
            </div>
          </div>

          {decodedPlanta && (
            <p className="sm:hidden order-[9998] basis-full flex items-center gap-1.5 font-black text-gray-900 dark:text-white text-base leading-tight tracking-tight truncate px-1" title={decodedPlanta}>
              <History size={16} className="text-amber-600 flex-shrink-0" />
              <span className="text-amber-600">Historial</span> · <span className="truncate">{isMicro ? category.label : <PlantTitle planta={decodedPlanta} />}</span>
            </p>
          )}
        </div>
      </header>

      <div className="flex-1 min-h-0 flex flex-col overflow-hidden" style={{ zoom }}>
        <div className="flex-1 min-h-0 flex flex-col w-full px-4 pt-4 pb-2 gap-3 overflow-hidden">
          {loading && (
            <div className="flex-1 flex flex-col items-center justify-center gap-4">
              <div className="w-10 h-10 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin" />
              <p className="text-gray-500 font-semibold text-lg">Cargando historial…</p>
            </div>
          )}

          {!loading && filteredGrouped.length === 0 && (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-10">
              <Package size={52} className="mx-auto text-gray-300 dark:text-gray-700 mb-4" />
              <p className="text-gray-600 dark:text-gray-400 font-bold text-2xl mb-2">
                {searchText ? "Sin resultados" : "No hay registros en el historial"}
              </p>
              <p className="text-gray-400 dark:text-gray-600 text-lg">
                {searchText ? `No hay coincidencias para “${searchText}”` : "Las órdenes terminadas aparecerán aquí"}
              </p>
              {searchText && (
                <button onClick={() => setSearchText("")} className="mt-3 text-indigo-600 font-bold text-base hover:underline">
                  Limpiar búsqueda
                </button>
              )}
            </div>
          )}

          {!loading && filteredGrouped.length > 0 && (
            <>
              <p className="flex-shrink-0 text-gray-500 dark:text-gray-400 text-sm font-semibold">
                {countLabel}
              </p>
              <div className="flex-1 min-h-0 bg-white dark:bg-gray-900 border-2 border-gray-200 dark:border-gray-700 rounded-2xl shadow-sm overflow-auto">
                <table className="w-full border-separate border-spacing-0">
                  <thead>
                    <tr>
                      <th className="sticky top-0 z-20 p-0 bg-gray-50 dark:bg-gray-800 border-b-2 border-gray-200 dark:border-gray-700" style={{ width: 12 }} aria-hidden="true" />
                      <th className="sticky top-0 z-20 px-3 py-3 text-left text-xs font-black text-gray-500 dark:text-gray-400 uppercase tracking-wider bg-gray-50 dark:bg-gray-800 border-b-2 border-gray-200 dark:border-gray-700">Ticket</th>
                      <th className="sticky top-0 z-20 px-4 py-3 text-left text-xs font-black text-gray-500 dark:text-gray-400 uppercase tracking-wider bg-gray-50 dark:bg-gray-800 border-b-2 border-gray-200 dark:border-gray-700">Material</th>
                      <th className="sticky top-0 z-20 px-3 py-3 text-left text-xs font-black text-gray-500 dark:text-gray-400 uppercase tracking-wider bg-gray-50 dark:bg-gray-800 border-b-2 border-gray-200 dark:border-gray-700">Estado</th>
                      <th className="sticky top-0 z-20 px-3 py-3 text-left text-xs font-black text-gray-500 dark:text-gray-400 uppercase tracking-wider bg-gray-50 dark:bg-gray-800 border-b-2 border-gray-200 dark:border-gray-700">Operador</th>
                      <th className="sticky top-0 z-20 px-3 py-3 text-left text-xs font-black text-gray-500 dark:text-gray-400 uppercase tracking-wider bg-gray-50 dark:bg-gray-800 border-b-2 border-gray-200 dark:border-gray-700">Fecha</th>
                      <th className="sticky top-0 z-20 px-3 py-3 text-left text-xs font-black text-gray-500 dark:text-gray-400 uppercase tracking-wider bg-gray-50 dark:bg-gray-800 border-b-2 border-gray-200 dark:border-gray-700">Confirmado</th>
                      <th className="sticky top-0 z-20 px-3 py-3 text-left text-xs font-black text-gray-500 dark:text-gray-400 uppercase tracking-wider bg-gray-50 dark:bg-gray-800 border-b-2 border-gray-200 dark:border-gray-700">Acciones</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredGrouped.map(group => {
                      const isFocused = groupMatchesFocus(group, focusKey);
                      return (
                        <OrderRow
                          key={group.key}
                          group={group}
                          onSelect={openTrace}
                          onRestore={viewOnly ? undefined : restoreSample}
                          onEdit={viewOnly ? undefined : setEditSample}
                          dismissedIds={dismissedIds}
                          confirmedDates={confirmedDates}
                          isFocused={isFocused}
                          rowRef={isFocused ? focusRef : undefined}
                        />
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>

        <footer className="flex-shrink-0 text-center text-gray-300 dark:text-gray-700 text-xs py-3 border-t border-gray-200 dark:border-gray-900">
          QC Track · Sistema de Control de Calidad
        </footer>
      </div>

      {editSample && (
        <EditTicketModal sample={editSample} onClose={() => setEditSample(null)} onSaved={loadSamples} />
      )}
    </div>
  );
}
