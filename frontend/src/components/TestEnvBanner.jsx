import { FlaskConical } from "lucide-react";
import { isTestEnv } from "../lib/app-config";

export default function TestEnvBanner() {
  if (!isTestEnv()) return null;

  return (
    <>
      <div aria-hidden className="fixed inset-0 z-[1100] pointer-events-none border-4 border-amber-400" />
      <div
        role="status"
        className="fixed bottom-2 left-2 z-[1100] pointer-events-none flex items-center gap-1.5 rounded-full bg-amber-400 px-3 py-1.5 text-[11px] sm:text-xs font-bold uppercase tracking-wide text-amber-950 shadow-lg"
      >
        <FlaskConical size={14} aria-hidden />
        Ambiente de pruebas
      </div>
    </>
  );
}
