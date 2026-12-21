import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import axios from "axios";
import { UserRoundCog, X, AlertCircle, KeyRound, Check, LayoutDashboard } from "lucide-react";
import { shortPersonName } from "../utils/personName";
import { useUpdateHold } from "../hooks/useAppUpdate";
import { useCategory } from "../context/CategoryContext";

/**
 * Modal para reasignar tickets a un analista, o soltarlos al dashboard (sin dueño).
 *
 * props:
 * - mode: "reassign" | "release"
 * - samples, initialSelectedIds, analysts, currentUserId, onClose, onDone
 */
export default function ReassignModal({
  mode = "reassign",
  samples = [],
  initialSelectedIds,
  analysts = [],
  currentUserId,
  onClose,
  onDone,
}) {
  useUpdateHold();
  const category = useCategory();
  const isRelease = mode === "release";

  const selectable = useMemo(
    () =>
      samples.filter(
        (s) => s.status !== "completed" && s.status !== "cancelled"
      ),
    [samples]
  );

  const [selected, setSelected] = useState(() => {
    if (initialSelectedIds?.length) {
      return new Set(initialSelectedIds.map(Number));
    }
    return new Set(selectable.map((s) => Number(s.id)));
  });
  const [toAnalystId, setToAnalystId] = useState("");
  const [pin, setPin] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const targets = useMemo(
    () =>
      [...analysts].sort((a, b) => (Number(b.id) === Number(currentUserId)) - (Number(a.id) === Number(currentUserId))),
    [analysts, currentUserId]
  );

  useEffect(() => {
    if (!initialSelectedIds?.length) {
      setSelected(new Set(selectable.map((s) => Number(s.id))));
    }
  }, [selectable, initialSelectedIds]);

  const toggle = (id) => {
    setSelected((prev) => {
      const next = new Set(prev);
      const n = Number(id);
      if (next.has(n)) next.delete(n);
      else next.add(n);
      return next;
    });
  };

  const toggleAll = () => {
    if (selected.size === selectable.length) {
      setSelected(new Set());
    } else {
      setSelected(new Set(selectable.map((s) => Number(s.id))));
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    if (!isRelease && !toAnalystId) {
      setError("Selecciona el analista destino");
      return;
    }
    if (!pin.trim()) {
      setError("Ingresa tu PIN para confirmar");
      return;
    }
    if (selected.size === 0) {
      setError("Selecciona al menos un ticket");
      return;
    }

    setLoading(true);
    try {
      const res = await axios.post(category.api("/samples/reassign"), {
        sample_ids: [...selected],
        pin: pin.trim(),
        ...(isRelease
          ? { unassign: true, to_analyst_id: null }
          : { to_analyst_id: Number(toAnalystId) }),
      });
      onDone?.(res.data);
      onClose?.();
    } catch (err) {
      setError(err.response?.data?.error || (isRelease ? "No se pudo soltar" : "No se pudo reasignar"));
      setPin("");
    } finally {
      setLoading(false);
    }
  };

  const canSubmit = !loading && selected.size > 0 && pin && (isRelease || toAnalystId);

  return createPortal(
    <div className="fixed inset-0 bg-black/50 dark:bg-black/75 backdrop-blur-sm z-[80] flex items-center justify-center p-4 animate-backdrop-in">
      <div
        role="dialog"
        aria-modal="true"
        className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-2xl w-full max-w-md shadow-2xl overflow-hidden animate-modal-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className={`h-1 w-full bg-gradient-to-r ${isRelease ? "from-amber-400 to-amber-600" : "from-indigo-500 to-indigo-600"}`} />
        <form onSubmit={handleSubmit} className="p-5">
          <div className="flex items-start justify-between gap-3 mb-4">
            <div className="flex items-center gap-3">
              <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                isRelease
                  ? "bg-amber-100 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400"
                  : "bg-indigo-100 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400"
              }`}>
                {isRelease ? <LayoutDashboard size={18} /> : <UserRoundCog size={18} />}
              </div>
              <div>
                <h3 className="font-bold text-gray-900 dark:text-white">
                  {isRelease ? "Soltar al dashboard" : "Reasignar tickets"}
                </h3>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  {isRelease
                    ? "Quedan sin asignar para que cualquiera los tome"
                    : "Pásalos a otro analista · confirma con tu PIN"}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800"
            >
              <X size={16} />
            </button>
          </div>

          {error && (
            <div className="mb-3 flex items-start gap-2 text-sm text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 rounded-xl px-3 py-2">
              <AlertCircle size={15} className="flex-shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {selectable.length > 1 && (
            <div className="mb-3">
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
                  Tickets ({selected.size}/{selectable.length})
                </label>
                <button
                  type="button"
                  onClick={toggleAll}
                  className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
                >
                  {selected.size === selectable.length ? "Quitar todos" : "Todos"}
                </button>
              </div>
              <div className="max-h-40 overflow-y-auto rounded-xl border border-gray-200 dark:border-gray-700 divide-y divide-gray-100 dark:divide-gray-800">
                {selectable.map((s) => {
                  const id = Number(s.id);
                  const checked = selected.has(id);
                  return (
                    <label
                      key={id}
                      className={`flex items-center gap-2.5 px-3 py-2 cursor-pointer transition-colors
                        ${checked ? "bg-indigo-50/70 dark:bg-indigo-950/30" : "hover:bg-gray-50 dark:hover:bg-gray-800/50"}`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggle(id)}
                        className="rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
                      />
                      <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400 text-sm">
                        #{s.ticket || s.id}
                      </span>
                      <span className="text-xs text-gray-600 dark:text-gray-300 truncate flex-1">
                        {s.nombre_material || s.product_name || s.codigo_orden || s.code}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          {selectable.length === 1 && (
            <p className="mb-3 text-sm text-gray-600 dark:text-gray-300">
              Ticket{" "}
              <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">
                #{selectable[0].ticket || selectable[0].id}
              </span>
            </p>
          )}

          {isRelease ? (
            <div className="mb-3 rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/80 dark:bg-amber-950/30 px-3 py-2.5 text-[12px] text-amber-800 dark:text-amber-200/90 leading-snug">
              Los tickets seleccionados quedarán en <strong>Sin asignar</strong> del dashboard.
              Cualquier analista podrá tomarlos al trabajarlos.
            </div>
          ) : (
            <div className="mb-3">
              <label className="text-[10px] font-bold uppercase tracking-wider text-gray-400 block mb-1.5">
                Asignar a *
              </label>
              <select
                value={toAnalystId}
                onChange={(e) => setToAnalystId(e.target.value)}
                className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-white rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-indigo-500"
              >
                <option value="">Selecciona analista…</option>
                {targets.map((a) => (
                  <option key={a.id} value={a.id}>
                    {Number(a.id) === Number(currentUserId) ? `Yo (${shortPersonName(a.name)})` : shortPersonName(a.name)}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="mb-5">
            <label className="text-[10px] font-bold uppercase tracking-wider text-gray-400 block mb-1.5">
              Tu PIN *
            </label>
            <div className="relative">
              <KeyRound
                size={16}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-300 dark:text-gray-600"
              />
              <input
                type="password"
                inputMode="numeric"
                autoComplete="one-time-code"
                data-osk="off"
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 8))}
                placeholder="••••"
                className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-white rounded-xl pl-10 pr-3 py-2.5 text-sm font-bold tracking-[0.25em] focus:outline-none focus:border-indigo-500"
              />
            </div>
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-300 py-2.5 rounded-xl text-sm font-semibold transition-all"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={!canSubmit}
              className={`flex-1 disabled:opacity-50 text-white py-2.5 rounded-xl text-sm font-bold transition-all flex items-center justify-center gap-2 ${
                isRelease
                  ? "bg-amber-600 hover:bg-amber-500"
                  : "bg-indigo-600 hover:bg-indigo-500"
              }`}
            >
              {loading ? (
                <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              ) : isRelease ? (
                <LayoutDashboard size={15} />
              ) : (
                <Check size={15} />
              )}
              {isRelease
                ? `Soltar${selected.size > 1 ? ` (${selected.size})` : ""}`
                : `Reasignar${selected.size > 1 ? ` (${selected.size})` : ""}`}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}
