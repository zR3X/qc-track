import { useMemo, useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import {
  AlertCircle,
  ArrowLeft,
  KeyRound,
  ArrowRight,
  ShieldCheck,
  CheckCircle2,
  Delete,
  Clock,
  Users,
} from "lucide-react";
import { ANALYST_GROUPS, shiftAt, shiftHours } from "../lib/analyst-shifts";

const QC_STEPS = [
  { label: "Ingreso", desc: "Muestra registrada" },
  { label: "Análisis", desc: "Control en laboratorio" },
  { label: "Aprobación", desc: "Confirmación de turno" },
];

const KEYPAD = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "back"];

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
  const [step, setStep] = useState("group"); // group | pin
  const [group, setGroup] = useState("");
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();

  const autoShift = useMemo(() => shiftAt(), []);

  const appendDigit = (d) => {
    if (loading || pin.length >= 8) return;
    setError("");
    setPin((p) => p + d);
  };

  const backspace = () => {
    if (loading) return;
    setError("");
    setPin((p) => p.slice(0, -1));
  };

  const goToPin = () => {
    if (!group) {
      setError("Selecciona el grupo en el que vas a trabajar");
      return;
    }
    setError("");
    setStep("pin");
  };

  const handleSubmit = async (e) => {
    e?.preventDefault?.();
    if (!pin || loading) return;
    if (!group) {
      setStep("group");
      setError("Selecciona el grupo en el que vas a trabajar");
      return;
    }
    setError("");
    setLoading(true);
    try {
      await login(pin, { analyst_group: group });
      navigate("/dashboard");
    } catch (err) {
      setError(err.response?.data?.error || "Error al iniciar sesión");
      setPin("");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex bg-white dark:bg-gray-950 overflow-hidden">
      <div className="relative w-full lg:w-[48%] flex flex-col px-6 sm:px-10 lg:px-12 xl:px-16 py-6 sm:py-8 overflow-hidden">
        <img
          src="/bk-login-2.png"
          alt=""
          className="absolute inset-0 w-full h-full object-cover object-center pointer-events-none"
          width={1672}
          height={941}
          decoding="async"
        />
        <div className="absolute inset-0 bg-white/82 pointer-events-none" />

        <div className="relative z-10 flex flex-col flex-1 min-h-0">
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
        </Enter>

        <div className="flex-1 flex flex-col justify-center max-w-[400px] w-full mx-auto py-8 sm:py-10">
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
              {step === "group"
                ? "Indica tu grupo de laboratorio. El turno se asigna solo según la hora."
                : "Ingresa tu código PIN para acceder al panel"}
            </p>
          </Enter>

          {error && (
            <div className="mt-6 flex items-start gap-2.5 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/60 text-red-600 dark:text-red-400 rounded-xl px-3.5 py-3 text-sm animate-slide-up">
              <AlertCircle size={16} className="flex-shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {step === "group" ? (
            <div className="mt-7 space-y-4">
              <Enter delay={220}>
                <div className="rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/80 dark:bg-indigo-950/40 px-3.5 py-3 flex items-start gap-2.5">
                  <Clock size={16} className="text-indigo-600 dark:text-indigo-400 flex-shrink-0 mt-0.5" aria-hidden />
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-indigo-800 dark:text-indigo-200">
                      Turno automático: {autoShift}
                    </p>
                    <p className="text-[11px] text-indigo-700/80 dark:text-indigo-300/80 mt-0.5 tabular-nums">
                      {shiftHours(autoShift)} · hora de México. Si cambia el horario durante la sesión, te avisaremos.
                    </p>
                  </div>
                </div>
              </Enter>

              <Enter delay={280}>
                <p className="text-[11px] font-bold uppercase tracking-widest text-gray-400 dark:text-gray-500 flex items-center gap-1.5 mb-2">
                  <Users size={12} aria-hidden /> Grupo de laboratorio *
                </p>
                <div className="grid grid-cols-2 gap-2.5" role="radiogroup" aria-label="Grupo de laboratorio">
                  {ANALYST_GROUPS.map((g) => {
                    const selected = group === g.id;
                    const wide = g.id === "Mixto";
                    return (
                      <button
                        key={g.id}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => { setGroup(g.id); setError(""); }}
                        className={`min-h-[56px] rounded-xl border-2 font-bold text-sm transition-all active:scale-[0.98]
                          ${wide ? "col-span-2" : ""}
                          ${selected
                            ? "border-indigo-500 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 shadow-sm shadow-indigo-500/15"
                            : "border-gray-200 dark:border-gray-700 bg-white/80 dark:bg-gray-900 text-gray-800 dark:text-gray-200 hover:border-indigo-300"
                          }`}
                      >
                        {g.label}
                      </button>
                    );
                  })}
                </div>
              </Enter>

              <Enter delay={340}>
                <button
                  type="button"
                  onClick={goToPin}
                  disabled={!group}
                  className="w-full mt-1 bg-indigo-600 hover:bg-indigo-500 text-white font-bold py-3.5 rounded-xl
                    transition-all text-[15px] disabled:opacity-40 disabled:cursor-not-allowed
                    flex items-center justify-center gap-2.5 shadow-lg shadow-indigo-600/25
                    active:scale-[0.985]"
                >
                  Continuar al PIN
                  <ArrowRight size={18} />
                </button>
              </Enter>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="mt-7 space-y-5">
              <Enter delay={200}>
                <button
                  type="button"
                  onClick={() => { setStep("group"); setError(""); }}
                  className="inline-flex items-center gap-2 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline flex-wrap"
                >
                  <Users size={13} aria-hidden />
                  Grupo {group}
                  <span className="text-gray-400 font-medium">·</span>
                  <Clock size={13} aria-hidden />
                  {autoShift}
                  <span className="text-gray-400 font-medium">· cambiar grupo</span>
                </button>
              </Enter>

              <Enter delay={240}>
                <div
                  className={`group relative rounded-xl border bg-gray-50/80 dark:bg-gray-900 transition-all
                    ${pin
                      ? "border-indigo-300 dark:border-indigo-600 ring-2 ring-indigo-500/10"
                      : "border-gray-200 dark:border-gray-700"
                    }`}
                >
                  <label className="absolute left-11 top-2 text-[11px] font-semibold text-gray-400 dark:text-gray-500 pointer-events-none">
                    Código PIN
                  </label>
                  <KeyRound
                    size={17}
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-300 dark:text-gray-600"
                  />
                  <input
                    type="password"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    autoComplete="one-time-code"
                    data-osk="off"
                    value={pin}
                    onChange={(e) => {
                      const v = e.target.value.replace(/\D/g, "").slice(0, 8);
                      setPin(v);
                      setError("");
                    }}
                    placeholder="••••"
                    autoFocus
                    className="w-full bg-transparent text-gray-900 dark:text-white rounded-xl pl-11 pr-4 pt-6 pb-2.5 text-[1.35rem] font-bold tracking-[0.35em]
                      focus:outline-none placeholder-gray-300 dark:placeholder-gray-600"
                  />
                </div>
              </Enter>

              <Enter delay={300}>
                <div className="grid grid-cols-3 gap-2">
                  {KEYPAD.map((key, i) => {
                    if (key === "") return <div key={`empty-${i}`} />;
                    if (key === "back") {
                      return (
                        <button
                          key="back"
                          type="button"
                          onClick={backspace}
                          disabled={loading || !pin}
                          className="h-16 rounded-xl bg-gray-100 dark:bg-gray-800 border border-gray-200 dark:border-gray-700
                            text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700
                            disabled:opacity-40 transition-all flex items-center justify-center active:scale-[0.97]"
                          aria-label="Borrar"
                        >
                          <Delete size={18} />
                        </button>
                      );
                    }
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => appendDigit(key)}
                        disabled={loading || pin.length >= 8}
                        className="h-16 rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700
                          text-gray-900 dark:text-white text-lg font-bold hover:border-indigo-300 hover:bg-indigo-50/60
                          dark:hover:bg-indigo-950/30 disabled:opacity-40 transition-all active:scale-[0.97]"
                      >
                        {key}
                      </button>
                    );
                  })}
                </div>
              </Enter>

              <Enter delay={360}>
                <button
                  type="submit"
                  disabled={loading || pin.length < 2}
                  className="w-full mt-1 bg-indigo-600 hover:bg-indigo-500 text-white font-bold py-3.5 rounded-xl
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
          )}

          <Enter delay={420} variant="fade">
            <div className="mt-8 flex items-center gap-2.5">
              <ShieldCheck size={15} className="text-gray-300 dark:text-gray-600 flex-shrink-0" />
              <p className="text-xs text-gray-400 dark:text-gray-500 leading-snug">
                Acceso con PIN. El grupo lo eliges tú; el turno (Matutino / Vespertino / Nocturno) sale del horario.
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
      </div>

      <div
        data-login-panel="visual"
        className="hidden lg:flex flex-1 relative overflow-hidden items-center login-enter-right"
        style={{ "--login-delay": "80ms" }}
      >
        <img
          src="/bk-login-1.png"
          alt=""
          className="absolute inset-0 w-full h-full object-cover"
          style={{ objectPosition: "98% center" }}
          width={1672}
          height={941}
          decoding="async"
        />
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              "linear-gradient(115deg, rgba(30,27,75,0.55) 0%, rgba(49,46,129,0.35) 45%, rgba(15,23,42,0.25) 100%)",
          }}
        />

        <div className="relative z-10 w-full px-10 xl:px-14 py-12">
          <Enter delay={280} variant="fade">
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/15 border border-white/20 mb-8 backdrop-blur-sm">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <span className="text-[11px] font-semibold text-white tracking-wide">Sistema operativo</span>
            </div>
          </Enter>

          <Enter delay={360}>
            <h2 className="font-display text-3xl xl:text-[2.5rem] font-black text-white tracking-tight leading-[1.15] max-w-lg drop-shadow-sm">
              Control de calidad<br />en tiempo real
            </h2>
            <p className="mt-4 text-[15px] text-white/90 leading-relaxed max-w-md drop-shadow-sm">
              Seguimiento de muestras, etapas y aprobaciones desde el laboratorio hasta la planta.
            </p>
          </Enter>

          <Enter delay={480}>
            <div className="mt-10 max-w-sm rounded-2xl bg-white/10 border border-white/15 p-5 backdrop-blur-md">
              {QC_STEPS.map((stepItem, i) => (
                <div key={stepItem.label} className="flex gap-3.5">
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
                      {stepItem.label}
                    </p>
                    <p className="text-xs text-white/75 mt-1.5">{stepItem.desc}</p>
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
