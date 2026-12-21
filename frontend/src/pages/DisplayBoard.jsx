import { useState, useEffect, useRef, useCallback } from "react";
import axios from "axios";
import { getSocket } from "../lib/socket";
import { RESTORE_FULLSCREEN_KEY } from "../lib/app-version";

/* ─── CSS animations ─────────────────────────────────────────────────────── */
const STYLES = `
  html, body { overflow: hidden !important; margin: 0; padding: 0; }
  @keyframes flip-in {
    0%   { transform: perspective(600px) rotateX(-90deg); opacity: 0; }
    55%  { transform: perspective(600px) rotateX(8deg);   opacity: 1; }
    100% { transform: perspective(600px) rotateX(0deg);   opacity: 1; }
  }
  @keyframes blink-dot {
    0%, 100% { opacity: 1; }
    50%       { opacity: 0.2; }
  }
  @keyframes msg-pulse {
    0%, 100% { transform: scale(1); box-shadow: 0 0 0 0 rgba(234, 88, 12, 0.55); }
    50%      { transform: scale(1.08); box-shadow: 0 0 0 10px rgba(234, 88, 12, 0); }
  }
  .row-flip { animation: flip-in 0.45s cubic-bezier(.22,.61,.36,1) both; }
  .live-dot { animation: blink-dot 1.4s ease-in-out infinite; }
  .msg-alert { animation: msg-pulse 1.5s ease-in-out infinite; }
  .ctrl-btn {
    width: 22px; height: 22px; border-radius: 50%;
    border: 1px solid #e0e4f0; background: #fff;
    color: #4f46e5; font-weight: 900; font-size: 0.85rem;
    cursor: pointer; display: flex; align-items: center; justify-content: center;
    transition: background .15s; flex-shrink: 0;
  }
  .ctrl-btn:hover { background: #eef0ff; }
  .tv-btn {
    display: flex; align-items: center; gap: 4px;
    padding: 3px 9px; border-radius: 6px; border: 1.5px solid;
    font-size: 0.62rem; font-weight: 700; letter-spacing: 0.06em;
    cursor: pointer; transition: all .18s;
  }
`;

/* ─── Plantas del footer (presencia operadores) ──────────────────────────── */
const PLANTAS = [
  { key: "HIDROGENACION (H-1, H-2, H-3)", label: "HIDROGENACIÓN (H-1, H-2, H-3)" },
  { key: "HIDROGENACION (H-4, H-5, D-3)", label: "HIDROGENACIÓN (H-4, H-5, D-3)" },
  { key: "MULTIPROPOSITOS", label: "MULTIPROPÓSITOS" },
  { key: "NITRILOS",        label: "NITRILOS" },
  { key: "QUATERNARIOS",    label: "QUATERNARIOS" },
  { key: "MEZCLADORES",     label: "MEZCLADORES" },
  { key: "DESTILACION",     label: "DESTILACIÓN" },
  { key: "ENVASADOS",       label: "ENVASADOS" },
];

function normalizePlant(name = "") {
  return String(name)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .trim();
}

function samplesFingerprint(rows = []) {
  return rows
    .map(s =>
      [
        s.id,
        s.ticket,
        s.status,
        s.current_step,
        s.unread_chat,
        s.product,
        s.material_code,
        s.order_code,
        s.plant,
        s.shift,
        s.reactor,
        s.fase,
        s.updated_at,
      ].join(":")
    )
    .join("|");
}

const PRESENCE_TIMEOUT_MS = 60 * 1000;

/* ─── Helpers ─────────────────────────────────────────────────────────────── */
const STATUS_META = {
  pendiente:  { label: "PENDIENTE",  text: "#b45309", border: "#f59e0b", bg: "#fffbeb", solid: "#d97706", row: "#FFF8E8", rowAlt: "#FFF1D0" },
  en_proceso: { label: "EN PROCESO", text: "#1d4ed8", border: "#3b82f6", bg: "#eff6ff", solid: "#2563eb", row: "#EDF4FF", rowAlt: "#DCE9FF" },
  completada: { label: "COMPLETADA", text: "#065f46", border: "#10b981", bg: "#ecfdf5", solid: "#059669", row: "#ECF9F2", rowAlt: "#D8F3E6" },
  rechazada:  { label: "RECHAZADA",  text: "#991b1b", border: "#ef4444", bg: "#fef2f2", solid: "#dc2626", row: "#FEF2F2", rowAlt: "#FCE4E4" },
};

function formatCode(val) {
  const s = String(val || "").replace(/\s/g, "");
  if (!s) return "";
  return s.replace(/(\d{4})(?=\d)/g, "$1 ");
}

function elapsed(dateStr) {
  if (!dateStr) return "—";
  const d = new Date(String(dateStr).replace(" ", "T") + (String(dateStr).includes("Z") ? "" : "Z"));
  const s = Math.max(0, Math.floor((Date.now() - d.getTime()) / 1000));
  if (s < 60)   return `${String(s).padStart(2, " ")}s`;
  if (s < 3600) return `${String(Math.floor(s / 60)).padStart(3, " ")}m`;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${String(h).padStart(3, " ")}h ${String(m).padStart(2, "0")}m`;
}

/** Completadas solo se muestran 1 min en el tablero */
const DONE_VISIBLE_MS = 60 * 1000;

function parseSampleDate(dateStr) {
  if (!dateStr) return null;
  const d = new Date(String(dateStr).replace(" ", "T") + (String(dateStr).includes("Z") ? "" : "Z"));
  return Number.isNaN(d.getTime()) ? null : d;
}

function activityTs(s) {
  const d = parseSampleDate(s?.updated_at || s?.created_at);
  return d ? d.getTime() : 0;
}

/** Más reciente arriba — cascada por última actividad. */
function sortByActivity(list) {
  return [...list].sort((a, b) => {
    const diff = activityTs(b) - activityTs(a);
    if (diff !== 0) return diff;
    return Number(b.id) - Number(a.id);
  });
}

function isVisibleOnDisplay(s, nowMs = Date.now()) {
  // Cancelados nunca, aunque tengan mensajes sin leer
  if (s?.status === "cancelada" || s?.status === "cancelled") return false;
  // Con mensajes del operador sin leer se queda aunque ya esté completada o rechazada
  if ((Number(s?.unread_chat) || 0) > 0) return true;
  if (s?.status === "rechazada" || s?.status === "rejected") return false;
  if (s?.status !== "completada") return true;
  const d = parseSampleDate(s.updated_at);
  if (!d) return false;
  return nowMs - d.getTime() < DONE_VISIBLE_MS;
}

function useClock() {
  const [t, setT] = useState(new Date());
  useEffect(() => {
    const id = setInterval(() => setT(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  return t;
}

const DAYS   = ["Domingo","Lunes","Martes","Miércoles","Jueves","Viernes","Sábado"];
const MONTHS = ["Ene","Feb","Mar","Abr","May","Jun","Jul","Ago","Sep","Oct","Nov","Dic"];

/* ─── Iconos SVG inline ──────────────────────────────────────────────────── */
const IconMonitor = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/>
  </svg>
);
const IconTV = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="2" y="7" width="20" height="15" rx="2"/><path d="M17 2l-5 5-5-5"/>
  </svg>
);
const IconFullscreen = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3"/>
  </svg>
);
const IconExitFullscreen = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M8 3v3a2 2 0 0 1-2 2H3M21 8h-3a2 2 0 0 1-2-2V3M3 16h3a2 2 0 0 1 2 2v3M16 21v-3a2 2 0 0 1 2-2h3"/>
  </svg>
);
const IconMsg = ({ size = 18 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
  </svg>
);
const IconBox = ({ size = 14 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/>
    <path d="M3.27 6.96L12 12.01l8.73-5.05M12 22.08V12"/>
  </svg>
);
const IconBarcode = ({ size = 14 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M3 5v14M7 5v14M11 5v10M15 5v14M19 5v14M21 5v14"/>
  </svg>
);
const IconFile = ({ size = 14 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M16 13H8M16 17H8M10 9H8"/>
  </svg>
);
const IconTruck = ({ size = 14 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M1 3h15v13H1zM16 8h4l3 3v5h-7V8z"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/>
  </svg>
);
const IconFlask = ({ size = 14 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M9 3h6M10 3v7.5L4.5 19a2 2 0 0 0 1.7 3h12a2 2 0 0 0 1.7-3L14 10.5V3"/>
  </svg>
);
const IconCheckCircle = ({ size = 14 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="10"/><path d="M9 12l2 2 4-4"/>
  </svg>
);
const IconRefresh = ({ size = 14 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M23 4v6h-6M1 20v-6h6"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>
  </svg>
);
const IconClock = ({ size = 14 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>
  </svg>
);
const IconFactory = ({ size = 14 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M2 20V10l6 4V10l6 4V4h8v16H2z"/>
  </svg>
);
const IconGear = ({ size = 14 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>
  </svg>
);
const IconHash = ({ size = 14 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 9h16M4 15h16M10 3L8 21M16 3l-2 18"/>
  </svg>
);
const IconReactor = ({ size = 14 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="8"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2"/>
  </svg>
);
const IconLayers = ({ size = 14 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5"/>
  </svg>
);

const PLANT_DOT = {
  "HIDROGENACION (H-1, H-2, H-3)": "#3b82f6",
  "HIDROGENACION (H-4, H-5, D-3)": "#0ea5e9",
  MULTIPROPOSITOS: "#22c55e",
  NITRILOS: "#06b6d4",
  QUATERNARIOS: "#a855f7",
  MEZCLADORES: "#f59e0b",
  DESTILACION: "#ef4444",
  ENVASADOS: "#64748b",
};

function plantDotColor(plant) {
  const key = normalizePlant(plant);
  return PLANT_DOT[key] || "#6366f1";
}

function stepIcon(stepName = "") {
  const n = String(stepName).toLowerCase();
  if (n.includes("entrega")) return IconTruck;
  if (n.includes("an") && n.includes("lisis")) return IconFlask;
  if (n.includes("resultado")) return IconCheckCircle;
  if (n.includes("ingreso")) return IconBox;
  return IconGear;
}

function Chip({ children, text, bg, border, icon: Icon, pad = "4px 12px", fontSize = "0.78rem", maxWidth }) {
  return (
    <span style={{
      display: "inline-flex",
      alignItems: "center",
      gap: 6,
      maxWidth: maxWidth || "100%",
      fontSize,
      fontWeight: 800,
      color: text,
      letterSpacing: "0.03em",
      background: bg,
      border: `1.5px solid ${border}`,
      borderRadius: 999,
      padding: pad,
      lineHeight: 1.2,
      whiteSpace: "nowrap",
      overflow: "hidden",
      textOverflow: "ellipsis",
      verticalAlign: "middle",
    }}>
      {Icon ? <Icon size={13} /> : null}
      <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{children}</span>
    </span>
  );
}
const IconSoundOn = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07"/>
  </svg>
);
const IconSoundOff = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/>
  </svg>
);

/* ─── Sonidos TV (Web Audio, sin archivos) ───────────────────────────────── */
let audioCtx = null;

function getAudioCtx() {
  if (typeof window === "undefined") return null;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  if (!audioCtx) audioCtx = new AC();
  return audioCtx;
}

async function unlockAudio() {
  const ctx = getAudioCtx();
  if (!ctx) return false;
  if (ctx.state === "suspended") {
    try { await ctx.resume(); } catch { return false; }
  }
  return ctx.state === "running";
}

function tone(ctx, { freq, start, dur, type = "square", gain = 0.28 }) {
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  g.gain.setValueAtTime(0.0001, start);
  g.gain.exponentialRampToValueAtTime(gain, start + 0.015);
  g.gain.exponentialRampToValueAtTime(Math.max(gain * 0.55, 0.0001), start + dur * 0.55);
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  osc.connect(g);
  g.connect(ctx.destination);
  osc.start(start);
  osc.stop(start + dur + 0.03);
}

function playTones(builder) {
  const run = (ctx) => {
    if (!ctx || ctx.state !== "running") return;
    builder(ctx, ctx.currentTime);
  };
  const ctx = getAudioCtx();
  if (!ctx) return;
  if (ctx.state === "suspended") {
    ctx.resume().then(() => run(ctx)).catch(() => {});
    return;
  }
  run(ctx);
}

/** Nueva muestra: alarma fuerte tipo sirena (muy llamativa en planta) */
function playNewSampleSound() {
  playTones((ctx, t) => {
    // 5 golpes graves/medios bien espaciados — se escuchan a distancia
    const hits = [
      { f: 440, at: 0 },
      { f: 554, at: 0.22 },
      { f: 440, at: 0.44 },
      { f: 554, at: 0.66 },
      { f: 659, at: 0.88 },
    ];
    hits.forEach(({ f, at }) => {
      tone(ctx, { freq: f, start: t + at, dur: 0.2, type: "square", gain: 0.42 });
      tone(ctx, { freq: f * 2, start: t + at, dur: 0.2, type: "sawtooth", gain: 0.18 });
    });
    // Sirena final: sube y baja dos veces
    const siren = [
      { f0: 600, f1: 950, at: 1.2 },
      { f0: 950, f1: 600, at: 1.55 },
      { f0: 600, f1: 1000, at: 1.9 },
      { f0: 1000, f1: 550, at: 2.25 },
    ];
    siren.forEach(({ f0, f1, at }) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(f0, t + at);
      osc.frequency.linearRampToValueAtTime(f1, t + at + 0.32);
      g.gain.setValueAtTime(0.0001, t + at);
      g.gain.exponentialRampToValueAtTime(0.38, t + at + 0.04);
      g.gain.exponentialRampToValueAtTime(0.0001, t + at + 0.34);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t + at);
      osc.stop(t + at + 0.36);
    });
  });
}

/** Mensaje pendiente: ráfaga de 4 pings agudos (muy audible) */
function playMessageSound() {
  playTones((ctx, t) => {
    const pattern = [0, 0.18, 0.36, 0.54];
    pattern.forEach((offset, i) => {
      const f = i % 2 === 0 ? 1175 : 1480;
      tone(ctx, { freq: f, start: t + offset, dur: 0.14, type: "square", gain: 0.3 });
      tone(ctx, { freq: f * 0.5, start: t + offset, dur: 0.14, type: "triangle", gain: 0.16 });
    });
  });
}

/* ─── Componente ─────────────────────────────────────────────────────────── */
export default function DisplayBoard() {
  const [samples,    setSamples]    = useState([]);
  const [lastUpdate, setLastUpdate] = useState(null);
  const [animIds,    setAnimIds]    = useState(new Set());
  const [tick,       setTick]       = useState(0);
  const [scale,      setScale]      = useState(() => parseFloat(localStorage.getItem("display_scale") || "1"));
  const [tvMode,     setTvMode]     = useState(() => localStorage.getItem("display_tv") === "1");
  const [isFs,       setIsFs]       = useState(false);
  const [restoreFs,  setRestoreFs]  = useState(() => {
    try { return sessionStorage.getItem(RESTORE_FULLSCREEN_KEY) === "1"; } catch { return false; }
  });
  const [presence,   setPresence]   = useState([]);
  const [soundOn,    setSoundOn]    = useState(() => localStorage.getItem("display_sound") === "1");
  const [alarmMsgIds, setAlarmMsgIds] = useState(() => new Set()); // IDs con mensaje pendiente (para alarma 30s)
  const prevRef = useRef({});
  const soundOnRef = useRef(soundOn);
  const soundReadyRef = useRef(false);
  const samplesRef = useRef([]);
  const alarmMsgIdsRef = useRef(alarmMsgIds);
  const alarmSinceRef = useRef(new Map()); // id → cuándo se marcó pendiente (gracia vs API)
  const now = useClock();
  const visibleSamples = sortByActivity(
    samples.filter(s => isVisibleOnDisplay(s, now.getTime()))
  );

  useEffect(() => { soundOnRef.current = soundOn; }, [soundOn]);
  useEffect(() => { samplesRef.current = samples; }, [samples]);
  useEffect(() => { alarmMsgIdsRef.current = alarmMsgIds; }, [alarmMsgIds]);

  // Evitar pitidos al montar / primera sincronización
  useEffect(() => {
    const t = setTimeout(() => { soundReadyRef.current = true; }, 2500);
    return () => clearTimeout(t);
  }, []);

  const notifySound = useCallback((kind) => {
    if (!soundOnRef.current || !soundReadyRef.current) return;
    if (kind === "sample") playNewSampleSound();
    else if (kind === "message") playMessageSound();
  }, []);

  // Alarma cada 30s mientras haya mensajes pendientes (arranca al aparecer el pendiente)
  const hasPendingMsgs =
    alarmMsgIds.size > 0 ||
    samples.some(s => (Number(s.unread_chat) || 0) > 0);

  useEffect(() => {
    if (!soundOn || !hasPendingMsgs) return;
    const tick = () => {
      if (!soundOnRef.current || !soundReadyRef.current) return;
      const stillPending =
        alarmMsgIdsRef.current.size > 0 ||
        samplesRef.current.some(s => (Number(s.unread_chat) || 0) > 0);
      if (!stillPending) return;
      playMessageSound();
    };
    const id = setInterval(tick, 30000);
    return () => clearInterval(id);
  }, [soundOn, hasPendingMsgs]);

  const toggleSound = async () => {
    const next = !soundOn;
    if (next) {
      const ok = await unlockAudio();
      if (!ok) return;
      playMessageSound(); // preview al activar
    }
    setSoundOn(next);
    localStorage.setItem("display_sound", next ? "1" : "0");
  };

  const changeScale = (delta) => {
    setScale(prev => {
      const next = Math.min(2, Math.max(0.5, parseFloat((prev + delta).toFixed(2))));
      localStorage.setItem("display_scale", next);
      return next;
    });
  };

  const activateTv = () => {
    setTvMode(true);
    localStorage.setItem("display_tv", "1");
    setScale(s => {
      const ns = s < 1.1 ? 1.3 : s;
      localStorage.setItem("display_scale", ns);
      return ns;
    });
    if (soundOnRef.current) unlockAudio();
  };

  const toggleTv = () => {
    setTvMode(prev => {
      const next = !prev;
      localStorage.setItem("display_tv", next ? "1" : "0");
      if (next) activateTv();
      return next;
    });
  };

  /* Fullscreen API */
  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  };

  /* Al entrar en fullscreen → activar TV mode automáticamente */
  useEffect(() => {
    const handler = () => {
      const entering = !!document.fullscreenElement;
      setIsFs(entering);
      if (entering) activateTv();
    };
    document.addEventListener("fullscreenchange", handler);
    return () => document.removeEventListener("fullscreenchange", handler);
  }, []);

  /* Tras una actualización automática: el navegador solo permite volver a pantalla completa con un gesto */
  useEffect(() => {
    if (!restoreFs) return undefined;
    const onGesture = () => {
      try { sessionStorage.removeItem(RESTORE_FULLSCREEN_KEY); } catch {}
      setRestoreFs(false);
      if (!document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {});
    };
    window.addEventListener("pointerdown", onGesture, true);
    window.addEventListener("keydown", onGesture, true);
    return () => {
      window.removeEventListener("pointerdown", onGesture, true);
      window.removeEventListener("keydown", onGesture, true);
    };
  }, [restoreFs]);

  /* Elapsed tick cada 30s */
  useEffect(() => {
    const id = setInterval(() => setTick(t => t + 1), 30000);
    return () => clearInterval(id);
  }, []);

  const fingerprintRef = useRef("");
  const loadTimerRef = useRef(null);
  const loadingRef = useRef(false);

  const load = useCallback(async () => {
    if (loadingRef.current) {
      // Si ya hay una carga en curso, reintentar al terminar (no perder el evento)
      if (loadTimerRef.current) clearTimeout(loadTimerRef.current);
      loadTimerRef.current = setTimeout(() => {
        loadTimerRef.current = null;
        load();
      }, 400);
      return;
    }
    loadingRef.current = true;
    try {
      const { data } = await axios.get("/api/display/samples");
      const normalized = (data || [])
        .map(s => ({
          ...s,
          unread_chat: Number(s.unread_chat) || 0,
        }))
        .filter(s => isVisibleOnDisplay(s));
      const fp = samplesFingerprint(normalized);
      if (fp === fingerprintRef.current) {
        setLastUpdate(new Date());
        return;
      }

      const changed = new Set();
      normalized.forEach(s => {
        const prev = prevRef.current[s.id];
        if (!prev || prev.status !== s.status || prev.current_step !== s.current_step || Number(prev.unread_chat) !== Number(s.unread_chat))
          changed.add(s.id);
      });
      Object.keys(prevRef.current).forEach(id => {
        if (!normalized.find(s => String(s.id) === String(id))) changed.add(Number(id));
      });

      fingerprintRef.current = fp;
      prevRef.current = Object.fromEntries(normalized.map(s => [s.id, s]));
      setAnimIds(changed);
      setSamples(sortByActivity(normalized));
      // Sincronizar IDs de alarma con el API (unread_chat)
      setAlarmMsgIds(prev => {
        const next = new Set(prev);
        const nowMs = Date.now();
        normalized.forEach(s => {
          const id = Number(s.id);
          if ((Number(s.unread_chat) || 0) > 0) {
            next.add(id);
          } else {
            const since = alarmSinceRef.current.get(id) || 0;
            // Gracia 10s: el API a veces tarda en reflejar el unread
            if (since && nowMs - since < 10000) next.add(id);
            else {
              next.delete(id);
              alarmSinceRef.current.delete(id);
            }
          }
        });
        if (next.size === prev.size && [...next].every(id => prev.has(id))) return prev;
        return next;
      });
      setLastUpdate(new Date());
      setTimeout(() => setAnimIds(new Set()), 700);
    } catch (e) {
      console.error("display load:", e);
    } finally {
      loadingRef.current = false;
    }
  }, []);

  const scheduleLoad = useCallback(() => {
    if (loadTimerRef.current) clearTimeout(loadTimerRef.current);
    loadTimerRef.current = setTimeout(() => {
      loadTimerRef.current = null;
      load();
    }, 300);
  }, [load]);

  // Carga inicial + respaldo lento (por si se pierde un evento de socket)
  useEffect(() => {
    load();
    const id = setInterval(load, 90000);
    return () => {
      clearInterval(id);
      if (loadTimerRef.current) clearTimeout(loadTimerRef.current);
    };
  }, [load]);

  // Presencia de plantas operador
  const loadPresence = useCallback(async () => {
    try {
      const { data } = await axios.get("/api/presence");
      setPresence(
        (data || []).map(p => ({
          plant: normalizePlant(p.plant),
          online: !!p.online,
          lastSeen: p.lastSeen || Date.now(),
        }))
      );
    } catch {}
  }, []);

  useEffect(() => {
    loadPresence();
    const id = setInterval(loadPresence, 30000);
    return () => clearInterval(id);
  }, [loadPresence]);

  // Recalcular online/offline en local sin pegarle al servidor
  useEffect(() => {
    const id = setInterval(() => {
      const now = Date.now();
      setPresence(prev => {
        let changed = false;
        const next = prev.map(p => {
          if (!p.online) return p;
          const still = (now - (p.lastSeen || 0)) < PRESENCE_TIMEOUT_MS;
          if (still) return p;
          changed = true;
          return { ...p, online: false };
        });
        return changed ? next : prev;
      });
    }, 15000);
    return () => clearInterval(id);
  }, []);

  // Tiempo real: Socket.IO — solo recarga cuando hay evento de cambio
  useEffect(() => {
    const socket = getSocket();

    const onSampleChange = () => scheduleLoad();
    const onNewSample = () => {
      notifySound("sample");
      scheduleLoad();
    };
    const onDisplayChanged = (payload) => {
      const sampleId = Number(payload?.sampleId);
      // Pintar al instante (naranja) sin esperar al API
      if (payload?.type === "chat" && payload?.sender_role === "operator" && sampleId) {
        notifySound("message");
        alarmSinceRef.current.set(sampleId, Date.now());
        setAlarmMsgIds(prev => new Set([...prev, sampleId]));
        setSamples(prev => {
          const next = prev.map(s =>
            Number(s.id) === sampleId
              ? { ...s, unread_chat: (Number(s.unread_chat) || 0) + 1, updated_at: new Date().toISOString() }
              : s
          );
          if (!prev.some(s => Number(s.id) === sampleId)) return prev;
          const sorted = sortByActivity(next);
          prevRef.current = Object.fromEntries(sorted.map(s => [s.id, s]));
          fingerprintRef.current = samplesFingerprint(sorted);
          return sorted;
        });
        setAnimIds(prev => new Set([...prev, sampleId]));
        setTimeout(() => setAnimIds(new Set()), 700);
      }
      if (payload?.type === "chat-read" && sampleId) {
        alarmSinceRef.current.delete(sampleId);
        setAlarmMsgIds(prev => {
          const next = new Set(prev);
          next.delete(sampleId);
          return next;
        });
        setSamples(prev => {
          const next = prev.map(s =>
            Number(s.id) === sampleId ? { ...s, unread_chat: 0 } : s
          );
          prevRef.current = Object.fromEntries(next.map(s => [s.id, s]));
          fingerprintRef.current = samplesFingerprint(next);
          return next;
        });
      }
      scheduleLoad();
    };
    const onPresence = (row) => {
      if (!row?.plant) return;
      const plant = normalizePlant(row.plant);
      const lastSeen = row.lastSeen || Date.now();
      setPresence(prev => {
        const others = prev.filter(x => normalizePlant(x.plant) !== plant);
        return [...others, { plant, online: !!row.online, lastSeen }];
      });
    };

    socket.on("new-sample", onNewSample);
    socket.on("sample-status-changed", onSampleChange);
    socket.on("sample-steps-updated", onSampleChange);
    socket.on("sample-dismissed", onSampleChange);
    socket.on("sample-restored", onSampleChange);
    socket.on("display-changed", onDisplayChanged);
    socket.on("presence-updated", onPresence);

    // SSE legacy (new-sample) por si algún entorno no tiene el emit de socket
    const es = new EventSource("/api/events");
    es.addEventListener("new-sample", onNewSample);
    es.addEventListener("sample-updated", onSampleChange);

    return () => {
      socket.off("new-sample", onNewSample);
      socket.off("sample-status-changed", onSampleChange);
      socket.off("sample-steps-updated", onSampleChange);
      socket.off("sample-dismissed", onSampleChange);
      socket.off("sample-restored", onSampleChange);
      socket.off("display-changed", onDisplayChanged);
      socket.off("presence-updated", onPresence);
      es.close();
    };
  }, [scheduleLoad, notifySound]);

  /* Clock */
  const hh   = String(now.getHours()).padStart(2, "0");
  const mm   = String(now.getMinutes()).padStart(2, "0");
  const ss   = String(now.getSeconds()).padStart(2, "0");
  const date = `${DAYS[now.getDay()]} ${now.getDate()} ${MONTHS[now.getMonth()]} ${now.getFullYear()}`;

  /* Columnas — diseño card + chips */
  const COLS_NORMAL = [
    { key: "ticket",   label: "Ticket",   w: "6%",  Icon: IconHash },
    { key: "material", label: "Material", w: "17%", Icon: IconFlask },
    { key: "codigo",   label: "Código",   w: "9%",  Icon: IconBarcode },
    { key: "orden",    label: "Orden",    w: "9%",  Icon: IconFile },
    { key: "reactor",  label: "Reactor",  w: "8%",  Icon: IconReactor, align: "center" },
    { key: "fase",     label: "Etapa",    w: "7%",  Icon: IconLayers, align: "center" },
    { key: "paso",     label: "Paso",     w: "10%", Icon: IconGear },
    { key: "estado",   label: "Estado",   w: "10%", Icon: IconRefresh },
    { key: "msg",      label: "Msg",      w: "4%",  Icon: IconMsg, align: "center" },
    { key: "planta",   label: "Planta",   w: "12%", Icon: IconFactory },
    { key: "tiempo",   label: "Tiempo",   w: "8%",  Icon: IconClock, align: "right" },
  ];
  const COLS_TV = [
    { key: "ticket",   label: "Ticket",   w: "7%",  Icon: IconHash },
    { key: "material", label: "Material", w: "19%", Icon: IconFlask },
    { key: "codigo",   label: "Código",   w: "10%", Icon: IconBarcode },
    { key: "orden",    label: "Orden",    w: "10%", Icon: IconFile },
    { key: "reactor",  label: "Reactor",  w: "9%",  Icon: IconReactor, align: "center" },
    { key: "fase",     label: "Etapa",    w: "7%",  Icon: IconLayers, align: "center" },
    { key: "paso",     label: "Paso",     w: "11%", Icon: IconGear },
    { key: "estado",   label: "Estado",   w: "11%", Icon: IconRefresh },
    { key: "msg",      label: "Msg",      w: "5%",  Icon: IconMsg, align: "center" },
    { key: "tiempo",   label: "Tiempo",   w: "11%", Icon: IconClock, align: "right" },
  ];
  const cols     = tvMode ? COLS_TV : COLS_NORMAL;
  const gridCols = cols.map(c => c.w).join(" ");

  const rowPad    = tvMode ? "5px 10px"  : "4px 8px";
  const ticketSz  = tvMode ? "1.05rem"   : "0.95rem";
  const orderSz   = tvMode ? "0.82rem"   : "0.76rem";
  const productSz = orderSz;
  const codeSz    = tvMode ? "0.8rem"    : "0.72rem";
  const timeSz    = tvMode ? "0.8rem"    : "0.72rem";
  const plantSz   = tvMode ? "0.7rem"    : "0.64rem";
  const shiftSz   = tvMode ? "0.62rem"   : "0.58rem";
  const stepSz    = tvMode ? "0.72rem"   : "0.66rem";
  const badgePad  = tvMode ? "2px 8px"   : "2px 7px";
  const badgeSz   = tvMode ? "0.62rem"   : "0.58rem";
  const emptyPad  = tvMode ? "80px 20px" : "60px 20px";
  const emptySz   = tvMode ? "1.1rem"    : "0.9rem";
  const headPad   = tvMode ? "6px 8px"   : "5px 6px";
  const headSz    = tvMode ? "0.55rem"   : "0.5rem";
  const chipPad   = tvMode ? "2px 8px"   : "2px 7px";

  return (
    <>
      <style>{STYLES}</style>

      <div style={{ height: `${(100 / scale).toFixed(4)}vh`, overflow: "hidden", background: "#fff", color: "#1e2840", fontFamily: "'Red Hat Display','Poppins',sans-serif", display: "flex", flexDirection: "column", zoom: scale }}>

        {/* ── HEADER compacto ── */}
        <header style={{ background: "#fff", borderBottom: "1px solid #e4e8f4", padding: "0 0.85rem", height: tvMode ? "44px" : "40px", display: "flex", alignItems: "center", justifyContent: "space-between", flexShrink: 0, gap: 10 }}>

          {/* Logo + TV toggle */}
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <div style={{ width: 7, height: 7, borderRadius: "50%", background: "#6366f1" }} />
              <span style={{ fontWeight: 800, fontSize: tvMode ? "0.82rem" : "0.75rem", letterSpacing: "0.08em", color: "#4f46e5", textTransform: "uppercase" }}>
                QC Track
              </span>
            </div>

            {/* Botón sonido TV */}
            <button
              onClick={toggleSound}
              className="tv-btn"
              style={{
                borderColor: soundOn ? "#16a34a" : "#e0e4f0",
                background:  soundOn ? "#ecfdf5" : "#f8f9fd",
                color:       soundOn ? "#15803d" : "#94a3b8",
              }}
              title={soundOn ? "Sonido activado" : "Activar sonido (requerido por el navegador)"}
            >
              {soundOn ? <IconSoundOn /> : <IconSoundOff />}
              {soundOn ? "Sonido" : "Sonido"}
            </button>

            {/* Botón modo TV */}
            <button
              onClick={toggleTv}
              className="tv-btn"
              style={{
                borderColor: tvMode ? "#6366f1" : "#e0e4f0",
                background:  tvMode ? "#eef0ff" : "#f8f9fd",
                color:       tvMode ? "#4f46e5" : "#94a3b8",
              }}
            >
              {tvMode ? <IconTV /> : <IconMonitor />}
              {tvMode ? "TV" : "Normal"}
            </button>

            {/* Botón pantalla completa */}
            <button
              onClick={toggleFullscreen}
              className="tv-btn"
              style={{
                borderColor: isFs ? "#6366f1" : "#e0e4f0",
                background:  isFs ? "#eef0ff" : "#f8f9fd",
                color:       isFs ? "#4f46e5" : "#94a3b8",
              }}
              title={isFs ? "Salir de pantalla completa" : "Pantalla completa (activa Modo TV)"}
            >
              {isFs ? <IconExitFullscreen /> : <IconFullscreen />}
              {isFs ? "Salir" : "Full"}
            </button>

            {/* Zoom */}
            <div style={{ display: "flex", alignItems: "center", gap: 3, border: "1px solid #e0e4f0", borderRadius: 999, padding: "1px 4px", background: "#f8f9fd" }}>
              <button className="ctrl-btn" onClick={() => changeScale(-0.05)} title="Reducir zoom">−</button>
              <span style={{ fontFamily: "'Red Hat Mono',monospace", fontSize: "0.62rem", fontWeight: 700, color: "#6b7aaa", minWidth: 30, textAlign: "center" }}>{Math.round(scale * 100)}%</span>
              <button className="ctrl-btn" onClick={() => changeScale(+0.05)} title="Aumentar zoom">+</button>
            </div>
          </div>

          {/* Título */}
          <div style={{ textAlign: "center", flex: 1 }}>
            <p style={{ fontWeight: 700, fontSize: tvMode ? "0.68rem" : "0.58rem", letterSpacing: "0.16em", color: "#94a3b8", textTransform: "uppercase", lineHeight: 1, margin: 0 }}>
              Tablero de Muestras en Curso
            </p>
          </div>

          {/* Reloj */}
          <div style={{ textAlign: "right" }}>
            <p style={{ fontFamily: "'Red Hat Mono',monospace", fontWeight: 600, fontSize: tvMode ? "1.15rem" : "1rem", color: "#1e2840", letterSpacing: "0.04em", lineHeight: 1, margin: 0 }}>
              {hh}<span style={{ opacity: now.getSeconds() % 2 === 0 ? 1 : 0.25, transition: "opacity .1s" }}>:</span>{mm}<span style={{ opacity: now.getSeconds() % 2 === 0 ? 1 : 0.25, transition: "opacity .1s" }}>:</span>{ss}
            </p>
            <p style={{ fontSize: tvMode ? "0.58rem" : "0.52rem", color: "#94a3b8", letterSpacing: "0.04em", margin: "1px 0 0" }}>{date}</p>
          </div>
        </header>

        {/* ── TABLA full-bleed (sin card) ── */}
        <div style={{
          flex: 1,
          minHeight: 0,
          display: "flex",
          flexDirection: "column",
          background: "#fff",
        }}>
          <div style={{
            flex: 1,
            minHeight: 0,
            display: "flex",
            flexDirection: "column",
            background: "#fff",
            overflow: "hidden",
          }}>
            {/* Header fijo */}
            <div style={{
              display: "grid",
              gridTemplateColumns: gridCols,
              alignItems: "center",
              background: "#EEF1FA",
              padding: headPad,
              borderBottom: "1px solid #dfe4f0",
              flexShrink: 0,
              zIndex: 2,
              position: "sticky",
              top: 0,
            }}>
              {cols.map(col => {
                const HIcon = col.Icon;
                return (
                  <div
                    key={col.key}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: col.align === "center" ? "center" : col.align === "right" ? "flex-end" : "flex-start",
                      gap: 5,
                      minWidth: 0,
                      padding: "0 6px",
                    }}
                  >
                    {HIcon ? <span style={{ color: "#5b6b9a", display: "inline-flex", flexShrink: 0 }}><HIcon size={tvMode ? 14 : 12} /></span> : null}
                    <span style={{
                      fontSize: headSz,
                      fontWeight: 800,
                      letterSpacing: "0.12em",
                      color: "#3d4d78",
                      textTransform: "uppercase",
                      whiteSpace: "nowrap",
                    }}>
                      {col.label}
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Cuerpo scroll */}
            <div style={{ flex: 1, minHeight: 0, overflowY: "auto", overflowX: "hidden" }}>
            {visibleSamples.length === 0 ? (
              <div style={{ padding: emptyPad, textAlign: "center", color: "#94a3b8", fontSize: emptySz, letterSpacing: "0.15em", fontWeight: 600 }}>
                — SIN MUESTRAS ACTIVAS —
              </div>
            ) : (
              visibleSamples.map((s, idx) => {
                const meta = STATUS_META[s.status] || STATUS_META.pendiente;
                const isNew = animIds.has(s.id);
                const hasMsg = (Number(s.unread_chat) || 0) > 0 || alarmMsgIds.has(Number(s.id));
                const msgSize = tvMode ? 18 : 15;
                const codeVal = s.material_code || s.batch;
                const numFont = "'Red Hat Mono','ui-monospace',monospace";
                const barColor = hasMsg ? "#ea580c" : meta.border;
                const rowBg = hasMsg
                  ? "#fff7ed"
                  : (s.status === "completada"
                    ? (idx % 2 === 0 ? "#f3fbf7" : "#eef8f3")
                    : (idx % 2 === 0 ? "#ffffff" : "#f7f8fc"));
                const accentSoft = hasMsg ? "rgba(234,88,12,0.35)" : `${meta.border}55`;

                return (
                  <div
                    key={`${s.id}-${s.status}-${s.current_step}-${s.fase}-${s.reactor}-${s.unread_chat}`}
                    className={isNew ? "row-flip" : ""}
                    style={{
                      display: "grid",
                      gridTemplateColumns: gridCols,
                      alignItems: "center",
                      background: rowBg,
                      padding: rowPad,
                      borderBottom: idx < visibleSamples.length - 1 ? "1px solid #e8ecf4" : "none",
                      boxShadow: `inset 4px 0 0 ${barColor}`,
                      outline: hasMsg ? "1px solid rgba(234,88,12,0.15)" : "none",
                      animationDelay: isNew ? `${idx * 35}ms` : "0ms",
                    }}
                  >
                    {/* TICKET */}
                    <div style={{ padding: "0 6px", minWidth: 0 }}>
                      <span style={{
                        fontFamily: numFont,
                        fontWeight: 800,
                        fontSize: ticketSz,
                        color: hasMsg ? "#c2410c" : meta.solid,
                        letterSpacing: "-0.03em",
                        fontVariantNumeric: "tabular-nums",
                      }}>
                        #{s.ticket || s.id}
                      </span>
                    </div>

                    {/* MATERIAL */}
                    <div style={{ padding: "0 6px", minWidth: 0 }}>
                      <p style={{
                        margin: 0,
                        fontFamily: "'Red Hat Display',sans-serif",
                        fontWeight: 800,
                        fontSize: productSz,
                        color: "#0f172a",
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        letterSpacing: "-0.02em",
                        lineHeight: 1.15,
                        textTransform: "uppercase",
                      }} title={s.product}>
                        {s.product}
                      </p>
                    </div>

                    {/* CÓDIGO — sin icono */}
                    <div style={{ padding: "0 6px", minWidth: 0 }}>
                      {codeVal ? (
                        <span style={{
                          fontFamily: numFont,
                          fontWeight: 650,
                          fontSize: codeSz,
                          color: "#64748b",
                          letterSpacing: "0.06em",
                          whiteSpace: "nowrap",
                          fontVariantNumeric: "tabular-nums",
                        }}>
                          {formatCode(codeVal)}
                        </span>
                      ) : <span style={{ color: "#cbd5e1", fontWeight: 700 }}>—</span>}
                    </div>

                    {/* ORDEN — chip sin icono */}
                    <div style={{ padding: "0 6px", minWidth: 0 }}>
                      {s.order_code ? (
                        <Chip
                          text="#5b21b6"
                          bg="rgba(124,58,237,0.10)"
                          border="rgba(124,58,237,0.28)"
                          pad={chipPad}
                          fontSize={stepSz}
                        >
                          <span style={{ fontFamily: numFont }}>{formatCode(s.order_code)}</span>
                        </Chip>
                      ) : <span style={{ color: "#cbd5e1", fontWeight: 700 }}>—</span>}
                    </div>

                    {/* REACTOR — código corto centrado */}
                    <div style={{ padding: "0 6px", minWidth: 0, display: "flex", justifyContent: "center" }}>
                      {s.reactor ? (
                        <span
                          title={s.reactor}
                          style={{
                            fontFamily: numFont,
                            fontWeight: 800,
                            fontSize: productSz,
                            color: "#1a237e",
                            letterSpacing: "0.04em",
                            whiteSpace: "nowrap",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            maxWidth: "100%",
                            fontVariantNumeric: "tabular-nums",
                          }}
                        >
                          {s.reactor}
                        </span>
                      ) : <span style={{ color: "#cbd5e1", fontWeight: 700 }}>—</span>}
                    </div>

                    {/* FASE — chip sin icono */}
                    <div style={{ padding: "0 6px", minWidth: 0, display: "flex", justifyContent: "center" }}>
                      <Chip
                        text={meta.text}
                        bg={meta.bg}
                        border={accentSoft}
                        pad={chipPad}
                        fontSize={stepSz}
                      >
                        Etapa {s.fase || 1}
                      </Chip>
                    </div>

                    {/* PASO — chip sin icono */}
                    <div style={{ padding: "0 6px", minWidth: 0 }}>
                      {s.current_step ? (
                        <Chip
                          text={meta.text}
                          bg={meta.bg}
                          border={accentSoft}
                          pad={chipPad}
                          fontSize={stepSz}
                        >
                          {s.current_step}
                        </Chip>
                      ) : <span style={{ color: "#cbd5e1", fontWeight: 700 }}>—</span>}
                    </div>

                    {/* ESTADO */}
                    <div style={{ padding: "0 6px", minWidth: 0 }}>
                      <Chip
                        icon={s.status === "completada" ? IconCheckCircle : (s.status === "en_proceso" ? IconRefresh : null)}
                        text="#ffffff"
                        bg={meta.solid}
                        border={meta.solid}
                        pad={badgePad}
                        fontSize={badgeSz}
                      >
                        {meta.label}
                      </Chip>
                    </div>

                    {/* MSG */}
                    <div style={{ padding: "0 6px", display: "flex", justifyContent: "center" }}>
                      <div
                        className={hasMsg ? "msg-alert" : ""}
                        title={hasMsg ? `${s.unread_chat} mensaje(s) pendiente(s)` : "Sin mensajes pendientes"}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          color: hasMsg ? "#ea580c" : "#94a3b8",
                          filter: hasMsg ? "drop-shadow(0 0 4px rgba(234,88,12,0.45))" : "none",
                        }}
                      >
                        <IconMsg size={msgSize} />
                      </div>
                    </div>

                    {/* PLANTA — sin icono ni punto */}
                    {!tvMode && (
                      <div style={{ padding: "0 6px", minWidth: 0 }}>
                        {(s.plant || s.shift) ? (
                          <p style={{
                            margin: 0, fontSize: plantSz, color: "#1e2840", fontWeight: 800,
                            letterSpacing: "0.02em", lineHeight: 1.2, whiteSpace: "nowrap",
                            overflow: "hidden", textOverflow: "ellipsis",
                          }} title={s.plant}>
                            {s.plant || "—"}
                            {s.shift ? <span style={{ fontSize: shiftSz, color: "#64748b", fontWeight: 700 }}> · T:{s.shift}</span> : null}
                          </p>
                        ) : <span style={{ color: "#cbd5e1", fontWeight: 700 }}>—</span>}
                      </div>
                    )}

                    {/* TIEMPO — alineado a la derecha, ancho fijo */}
                    <div style={{ padding: "0 6px", display: "flex", justifyContent: "flex-end", minWidth: 0 }}>
                      <span style={{
                        display: "inline-block",
                        minWidth: tvMode ? "7.5ch" : "6.5ch",
                        textAlign: "right",
                        fontFamily: numFont,
                        fontWeight: 700,
                        fontSize: timeSz,
                        color: "#475569",
                        letterSpacing: "0.02em",
                        fontVariantNumeric: "tabular-nums",
                        whiteSpace: "nowrap",
                      }}>
                        {elapsed(s.updated_at)}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
            </div>
          </div>
        </div>

        {/* ── FOOTER compacto ── */}
        <footer style={{
          background: "#fff",
          borderTop: "1px solid #e4e8f4",
          padding: tvMode ? "4px 0.85rem" : "3px 0.75rem",
          display: "flex",
          alignItems: "center",
          gap: 8,
          minWidth: 0,
          flexShrink: 0,
        }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
              <span className="live-dot" style={{ width: 6, height: 6, borderRadius: "50%", background: "#6366f1" }} />
              <span style={{ fontSize: tvMode ? "0.58rem" : "0.52rem", fontWeight: 700, letterSpacing: "0.12em", color: "#6366f1", textTransform: "uppercase" }}>En vivo</span>
            </div>

            <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: tvMode ? 4 : 3, flex: 1, minWidth: 0 }}>
              {[...(() => {
                const known = new Map(PLANTAS.map(p => [p.key, p]));
                for (const row of presence) {
                  const key = normalizePlant(row.plant);
                  if (key && !known.has(key)) known.set(key, { key, label: key });
                }
                return known.values();
              })()].map(planta => {
                const p = presence.find(x => normalizePlant(x.plant) === planta.key);
                const online = p?.online ?? false;
                const never  = !p;
                const dotColor = online ? "#22c55e" : never ? "#94a3b8" : "#ef4444";
                const textColor = online ? "#15803d" : never ? "#64748b" : "#b91c1c";
                const chipBg = online ? "rgba(34,197,94,0.10)" : never ? "#f1f5f9" : "rgba(239,68,68,0.08)";
                return (
                  <div
                    key={planta.key}
                    title={`${planta.label} — ${online ? "En línea" : never ? "Sin actividad" : "Desconectado"}`}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 4,
                      padding: tvMode ? "1px 6px" : "1px 5px",
                      borderRadius: 999,
                      background: chipBg,
                    }}
                  >
                    <span style={{
                      width: 6,
                      height: 6,
                      borderRadius: "50%",
                      background: dotColor,
                      boxShadow: online ? "0 0 4px rgba(34,197,94,0.7)" : "none",
                      flexShrink: 0,
                      animation: online ? "blink-dot 2s ease-in-out infinite" : "none",
                    }} />
                    <span style={{ fontSize: tvMode ? "0.52rem" : "0.48rem", fontWeight: 800, letterSpacing: "0.04em", color: textColor, textTransform: "uppercase", whiteSpace: "nowrap" }}>
                      {planta.label}
                    </span>
                  </div>
                );
              })}
            </div>
            <p style={{ fontSize: tvMode ? "0.52rem" : "0.48rem", color: "#94a3b8", fontFamily: "'Red Hat Mono',monospace", flexShrink: 0, margin: 0 }}>
              {lastUpdate
                ? `Act. ${String(lastUpdate.getHours()).padStart(2,"0")}:${String(lastUpdate.getMinutes()).padStart(2,"0")}`
                : "Cargando..."}
            </p>
        </footer>
      </div>

      {restoreFs && !isFs && (
        <div
          role="status"
          style={{
            position: "fixed", left: "50%", bottom: 40, transform: "translateX(-50%)", zIndex: 100,
            display: "flex", alignItems: "center", gap: 10, padding: "10px 18px", borderRadius: 999,
            background: "rgba(30, 27, 75, 0.88)", color: "#fff", boxShadow: "0 10px 30px rgba(30, 27, 75, 0.3)",
            fontFamily: "'Red Hat Display','Poppins',sans-serif", fontSize: "0.9rem", fontWeight: 700,
            pointerEvents: "none", whiteSpace: "nowrap",
          }}
        >
          <span aria-hidden="true" style={{ fontSize: "1.1rem" }}>⛶</span>
          Sistema actualizado · toca la pantalla para volver a pantalla completa
        </div>
      )}
    </>
  );
}
