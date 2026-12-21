import { useEffect, useRef, useState } from "react";
import axios from "axios";
import { CheckCircle2, XCircle, Plus, Minus, MessageSquare, MousePointerClick, ClipboardList, ClipboardCheck, Database, Info } from "lucide-react";
import { useCategory } from "../context/CategoryContext";
import { MAX_RESULT_LEN } from "../lib/analysis-results";

const VERDICT_OPTIONS = [
  { value: "passed", label: "Aprobado", Icon: CheckCircle2, on: "bg-emerald-600 border-emerald-600 text-white shadow-md shadow-emerald-600/25" },
  { value: "failed", label: "Fallido", Icon: XCircle, on: "bg-rose-600 border-rose-600 text-white shadow-md shadow-rose-600/25" },
];

const EMPTY_SUGGESTIONS = { material: [], others: [] };
const toNameList = (value) => (Array.isArray(value) ? value.filter((p) => typeof p === "string" && p.trim()) : []);

const SECTION_TITLE = "flex items-center gap-2 text-sm font-bold text-gray-900 dark:text-white";
const SECTION_LABEL = "text-[10px] font-bold uppercase tracking-widest text-gray-400 dark:text-gray-500";

const CARD_TONE = {
  passed: "border-emerald-200 bg-emerald-50/60 dark:border-emerald-900/60 dark:bg-emerald-950/20",
  failed: "border-rose-200 bg-rose-50/60 dark:border-rose-900/60 dark:bg-rose-950/20",
  empty: "border-gray-200 bg-gray-50/60 dark:border-gray-800 dark:bg-gray-800/30",
};

/** Parámetros del historial: los del material de la muestra y, aparte, los de otros materiales. */
function useParamSuggestions(material) {
  const category = useCategory();
  const [suggestions, setSuggestions] = useState(EMPTY_SUGGESTIONS);
  useEffect(() => {
    let cancelled = false;
    axios
      .get(category.api("/samples/result-params"), { params: material ? { material } : {} })
      .then((res) => {
        if (cancelled) return;
        setSuggestions({ material: toNameList(res.data?.material), others: toNameList(res.data?.others) });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [category, material]);
  return suggestions;
}

function ParamChip({ name, onAdd }) {
  return (
    <button
      type="button"
      onClick={() => onAdd([name])}
      className="btn-tap min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/40 px-3 text-sm font-bold font-mono text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 touch-manipulation"
    >
      <Plus size={14} strokeWidth={2.75} aria-hidden />
      {name}
    </button>
  );
}

/** Textarea con numeración de renglones; sin ajuste de línea para que cada número quede con su dato. */
function NumberedTextarea({ id, textareaRef, value, onChange, describedBy }) {
  const gutterRef = useRef(null);
  const lineCount = Math.max(1, value.split("\n").length);

  return (
    <div className="flex rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 overflow-hidden focus-within:border-indigo-500 focus-within:ring-2 focus-within:ring-indigo-500/20">
      <div
        ref={gutterRef}
        aria-hidden
        className="select-none overflow-hidden flex-shrink-0 py-2.5 pl-3 pr-2 text-right font-mono text-sm leading-relaxed text-gray-300 dark:text-gray-600"
      >
        {Array.from({ length: lineCount }, (_, i) => (
          <div key={i}>{i + 1}</div>
        ))}
      </div>
      <textarea
        id={id}
        ref={textareaRef}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onScroll={(e) => {
          if (gutterRef.current) gutterRef.current.scrollTop = e.currentTarget.scrollTop;
        }}
        maxLength={MAX_RESULT_LEN}
        rows={8}
        wrap="off"
        spellCheck={false}
        placeholder={"H2O=0.25\nTOAMV=210.5\nG=2.4"}
        aria-describedby={describedBy}
        className="flex-1 min-w-0 min-h-[220px] bg-transparent py-2.5 pl-2 pr-3.5 font-mono text-sm leading-relaxed text-gray-900 dark:text-white resize-y focus:outline-none placeholder-gray-300 dark:placeholder-gray-600"
      />
    </div>
  );
}

/** Dato capturado como tarjeta: tocarla alterna Cumple / No cumple. */
function RowTile({ row, bad, onToggle }) {
  const Icon = bad ? XCircle : CheckCircle2;
  return (
    <button
      type="button"
      aria-pressed={bad}
      onClick={onToggle}
      title={bad ? "No cumple · clic para marcar que cumple" : "Cumple · clic para marcar que no cumple"}
      className={`btn-tap w-full rounded-xl border p-3 text-left shadow-sm touch-manipulation transition-colors ${
        bad
          ? "border-rose-300 bg-rose-50 dark:border-rose-700 dark:bg-rose-950/40"
          : "border-white bg-white hover:border-emerald-200 dark:border-gray-800 dark:bg-gray-900 dark:hover:border-emerald-800"
      }`}
    >
      <span className={`block text-sm font-extrabold truncate ${bad ? "text-rose-800 dark:text-rose-200" : "text-gray-900 dark:text-white"}`}>
        {row.param}
      </span>
      <span className={`block font-mono text-sm leading-tight truncate ${bad ? "text-rose-700 dark:text-rose-300" : "text-gray-600 dark:text-gray-300"}`}>
        {row.value || <em className="not-italic text-xs font-sans font-semibold text-amber-600 dark:text-amber-400">sin valor</em>}
      </span>
      <span className="mt-2 flex items-center gap-2">
        <Icon size={20} className={bad ? "fill-rose-600 text-white" : "fill-emerald-600 text-white"} aria-hidden />
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold ${
            bad ? "bg-rose-600 text-white" : "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/60 dark:text-emerald-300"
          }`}
        >
          <Icon size={13} strokeWidth={2.5} aria-hidden />
          {bad ? "No cumple" : "Cumple"}
        </span>
      </span>
    </button>
  );
}

/**
 * Captura del resultado del Análisis: el analista escribe un dato por renglón (PARÁMETRO=VALOR)
 * y marca los que no cumplen. `allowedStatus` limita el veredicto cuando no se puede voltear.
 * Dos columnas: captura y parámetros rápidos a la izquierda, validación y veredicto a la derecha.
 */
export default function AnalysisResultEditor({ result, material, allowedStatus = null, inputId = "analysis-result-text" }) {
  const textareaRef = useRef(null);
  const suggestions = useParamSuggestions(material);
  const [showOthers, setShowOthers] = useState(false);
  const { text, setText, rows, comments, failedKeys, toggleRow, failCount, manualStatus, setManualStatus } = result;

  const present = new Set(rows.map((r) => r.param.toUpperCase()));
  const notPresent = (p) => !present.has(p.toUpperCase());
  const materialPending = suggestions.material.filter(notPresent);
  const othersPending = suggestions.others.filter(notPresent).slice(0, 12);
  const hasMaterialParams = suggestions.material.length > 0;
  const quickParams = hasMaterialParams ? materialPending : othersPending;
  const extraParams = hasMaterialParams ? othersPending : [];

  const okCount = rows.length - failCount;
  const tone = rows.length === 0 ? "empty" : failCount ? "failed" : "passed";
  const HeaderIcon = tone === "failed" ? XCircle : tone === "passed" ? CheckCircle2 : ClipboardCheck;

  const addParams = (names) => {
    if (!names.length) return;
    const base = text.replace(/\s+$/, "");
    const prefix = base ? `${base}\n` : "";
    const next = `${prefix}${names.map((n) => `${n}=`).join("\n")}`;
    setText(next);
    const caret = prefix.length + names[0].length + 1;
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(caret, caret);
    });
  };

  return (
    <div className="grid gap-5 md:grid-cols-2 md:gap-6 md:items-start">
      {/* Captura y parámetros rápidos */}
      <div className="space-y-5 min-w-0">
        <div>
          <label htmlFor={inputId} className={`${SECTION_TITLE} mb-2.5`}>
            <ClipboardList size={18} className="text-gray-700 dark:text-gray-300" aria-hidden />
            Datos del análisis
          </label>
          <NumberedTextarea id={inputId} textareaRef={textareaRef} value={text} onChange={setText} describedBy={`${inputId}-hint`} />
          <p id={`${inputId}-hint`} className="mt-1.5 flex items-start gap-1.5 text-[11px] leading-snug text-gray-500 dark:text-gray-400">
            <Info size={13} className="flex-shrink-0 mt-px" aria-hidden />
            <span>
              Escribe o pega <span className="font-mono font-semibold">PARÁMETRO=VALOR</span>, uno por renglón.
              <br />
              Ejemplo: <span className="font-mono">pH=7.2</span>
            </span>
          </p>
        </div>

        {(quickParams.length > 0 || extraParams.length > 0) && (
          <div>
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 mb-2.5">
              <p className={SECTION_TITLE}>
                <Database size={18} className="text-gray-700 dark:text-gray-300" aria-hidden />
                Parámetros rápidos
              </p>
              {material && (
                <span className="text-xs font-semibold text-gray-500 dark:text-gray-400">
                  Material · <span className="font-mono">{material}</span>
                </span>
              )}
            </div>
            {!hasMaterialParams && material && (
              <p className="mb-2 text-[11px] leading-snug text-gray-400 dark:text-gray-500">
                Este material aún no tiene parámetros guardados; se guardan solos al registrar el resultado. Mientras, estos son los más usados.
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              {quickParams.map((name) => (
                <ParamChip key={name} name={name} onAdd={addParams} />
              ))}
              {extraParams.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowOthers((v) => !v)}
                  aria-expanded={showOthers}
                  className="btn-tap min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 text-sm font-semibold text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800 touch-manipulation"
                >
                  {showOthers ? <Minus size={14} aria-hidden /> : <Plus size={14} aria-hidden />}
                  {showOthers ? "Ver menos" : "Agregar más"}
                </button>
              )}
            </div>
            {showOthers && extraParams.length > 0 && (
              <div className="mt-3">
                <p className={`${SECTION_LABEL} mb-1.5`}>Otros parámetros</p>
                <div className="flex flex-wrap gap-2">
                  {extraParams.map((name) => (
                    <ParamChip key={name} name={name} onAdd={addParams} />
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Validación y veredicto */}
      <div className={`space-y-3 min-w-0 rounded-2xl border p-4 ${CARD_TONE[tone]}`}>
        <div className="flex items-center justify-between gap-2">
          <p className={SECTION_TITLE}>
            <HeaderIcon
              size={18}
              className={tone === "failed" ? "text-rose-600" : tone === "passed" ? "text-emerald-600" : "text-gray-500 dark:text-gray-400"}
              aria-hidden
            />
            Validación de requisitos
          </p>
          {rows.length > 0 && (
            <span className="text-xs font-semibold text-gray-600 dark:text-gray-300" title={`${okCount} de ${rows.length} cumplen`}>
              {okCount} de {rows.length} dato{rows.length === 1 ? "" : "s"}
            </span>
          )}
        </div>

        {rows.length > 0 ? (
          <fieldset>
            <legend className="sr-only">Haz clic en un dato para marcarlo como No cumple</legend>
            <ul className="grid grid-cols-2 gap-3 md:max-h-[320px] md:overflow-y-auto md:pr-1 scrollbar-thin">
              {rows.map((row) => (
                <li key={row.key} className="min-w-0">
                  <RowTile row={row} bad={failedKeys.has(row.key)} onToggle={() => toggleRow(row.key)} />
                </li>
              ))}
            </ul>
            <p className="mt-2 text-[11px] text-gray-400 dark:text-gray-500">Clic en un dato para marcarlo como No cumple.</p>
          </fieldset>
        ) : (
          <div className="flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-gray-200 dark:border-gray-700 px-4 py-8 text-center">
            <MousePointerClick size={22} className="text-gray-300 dark:text-gray-600" aria-hidden />
            <p className="text-xs leading-snug text-gray-400 dark:text-gray-500">
              Los datos que escribas aparecerán aquí para marcar los que no cumplen.
            </p>
          </div>
        )}

        {comments.length > 0 && (
          <p className="flex items-start gap-1.5 text-xs text-gray-500 dark:text-gray-400">
            <MessageSquare size={13} className="flex-shrink-0 mt-px" aria-hidden />
            <span className="break-words">
              <span className="font-semibold">Comentario:</span> {comments.join(" · ")}
            </span>
          </p>
        )}

        {rows.length > 0 ? (
          <div
            role="status"
            className={`flex items-center gap-3 rounded-xl px-4 py-3 text-white ${failCount ? "bg-rose-600" : "bg-emerald-600"}`}
          >
            {failCount ? <XCircle size={30} strokeWidth={1.75} aria-hidden /> : <CheckCircle2 size={30} strokeWidth={1.75} aria-hidden />}
            <div className="min-w-0">
              <p className="text-lg font-extrabold leading-tight">{failCount ? "Fallido" : "Aprobado"}</p>
              <p className="text-xs font-medium text-white/85">
                {failCount
                  ? `${failCount} de ${rows.length} no cumple${failCount === 1 ? "" : "n"}`
                  : rows.length === 1
                    ? "El dato cumple"
                    : `Los ${rows.length} datos cumplen`}
              </p>
            </div>
          </div>
        ) : (
          <fieldset>
            <legend className={`${SECTION_LABEL} mb-1.5`}>Sin datos: elige el veredicto</legend>
            <div className="grid grid-cols-2 gap-2" role="radiogroup">
              {VERDICT_OPTIONS.map(({ value, label, Icon, on }) => {
                const selected = manualStatus === value;
                return (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    disabled={!!allowedStatus && value !== allowedStatus}
                    onClick={() => setManualStatus(value)}
                    className={`btn-tap min-h-[52px] inline-flex items-center justify-center gap-2 rounded-xl border-2 text-sm font-extrabold touch-manipulation transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                      selected
                        ? on
                        : "bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:border-gray-300 dark:hover:border-gray-600"
                    }`}
                  >
                    <Icon size={18} strokeWidth={2.5} aria-hidden />
                    {label}
                  </button>
                );
              })}
            </div>
          </fieldset>
        )}
      </div>
    </div>
  );
}
