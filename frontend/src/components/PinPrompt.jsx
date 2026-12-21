import { useId, useState } from "react";
import { KeyRound, AlertTriangle, Loader2 } from "lucide-react";

/**
 * Formulario de PIN. `request(pin)` valida contra el servidor y resuelve con los datos del permiso;
 * si lanza, se muestra el error del servidor y se limpia el campo.
 */
const TONES = {
  indigo: {
    input: "focus:border-indigo-500 focus:ring-indigo-500/20",
    button: "bg-indigo-600 hover:bg-indigo-500 shadow-indigo-500/25",
  },
  teal: {
    input: "focus:border-teal-500 focus:ring-teal-500/20",
    button: "bg-teal-600 hover:bg-teal-500 shadow-teal-500/25",
  },
  rose: {
    input: "focus:border-rose-500 focus:ring-rose-500/20",
    button: "bg-rose-600 hover:bg-rose-500 shadow-rose-500/25",
  },
};

export default function PinPrompt({ description, request, onAuthorized, initialError, submitLabel = "Continuar", tone = "indigo" }) {
  const toneCls = TONES[tone] || TONES.indigo;
  const inputId = useId();
  const errorId = `${inputId}-error`;
  const [pin, setPin] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(initialError || "");

  const handleSubmit = async (e) => {
    e.preventDefault();
    const value = pin.trim();
    if (!value || saving) return;
    setSaving(true);
    setError("");
    try {
      const data = await request(value);
      onAuthorized(data);
    } catch (err) {
      setError(err.response?.data?.error || "No se pudo validar el PIN");
      setPin("");
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="px-5 py-4 space-y-4">
      {description && (
        <p className="text-sm text-gray-600 dark:text-gray-300 leading-snug">{description}</p>
      )}
      <div>
        <label htmlFor={inputId} className="text-[10px] font-bold uppercase tracking-widest text-gray-400 dark:text-gray-500 block mb-2">
          PIN
        </label>
        <input
          id={inputId}
          type="password"
          inputMode="numeric"
          autoComplete="off"
          autoFocus
          maxLength={20}
          value={pin}
          onChange={(e) => setPin(e.target.value)}
          aria-invalid={!!error}
          aria-describedby={error ? errorId : undefined}
          className={`w-full min-h-[52px] bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-white rounded-xl px-3.5 py-3 text-lg tracking-[0.4em] text-center focus:outline-none focus:ring-2 ${toneCls.input}`}
        />
      </div>
      {error && (
        <p id={errorId} role="alert" className="flex items-start gap-2 text-sm font-semibold text-rose-600 dark:text-rose-400">
          <AlertTriangle size={16} className="flex-shrink-0 mt-0.5" aria-hidden />
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={saving || !pin.trim()}
        className={`btn-tap w-full min-h-[52px] ${toneCls.button} disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-2xl text-base font-bold flex items-center justify-center gap-2 shadow-md touch-manipulation`}
      >
        {saving ? <Loader2 size={20} className="animate-spin" aria-hidden /> : <KeyRound size={20} aria-hidden />}
        {submitLabel}
      </button>
    </form>
  );
}
