import { Link, useNavigate } from "react-router-dom";
import { FlaskConical, Droplets, Package, Cylinder, Microscope, ArrowRight, User, Lock } from "lucide-react";
import { PUBLIC_NAV_HEADER, PUBLIC_NAV_INNER, PUBLIC_NAV_LOGO, PUBLIC_NAV_CTRL } from "../lib/publicNavbar";
import { PT_ENABLED, MICRO_ENABLED } from "../config/featureFlags";
import { CATEGORIES } from "../lib/categories";
import TicketSearch from "../components/TicketSearch";

const CATS = [
  {
    title: "Orden de Producción",
    desc: "Seguimiento de órdenes de producción QC",
    icon: FlaskConical,
    accent: "#6366f1",
    path: "/ordenes",
    ready: true,
  },
  {
    title: CATEGORIES.micro.label,
    desc: "Solicitudes de análisis microbiológico del jefe de turno",
    icon: Microscope,
    accent: CATEGORIES.micro.accent,
    path: MICRO_ENABLED ? CATEGORIES.micro.basePath : null,
    ready: MICRO_ENABLED,
    restricted: true,
  },
  {
    title: CATEGORIES.pt.label,
    desc: "Control de calidad de los tanques de producto",
    icon: Cylinder,
    accent: "#8b5cf6",
    path: PT_ENABLED ? CATEGORIES.pt.basePath : null,
    ready: PT_ENABLED,
  },
  {
    title: "Análisis de Muestra",
    desc: "Registro y seguimiento de análisis de laboratorio",
    icon: Droplets,
    accent: "#3b82f6",
    path: "/tanques",
    ready: false,
  },
  {
    title: "Materia Prima",
    desc: "Control de calidad de materias primas",
    icon: Package,
    accent: "#10b981",
    path: "/materias-primas",
    ready: false,
  },
];

const DISABLED_ACCENT = "#cbd5e1";

/** Ola idéntica al mock (asset trazado desde el diseño). */
function WaveDecor() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 rounded-2xl overflow-hidden"
      style={{
        backgroundImage: "url(/card-wave.png)",
        backgroundRepeat: "no-repeat",
        backgroundPosition: "center bottom",
        backgroundSize: "100% 100%",
      }}
    />
  );
}

export default function CategoryHome() {
  const navigate = useNavigate();

  const onCatClick = (cat) => {
    if (!cat.path) return;
    navigate(cat.path);
  };

  return (
    <div className="min-h-screen flex flex-col transition-colors relative overflow-hidden bg-[#f4f6fa]">
      {/* Fondo corporativo Kao */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden enter-fade" aria-hidden="true">
        <img
          src="/bk-kao-01.png"
          alt=""
          className="absolute inset-0 w-full h-full object-cover object-top"
          width={1920}
          height={1080}
          decoding="async"
        />
      </div>

      <header className={`relative z-20 ${PUBLIC_NAV_HEADER} bg-white/80 backdrop-blur-md enter-fade`}>
        <div className={PUBLIC_NAV_INNER}>
          <img src="/LogoKao.png" alt="KAO" className={PUBLIC_NAV_LOGO} />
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

      <main className="relative z-10 flex-1 flex flex-col items-center justify-center px-4 sm:px-8 py-10">
        <div className="w-full max-w-5xl">
          <div className="mb-10 text-center">
            <h1 style={{ "--enter-delay": "80ms" }} className="enter-up text-[1.85rem] sm:text-4xl font-extrabold text-slate-800 dark:text-white tracking-tight leading-tight mb-2">
              ¿Qué vas a registrar?
            </h1>
            <p style={{ "--enter-delay": "150ms" }} className="enter-up text-slate-500 dark:text-gray-400 text-base sm:text-lg font-medium">
              Toca una opción para empezar
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 sm:gap-6">
            {CATS.map((cat, i) => {
              const Icon = cat.icon;
              const interactive = cat.ready;
              const accent = interactive ? cat.accent : DISABLED_ACCENT;
              return (
                <button
                  key={cat.title}
                  type="button"
                  onClick={() => onCatClick(cat)}
                  style={{ "--enter-delay": `${220 + i * 45}ms` }}
                  className={`enter-up group relative text-left rounded-[1.15rem] overflow-hidden border transition-all duration-200 aspect-[2.15/1] min-h-[140px] sm:min-h-[152px] cursor-pointer active:scale-[0.985] ${
                    interactive
                      ? "border-slate-200/80 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-[0_10px_32px_rgba(15,23,42,0.07)] dark:shadow-none hover:-translate-y-0.5 hover:shadow-[0_16px_40px_rgba(15,23,42,0.11)]"
                      : "border-slate-200 dark:border-gray-800 bg-slate-100/90 dark:bg-gray-900/60 shadow-none hover:-translate-y-0.5 hover:bg-slate-100 hover:shadow-[0_10px_28px_rgba(15,23,42,0.06)]"
                  }`}
                >
                  <div
                    className="absolute inset-x-0 top-0 h-[5px]"
                    style={{ background: accent }}
                  />
                  {interactive && <WaveDecor />}

                  <div className="relative h-full flex items-center gap-4 sm:gap-5 px-5 sm:px-6 py-5">
                    <div
                      className="relative flex-shrink-0 w-14 h-14 sm:w-[3.75rem] sm:h-[3.75rem] rounded-[0.85rem] flex items-center justify-center shadow-sm"
                      style={{ backgroundColor: accent }}
                    >
                      <Icon size={28} className="text-white" strokeWidth={2} />
                      {cat.restricted && (
                        <span
                          className="absolute -bottom-1.5 -right-1.5 w-7 h-7 rounded-full bg-white border-2 flex items-center justify-center shadow-sm"
                          style={{ borderColor: accent }}
                          aria-hidden
                        >
                          <Lock size={13} strokeWidth={2.5} style={{ color: accent }} />
                        </span>
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <h2 className={`font-bold text-base sm:text-xl leading-snug ${
                        interactive ? "text-slate-900 dark:text-white" : "text-slate-400 dark:text-gray-500"
                      }`}>
                        {cat.title}
                        {cat.restricted && <span className="sr-only"> (restringido)</span>}
                      </h2>
                      <p className={`text-sm sm:text-[0.95rem] leading-snug mt-1 line-clamp-2 ${
                        interactive ? "text-slate-500 dark:text-gray-400" : "text-slate-400 dark:text-gray-600"
                      }`}>
                        {cat.desc}
                      </p>
                      {!interactive && (
                        <span className="mt-2 inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-200 text-slate-500 dark:bg-gray-800 dark:text-gray-400">
                          Próximamente
                        </span>
                      )}
                      {interactive && cat.restricted && (
                        <span
                          className="mt-2 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold"
                          style={{ backgroundColor: `${accent}1a`, color: accent }}
                        >
                          <Lock size={11} strokeWidth={2.5} aria-hidden />
                          Con PIN · jefe de turno y analistas
                        </span>
                      )}
                    </div>

                    <div
                      className="flex-shrink-0 w-10 h-10 sm:w-11 sm:h-11 rounded-full flex items-center justify-center transition-all duration-200 group-hover:scale-105 group-hover:shadow-sm"
                      style={{ backgroundColor: `${accent}18` }}
                    >
                      {cat.restricted ? (
                        <Lock size={19} strokeWidth={2.5} style={{ color: accent }} aria-hidden />
                      ) : (
                        <ArrowRight
                          size={20}
                          className="transition-transform duration-200 group-hover:translate-x-0.5"
                          style={{ color: accent }}
                        />
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </main>

      <footer style={{ "--enter-delay": "500ms" }} className="enter-fade relative z-10 text-center text-slate-400 dark:text-gray-600 text-sm py-5">
        QC Track · Control de Calidad
      </footer>
    </div>
  );
}
