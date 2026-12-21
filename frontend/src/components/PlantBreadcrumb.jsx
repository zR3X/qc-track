import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import axios from "axios";
import { Building2, Check, ChevronDown, ChevronRight, Cylinder, Factory, Home, Microscope } from "lucide-react";
import { splitPlantName } from "./PlantTitle";
import { plantLabel, sortPlants } from "../lib/plant-names";

/** Primer nivel de la ruta: la página de la que se llegó (backTo) o el selector de plantas. */
function rootCrumb(category, backTo) {
  const fromPlant = backTo?.match(/^\/ordenes\/([^/?#]+)/);
  if (fromPlant) return { to: backTo, label: plantLabel(decodeURIComponent(fromPlant[1])), Icon: Factory };
  if (category.fixedPlant && !backTo) return { to: "/inicio", label: "Inicio", Icon: Home };
  return { to: backTo || category.basePath, label: "Plantas", Icon: Building2 };
}

/** "Plantas › Multipropósitos ▾": el nombre abre un menú para cambiar de planta sin regresar. */
export default function PlantBreadcrumb({ category, planta, backTo }) {
  if (category.fixedPlant) return <FixedCrumb category={category} backTo={backTo} />;
  return <PlantMenuCrumb category={category} planta={planta} backTo={backTo} />;
}

/** Categoría de una sola vista (Microbiología): "Inicio › Microbiología" sin menú de plantas. */
function FixedCrumb({ category, backTo }) {
  const root = rootCrumb(category, backTo);
  return (
    <nav aria-label="Ruta" className="flex items-center gap-1.5 min-w-0 xl:flex-shrink-0 select-none">
      <Link
        to={root.to}
        className="flex items-center gap-1.5 px-2 h-9 rounded-lg text-sm font-medium text-slate-500 dark:text-gray-400 hover:bg-slate-100 dark:hover:bg-gray-800 hover:text-slate-700 dark:hover:text-gray-200 transition-colors flex-shrink-0"
        title="Regresar"
      >
        <root.Icon size={16} strokeWidth={2} />
        <span className="hidden 2xl:inline">{root.label}</span>
      </Link>
      <ChevronRight size={15} className="text-slate-300 dark:text-gray-600 flex-shrink-0" />
      <span className="flex items-center gap-1.5 px-2 h-9 min-w-0">
        <Microscope size={16} strokeWidth={2.25} className="text-teal-600 dark:text-teal-400 flex-shrink-0" />
        <span className="font-bold text-sm xl:text-base truncate text-teal-700 dark:text-teal-300">{category.label}</span>
      </span>
    </nav>
  );
}

function PlantMenuCrumb({ category, planta, backTo }) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [plants, setPlants] = useState(null);
  const ref = useRef(null);
  const isTank = category.hasOrders === false;
  const root = rootCrumb(category, backTo);
  const { detail } = splitPlantName(planta);
  const current = isTank ? `Tanques ${planta}` : plantLabel(planta);

  useEffect(() => {
    if (!open) return;
    const onDown = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    axios
      .get(category.api("/ccr/plantas?counts=1"))
      .then((r) => { if (!cancelled) setPlants(sortPlants(Array.isArray(r.data) ? r.data : [])); })
      .catch(() => { if (!cancelled) setPlants([]); });
    return () => { cancelled = true; };
  }, [open, category]);

  const choose = (next) => {
    setOpen(false);
    if (next === planta) return;
    navigate(category.plantPath(next), { state: backTo ? { backTo } : undefined });
  };

  return (
    <nav aria-label="Ruta" className="flex items-center gap-1.5 min-w-0 xl:flex-shrink-0 select-none">
      <Link
        to={root.to}
        className="flex items-center gap-1.5 px-2 h-9 rounded-lg text-sm font-medium text-slate-500 dark:text-gray-400 hover:bg-slate-100 dark:hover:bg-gray-800 hover:text-slate-700 dark:hover:text-gray-200 transition-colors flex-shrink-0"
        title="Regresar"
      >
        <root.Icon size={16} strokeWidth={2} />
        <span className="hidden 2xl:inline">{root.label}</span>
      </Link>
      <ChevronRight size={15} className="text-slate-300 dark:text-gray-600 flex-shrink-0" />

      <div ref={ref} className="relative min-w-0">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-haspopup="listbox"
          aria-expanded={open}
          className={`flex items-center gap-1.5 px-2 h-9 rounded-lg min-w-0 transition-colors ${
            open ? "bg-slate-100 dark:bg-gray-800" : "hover:bg-slate-100 dark:hover:bg-gray-800"
          }`}
          title="Cambiar de planta"
        >
          {isTank && <Cylinder size={16} strokeWidth={2.25} className="text-violet-600 dark:text-violet-400 flex-shrink-0" />}
          <span className={`font-bold text-sm xl:text-base truncate ${isTank ? "text-violet-700 dark:text-violet-300" : "text-slate-900 dark:text-white"}`}>
            {current}
          </span>
          {detail && <span className="hidden lg:inline text-xs font-bold text-slate-400 dark:text-gray-500 whitespace-nowrap">{detail}</span>}
          <ChevronDown size={15} className={`text-slate-400 flex-shrink-0 transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
        </button>

        {open && (
          <div
            role="listbox"
            className="absolute left-0 top-full mt-2 w-72 bg-white dark:bg-gray-900 border border-slate-200 dark:border-gray-700 rounded-2xl shadow-xl z-50 py-1.5 animate-soft-in"
          >
            <p className="px-4 pt-1.5 pb-2 text-[10px] font-black uppercase tracking-widest text-slate-400 dark:text-gray-500">
              {isTank ? "Plantas de tanques" : "Cambiar de planta"}
            </p>
            {plants === null && <p className="px-4 py-3 text-sm text-slate-400">Cargando…</p>}
            {plants?.length === 0 && <p className="px-4 py-3 text-sm text-slate-400">Sin plantas</p>}
            {plants?.map(({ planta: p, activas = 0 }) => {
              const selected = p === planta;
              const { detail: d } = splitPlantName(p);
              return (
                <button
                  key={p}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  onClick={() => choose(p)}
                  className={`w-full flex items-center gap-3 px-4 py-2.5 text-left transition-colors ${
                    selected ? "bg-indigo-50/70 dark:bg-indigo-950/30" : "hover:bg-slate-50 dark:hover:bg-gray-800"
                  }`}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-slate-800 dark:text-gray-100 truncate">
                      {isTank ? `Tanques ${p}` : plantLabel(p)}
                    </span>
                    {d && <span className="block text-xs font-bold text-slate-400 dark:text-gray-500">{d}</span>}
                  </span>
                  {Number(activas) > 0 ? (
                    <span className="text-[11px] font-bold text-white bg-indigo-500 rounded-full px-2 py-0.5 tabular-nums">{activas}</span>
                  ) : (
                    <span className="text-[11px] font-semibold text-slate-400">Sin trabajo</span>
                  )}
                  <Check size={15} className={`flex-shrink-0 ${selected ? "text-indigo-600" : "invisible"}`} />
                </button>
              );
            })}
          </div>
        )}
      </div>
    </nav>
  );
}
