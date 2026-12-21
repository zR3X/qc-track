const STATUS = {
  pending:     { label: "Pendiente",  classes: "bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-600" },
  in_progress: { label: "En Proceso", classes: "bg-blue-100 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800" },
  completed:   { label: "Completado", classes: "bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800" },
  rejected:    { label: "Rechazado",  classes: "bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800" },
  cancelled:   { label: "Cancelado",  classes: "bg-zinc-100 dark:bg-zinc-900 text-zinc-500 dark:text-zinc-400 border-zinc-200 dark:border-zinc-700" },
};

export default function SampleStatusBadge({ status, size = "sm" }) {
  const cfg = STATUS[status] || STATUS.pending;
  const padding = size === "lg" ? "px-3.5 py-1.5 text-sm" : "px-2.5 py-1 text-xs";
  return (
    <span
      key={status}
      className={`inline-flex items-center font-black tracking-tight rounded-xl border ui-transition animate-chip-in ${cfg.classes} ${padding}`}
    >
      {cfg.label}
    </span>
  );
}
