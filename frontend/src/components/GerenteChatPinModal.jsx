import { createPortal } from "react-dom";
import axios from "axios";
import { X, ShieldCheck } from "lucide-react";
import { useUpdateHold } from "../hooks/useAppUpdate";
import { useCategory } from "../context/CategoryContext";
import PinPrompt from "./PinPrompt";

/** PIN del gerente de producción para escribir en los chats con su nombre (30 min en esta pestaña). */
export default function GerenteChatPinModal({ onAuthorized, onClose }) {
  useUpdateHold();
  const category = useCategory();
  const request = async (pin) => {
    const { data } = await axios.post(category.api("/chat/gerente-auth"), { pin });
    return data;
  };

  return createPortal(
    <div className="fixed inset-0 bg-black/50 dark:bg-black/75 backdrop-blur-sm z-[70] flex items-center justify-center p-4 animate-backdrop-in">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="gerente-chat-title"
        className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700/80 rounded-2xl w-full max-w-sm flex flex-col shadow-2xl overflow-hidden animate-modal-in"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100 dark:border-gray-800">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 flex-shrink-0 rounded-xl bg-amber-100 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 flex items-center justify-center">
              <ShieldCheck size={20} aria-hidden />
            </span>
            <h3 id="gerente-chat-title" className="font-bold text-gray-900 dark:text-white text-sm">Escribir como gerente</h3>
          </div>
          <button type="button" onClick={onClose} aria-label="Cerrar" className="w-11 h-11 flex-shrink-0 flex items-center justify-center rounded-xl text-gray-400 hover:text-gray-700 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors">
            <X size={20} />
          </button>
        </div>
        <PinPrompt
          description={
            <>
              Ingrese su PIN para participar en los chats de los tickets como <strong>gerente de producción</strong>. Operadores y analistas verán sus mensajes destacados y con su nombre. La sesión se cierra sola a los 30 minutos o cuando pulse <strong>Salir</strong>.
            </>
          }
          request={request}
          onAuthorized={onAuthorized}
        />
      </div>
    </div>,
    document.body
  );
}
