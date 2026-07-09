import { useState, useEffect, useRef } from "react";
import axios from "axios";
import { Search, X } from "lucide-react";

/**
 * LookupField — autocomplete from /api/lookup
 *
 * Props:
 *   type        "empleados" | "materiales" | "tanques-cat"
 *   value       current display string
 *   onChange    (item) => void  — item is the raw object from the API
 *   placeholder string
 *   color       tailwind color prefix: "blue" | "emerald" | "violet" | "indigo"
 *   required    bool
 *   extraFilter (item) => bool  — optional pre-filter (use for cascading, e.g. filter tanques by planta)
 */
export default function LookupField({
  type,
  value,
  onChange,
  placeholder,
  color = "indigo",
  required = false,
  extraFilter,
}) {
  const [items, setItems]   = useState([]);
  const [query, setQuery]   = useState(value || "");
  const [open, setOpen]     = useState(false);
  const [loading, setLoading] = useState(false);
  const [fetched, setFetched] = useState(false);
  const wrapRef = useRef(null);

  // Sync when parent resets value
  useEffect(() => { setQuery(value || ""); }, [value]);

  // Re-fetch when type changes (shouldn't normally happen, but safe)
  useEffect(() => { setFetched(false); setItems([]); }, [type]);

  const fetchItems = async () => {
    if (fetched) return;
    setLoading(true);
    try {
      const r = await axios.get(`/api/lookup/${type}`);
      setItems(r.data);
      setFetched(true);
    } catch {}
    finally { setLoading(false); }
  };

  const getLabel = (item) => {
    if (type === "empleados") {
      const name = [item.nombre_empleado, item.apellido_empleado].filter(Boolean).join(" ");
      return `${item.numero_empleado}${name ? " — " + name : ""}`;
    }
    if (type === "materiales") {
      return `${item.codigo_material}${item.nombre_material ? " — " + item.nombre_material : ""}`;
    }
    if (type === "tanques-cat") {
      return `${item.tanque}${item.planta ? " (" + item.planta + ")" : ""}`;
    }
    return JSON.stringify(item);
  };

  const matchesQuery = (item, q) => {
    if (!q.trim()) return true;
    const lower = q.toLowerCase();
    if (type === "empleados") {
      return (
        String(item.numero_empleado || "").toLowerCase().includes(lower) ||
        (item.nombre_empleado  || "").toLowerCase().includes(lower) ||
        (item.apellido_empleado || "").toLowerCase().includes(lower)
      );
    }
    if (type === "materiales") {
      return (
        String(item.codigo_material || "").toLowerCase().includes(lower) ||
        (item.nombre_material || "").toLowerCase().includes(lower)
      );
    }
    if (type === "tanques-cat") {
      return (
        (item.tanque || "").toLowerCase().includes(lower) ||
        (item.planta || "").toLowerCase().includes(lower)
      );
    }
    return true;
  };

  const filtered = items
    .filter(item => !extraFilter || extraFilter(item))
    .filter(item => matchesQuery(item, query))
    .slice(0, 60);

  const handleSelect = (item) => {
    setQuery(getLabel(item));
    setOpen(false);
    onChange(item);
  };

  const handleClear = () => {
    setQuery("");
    setOpen(false);
    onChange({});
  };

  // Close on outside click
  useEffect(() => {
    const handler = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  return (
    <div ref={wrapRef} className="relative">
      <div className="relative">
        <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
        <input
          type="text"
          value={query}
          required={required}
          placeholder={placeholder}
          className={`w-full border-2 border-gray-300 rounded-xl pl-10 pr-10 py-3 text-base focus:outline-none focus:border-${color}-500 focus:ring-2 focus:ring-${color}-500/20 bg-white dark:bg-gray-800 dark:border-gray-600 dark:text-white dark:placeholder-gray-500`}
          onFocus={() => { fetchItems(); setOpen(true); }}
          onChange={e => { setQuery(e.target.value); setOpen(true); }}
        />
        {query && (
          <button
            type="button"
            onClick={handleClear}
            className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 active:scale-95 transition-all"
          >
            <X size={16} />
          </button>
        )}
      </div>

      {open && (
        <div className="absolute z-50 mt-1 w-full bg-white dark:bg-gray-800 border-2 border-gray-200 dark:border-gray-600 rounded-xl shadow-lg max-h-64 overflow-y-auto">
          {loading ? (
            <div className="px-4 py-4 text-base text-gray-400 flex items-center gap-2">
              <span className="w-4 h-4 border-2 border-gray-300 border-t-gray-600 rounded-full animate-spin" />
              Cargando…
            </div>
          ) : filtered.length === 0 ? (
            <div className="px-4 py-4 text-base text-gray-400">Sin resultados</div>
          ) : (
            filtered.map((item, i) => (
              <button
                key={i}
                type="button"
                onMouseDown={() => handleSelect(item)}
                className="w-full text-left px-4 py-3.5 text-base hover:bg-gray-50 dark:hover:bg-gray-700 active:bg-gray-100 dark:active:bg-gray-600 transition-colors border-b border-gray-100 dark:border-gray-700 last:border-0 min-h-[52px] flex flex-col justify-center"
              >
                {type === "empleados" && (
                  <>
                    <span className="font-mono font-bold text-gray-800 dark:text-gray-100">{item.numero_empleado}</span>
                    {(item.nombre_empleado || item.apellido_empleado) && (
                      <span className="text-gray-500 dark:text-gray-400 text-sm mt-0.5">
                        {[item.nombre_empleado, item.apellido_empleado].filter(Boolean).join(" ")}
                      </span>
                    )}
                  </>
                )}
                {type === "materiales" && (
                  <>
                    <span className="font-mono font-bold text-gray-800 dark:text-gray-100">{item.codigo_material}</span>
                    {item.nombre_material && (
                      <span className="text-gray-500 dark:text-gray-400 text-sm mt-0.5">{item.nombre_material}</span>
                    )}
                  </>
                )}
                {type === "tanques-cat" && (
                  <>
                    <span className="font-bold text-gray-800 dark:text-gray-100">{item.tanque}</span>
                    {item.planta && (
                      <span className="text-sm text-gray-400 dark:text-gray-500 mt-0.5 font-medium">{item.planta}</span>
                    )}
                  </>
                )}
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
