const express = require("express");
const router = express.Router();

// In-memory: { "NITRILOS": { lastSeen: Date, plant: "NITRILOS" } }
const heartbeats = new Map();
const TIMEOUT_MS = 2 * 60 * 1000; // 2 minutos sin ping → offline

function normalizePlant(name = "") {
  return String(name)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .trim();
}

// POST /api/presence/:planta  — llamado por la página pública cada 30s
router.post("/:planta", (req, res) => {
  const plant = normalizePlant(decodeURIComponent(req.params.planta || ""));
  if (!plant) return res.status(400).json({ error: "planta requerida" });
  const lastSeen = Date.now();
  heartbeats.set(plant, { plant, lastSeen });
  const io = req.app.get("io");
  if (io) {
    io.emit("presence-updated", { plant, online: true, lastSeen });
  }
  res.json({ ok: true, plant, lastSeen });
});

// GET /api/presence  — retorna todas las plantas con su estado online/offline
router.get("/", (req, res) => {
  const now = Date.now();
  const result = [];
  for (const [plant, data] of heartbeats.entries()) {
    result.push({
      plant,
      online: (now - data.lastSeen) < TIMEOUT_MS,
      lastSeen: data.lastSeen,
    });
  }
  res.json(result);
});

module.exports = router;
module.exports.normalizePlant = normalizePlant;
