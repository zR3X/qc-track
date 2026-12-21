const jwt = require("jsonwebtoken");
const db = require("../db");
const { JWT_SECRET } = require("../middleware/auth");

const GERENTE_CHAT_TTL_S = 30 * 60;
const PURPOSE = "chat-gerente";

function signGerenteChatToken(cat, userId) {
  return jwt.sign({ purpose: PURPOSE, cat, by: userId }, JWT_SECRET, { expiresIn: GERENTE_CHAT_TTL_S });
}

/** Nombre del gerente si el token es válido para la categoría y el usuario sigue activo; si no, null. */
async function resolveGerenteSender(token, cat) {
  if (!token) return null;
  let payload;
  try {
    payload = jwt.verify(token, JWT_SECRET);
  } catch {
    return null;
  }
  if (payload.purpose !== PURPOSE || payload.cat !== cat) return null;
  const [[user]] = await db.execute(
    "SELECT nombre FROM usuarios WHERE id=? AND activo=1 AND rol='gerente' LIMIT 1",
    [payload.by]
  );
  return user?.nombre || null;
}

module.exports = { GERENTE_CHAT_TTL_S, signGerenteChatToken, resolveGerenteSender };
