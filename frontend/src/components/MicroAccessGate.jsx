import axios from "axios";
import { Link, useLocation } from "react-router-dom";
import { ChevronLeft, Lock, Microscope } from "lucide-react";
import { useCategory } from "../context/CategoryContext";
import { useMicroAccess } from "../hooks/useMicroAccess";
import { getMicroAccessReason, saveMicroAccess } from "../lib/micro-access";
import { PUBLIC_NAV_HEADER, PUBLIC_NAV_INNER, PUBLIC_NAV_LOGO, PUBLIC_NAV_CTRL } from "../lib/publicNavbar";
import PinPrompt from "./PinPrompt";

function AccessScreen() {
  const category = useCategory();
  const location = useLocation();
  const backTo = location.state?.backTo || "/inicio";

  const requestAccess = async (pin) => {
    const { data } = await axios.post(category.api("/new-sample/auth"), { pin });
    return data;
  };

  return (
    <div className="min-h-screen flex flex-col relative overflow-hidden bg-[#f4f6fa] dark:bg-gray-950">
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        <img src="/bk-kao-01.png" alt="" className="absolute inset-0 w-full h-full object-cover object-top" width={1920} height={1080} decoding="async" />
      </div>

      <header className={`relative z-20 ${PUBLIC_NAV_HEADER} bg-white/80 backdrop-blur-md`}>
        <div className={PUBLIC_NAV_INNER}>
          <img src="/LogoKao.png" alt="KAO" className={PUBLIC_NAV_LOGO} />
          <Link
            to={backTo}
            className={`flex items-center gap-1.5 px-3 ${PUBLIC_NAV_CTRL} rounded-full border border-slate-200 dark:border-gray-600 bg-slate-50 dark:bg-gray-800 text-sm font-medium text-slate-600 dark:text-gray-300 hover:bg-white dark:hover:bg-gray-700 transition-colors`}
          >
            <ChevronLeft size={16} aria-hidden />
            Regresar
          </Link>
        </div>
      </header>

      <main className="relative z-10 flex-1 flex items-center justify-center px-4 py-10">
        <section
          aria-labelledby="micro-access-title"
          className="enter-up w-full max-w-md bg-white dark:bg-gray-900 border border-slate-200/80 dark:border-gray-700 rounded-2xl shadow-[0_16px_48px_rgba(15,23,42,0.12)] overflow-hidden"
        >
          <div className="h-[5px]" style={{ background: category.accent }} />
          <div className="px-5 pt-6 flex items-center gap-4">
            <span className="relative w-14 h-14 flex-shrink-0 rounded-2xl bg-teal-600 flex items-center justify-center shadow-md shadow-teal-600/30">
              <Microscope size={28} className="text-white" aria-hidden />
              <span className="absolute -bottom-1.5 -right-1.5 w-7 h-7 rounded-full bg-white dark:bg-gray-900 border-2 border-teal-600 flex items-center justify-center">
                <Lock size={13} className="text-teal-700 dark:text-teal-300" aria-hidden />
              </span>
            </span>
            <div className="min-w-0">
              <h1 id="micro-access-title" className="text-xl font-extrabold text-slate-900 dark:text-white tracking-tight">
                {category.label}
              </h1>
              <p className="text-sm font-semibold text-teal-700 dark:text-teal-300">Área restringida</p>
            </div>
          </div>
          <PinPrompt
            description={
              <>
                El <strong>jefe de turno</strong> o el <strong>gerente de producción</strong> entran para registrar solicitudes; los{" "}
                <strong>analistas</strong>, solo para consultar. Ingresa tu PIN para continuar.
              </>
            }
            request={requestAccess}
            onAuthorized={saveMicroAccess}
            initialError={getMicroAccessReason()}
            submitLabel="Entrar"
            tone="teal"
          />
        </section>
      </main>
    </div>
  );
}

/** Pide el PIN (jefe de turno / gerente, o analista en solo vista) antes de mostrar las pantallas de Microbiología. */
export default function MicroAccessGate({ children }) {
  const access = useMicroAccess();
  return access ? children : <AccessScreen />;
}
