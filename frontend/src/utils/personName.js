function titleCaseWord(word) {
  const lower = String(word).toLocaleLowerCase("es-MX");
  if (!lower) return "";
  return lower.charAt(0).toLocaleUpperCase("es-MX") + lower.slice(1);
}

function isAllCapsTokens(parts) {
  const letters = parts.join("").replace(/[^A-Za-zÁÉÍÓÚÜÑáéíóúüñ]/g, "");
  if (!letters) return false;
  return letters === letters.toLocaleUpperCase("es-MX")
    && letters !== letters.toLocaleLowerCase("es-MX");
}

/** Primer nombre + primer apellido. Soporta "APELLIDOS NOMBRES" en mayúsculas. */
export function shortPersonName(fullName) {
  if (!fullName) return "";
  const parts = String(fullName).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "";
  if (parts.length === 1) return titleCaseWord(parts[0]);

  let firstName;
  let firstLast;

  if (isAllCapsTokens(parts)) {
    firstLast = parts[0];
    firstName = parts.length >= 3 ? parts[2] : parts[1];
  } else {
    firstName = parts[0];
    firstLast = parts.length >= 4 ? parts[2] : parts[1];
  }

  return `${titleCaseWord(firstName)} ${titleCaseWord(firstLast)}`;
}
