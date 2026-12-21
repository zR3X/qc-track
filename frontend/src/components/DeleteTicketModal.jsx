import { createPortal } from "react-dom";
import axios from "axios";
import { X, Trash2, AlertTriangle } from "lucide-react";
import { useUpdateHold } from "../hooks/useAppUpdate";
import { useCategory } from "../context/CategoryContext";
import PinPrompt from "./PinPrompt";
import { isTicketEditable } from "../lib/ticket-edit";

/**
 * Eliminar un ticket capturado por error (misma regla que editar):
 * etapa 1, pasos (salvo Ingreso) pendientes, PIN de jefe de turno / gerente.
 */
export default function DeleteTicketModal({ sample, onClose, onDeleted }) {
  useUpdateHold();
  const category = useCategory();

  if (!sample || !isTicketEditable(sample)) {
    return createPortal(
      <div className="fixed inset-0 z-[80] bg-black/50 dark:bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 animate-backdrop-in">
        <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-2xl w-full max-w-sm shadow-2xl overflow-hidden animate-modal-in">
          <div className="h-1 bg-rose-500" />
          <div className="p-5 space-y-3">
            <p className="text-sm font-semibold text-rose-600 dark:text-rose-400 flex items-start gap-2">
              <AlertTriangle size={16} className="flex-shrink-0 mt-0.5" aria-hidden />
              Este ticket ya no se puede eliminar (avanzó o no es etapa 1).
            </p>
            <button
              type="button"
              onClick={onClose}
              className="w-full min-h-[44px] rounded-xl bg-gray-100 dark:bg-gray-800 font-bold text-sm text-gray-700 dark:text-gray-200"
            >
              Cerrar
            </button>
          </div>
        </div>
      </div>,
      document.body
    );
  }

  const request = async (pin) => {
    const { data } = await axios.post(category.api(`/samples/public/${sample.id}/delete`), { pin });
    return data;
  };

  return createPortal(
    <div className="fixed inset-0 z-[80] bg-black/50 dark:bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 animate-backdrop-in">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="delete-ticket-title"
        className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-2xl w-full max-w-sm shadow-2xl overflow-hidden animate-modal-in"
      >
        <div className="h-1 bg-rose-500" />
        <div className="flex items-start justify-between gap-3 px-5 pt-5 pb-2">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 flex-shrink-0 rounded-xl bg-rose-100 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 flex items-center justify-center">
              <Trash2 size={18} aria-hidden />
            </span>
            <div className="min-w-0">
              <h2 id="delete-ticket-title" className="text-base font-extrabold text-gray-900 dark:text-white tracking-tight">
                Eliminar ticket #{sample.ticket || sample.id}
              </h2>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5 truncate">
                {sample.nombre_material || sample.product_name || sample.codigo_orden || sample.code || "—"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-gray-800"
          >
            <X size={16} />
          </button>
        </div>

        <div className="px-5 pt-1">
          <div className="rounded-xl border border-rose-200 dark:border-rose-800/60 bg-rose-50/80 dark:bg-rose-950/30 px-3 py-2.5 text-[12px] text-rose-800 dark:text-rose-200/90 leading-snug">
            Se borra por completo (como si no se hubiera capturado). Solo aplica en etapa 1 y si aún no avanzó Entrega, Análisis o Resultado — la misma regla que editar.
          </div>
        </div>

        <PinPrompt
          tone="rose"
          submitLabel="Eliminar ticket"
          description={
            <>
              Ingresa el PIN de un <strong>jefe de turno</strong> o del <strong>gerente de producción</strong> para confirmar.
            </>
          }
          request={request}
          onAuthorized={(data) => {
            onDeleted?.(data);
            onClose?.();
          }}
        />
      </div>
    </div>,
    document.body
  );
}
