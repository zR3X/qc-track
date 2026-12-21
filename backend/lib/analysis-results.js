// Resultado del Análisis guardado en `notas`, un parámetro por renglón con su veredicto:
//   ✓ H2O=0.25   (cumple)
//   ✗ ReAmV=2.04 (no cumple)
// Los renglones sin "=" son comentarios. Mismo formato que frontend/src/lib/analysis-results.js.
const MARKED_RE = /^([✓✔✗✘])\s*(.*)$/u;
const PARAM_RE = /^([^=]{1,40}?)\s*=\s*(.*)$/;
const MAX_PARAM_WORDS = 4;

function parseParamLines(notes) {
  const rows = [];
  for (const line of String(notes || "").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const marked = trimmed.match(MARKED_RE);
    const body = marked ? marked[2].trim() : trimmed;
    const param = body.match(PARAM_RE);
    const name = param?.[1].trim();
    if (!name || name.split(/\s+/).length > MAX_PARAM_WORDS) continue;
    rows.push({ param: name, value: param[2].trim(), mark: marked ? marked[1] === "✓" || marked[1] === "✔" : null });
  }
  return rows;
}

/** El veredicto del paso debe coincidir con las marcas: un "no cumple" ⇒ Fallido. */
function analysisVerdictError(notes, status) {
  const marked = parseParamLines(notes).filter((r) => r.mark !== null);
  if (!marked.length) return null;
  const anyFail = marked.some((r) => r.mark === false);
  if (anyFail && status === "passed") {
    return "Hay datos marcados como «No cumple»: el Análisis debe quedar Fallido.";
  }
  if (!anyFail && status === "failed") {
    return "Todos los datos están marcados como «Cumple»: el Análisis no puede quedar Fallido.";
  }
  return null;
}

/**
 * Parámetros del historial (filas `{ notas }`, la más reciente primero) para sugerirlos al capturar.
 * Orden: con `latestFirst`, los del último análisis tal como se capturaron; después por frecuencia.
 * Respeta la forma de escribir más frecuente de cada uno.
 */
function rankParams(historyRows, { limit = 20, latestFirst = false } = {}) {
  const stats = new Map();
  historyRows.forEach((row, rowIndex) => {
    parseParamLines(row.notas).forEach(({ param }, lineIndex) => {
      const key = param.toUpperCase();
      const s = stats.get(key) || { total: 0, firstRow: rowIndex, line: lineIndex, spellings: new Map() };
      s.total += 1;
      s.spellings.set(param, (s.spellings.get(param) || 0) + 1);
      stats.set(key, s);
    });
  });
  const inLatest = (s) => latestFirst && s.firstRow === 0;
  return [...stats.values()]
    .sort((a, b) =>
      inLatest(a) !== inLatest(b) ? (inLatest(a) ? -1 : 1)
        : inLatest(a) ? a.line - b.line
          : b.total - a.total)
    .slice(0, limit)
    .map((s) => [...s.spellings.entries()].sort((a, b) => b[1] - a[1])[0][0]);
}

module.exports = { parseParamLines, analysisVerdictError, rankParams };
