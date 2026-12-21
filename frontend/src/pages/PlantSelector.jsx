import { useState, useEffect } from "react";
import { useNavigate, Link } from "react-router-dom";
import { Factory, AlertCircle, Building2, Home, ChevronRight, User, ArrowRight, Cylinder, Microscope, Lock } from "lucide-react";
import axios from "axios";
import { PUBLIC_NAV_HEADER, PUBLIC_NAV_INNER, PUBLIC_NAV_LOGO, PUBLIC_NAV_CTRL } from "../lib/publicNavbar";
import { useCategory } from "../context/CategoryContext";
import { CATEGORIES } from "../lib/categories";
import { PT_ENABLED, MICRO_ENABLED, SHOW_TANKS_IN_PLANT_SELECTOR } from "../config/featureFlags";
import TicketSearch from "../components/TicketSearch";
import { splitPlantName } from "../components/PlantTitle";
import { sortPlants } from "../lib/plant-names";

/** "HIDROGENACION (H-1, H-2)" → "Hidrogenacion (H-1, H-2)": los códigos de reactor y las siglas (HS, QS) quedan en mayúsculas. */
function toTitleCase(str) {
  return str
    .split(" ")
    .map((w) => (/\d/.test(w) || w.length <= 3 ? w : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()))
    .join(" ");
}

const ACCENT = "#5D5FEF";
const TANKS = CATEGORIES.pt;
const MICRO = CATEGORIES.micro;

function PageBackground() {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden dark:hidden enter-fade" aria-hidden="true">
      <img
        src="/bk-kao-01.png"
        alt=""
        className="absolute inset-0 w-full h-full object-cover object-top"
        width={1920}
        height={1080}
        decoding="async"
      />
    </div>
  );
}

function PlantCard({ planta, activas, onClick, enterDelay = 0, accent = ACCENT, icon: Icon = Factory, locked = false }) {
  const active = activas > 0;
  const { name: title, detail } = splitPlantName(planta);
  const isDefault = accent === ACCENT;
  const tint = active && !isDefault ? { background: `${accent}14` } : undefined;

  return (
    <button
      type="button"
      onClick={onClick}
      style={{ "--enter-delay": `${enterDelay}ms` }}
      className={`enter-up group relative text-left rounded-2xl overflow-hidden bg-white dark:bg-gray-900 border border-slate-200/80 dark:border-gray-700 shadow-[0_8px_28px_rgba(15,23,42,0.06)] dark:shadow-none transition-all duration-200 active:scale-[0.98] ${
        active && isDefault
          ? "hover:-translate-y-0.5 hover:shadow-[0_14px_36px_rgba(93,95,239,0.14)]"
          : "hover:-translate-y-0.5 hover:shadow-[0_12px_32px_rgba(15,23,42,0.09)]"
      }`}
    >
      {/* Barra superior */}
      <div
        className="absolute inset-x-0 top-0 h-[4px]"
        style={{ background: active ? accent : "#E5E7EB" }}
      />

      <div className="pt-5 px-5 pb-0">
        {/* Icono + título + badge */}
        <div className="flex items-start gap-3.5">
          <div
            className={`relative flex-shrink-0 w-11 h-11 rounded-xl flex items-center justify-center ${
              !active ? "bg-slate-100 dark:bg-gray-800" : isDefault ? "bg-[#EEF0FF] dark:bg-indigo-950/50" : ""
            }`}
            style={tint}
          >
            <Icon
              size={22}
              style={{ color: active ? accent : "#94A3B8" }}
              strokeWidth={2}
            />
            {locked && (
              <span
                className="absolute -bottom-1.5 -right-1.5 w-6 h-6 rounded-full bg-white dark:bg-gray-900 border-2 flex items-center justify-center"
                style={{ borderColor: accent }}
                aria-hidden
              >
                <Lock size={11} strokeWidth={2.5} style={{ color: accent }} />
              </span>
            )}
          </div>

          <div className="min-w-0 flex-1 pt-0.5">
            <h2 className="font-bold text-[15px] sm:text-base text-slate-900 dark:text-white leading-snug truncate">
              {toTitleCase(title)}
              {locked && <span className="sr-only"> (restringido)</span>}
            </h2>
            {detail && (
              <p className="text-xs font-bold text-slate-500 dark:text-gray-400 truncate" title={detail}>
                {detail}
              </p>
            )}

            {active ? (
              <span
                className="mt-2 inline-flex items-center gap-1.5 text-white text-xs font-semibold px-2.5 py-1 rounded-full"
                style={{ background: accent }}
              >
                <span className="relative flex h-1.5 w-1.5 flex-shrink-0">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-white opacity-60" />
                  <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-white" />
                </span>
                {activas} {activas === 1 ? "muestra" : "muestras"}
              </span>
            ) : (
              <span className="mt-2 inline-flex items-center gap-1.5 bg-slate-100 dark:bg-gray-800 text-slate-500 dark:text-gray-400 text-xs font-semibold px-2.5 py-1 rounded-full">
                <span className="h-1.5 w-1.5 rounded-full bg-slate-400" />
                Sin trabajo
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Divider + footer */}
      <div className="mt-4 border-t border-slate-100 dark:border-gray-800 px-5 py-3.5 flex items-center justify-between">
        <span
          className="text-sm font-semibold"
          style={{ color: active || locked ? accent : "#94A3B8" }}
        >
          {locked ? "Entrar con PIN" : "Entrar"}
        </span>
        <div
          className={`w-8 h-8 rounded-full flex items-center justify-center transition-transform duration-200 group-hover:translate-x-0.5 ${
            !active && !locked ? "bg-slate-100 dark:bg-gray-800" : isDefault ? "bg-[#EEF0FF] dark:bg-indigo-950/40" : ""
          }`}
          style={locked ? { background: `${accent}14` } : tint}
        >
          {locked ? (
            <Lock size={15} strokeWidth={2.5} style={{ color: accent }} />
          ) : (
            <ArrowRight
              size={16}
              style={{ color: active ? accent : "#94A3B8" }}
            />
          )}
        </div>
      </div>
    </button>
  );
}

export default function PlantSelector() {
  const [plantas, setPlantas] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const navigate = useNavigate();
  const category = useCategory();
  const showTanks = PT_ENABLED && SHOW_TANKS_IN_PLANT_SELECTOR && category.id === "op";
  const [tankPlants, setTankPlants] = useState([]);
  const showMicro = MICRO_ENABLED && category.id === "op";
  const [microActivas, setMicroActivas] = useState(null);

  useEffect(() => {
    if (!showTanks) return;
    axios
      .get(TANKS.api("/ccr/plantas?counts=1"))
      .then((r) => setTankPlants([...r.data].sort((a, b) => a.planta.localeCompare(b.planta))))
      .catch(() => setTankPlants([]));
  }, [showTanks]);

  useEffect(() => {
    if (!showMicro) return;
    axios
      .get(MICRO.api("/ccr/plantas?counts=1"))
      .then((r) => setMicroActivas(r.data.reduce((sum, p) => sum + (Number(p.activas) || 0), 0)))
      .catch(() => setMicroActivas(0));
  }, [showMicro]);

  useEffect(() => {
    setLoading(true);
    axios
      .get(category.api("/ccr/plantas?counts=1"))
      .then((r) => {
        setPlantas(sortPlants(r.data));
        setLoading(false);
      })
      .catch(() => {
        setError("No se pudieron cargar las plantas");
        setLoading(false);
      });
  }, [category]);

  return (
    <div className="min-h-screen bg-[#f7f8fc] dark:bg-gray-950 flex flex-col relative overflow-hidden">
      <PageBackground />

      <header className={`relative z-20 ${PUBLIC_NAV_HEADER} enter-fade`}>
        <div className={PUBLIC_NAV_INNER}>
          <img src="/LogoKao.png" alt="KAO" className={PUBLIC_NAV_LOGO} />

          <nav className="flex items-center gap-2 sm:gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => navigate("/inicio")}
              className={`flex items-center gap-1.5 px-3 ${PUBLIC_NAV_CTRL} rounded-full border border-slate-200 dark:border-gray-600 bg-slate-50 dark:bg-gray-800 text-sm font-medium text-slate-600 dark:text-gray-300 hover:bg-white dark:hover:bg-gray-700 active:scale-95 transition-all flex-shrink-0`}
            >
              <Home size={15} strokeWidth={2} />
              <span>Inicio</span>
            </button>
            <ChevronRight size={16} className="hidden md:block text-slate-400 dark:text-gray-500 flex-shrink-0" />
            <span className="hidden md:inline text-sm font-medium text-slate-600 dark:text-gray-300 truncate">
              {category.label}
            </span>
          </nav>

          <TicketSearch />

          <Link
            to="/login"
            className={`ml-auto flex items-center gap-2 px-2 ${PUBLIC_NAV_CTRL} text-sm font-medium text-slate-600 dark:text-gray-300 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors flex-shrink-0`}
          >
            <User size={16} strokeWidth={2} />
            <span className="hidden sm:inline">Analistas</span>
          </Link>
        </div>
      </header>

      <main className="relative z-10 flex-1 flex flex-col items-center px-4 sm:px-6 py-8">
        <div className="w-full max-w-5xl">
          <div className="mb-8 text-center sm:text-left">
            <h1 style={{ "--enter-delay": "80ms" }} className="enter-up text-3xl sm:text-4xl font-extrabold text-slate-800 dark:text-white tracking-tight leading-tight mb-2">
              ¿En qué planta trabajas?
            </h1>
            <p style={{ "--enter-delay": "150ms" }} className="enter-up text-slate-500 dark:text-gray-400 text-base sm:text-lg font-medium">
              Toca el nombre de tu planta
            </p>
          </div>

          {loading && (
            <div style={{ "--enter-delay": "200ms" }} className="enter-fade grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
              {[1, 2, 3, 4].map((i) => (
                <div
                  key={i}
                  className="bg-white dark:bg-gray-900 border border-slate-200 dark:border-gray-800 rounded-2xl overflow-hidden animate-pulse"
                >
                  <div className="h-1 bg-slate-200 dark:bg-gray-700" />
                  <div className="p-5 flex gap-3">
                    <div className="w-11 h-11 rounded-xl bg-slate-200 dark:bg-gray-800" />
                    <div className="flex-1 space-y-2 pt-1">
                      <div className="h-4 w-28 bg-slate-200 dark:bg-gray-700 rounded" />
                      <div className="h-5 w-20 bg-slate-100 dark:bg-gray-800 rounded-full" />
                    </div>
                  </div>
                  <div className="border-t border-slate-100 dark:border-gray-800 px-5 py-3.5 flex justify-between">
                    <div className="h-4 w-12 bg-slate-100 dark:bg-gray-800 rounded" />
                    <div className="w-8 h-8 rounded-full bg-slate-100 dark:bg-gray-800" />
                  </div>
                </div>
              ))}
            </div>
          )}

          {!loading && error && (
            <div className="bg-white dark:bg-gray-900 border border-red-200 dark:border-red-800 rounded-2xl p-10 text-center shadow-sm">
              <AlertCircle size={48} className="mx-auto text-red-400 mb-4" />
              <p className="text-slate-800 dark:text-gray-100 font-bold text-xl mb-2">Hubo un problema</p>
              <p className="text-slate-500 dark:text-gray-400 text-base mb-8">No se pudieron cargar las plantas</p>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-8 py-3.5 rounded-2xl bg-indigo-600 hover:bg-indigo-500 active:scale-95 text-white font-bold text-lg transition-all shadow-md"
              >
                Intentar de nuevo
              </button>
            </div>
          )}

          {!loading && !error && plantas.length === 0 && (
            <div className="bg-white dark:bg-gray-900 border border-slate-200 dark:border-gray-800 rounded-2xl p-10 text-center shadow-sm">
              <Building2 size={48} className="mx-auto text-slate-300 dark:text-gray-700 mb-4" />
              <p className="text-slate-600 dark:text-gray-400 font-bold text-xl">No hay plantas disponibles</p>
            </div>
          )}

          {!loading && !error && plantas.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
              {plantas.map(({ planta, activas }, i) => (
                <PlantCard
                  key={planta}
                  planta={planta}
                  activas={activas}
                  enterDelay={200 + i * 45}
                  onClick={() => navigate(category.plantPath(planta))}
                />
              ))}
            </div>
          )}

          {showTanks && !loading && !error && tankPlants.length > 0 && (
            <section className="mt-10" aria-labelledby="tanques-producto-title">
              <div
                style={{ "--enter-delay": `${240 + plantas.length * 45}ms` }}
                className="enter-up mb-4 flex items-center gap-3"
              >
                <div className="min-w-0">
                  <h2 id="tanques-producto-title" className="text-lg font-bold text-slate-800 dark:text-white leading-tight">
                    {TANKS.label}
                  </h2>
                  <p className="text-sm text-slate-500 dark:text-gray-400">
                    ¿Vas a muestrear un tanque? Elige su planta
                  </p>
                </div>
                <div className="hidden sm:block flex-1 h-px ml-3 bg-gradient-to-r from-slate-200 to-transparent dark:from-gray-800" />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
                {tankPlants.map(({ planta, activas }, i) => (
                  <PlantCard
                    key={planta}
                    planta={planta}
                    activas={activas}
                    accent={TANKS.accent}
                    icon={Cylinder}
                    enterDelay={280 + (plantas.length + i) * 45}
                    onClick={() => navigate(TANKS.plantPath(planta), { state: { backTo: category.basePath } })}
                  />
                ))}
              </div>
            </section>
          )}

          {showMicro && !loading && !error && microActivas != null && (
            <section className="mt-10" aria-labelledby="microbiologia-title">
              <div
                style={{ "--enter-delay": `${260 + (plantas.length + tankPlants.length) * 45}ms` }}
                className="enter-up mb-4 flex items-center gap-3"
              >
                <div className="min-w-0">
                  <h2 id="microbiologia-title" className="text-lg font-bold text-slate-800 dark:text-white leading-tight">
                    {MICRO.label}
                  </h2>
                  <p className="text-sm text-slate-500 dark:text-gray-400">
                    Solicitudes del jefe de turno para análisis microbiológico
                  </p>
                </div>
                <div className="hidden sm:block flex-1 h-px ml-3 bg-gradient-to-r from-slate-200 to-transparent dark:from-gray-800" />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
                <PlantCard
                  planta={MICRO.label}
                  activas={microActivas}
                  accent={MICRO.accent}
                  icon={Microscope}
                  locked
                  enterDelay={300 + (plantas.length + tankPlants.length) * 45}
                  onClick={() => navigate(MICRO.basePath, { state: { backTo: category.basePath } })}
                />
              </div>
            </section>
          )}
        </div>
      </main>

      <footer style={{ "--enter-delay": "500ms" }} className="enter-fade relative z-10 text-center text-slate-400 dark:text-gray-600 text-sm py-5">
        QC Track · Control de Calidad
      </footer>
    </div>
  );
}
