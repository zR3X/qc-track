import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import {
  Eye,
  EyeOff,
  AlertCircle,
  ArrowLeft,
  Sun,
  Moon,
  User,
  Lock,
  ArrowRight,
  ShieldCheck,
  CheckCircle2,
} from "lucide-react";

const QC_STEPS = [
  { label: "Ingreso", desc: "Muestra registrada" },
  { label: "Análisis", desc: "Control en laboratorio" },
  { label: "Aprobación", desc: "Confirmación de turno" },
];

function Enter({ children, delay = 0, className = "", variant = "up" }) {
  const anim =
    variant === "right" ? "login-enter-right" : variant === "fade" ? "login-enter-fade" : "login-enter";
  return (
    <div className={`${anim} ${className}`} style={{ "--login-delay": `${delay}ms` }}>
      {children}
    </div>
  );
}

export default function Login() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const { login } = useAuth();
  const { dark, toggle } = useTheme();
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await login(username, password);
      navigate("/dashboard");
    } catch (err) {
      setError(err.response?.data?.error || "Error al iniciar sesión");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex bg-white dark:bg-gray-950 overflow-hidden">
      {/* ═════ LEFT — Form ═══════════════════════════════════════ */}
      <div className="relative w-full lg:w-[48%] flex flex-col px-6 sm:px-10 lg:px-12 xl:px-16 py-6 sm:py-8">
        {/* Top bar */}
        <Enter delay={40} variant="fade" className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <img src="/LogoKao.png" alt="KAO" className="h-8 w-auto flex-shrink-0" />
            <div className="h-6 w-px bg-gray-200 dark:bg-gray-700 flex-shrink-0" />
            <div className="min-w-0">
              <p className="font-display text-[15px] font-black text-gray-900 dark:text-white tracking-tight leading-none">
                QC Track
              </p>
              <p className="text-[10px] text-gray-400 dark:text-gray-500 uppercase tracking-[0.16em] font-semibold mt-0.5">
                Control de Calidad
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={toggle}
            title={dark ? "Modo claro" : "Modo oscuro"}
            className="p-2.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900
              text-gray-500 dark:text-gray-400 hover:border-indigo-300 dark:hover:border-indigo-600
              hover:text-indigo-600 dark:hover:text-indigo-400 transition-all flex-shrink-0"
          >
            {dark ? <Sun size={16} className="text-amber-400" /> : <Moon size={16} className="text-indigo-500" />}
          </button>
        </Enter>

        {/* Form center */}
        <div className="flex-1 flex flex-col justify-center max-w-[400px] w-full mx-auto py-10 sm:py-12">
          <Enter delay={100}>
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 text-gray-400 dark:text-gray-500 hover:text-indigo-600
                dark:hover:text-indigo-400 text-xs font-semibold mb-8 transition-colors group w-fit"
            >
              <ArrowLeft size={13} className="group-hover:-translate-x-0.5 transition-transform" />
              Consulta pública
            </Link>
          </Enter>

          <Enter delay={160}>
            <h1 className="font-display text-[1.85rem] sm:text-[2.1rem] font-black text-gray-900 dark:text-white tracking-tight leading-none">
              Bienvenido
            </h1>
            <p className="mt-2.5 text-[15px] text-gray-400 dark:text-gray-500 leading-snug">
              Ingresa tus datos para acceder al panel de análisis
            </p>
          </Enter>

          {error && (
            <div className="mt-6 flex items-start gap-2.5 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 text-red-600 dark:text-red-400 rounded-xl px-3.5 py-3 text-sm animate-slide-up">
              <AlertCircle size={16} className="flex-shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-7 space-y-4">
            <Enter delay={240}>
              <div
                className={`group relative rounded-xl border bg-gray-50/80 dark:bg-gray-900 transition-all
                  ${username
                    ? "border-indigo-300 dark:border-indigo-600 ring-2 ring-indigo-500/10"
                    : "border-gray-200 dark:border-gray-700 focus-within:border-indigo-500 focus-within:ring-2 focus-within:ring-indigo-500/20 focus-within:bg-white dark:focus-within:bg-gray-900"
                  }`}
              >
                <label className="absolute left-11 top-2 text-[11px] font-semibold text-gray-400 dark:text-gray-500 pointer-events-none">
                  Usuario
                </label>
                <User
                  size={17}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-300 dark:text-gray-600
                    group-focus-within:text-indigo-500 transition-colors"
                />
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Tu usuario"
                  autoFocus
                  className="w-full bg-transparent text-gray-900 dark:text-white rounded-xl pl-11 pr-10 pt-6 pb-2.5 text-[15px] font-semibold
                    focus:outline-none placeholder-gray-300 dark:placeholder-gray-600"
                />
                {username.length > 0 && (
                  <CheckCircle2 size={17} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-emerald-500" />
                )}
              </div>
            </Enter>

            <Enter delay={300}>
              <div
                className="group relative rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50/80 dark:bg-gray-900
                  focus-within:border-indigo-500 focus-within:ring-2 focus-within:ring-indigo-500/20
                  focus-within:bg-white dark:focus-within:bg-gray-900 transition-all"
              >
                <label className="absolute left-11 top-2 text-[11px] font-semibold text-gray-400 dark:text-gray-500 pointer-events-none">
                  Contraseña
                </label>
                <Lock
                  size={17}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-300 dark:text-gray-600
                    group-focus-within:text-indigo-500 transition-colors"
                />
                <input
                  type={showPw ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full bg-transparent text-gray-900 dark:text-white rounded-xl pl-11 pr-11 pt-6 pb-2.5 text-[15px] font-semibold
                    focus:outline-none placeholder-gray-300 dark:placeholder-gray-600"
                />
                <button
                  type="button"
                  onClick={() => setShowPw(!showPw)}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-300 dark:text-gray-600
                    hover:text-gray-500 dark:hover:text-gray-400 transition-colors"
                  aria-label={showPw ? "Ocultar contraseña" : "Mostrar contraseña"}
                >
                  {showPw ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            </Enter>

            <Enter delay={360}>
              <button
                type="submit"
                disabled={loading || !username || !password}
                className="w-full mt-2 bg-indigo-600 hover:bg-indigo-500 text-white font-bold py-3.5 rounded-xl
                  transition-all text-[15px] disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-indigo-600
                  flex items-center justify-center gap-2.5 shadow-lg shadow-indigo-600/25 hover:shadow-indigo-500/35
                  active:scale-[0.985]"
              >
                {loading ? (
                  <>
                    <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    Iniciando...
                  </>
                ) : (
                  <>
                    Continuar
                    <ArrowRight size={18} />
                  </>
                )}
              </button>
            </Enter>
          </form>

          <Enter delay={420} variant="fade">
            <div className="mt-8 flex items-center gap-2.5">
              <ShieldCheck size={15} className="text-gray-300 dark:text-gray-600 flex-shrink-0" />
              <p className="text-xs text-gray-400 dark:text-gray-500 leading-snug">
                Acceso para analistas, jefes de turno y administradores
              </p>
            </div>
          </Enter>
        </div>

        <Enter delay={480} variant="fade">
          <p className="text-[11px] text-gray-300 dark:text-gray-600 text-center lg:text-left">
            QC Track · KAO
          </p>
        </Enter>
      </div>

      {/* ═════ RIGHT — Visual panel ══════════════════════════════ */}
      <div
        data-login-panel="visual"
        className="hidden lg:flex flex-1 relative overflow-hidden items-center bg-indigo-600 login-enter-right"
        style={{ "--login-delay": "80ms" }}
      >
        {/* Depth layers */}
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              "radial-gradient(ellipse 70% 55% at 85% 10%, rgba(165,180,252,0.35), transparent 50%), radial-gradient(ellipse 55% 45% at 10% 90%, rgba(49,46,129,0.55), transparent 55%), linear-gradient(160deg, #4f46e5 0%, #4338ca 45%, #312e81 100%)",
          }}
        />
        <div
          className="absolute inset-0 opacity-[0.06] pointer-events-none"
          style={{
            backgroundImage:
              "linear-gradient(rgba(255,255,255,1) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,1) 1px, transparent 1px)",
            backgroundSize: "56px 56px",
          }}
        />

        <div className="relative z-10 w-full px-10 xl:px-14 py-12">
          <Enter delay={280} variant="fade">
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/15 border border-white/20 mb-8">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <span className="text-[11px] font-semibold text-white tracking-wide">Sistema operativo</span>
            </div>
          </Enter>

          <Enter delay={360}>
            <h2 className="font-display text-3xl xl:text-[2.5rem] font-black text-white tracking-tight leading-[1.15] max-w-lg">
              Control de calidad<br />en tiempo real
            </h2>
            <p className="mt-4 text-[15px] text-indigo-100 leading-relaxed max-w-md">
              Seguimiento de muestras, fases y aprobaciones desde el laboratorio hasta la planta.
            </p>
          </Enter>

          <Enter delay={480}>
            <div className="mt-10 max-w-sm rounded-2xl bg-white/10 border border-white/15 p-5">
              {QC_STEPS.map((step, i) => (
                <div key={step.label} className="flex gap-3.5">
                  <div className="flex flex-col items-center">
                    <div
                      className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0
                        ${i < 2
                          ? "bg-white text-indigo-700 shadow-md shadow-indigo-950/20"
                          : "bg-indigo-500/80 border-2 border-white/40 text-white"
                        }`}
                    >
                      {i < 2 ? (
                        <CheckCircle2 size={16} strokeWidth={2.5} />
                      ) : (
                        <span className="text-xs font-black">{i + 1}</span>
                      )}
                    </div>
                    {i < QC_STEPS.length - 1 && (
                      <div className={`w-0.5 flex-1 min-h-[22px] my-1 rounded-full ${i === 0 ? "bg-white/60" : "bg-white/25"}`} />
                    )}
                  </div>
                  <div className={`${i === QC_STEPS.length - 1 ? "pb-0" : "pb-5"} pt-1`}>
                    <p className={`text-sm font-bold leading-none ${i < 2 ? "text-white" : "text-white/85"}`}>
                      {step.label}
                    </p>
                    <p className="text-xs text-indigo-100/80 mt-1.5">{step.desc}</p>
                  </div>
                </div>
              ))}
            </div>
          </Enter>
        </div>
      </div>
    </div>
  );
}
