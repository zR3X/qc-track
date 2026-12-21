import { useState } from "react";
import { X, Unlock, AlertTriangle, Lock } from "lucide-react";
import { useUpdateHold } from "../hooks/useAppUpdate";

/** Pide el PIN de cualquier analista para habilitar la edición de un ticket completado. */
export default function UnlockEditModal({ ticketLabel, onClose, onUnlock }) {
  useUpdateHold();
  const [pin, setPin] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e) => {
    e.preventDefault();
    const value = pin.trim();
    if (!value || saving) return;
    setSaving(true);
    setError("");
    try {
      await onUnlock(value);
      onClose();
    } catch (err) {
      setError(err.response?.data?.error || "No se pudo desbloquear");
      setPin("");
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 dark:bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-backdrop-in">
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="unlock-edit-title"
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700/80 rounded-2xl w-full max-w-sm shadow-2xl overflow-hidden animate-modal-in"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100 dark:border-gray-800">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 flex-shrink-0 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 flex items-center justify-center">
              <Lock size={20} aria-hidden />
            </span>
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-widest text-gray-400 dark:text-gray-500 mb-0.5">Ticket completado {ticketLabel}</p>
              <h3 id="unlock-edit-title" className="font-bold text-gray-900 dark:text-white text-sm">Desbloquear para editar</h3>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Cerrar" className="w-11 h-11 flex-shrink-0 flex items-center justify-center rounded-xl text-gray-400 hover:text-gray-700 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors touch-manipulation">
            <X size={20} />
          </button>
        </div>

        <div className="px-5 py-4 space-y-4">
          <p className="text-sm text-gray-600 dark:text-gray-300 leading-snug">
            Ingresa el PIN de un analista. La edición queda habilitada 15 minutos y el desbloqueo se registra en la auditoría.
          </p>
          <div>
            <label htmlFor="unlock-edit-pin" className="text-[10px] font-bold uppercase tracking-widest text-gray-400 dark:text-gray-500 block mb-2">
              PIN del analista
            </label>
            <input
              id="unlock-edit-pin"
              type="password"
              inputMode="numeric"
              autoComplete="off"
              autoFocus
              maxLength={20}
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              aria-invalid={!!error}
              aria-describedby={error ? "unlock-edit-error" : undefined}
              className="w-full min-h-[52px] bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-white rounded-xl px-3.5 py-3 text-lg tracking-[0.4em] text-center focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>

          {error && (
            <p id="unlock-edit-error" role="alert" className="flex items-start gap-2 text-sm font-semibold text-rose-600 dark:text-rose-400">
              <AlertTriangle size={16} className="flex-shrink-0 mt-0.5" aria-hidden />
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={saving || !pin.trim()}
            className="btn-tap w-full min-h-[56px] bg-amber-500 hover:bg-amber-400 active:bg-amber-600 disabled:opacity-40 disabled:cursor-not-allowed text-amber-950 py-3 rounded-2xl text-base font-extrabold flex items-center justify-center gap-2 shadow-md shadow-amber-500/25 touch-manipulation"
          >
            {saving ? <span className="w-5 h-5 border-2 border-amber-950/30 border-t-amber-950 rounded-full animate-spin" /> : <Unlock size={20} aria-hidden />}
            Desbloquear
          </button>
        </div>
      </form>
    </div>
  );
}
