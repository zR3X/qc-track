/** Roles: columna `usuarios.rol` (BD) ↔ rol de la API / del token. */
const DB_TO_API = { admin: "admin", analista: "analyst", jefe_turno: "jefe_turno", gerente: "gerente" };
const API_TO_DB = { admin: "admin", analyst: "analista", jefe_turno: "jefe_turno", gerente: "gerente" };

/** Roles que solo corrigen tickets desde la pantalla pública con su PIN (no entran al panel). */
const TICKET_EDITOR_ROLES_DB = ["jefe_turno", "gerente"];

const toApiRole = (rol) => DB_TO_API[rol] || "admin";
const toDbRole = (role) => API_TO_DB[role] || null;

module.exports = { toApiRole, toDbRole, TICKET_EDITOR_ROLES_DB };
