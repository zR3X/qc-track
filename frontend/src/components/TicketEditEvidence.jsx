import { useEffect, useState } from "react";
import axios from "axios";
import { ArrowRight, PencilLine, ShieldCheck } from "lucide-react";
import { useCategory } from "../context/CategoryContext";
import { fmtDate, fmtTime } from "../utils/date";

const ROLE_LABEL = {
  jefe_turno: "Jefe de turno",
  gerente: "Gerente de producción",
  admin: "Administrador",
  analista: "Analista",
};

export const roleLabel = (role) => ROLE_LABEL[role] || role || "";

/**
 * Notas de `ticket_editado`: una línea "Campo: antes → ahora" por cambio.
 * Las líneas sin flecha (p. ej. "Aplicado a las 3 etapas de la orden") van aparte.
 */
export function parseTicketEdit(notes) {
  const changes = [];
  const extra = [];
  for (const raw of String(notes || "").split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    const m = line.match(/^([^:]{1,40}):\s+(.*)$/);
    const arrow = m ? m[2].indexOf(" → ") : -1;
    if (m && arrow >= 0) {
      changes.push({ field: m[1].trim(), before: m[2].slice(0, arrow).trim(), after: m[2].slice(arrow + 3).trim() });
    } else {
      extra.push(line);
    }
  }
  return { changes, extra };
}

const empty = (v) => !v || v === "—";

/**
 * Evidencia de una edición de ticket: borde ámbar, quién la hizo y tabla Antes → Ahora.
 * `by` = { name, role } (rol de BD o ya traducido).
 */
export default function TicketEditEvidence({ notes, by, at, compact = false, showHeader = true, className = "" }) {
  const { changes, extra } = parseTicketEdit(notes);
  const who = by?.name || "";
  const role = roleLabel(by?.role);

  return (
    <div
      className={`rounded-xl border border-amber-300 dark:border-amber-700/70 border-l-4 border-l-amber-500 bg-amber-50/80 dark:bg-amber-950/30 ${compact ? "p-2.5" : "p-3.5"} ${className}`}
    >
      {showHeader && (
        <div className="flex items-start gap-2.5 mb-2.5">
          <span className={`flex-shrink-0 rounded-lg bg-amber-500 text-white flex items-center justify-center ${compact ? "w-6 h-6" : "w-8 h-8"}`}>
            <PencilLine size={compact ? 13 : 16} strokeWidth={2.5} aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <p className={`font-extrabold text-amber-900 dark:text-amber-100 leading-tight ${compact ? "text-xs" : "text-sm"}`}>
              Ticket editado
            </p>
            {(who || role) && (
              <p className={`flex items-center gap-1 text-amber-800 dark:text-amber-200 leading-tight mt-0.5 ${compact ? "text-[11px]" : "text-xs"}`}>
                <ShieldCheck size={compact ? 11 : 12} className="flex-shrink-0" aria-hidden />
                <span>por <strong className="font-bold">{who || "—"}</strong>{role ? ` · ${role}` : ""}</span>
              </p>
            )}
          </div>
          {at && (
            <span className="flex-shrink-0 text-right text-[11px] font-semibold text-amber-700/80 dark:text-amber-300/80 leading-tight whitespace-nowrap">
              {fmtDate(at)}<br />{fmtTime(at)}
            </span>
          )}
        </div>
      )}

      {changes.length > 0 && (
        <div className="rounded-lg overflow-hidden border border-amber-200 dark:border-amber-800/60 bg-white dark:bg-gray-900">
          <table className="w-full text-left">
            <thead>
              <tr className="bg-amber-100/70 dark:bg-amber-900/30 text-[10px] font-black uppercase tracking-wider text-amber-800 dark:text-amber-300">
                <th className="px-2.5 py-1.5 w-[22%]">Campo</th>
                <th className="px-2.5 py-1.5">Antes</th>
                <th className="w-5" aria-hidden />
                <th className="px-2.5 py-1.5">Ahora</th>
              </tr>
            </thead>
            <tbody className={compact ? "text-xs" : "text-sm"}>
              {changes.map((c, i) => (
                <tr key={`${c.field}-${i}`} className="border-t border-amber-100 dark:border-amber-900/40 align-top">
                  <td className="px-2.5 py-1.5 font-bold text-slate-700 dark:text-slate-200 whitespace-nowrap">{c.field}</td>
                  <td className="px-2.5 py-1.5 break-words">
                    {empty(c.before)
                      ? <span className="text-slate-400 italic">Vacío</span>
                      : <span className="text-rose-700 dark:text-rose-300 line-through decoration-rose-400/70">{c.before}</span>}
                  </td>
                  <td className="py-1.5 text-amber-500" aria-hidden><ArrowRight size={13} className="mt-0.5" /></td>
                  <td className="px-2.5 py-1.5 break-words">
                    {empty(c.after)
                      ? <span className="text-slate-400 italic">Vacío</span>
                      : <span className="font-bold text-emerald-700 dark:text-emerald-300">{c.after}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {extra.length > 0 && (
        <ul className={`mt-2 space-y-0.5 text-amber-800 dark:text-amber-200 ${compact ? "text-[11px]" : "text-xs"} font-semibold`}>
          {extra.map((t, i) => <li key={i}>{t}</li>)}
        </ul>
      )}
    </div>
  );
}

/** Clave que cambia cuando se editan los datos del ticket (para volver a pedir sus ediciones). */
export const ticketEditKey = (s) => (s
  ? [s.id, s.grupo_turno, s.numero_empleado, s.codigo_orden, s.planta, s.codigo_reactor, s.codigo_material, s.comentarios].join("|")
  : "");

/**
 * Ediciones de ticket de una etapa (desde su historial, endpoint público de intentos).
 * No dibuja nada si el ticket nunca se editó. `refreshKey` vuelve a pedir los datos.
 */
export function TicketEditsCard({ sampleId, refreshKey, className = "" }) {
  const category = useCategory();
  const [edits, setEdits] = useState([]);

  useEffect(() => {
    if (!sampleId) { setEdits([]); return; }
    let alive = true;
    axios.get(category.api(`/samples/public/${sampleId}/attempts`))
      .then(({ data }) => {
        if (!alive) return;
        const list = (Array.isArray(data) ? data : [])
          .flatMap((a) => (Array.isArray(a.events) ? a.events : []))
          .filter((e) => e.action === "ticket_editado")
          .sort((x, y) => new Date(y.at) - new Date(x.at));
        setEdits(list);
      })
      .catch(() => { if (alive) setEdits([]); });
    return () => { alive = false; };
  }, [sampleId, refreshKey, category]);

  if (!edits.length) return null;
  return (
    <section className={`space-y-2 ${className}`} aria-label="Ediciones del ticket">
      <p className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-amber-700 dark:text-amber-300">
        <PencilLine size={13} strokeWidth={2.5} aria-hidden />
        {edits.length === 1 ? "Ticket editado" : `Ticket editado ${edits.length} veces`}
      </p>
      {edits.map((e, i) => (
        <TicketEditEvidence key={`${e.at}-${i}`} notes={e.notes} by={e.by} at={e.at} compact />
      ))}
    </section>
  );
}
