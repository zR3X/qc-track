import { useNavigate } from "react-router-dom";
import { FlaskConical, Droplets, Package, Beaker, Sun, Moon } from "lucide-react";
import { useTheme } from "../context/ThemeContext";

const CATS = [
  {
    title: "Orden de Producción",
    desc: "Seguimiento de órdenes de producción QC",
    icon: FlaskConical,
    bg: "bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/30 dark:hover:bg-indigo-950/50",
    iconBg: "bg-indigo-600",
    border: "border-indigo-200 hover:border-indigo-400 dark:border-indigo-800 dark:hover:border-indigo-600",
    text: "text-indigo-700 dark:text-indigo-300",
    path: "/ordenes",
  },
  {
    title: "Tanques",
    desc: "Control de calidad de tanques",
    icon: Droplets,
    bg: "bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/30 dark:hover:bg-blue-950/50",
    iconBg: "bg-blue-600",
    border: "border-blue-200 hover:border-blue-400 dark:border-blue-800 dark:hover:border-blue-600",
    text: "text-blue-700 dark:text-blue-300",
    path: "/tanques",
  },
  {
    title: "Materias Primas",
    desc: "Análisis de materias primas Bulk y Embasado",
    icon: Package,
    bg: "bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/30 dark:hover:bg-emerald-950/50",
    iconBg: "bg-emerald-600",
    border: "border-emerald-200 hover:border-emerald-400 dark:border-emerald-800 dark:hover:border-emerald-600",
    text: "text-emerald-700 dark:text-emerald-300",
    path: "/materias-primas",
  },
  {
    title: "Análisis Varios",
    desc: "Análisis generales y parámetros libres",
    icon: Beaker,
    bg: "bg-violet-50 hover:bg-violet-100 dark:bg-violet-950/30 dark:hover:bg-violet-950/50",
    iconBg: "bg-violet-600",
    border: "border-violet-200 hover:border-violet-400 dark:border-violet-800 dark:hover:border-violet-600",
    text: "text-violet-700 dark:text-violet-300",
    path: "/analisis-varios",
  },
];

export default function CategoryHome() {
  const navigate = useNavigate();
  const { dark, toggle } = useTheme();

  return (
    <div className="min-h-screen bg-gray-100 dark:bg-gray-950 flex flex-col transition-colors">
      {/* Header */}
      <header className="bg-white dark:bg-gray-900 border-b-2 border-gray-200 dark:border-gray-800 sticky top-0 z-20 shadow-sm h-16">
        <div className="w-full h-full px-5 flex items-center justify-between">
          <img src="/LogoKao.png" alt="KAO" className="h-8 w-auto flex-shrink-0" />
          <button
            onClick={toggle}
            title={dark ? "Cambiar a modo claro" : "Cambiar a modo oscuro"}
            className="flex items-center gap-2 px-4 py-3 rounded-xl border-2 border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:border-gray-300 dark:hover:border-gray-600 active:scale-95 transition-all font-semibold text-sm min-h-[48px]"
          >
            {dark
              ? <><Sun size={18} className="text-amber-400" /> Modo claro</>
              : <><Moon size={18} className="text-indigo-500" /> Modo oscuro</>
            }
          </button>
        </div>
      </header>

      {/* Main */}
      <main className="flex-1 flex flex-col items-center justify-center px-4 sm:px-6 py-10">
        <div className="w-full max-w-5xl">
          <div className="mb-8">
            <h1 className="text-3xl sm:text-4xl font-black text-gray-900 dark:text-white leading-tight mb-2">
              ¿Qué vas a registrar?
            </h1>
            <p className="text-gray-500 dark:text-gray-400 text-lg font-medium">Toca una opción para empezar</p>
          </div>

          <div className="grid grid-cols-2 gap-4">
            {CATS.map(cat => {
              const Icon = cat.icon;
              return (
                <button
                  key={cat.path}
                  onClick={() => navigate(cat.path)}
                  className="group relative text-left rounded-2xl shadow-sm active:scale-[0.96] active:shadow-inner transition-all duration-150 overflow-hidden border-2 bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-700 hover:border-indigo-300 hover:shadow-md min-h-[160px]"
                >
                  <div className={`h-2 w-full ${cat.iconBg}`} />
                  <div className="p-5 sm:p-6">
                    <div className={`w-14 h-14 rounded-xl flex items-center justify-center mb-4 ${cat.iconBg}`}>
                      <Icon size={28} className="text-white" />
                    </div>
                    <h2 className="font-black text-xl sm:text-2xl text-gray-900 dark:text-white leading-tight mb-1">{cat.title}</h2>
                    <p className="text-gray-500 dark:text-gray-400 text-base leading-snug">{cat.desc}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </main>

      <footer className="text-center text-gray-400 dark:text-gray-600 text-sm py-5">
        QC Track · Control de Calidad
      </footer>
    </div>
  );
}
