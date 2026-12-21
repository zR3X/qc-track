import { useCallback, useMemo, useState } from "react";
import { editorFromNotes, readEditorText, serializeResult } from "../lib/analysis-results";

/**
 * Estado del editor de resultados del Análisis. El veredicto se deriva:
 * con parámetros, basta uno marcado como "no cumple" para que quede Fallido;
 * sin parámetros (solo comentario) el analista elige Aprobado / Fallido.
 */
export function useAnalysisResult(initialNotes, initialStatus) {
  const [initial] = useState(() => editorFromNotes(initialNotes, initialStatus));
  const [text, setText] = useState(initial.text);
  const [failedKeys, setFailedKeys] = useState(initial.failed);
  const [manualStatus, setManualStatus] = useState(initial.status);

  const { rows, comments } = useMemo(() => readEditorText(text), [text]);
  const failCount = rows.filter((r) => failedKeys.has(r.key)).length;
  const status = rows.length ? (failCount ? "failed" : "passed") : manualStatus;
  const notes = useMemo(() => serializeResult(text, failedKeys), [text, failedKeys]);
  const missingValue = rows.find((r) => !r.value);

  const toggleRow = useCallback((key) => {
    setFailedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  return {
    text,
    setText,
    rows,
    comments,
    failedKeys,
    toggleRow,
    failCount,
    status,
    manualStatus,
    setManualStatus,
    notes,
    missingValue,
  };
}
