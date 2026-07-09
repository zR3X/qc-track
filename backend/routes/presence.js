const express = require("express");
const router = express.Router();

// In-memory: { "NITRILOS": { lastSeen: Date, plant: "NITRILOS" } }
const heartbeats = new Map();
const TIMEOUT_MS = 2 * 60 * 1000; // 2 minutos sin ping → offline

// POST /api/presence/:planta  — llamado por la página pública cada 30s
router.post("/:planta", (req, res) => {
  const plant = decodeURIComponent(req.params.planta).toUpperCase().trim();
  if (!plant) return res.status(400).json({ error: "planta requerida" });
  heartbeats.set(plant, { plant, lastSeen: Date.now() });
  res.json({ ok: true, plant, lastSeen: heartbeats.get(plant).lastSeen });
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
