import { memo, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { User, Calendar, MessageSquare, Pin, StickyNote, Expand, Plus, Archive } from "lucide-react";
import SampleStatusBadge from "./SampleStatusBadge";
import { fmtDate, fmtTime } from "../utils/date";

export const HIDDEN_STEPS = new Set(["Ingreso", "Toma de muestra"]);

const SAMPLE_ACCENT = {
  completed:   "border-l-green-400",
  rejected:    "border-l-red-400",
  in_progress: "border-l-blue-400",
  pending:     "border-l-gray-300 dark:border-l-gray-700",
};

const STEP_NAMES = ["Entrega", "Análisis", "Resultado"];
const BAR_COLORS = {
  pending:     "bg-gray-300 dark:bg-gray-700",
  in_progress: "bg-blue-500",
  passed:      "bg-green-500",
  failed:      "bg-red-500",
  skipped:     "bg-gray-400 dark:bg-gray-500",
};

function StepsPanel({ steps }) {
  const stepData = useMemo(() => {
    const map = {};
    (steps || []).forEach(s => { if (s.step_name) map[s.step_name.toLowerCase()] = s; });
    return STEP_NAMES.map(name => {
      const s = map[name.toLowerCase()];
      return { name, status: s?.status || "pending", ts: s?.completed_at || s?.started_at || null };
    });
  }, [steps]);

  return (
    <div className="flex gap-3 w-full">
      {stepData.map(({ name, status, ts }) => (
        <div key={name} className="flex-1 flex flex-col gap-1.5 min-w-0">
          <p className="text-[10px] font-semibold text-gray-500 dark:text-gray-400 text-center truncate">{name}</p>
          <div className={`h-2 rounded-full transition-all ${BAR_COLORS[status] || BAR_COLORS.pending} ${status === "in_progress" ? "animate-pulse" : ""}`} />
          <p className="text-[10px] text-gray-500 dark:text-gray-400 text-center font-medium tabular-nums">
            {ts ? fmtTime(ts) : "—"}
          </p>
        </div>
      ))}
    </div>
  );
}

function SampleComment({ text, fase }) {
  const isFase = (fase || 1) > 1;
  return (
    <div className="flex items-start gap-1.5 min-w-0 border-t border-gray-100 dark:border-gray-800 pt-2.5 min-h-[2rem]">
      {text ? (
        <>
          <StickyNote size={10} className={`flex-shrink-0 mt-0.5 ${isFase ? "text-blue-400" : "text-amber-400"}`} />
          <p className="text-[10px] text-gray-500 dark:text-gray-400 leading-relaxed min-w-0 break-words">
            {isFase && <span className="font-semibold text-blue-600 dark:text-blue-400 mr-1">Etapa {fase}:</span>}
            {text}
          </p>
        </>
      ) : null}
    </div>
  );
}

export const SampleGridCard = memo(function SampleGridCard({
  sample, isNew, isFocused, cardRef, pinned, onPin, onChat, unreadChat, onCardClick, onNewPhase, onDismiss,
}) {
  const [confirmArchive, setConfirmArchive] = useState(false);
  const steps = (sample.steps || []).filter(s => !HIDDEN_STEPS.has(s.step_name));
  const accent = SAMPLE_ACCENT[sample.status] || SAMPLE_ACCENT.pending;
  const operador = [sample.nombre_empleado?.split(" ")[0], sample.apellido_empleado?.split(" ")[0]].filter(Boolean).join(" ");
  const turnoRaw = sample.grupo_turno ? String(sample.grupo_turno).toUpperCase() : "";
  const turnoLabel = turnoRaw === "MIXTO" ? "Mixto" : turnoRaw || null;

  return (
    <div
      ref={cardRef}
      role={onCardClick ? "link" : undefined}
      tabIndex={onCardClick ? 0 : undefined}
      onKeyDown={onCardClick ? (e) => {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onCardClick(); }
      } : undefined}
      onClick={onCardClick ? (e) => {
        if (e.target.closest("button")) return;
        onCardClick();
      } : undefined}
      className={`group relative border-l-4 ${accent} rounded-xl transition-all flex flex-col ${
        onCardClick ? "cursor-pointer" : ""
      } ${
        sample.status === "cancelled"
          ? "bg-zinc-50 dark:bg-zinc-900/60 border border-dashed border-zinc-300 dark:border-zinc-700 grayscale opacity-60 hover:opacity-80"
          : isFocused
            ? "animate-focus-pulse border border-gray-200 dark:border-gray-800"
            : isNew
            ? "bg-white dark:bg-gray-900 border-2 border-green-400 dark:border-green-500 shadow-[0_0_0_4px_rgba(74,222,128,0.25)] animate-new-sample"
            : pinned
              ? "bg-white dark:bg-gray-900 border-2 border-indigo-300 dark:border-indigo-700 shadow-md dark:shadow-none"
              : "bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 shadow-sm dark:shadow-none hover:shadow-md dark:hover:shadow-none hover:border-gray-300 dark:hover:border-gray-700"
      }`}
    >
      {sample.status === "cancelled" && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-10">
          <span className="text-zinc-400 dark:text-zinc-500 font-black text-xl tracking-widest uppercase select-none border-4 border-zinc-400 dark:border-zinc-500 px-4 py-1 rounded-lg opacity-70">
            Cancelada
          </span>
        </div>
      )}

      {confirmArchive && createPortal(
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
          onClick={(e) => { e.stopPropagation(); setConfirmArchive(false); }}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 shadow-2xl p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 mb-3">
              <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                <Archive size={20} />
              </div>
              <div>
                <h3 className="text-base font-bold text-gray-900 dark:text-white">¿Enviar al historial?</h3>
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                  Ticket #{sample.ticket || sample.id}
                  {(sample.codigo_orden || sample.code) ? ` · ${sample.codigo_orden || sample.code}` : ""}
                </p>
              </div>
            </div>
            <p className="text-sm text-gray-600 dark:text-gray-300 mb-5 leading-relaxed">
              Esta muestra saldrá de la lista activa y pasará al historial. Podrás consultarla después, pero ya no aparecerá aquí.
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setConfirmArchive(false)}
                className="flex-1 py-2.5 px-3 rounded-xl border border-gray-200 dark:border-gray-700 text-sm font-semibold text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmArchive(false);
                  onDismiss?.(sample.id);
                }}
                className="flex-1 py-2.5 px-3 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-sm font-bold transition-colors"
              >
                Sí, archivar
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Icono ver detalles — aparece al hacer hover */}
      {onCardClick && (
        <div className="absolute top-2.5 right-2.5 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none">
          <div className="bg-indigo-600 text-white rounded-md p-1">
            <Expand size={11} />
          </div>
        </div>
      )}

      {/* ── Contenido principal ── */}
      <div className="flex-1 p-4 flex flex-col gap-3 min-w-0">

        {/* Fila superior: identificadores + pasos */}
        <div className="flex items-start gap-4 min-w-0">
          {/* Identificadores */}
          <div className="min-w-0 flex-shrink-0 space-y-0.5">
            <p className="text-[9px] font-mono font-black text-indigo-500 dark:text-indigo-400 uppercase tracking-widest leading-none mb-1.5 select-none">Ticket <span className="text-sm">#{sample.ticket || sample.id}</span></p>
            <div className="flex items-center gap-1 flex-wrap">
              <span className={`font-bold text-xs leading-tight ${sample.codigo_orden ? "text-indigo-600 dark:text-indigo-400" : "text-gray-800 dark:text-gray-200"}`}>
                {sample.codigo_orden || sample.code}
              </span>
            </div>
            <p className="font-semibold text-gray-900 dark:text-white text-xs leading-tight truncate max-w-[10rem]" title={sample.nombre_material || sample.product_name}>
              {sample.nombre_material || sample.product_name}
            </p>
            {sample.codigo_material && (
              <p className="text-[10px] font-mono text-gray-400 dark:text-gray-500">{sample.codigo_material}</p>
            )}
          </div>

          {/* Pasos — arriba a la derecha */}
          <div className="flex-1 min-w-0">
            {steps.length > 0 ? (
              <StepsPanel steps={steps} />
            ) : (
              <p className="text-xs text-gray-400 dark:text-gray-500">Sin pasos configurados</p>
            )}
          </div>
        </div>

        {/* Comentario del operador */}
        <SampleComment text={sample.comentarios} fase={sample.fase} />

        {/* Operador + turno + fase */}
        <div className="flex flex-col gap-1 min-w-0">
          {operador ? (
            <p className="text-sm font-bold text-indigo-800 dark:text-indigo-200 uppercase tracking-wide leading-none">
              {operador}
            </p>
          ) : (
            <p className="text-sm font-bold text-gray-400 dark:text-gray-500 uppercase tracking-wide leading-none">—</p>
          )}
          <div className="flex items-center gap-2 flex-wrap">
            {turnoLabel && (
              <span className="bg-indigo-50 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 font-black text-xs px-2.5 py-0.5 rounded-full">
                {turnoLabel}
              </span>
            )}
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold text-slate-500 bg-slate-100 border border-slate-200 dark:text-slate-400 dark:bg-slate-800 dark:border-slate-600">
              Etapa {sample.fase || 1}
            </span>
            <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
              (sample.attempt || 1) > 1
                ? "text-amber-700 bg-amber-50 border-amber-200 dark:text-amber-300 dark:bg-amber-950/50 dark:border-amber-700/60"
                : "text-slate-500 bg-slate-100 border-slate-200 dark:text-slate-400 dark:bg-slate-800 dark:border-slate-600"
            }`}>
              Intento {sample.attempt || 1}
            </span>
          </div>
        </div>

        {/* Fila inferior: analista + fecha + estado + acciones */}
        <div className="flex items-center justify-between gap-2 border-t border-gray-100 dark:border-gray-800 pt-2.5">
          <div className="flex items-center gap-3 text-[10px] text-gray-400 dark:text-gray-500 min-w-0">
            {sample.assigned_name && (
              <span className="flex items-center gap-1 truncate">
                <User size={10} className="flex-shrink-0 text-gray-300 dark:text-gray-600" />
                {sample.assigned_name}
              </span>
            )}
            <span className="flex items-center gap-1">
              <Calendar size={10} className="flex-shrink-0 text-gray-300 dark:text-gray-600" />
              {fmtDate(sample.created_at)}
            </span>
          </div>

          <div className="flex items-center gap-2 flex-shrink-0">
            <SampleStatusBadge status={sample.status} />
            {sample.status !== "cancelled" && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); onChat(sample); }}
                  className={`relative p-1.5 rounded-lg transition-all ${
                    unreadChat > 0
                      ? "bg-red-100 dark:bg-red-900/40 text-red-600 dark:text-red-400"
                      : "bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 hover:text-indigo-600 dark:hover:text-indigo-400"
                  }`}
                  title="Abrir chat"
                >
                  <MessageSquare size={13} />
                  {unreadChat > 0 && (
                    <span className="absolute -top-1 -right-1 w-3.5 h-3.5 bg-red-500 text-white text-[8px] font-bold rounded-full flex items-center justify-center leading-none">
                      {unreadChat > 9 ? "9+" : unreadChat}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); onPin(sample.id); }}
                  className={`p-1.5 rounded-lg transition-all ${
                    pinned
                      ? "bg-indigo-100 dark:bg-indigo-900/40 text-indigo-600 dark:text-indigo-400 hover:bg-red-100 dark:hover:bg-red-900/30 hover:text-red-500"
                      : "bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 hover:text-indigo-600 dark:hover:text-indigo-400"
                  }`}
                  title={pinned ? "Quitar pin" : "Fijar como card"}
                >
                  <Pin size={13} className={pinned ? "fill-current" : ""} />
                </button>
                {onDismiss && (sample.status === "completed" || sample.status === "rejected" || sample.status === "cancelled") && (
                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); setConfirmArchive(true); }}
                    className="p-1.5 rounded-lg bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400 hover:bg-amber-50 dark:hover:bg-amber-950/30 hover:text-amber-500 dark:hover:text-amber-400 transition-all"
                    title="Enviar al historial"
                  >
                    <Archive size={13} />
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Nueva Etapa shortcut */}
        {onNewPhase && sample.status === "completed" && !!sample.approval_result && (
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); onNewPhase(sample); }}
            className="w-full flex items-center justify-center gap-1.5 py-2 px-3 bg-indigo-50 dark:bg-indigo-950/30 hover:bg-indigo-100 dark:hover:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 border-t border-indigo-100 dark:border-indigo-900/40 text-xs font-bold transition-all active:scale-[0.98] rounded-b-xl"
          >
            <Plus size={12} />
            Nueva Etapa
          </button>
        )}
      </div>
    </div>
  );
});
