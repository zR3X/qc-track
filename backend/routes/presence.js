const express = require("express");
const router = express.Router();

const TIMEOUT_MS = 60 * 1000; // 1 min sin ping → offline (respaldo si cierran sin leave)
const LEAVE_GRACE_MS = 1500;  // evita parpadeo al recargar la misma planta

const sessions = new Map();      // sid -> { plant, lastSeen }
const pendingLeave = new Map();  // sid -> timeoutId
const plantLastSeen = new Map(); // plant -> timestamp

function normalizePlant(name = "") {
  return String(name)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .trim();
}

function getIo(req) {
  return req.app.get("io");
}

function readSid(req) {
  return String(req.query.sid || req.body?.sessionId || "").trim().slice(0, 80);
}

function isAlive(session, now = Date.now()) {
  return !!session && (now - session.lastSeen) < TIMEOUT_MS;
}

function plantSnapshot(plant, now = Date.now()) {
  let online = false;
  let lastSeen = plantLastSeen.get(plant) || 0;
  for (const session of sessions.values()) {
    if (session.plant !== plant) continue;
    if (!isAlive(session, now)) continue;
    online = true;
    lastSeen = Math.max(lastSeen, session.lastSeen);
  }
  return { plant, online, lastSeen };
}

function emitPlant(io, plant) {
  if (!io || !plant) return;
  io.emit("presence-updated", plantSnapshot(plant));
}

function upsertSession(sid, plant, io) {
  const pending = pendingLeave.get(sid);
  if (pending) {
    clearTimeout(pending);
    pendingLeave.delete(sid);
  }

  const prev = sessions.get(sid);
  const now = Date.now();
  sessions.set(sid, { plant, lastSeen: now });
  plantLastSeen.set(plant, now);

  if (prev?.plant && prev.plant !== plant) emitPlant(io, prev.plant);
  emitPlant(io, plant);
}

function scheduleLeave(sid, plant, io) {
  if (!sid) return;
  const pending = pendingLeave.get(sid);
  if (pending) clearTimeout(pending);

  const t = setTimeout(() => {
    pendingLeave.delete(sid);
    const current = sessions.get(sid);
    if (!current || current.plant !== plant) return;
    sessions.delete(sid);
    emitPlant(io, plant);
  }, LEAVE_GRACE_MS);

  pendingLeave.set(sid, t);
}

router.post("/:planta/leave", (req, res) => {
  const plant = normalizePlant(decodeURIComponent(req.params.planta || ""));
  const sid = readSid(req);
  if (plant && sid) scheduleLeave(sid, plant, getIo(req));
  res.json({ ok: true });
});

router.post("/:planta", (req, res) => {
  const plant = normalizePlant(decodeURIComponent(req.params.planta || ""));
  if (!plant) return res.status(400).json({ error: "planta requerida" });
  const sid = readSid(req) || `__plant_${plant}`;
  upsertSession(sid, plant, getIo(req));
  res.json({ ok: true, plant, lastSeen: Date.now() });
});

router.get("/", (req, res) => {
  const now = Date.now();
  for (const [sid, session] of sessions) {
    if (!isAlive(session, now)) sessions.delete(sid);
  }
  const plants = new Set(plantLastSeen.keys());
  for (const session of sessions.values()) plants.add(session.plant);
  res.json([...plants].map(plant => plantSnapshot(plant, now)));
});

function startSweeper(io) {
  if (startSweeper.started) return;
  startSweeper.started = true;
  setInterval(() => {
    const now = Date.now();
    const affected = new Set();
    for (const [sid, session] of sessions) {
      if (isAlive(session, now)) continue;
      affected.add(session.plant);
      sessions.delete(sid);
    }
    for (const plant of affected) emitPlant(io, plant);
  }, 10000);
}

router.startSweeper = startSweeper;

module.exports = router;
module.exports.normalizePlant = normalizePlant;
module.exports.startSweeper = startSweeper;
