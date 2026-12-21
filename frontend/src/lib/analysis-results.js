// Resultado del Análisis como lista de parámetros con veredicto por renglón.
// Se guarda como texto en `notas` para que historial, trazabilidad y registros viejos sigan legibles:
//   ✓ H2O=0.25
//   ✗ ReAmV=2.04
//   Comentario libre (renglones sin "=")
import { isAnalysisParamsEnabled } from "./app-config";

export const MARK_PASS = "✓";
export const MARK_FAIL = "✗";
export const MAX_RESULT_LEN = 2000;

const MARKED_RE = /^([✓✔✗✘])\s*(.*)$/u;
const PARAM_RE = /^([^=]{1,40}?)\s*=\s*(.*)$/;
const MAX_PARAM_WORDS = 4;

export function isAnalysisStepName(name = "") {
  return String(name).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().includes("analisis");
}

/** Paso de Análisis con captura por parámetro; si el ambiente no la tiene activa, se usa nota libre. */
export function usesParamResults(name = "") {
  return isAnalysisParamsEnabled() && isAnalysisStepName(name);
}

function parseLine(line) {
  const trimmed = line.trim();
  if (!trimmed) return null;
  const marked = trimmed.match(MARKED_RE);
  const mark = marked ? (marked[1] === "✓" || marked[1] === "✔") : null;
  const body = marked ? marked[2].trim() : trimmed;
  const param = body.match(PARAM_RE);
  const name = param?.[1].trim();
  if (name && name.split(/\s+/).length <= MAX_PARAM_WORDS) {
    return { type: "row", param: name, value: param[2].trim(), mark };
  }
  return body ? { type: "comment", text: body } : null;
}

function withKeys(rows) {
  const seen = new Map();
  return rows.map((row) => {
    const base = row.param.toUpperCase();
    const n = (seen.get(base) || 0) + 1;
    seen.set(base, n);
    return { ...row, key: `${base}#${n}` };
  });
}

/**
 * Lee un resultado guardado. `ok` es true/false si el analista marcó el renglón;
 * en registros viejos (sin marcas) se deduce del estado del paso: aprobado → todos ok,
 * fallido → desconocido (null), porque no se sabe cuál dato falló.
 */
export function parseResult(notes, stepStatus) {
  const rows = [];
  const comments = [];
  let marked = false;
  for (const line of String(notes || "").split(/\r?\n/)) {
    const parsed = parseLine(line);
    if (!parsed) continue;
    if (parsed.type === "comment") {
      comments.push(parsed.text);
      continue;
    }
    if (parsed.mark !== null) marked = true;
    rows.push(parsed);
  }
  const resolved = rows.map((r) => ({
    param: r.param,
    value: r.value,
    ok: r.mark !== null ? r.mark : marked || stepStatus === "passed" ? true : null,
  }));
  return {
    rows: resolved,
    comments,
    marked,
    failCount: resolved.filter((r) => r.ok === false).length,
  };
}

export function hasResultRows(notes) {
  return parseResult(notes).rows.length > 0;
}

/** Estado inicial del editor: texto sin marcas + claves de los renglones que no cumplen. */
export function editorFromNotes(notes, stepStatus) {
  const lines = [];
  const failed = new Set();
  const rows = [];
  for (const line of String(notes || "").split(/\r?\n/)) {
    const parsed = parseLine(line);
    if (!parsed) continue;
    if (parsed.type === "comment") {
      lines.push(parsed.text);
      continue;
    }
    rows.push(parsed);
    lines.push(`${parsed.param}=${parsed.value}`);
  }
  withKeys(rows).forEach((r) => {
    if (r.mark === false) failed.add(r.key);
  });
  return { text: lines.join("\n"), failed, status: stepStatus === "failed" ? "failed" : "passed" };
}

/** Renglones del editor: parámetros (con clave estable por nombre + aparición) y comentarios. */
export function readEditorText(text) {
  const rows = [];
  const comments = [];
  for (const line of String(text || "").split(/\r?\n/)) {
    const parsed = parseLine(line);
    if (!parsed) continue;
    if (parsed.type === "comment") comments.push(parsed.text);
    else rows.push(parsed);
  }
  return { rows: withKeys(rows), comments };
}

/** Motivo por el que no se puede guardar el editor (o null). */
export function analysisSaveBlocker(result) {
  if (result.missingValue) return `Falta el valor de «${result.missingValue.param}».`;
  if (result.status === "failed" && !result.rows.length && !result.comments.length) {
    return "Escribe qué no cumplió para que el operador lo vea.";
  }
  return null;
}

/** Texto a guardar: conserva el orden del analista y marca cada parámetro. */
export function serializeResult(text, failedKeys) {
  const out = [];
  const seen = new Map();
  for (const line of String(text || "").split(/\r?\n/)) {
    const parsed = parseLine(line);
    if (!parsed) continue;
    if (parsed.type === "comment") {
      out.push(parsed.text);
      continue;
    }
    const base = parsed.param.toUpperCase();
    const n = (seen.get(base) || 0) + 1;
    seen.set(base, n);
    const mark = failedKeys.has(`${base}#${n}`) ? MARK_FAIL : MARK_PASS;
    out.push(`${mark} ${parsed.param}=${parsed.value}`);
  }
  return out.join("\n");
}
