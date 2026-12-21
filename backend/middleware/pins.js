/**
 * Esquema de PINs:
 * - Admin principal → "1122"
 * - Resto de usuarios → "002", "003", "004", … (3 dígitos, consecutivo)
 */

const ADMIN_PIN = "1122";

function formatSeqPin(n) {
  return String(n).padStart(3, "0");
}

function normalizePin(raw) {
  return String(raw ?? "").trim();
}

/** Asigna PINs a todos los usuarios según el esquema (idempotente si admin ya tiene 1122). */
async function migrateUserPins(db) {
  const [adminOk] = await db.execute(
    "SELECT id FROM usuarios WHERE rol='admin' AND contrasena=? LIMIT 1",
    [ADMIN_PIN]
  );
  if (adminOk.length) return { skipped: true };

  const [users] = await db.execute("SELECT id, rol FROM usuarios ORDER BY id ASC");
  let nextSeq = 2;
  let adminAssigned = false;
  let updated = 0;

  for (const u of users) {
    let pin;
    if (u.rol === "admin" && !adminAssigned) {
      pin = ADMIN_PIN;
      adminAssigned = true;
    } else {
      pin = formatSeqPin(nextSeq);
      nextSeq += 1;
    }
    await db.execute("UPDATE usuarios SET contrasena=? WHERE id=?", [pin, u.id]);
    updated += 1;
  }
  return { skipped: false, updated };
}

/** Siguiente PIN libre según rol. */
async function nextAvailablePin(db, role) {
  if (role === "admin") {
    const [taken] = await db.execute(
      "SELECT id FROM usuarios WHERE contrasena=? LIMIT 1",
      [ADMIN_PIN]
    );
    if (!taken.length) return ADMIN_PIN;
  }

  const [rows] = await db.execute(
    "SELECT contrasena FROM usuarios WHERE contrasena <> ?",
    [ADMIN_PIN]
  );
  let max = 1;
  for (const r of rows) {
    const n = parseInt(String(r.contrasena), 10);
    if (!Number.isNaN(n) && n !== 1122) max = Math.max(max, n);
  }
  return formatSeqPin(max + 1);
}

module.exports = {
  ADMIN_PIN,
  formatSeqPin,
  normalizePin,
  migrateUserPins,
  nextAvailablePin,
};
