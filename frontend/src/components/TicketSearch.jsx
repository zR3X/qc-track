import { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import { Cylinder, Factory, History, Microscope, Search } from "lucide-react";
import { useCategory } from "../context/CategoryContext";
import { CATEGORIES } from "../lib/categories";
import { PT_ENABLED, MICRO_ENABLED } from "../config/featureFlags";
import SampleStatusBadge from "./SampleStatusBadge";

const MAX_RESULTS = 8;

/** Ícono, colores y subtítulo de cada categoría en la lista de resultados. */
const RESULT_STYLE = {
  op: {
    Icon: Factory,
    title: "Orden de Producción",
    icon: "bg-indigo-100 dark:bg-indigo-900/40 text-indigo-600 dark:text-indigo-300",
    ticket: "text-indigo-700 dark:text-indigo-300",
    place: (item) => item.planta,
  },
  pt: {
    Icon: Cylinder,
    title: "Tanques de Producto",
    icon: "bg-violet-100 dark:bg-violet-900/40 text-violet-600 dark:text-violet-300",
    ticket: "text-violet-700 dark:text-violet-300",
    place: (item) => `Tanques ${item.planta}${item.reactor ? ` · ${item.reactor}` : ""}`,
  },
  micro: {
    Icon: Microscope,
    title: "Microbiología",
    icon: "bg-teal-100 dark:bg-teal-900/40 text-teal-600 dark:text-teal-300",
    ticket: "text-teal-700 dark:text-teal-300",
    place: (item) => `Microbiología${item.reactor ? ` · Lote ${item.reactor}` : ""}`,
  },
};

const SEARCH_CATEGORIES = [
  CATEGORIES.op,
  ...(PT_ENABLED ? [CATEGORIES.pt] : []),
  ...(MICRO_ENABLED ? [CATEGORIES.micro] : []),
];

function matchesLookup(s, query) {
  const q = String(query).replace(/[#\s]/g, "").trim();
  if (!q) return false;
  const ticket = String(s.ticket || s.id || "");
  const orden = String(s.codigo_orden || s.code || "");
  return ticket.startsWith(q) || orden.startsWith(q);
}

function toLookupItem(s) {
  return {
    id: s.id,
    ticket: s.ticket || s.id,
    codigo_orden: s.codigo_orden || s.code || null,
    planta: s.planta || null,
    material: s.nombre_material || s.product_name || null,
    reactor: s.nombre_reactor || s.codigo_reactor || null,
    status: s.status,
    fase: s.fase || 1,
    operador: [s.nombre_empleado, s.apellido_empleado].filter(Boolean).join(" ") || null,
    historial: !!s.confirmado_operador && ["completed", "rejected", "cancelled"].includes(s.status),
  };
}

/** Coincidencias de una categoría: lookup del backend y, si falla o no hay nada, la lista pública. */
async function lookupIn(cat, query) {
  let items = [];
  try {
    const r = await axios.get(cat.api("/samples/public/lookup"), { params: { q: query } });
    if (Array.isArray(r.data)) items = r.data;
  } catch {
    items = [];
  }
  if (items.length === 0) {
    try {
      const r = await axios.get(cat.api("/samples/public"));
      const list = Array.isArray(r.data) ? r.data : [];
      const seen = new Set();
      for (const s of list) {
        if (!matchesLookup(s, query)) continue;
        const key = `${String(s.planta || "").toUpperCase()}|${s.codigo_orden || s.ticket || s.id}`;
        if (seen.has(key)) continue;
        seen.add(key);
        items.push(toLookupItem(s));
        if (items.length >= MAX_RESULTS) break;
      }
    } catch {
      items = [];
    }
  }
  return items.map((item) => ({ ...item, categoryId: cat.id }));
}

/** 0 = ticket exacto, 1 = orden exacta, 2 = ticket que empieza con lo buscado, 3 = resto. */
function matchRank(item, query) {
  const ticket = String(item.ticket ?? "");
  if (ticket === query) return 0;
  if (item.codigo_orden && String(item.codigo_orden) === query) return 1;
  if (ticket.startsWith(query)) return 2;
  return 3;
}

/** Junta los resultados de las categorías: exactos primero y los tickets parecidos del menor al mayor. */
function mergeResults(lists, query) {
  return lists
    .flat()
    .map((item, index) => ({ item, index, rank: matchRank(item, query) }))
    .sort((a, b) =>
      a.rank - b.rank
      || (a.rank === 2 ? Number(a.item.ticket) - Number(b.item.ticket) : 0)
      || a.index - b.index)
    .slice(0, MAX_RESULTS)
    .map(({ item }) => item);
}

/** Buscador de ticket u orden de la navbar pública (Ctrl/⌘ K). Lleva a la planta con ?focus=. */
export default function TicketSearch() {
  const navigate = useNavigate();
  const category = useCategory();
  const wrapRef = useRef(null);
  const inputRef = useRef(null);
  const [q, setQ] = useState("");
  const [results, setResults] = useState([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(0);

  useEffect(() => {
    const onDown = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        inputRef.current?.focus();
        setOpen(true);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    const query = q.replace(/[#\s]/g, "").trim();
    if (!query) {
      setResults([]);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    const t = setTimeout(async () => {
      try {
        const items = mergeResults(await Promise.all(SEARCH_CATEGORIES.map((c) => lookupIn(c, query))), query);
        if (!cancelled) {
          setResults(items);
          setActive(0);
          setOpen(true);
        }
      } catch {
        if (!cancelled) setResults([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 220);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [q, category]);

  const go = (item) => {
    if (!item?.planta) return;
    const focus = item.ticket || item.codigo_orden || item.id;
    const cat = CATEGORIES[item.categoryId] || category;
    const suffix = item.historial ? "/historial" : "";
    navigate(cat.plantPath(item.planta, `${suffix}?focus=${encodeURIComponent(focus)}`));
  };

  const onKeyDown = (e) => {
    if (!open || results.length === 0) {
      if (e.key === "Enter") e.preventDefault();
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => Math.min(i + 1, results.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      go(results[active]);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  };

  const query = q.replace(/[#\s]/g, "").trim();
  const showList = open && query.length > 0;
  const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

  return (
    <div ref={wrapRef} className="relative flex-1 min-w-0 max-w-xl mx-2 sm:mx-4">
      <div className="relative">
        <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
        <input
          ref={inputRef}
          type="search"
          inputMode="numeric"
          aria-label={category?.hasOrders === false ? "Buscar ticket" : "Buscar ticket u orden"}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setLoading(e.target.value.replace(/[#\s]/g, "").trim().length > 0);
            setOpen(true);
          }}
          onFocus={() => query && setOpen(true)}
          onKeyDown={onKeyDown}
          placeholder={category?.hasOrders === false ? "Buscar ticket…" : "Buscar ticket u orden…"}
          className="w-full h-10 pl-11 pr-4 sm:pr-16 rounded-full border border-slate-200/80 dark:border-gray-700 bg-slate-100/80 dark:bg-gray-800 text-slate-900 dark:text-white text-sm font-medium placeholder-slate-400 dark:placeholder-gray-500 focus:outline-none focus:bg-white dark:focus:bg-gray-900 focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-300 transition-all"
        />
        <kbd className="absolute right-3.5 top-1/2 -translate-y-1/2 hidden sm:inline-flex items-center gap-0.5 px-2 py-0.5 rounded-md bg-white dark:bg-gray-700 border border-slate-200 dark:border-gray-600 text-[10px] font-semibold text-slate-400 dark:text-gray-400 pointer-events-none select-none">
          {isMac ? "⌘" : "Ctrl"} K
        </kbd>
      </div>
      {showList && (
        <div className="absolute left-0 right-0 top-full mt-2 bg-white dark:bg-gray-900 border border-slate-200 dark:border-gray-700 rounded-2xl shadow-xl overflow-hidden z-50">
          {loading && results.length === 0 ? (
            <p className="px-4 py-3 text-sm text-slate-400">Buscando…</p>
          ) : results.length === 0 ? (
            <p className="px-4 py-3 text-sm text-slate-400">Sin resultados para “{query}”</p>
          ) : (
            results.map((item, i) => {
              const style = RESULT_STYLE[item.categoryId] || RESULT_STYLE.op;
              return (
              <button
                key={`${item.categoryId}-${item.planta}-${item.id}`}
                type="button"
                onMouseEnter={() => setActive(i)}
                onClick={() => go(item)}
                className={`w-full text-left px-4 py-3 flex items-center gap-3 transition-colors ${
                  i === active ? "bg-indigo-50 dark:bg-indigo-950/40" : "hover:bg-slate-50 dark:hover:bg-gray-800"
                }`}
              >
                <span
                  className={`w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 ${style.icon}`}
                  title={style.title}
                >
                  <style.Icon size={18} strokeWidth={2.25} />
                </span>
                <span className={`min-w-[3.5rem] font-mono font-black text-lg leading-none ${style.ticket}`}>
                  #{item.ticket}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-bold text-slate-800 dark:text-gray-100 truncate">
                    {item.material || "Sin material"}
                  </span>
                  <span className="block text-xs text-slate-500 dark:text-gray-400 truncate">
                    {style.place(item)}
                    {item.codigo_orden ? ` · ${item.codigo_orden}` : ""}
                    {item.fase > 1 ? ` · Etapa ${item.fase}` : ""}
                  </span>
                </span>
                <span className="flex-shrink-0">
                  {item.historial ? (
                    <span
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 text-xs font-bold"
                      title="Ya está en el historial"
                    >
                      <History size={13} strokeWidth={2.5} />
                      Historial
                    </span>
                  ) : (
                    <SampleStatusBadge status={item.status} />
                  )}
                </span>
              </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
