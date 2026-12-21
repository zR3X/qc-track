import { CheckCircle2, XCircle, HelpCircle, MessageSquare } from "lucide-react";
import { parseResult } from "../lib/analysis-results";

const ROW_UI = {
  fail: {
    row: "bg-rose-50 border-rose-200 dark:bg-rose-950/40 dark:border-rose-800",
    param: "text-rose-900 dark:text-rose-100",
    value: "text-rose-700 dark:text-rose-300",
    badge: "bg-rose-600 text-white",
    label: "No cumple",
    Icon: XCircle,
  },
  ok: {
    row: "bg-white border-slate-200 dark:bg-gray-800 dark:border-gray-700",
    param: "text-slate-800 dark:text-slate-100",
    value: "text-slate-600 dark:text-slate-300",
    badge: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/60 dark:text-emerald-300",
    label: "Cumple",
    Icon: CheckCircle2,
  },
  unknown: {
    row: "bg-white border-slate-200 dark:bg-gray-800 dark:border-gray-700",
    param: "text-slate-800 dark:text-slate-100",
    value: "text-slate-600 dark:text-slate-300",
    badge: "bg-slate-100 text-slate-500 dark:bg-gray-700 dark:text-gray-300",
    label: "Sin marcar",
    Icon: HelpCircle,
  },
};

function rowTone(ok) {
  if (ok === false) return "fail";
  if (ok === true) return "ok";
  return "unknown";
}

const RANK = { fail: 0, unknown: 1, ok: 2 };

/**
 * Resultado del Análisis por parámetro. Si el texto no trae parámetros muestra `fallback(texto)`.
 * En la vista compacta `fallback` dibuja la caja de notas de cada pantalla con todos los datos
 * tal cual (sin marcas), igual si el paso quedó aprobado o fallido.
 */
export default function AnalysisResultView({ notes, status, compact = false, fallback = null }) {
  const { rows, comments } = parseResult(notes, status);
  const render = typeof fallback === "function" ? fallback : () => fallback;

  if (compact) {
    if (!rows.length) return render(notes);
    return render([...rows.map((r) => `${r.param}=${r.value}`), ...comments].join(" "));
  }

  if (!rows.length) return render(notes);

  const sorted = [...rows].sort((a, b) => RANK[rowTone(a.ok)] - RANK[rowTone(b.ok)]);

  return (
    <div className="space-y-2">
      <ul className="space-y-1.5">
        {sorted.map((row, i) => {
          const ui = ROW_UI[rowTone(row.ok)];
          const Icon = ui.Icon;
          return (
            <li key={`${row.param}-${i}`} className={`flex items-center gap-3 rounded-lg border px-3 py-2 ${ui.row}`}>
              <span className="min-w-0 flex-1 flex flex-wrap items-baseline gap-x-2">
                <span className={`text-sm sm:text-base font-bold break-words ${ui.param}`}>{row.param}</span>
                <span className={`font-mono text-sm sm:text-base font-semibold break-all ${ui.value}`}>{row.value}</span>
              </span>
              <span className={`flex-shrink-0 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-extrabold ${ui.badge}`}>
                <Icon size={13} strokeWidth={2.75} aria-hidden />
                {ui.label}
              </span>
            </li>
          );
        })}
      </ul>
      {comments.length > 0 && (
        <p className="flex items-start gap-1.5 px-0.5 text-sm text-slate-600 dark:text-slate-300">
          <MessageSquare size={14} className="flex-shrink-0 mt-0.5 text-slate-400" aria-hidden />
          <span className="break-words whitespace-pre-line">{comments.join("\n")}</span>
        </p>
      )}
    </div>
  );
}
