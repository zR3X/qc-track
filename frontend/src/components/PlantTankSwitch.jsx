import { Link } from "react-router-dom";
import { Cylinder, LayoutGrid } from "lucide-react";
import { CATEGORIES } from "../lib/categories";
import { plantLabel } from "../lib/plant-names";
import { splitPlantName } from "./PlantTitle";

const SEGMENT = "flex items-center gap-2 h-9 px-3 rounded-[9px] border text-sm whitespace-nowrap transition-all";
const IDLE = `${SEGMENT} border-transparent font-semibold text-slate-500 dark:text-gray-400 hover:text-slate-800 dark:hover:text-gray-200 hover:bg-white/70 dark:hover:bg-gray-800 active:scale-95`;

/** Interruptor "Planta | Tanques XX" entre la vista de Orden de Producción y la de Tanques de la misma planta. */
export default function PlantTankSwitch({ active, opPlant, tankPlant, currentPath }) {
  if (!opPlant || !tankPlant) return null;

  const isOp = active === "op";
  const { detail } = splitPlantName(opPlant);
  const opTitle = detail ? `${plantLabel(opPlant)} ${detail}` : plantLabel(opPlant);

  const opContent = (
    <>
      <LayoutGrid size={17} strokeWidth={2.25} className={isOp ? "text-indigo-600 dark:text-indigo-400" : "text-slate-400 dark:text-gray-500"} />
      <span>{plantLabel(opPlant)}</span>
    </>
  );
  const tankContent = (
    <>
      <Cylinder size={17} strokeWidth={2.25} className={isOp ? "text-slate-400 dark:text-gray-500" : "text-violet-600 dark:text-violet-400"} />
      <span>Tanques {tankPlant}</span>
    </>
  );

  return (
    <nav
      aria-label="Cambiar entre órdenes y tanques"
      className="flex items-center h-10 p-0.5 gap-0.5 rounded-xl border border-slate-200 dark:border-gray-700 bg-slate-50 dark:bg-gray-900 flex-shrink-0"
    >
      {isOp ? (
        <span aria-current="page" title={opTitle} className={`${SEGMENT} border-indigo-200 dark:border-indigo-800/60 bg-indigo-50 dark:bg-indigo-950/40 font-bold text-slate-900 dark:text-white shadow-sm`}>
          {opContent}
        </span>
      ) : (
        <Link to={CATEGORIES.op.plantPath(opPlant)} title={`Ver órdenes de ${opTitle}`} className={IDLE}>
          {opContent}
        </Link>
      )}
      {isOp ? (
        <Link
          to={CATEGORIES.pt.plantPath(tankPlant)}
          state={{ backTo: currentPath }}
          title={`Ver Tanques de Producto ${tankPlant}`}
          className={IDLE}
        >
          {tankContent}
        </Link>
      ) : (
        <span aria-current="page" className={`${SEGMENT} border-violet-200 dark:border-violet-800/60 bg-violet-50 dark:bg-violet-950/40 font-bold text-slate-900 dark:text-white shadow-sm`}>
          {tankContent}
        </span>
      )}
    </nav>
  );
}
