import { useState, useEffect, useRef, useCallback } from "react";
import axios from "axios";
import { getSocket } from "../lib/socket";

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
    width: 30px; height: 30px; border-radius: 50%;
    border: 1px solid #e0e4f0; background: #f8f9fd;
    color: #4f46e5; font-weight: 900; font-size: 1.1rem;
    cursor: pointer; display: flex; align-items: center; justify-content: center;
    transition: background .15s;
  }
  .ctrl-btn:hover { background: #eef0ff; }
  .tv-btn {
    display: flex; align-items: center; gap: 6px;
    padding: 6px 14px; border-radius: 8px; border: 1.5px solid;
    font-size: 0.72rem; font-weight: 700; letter-spacing: 0.08em;
    cursor: pointer; transition: all .18s;
  }
`;

/* ─── Plantas del footer (presencia operadores) ──────────────────────────── */
const PLANTAS = [
  { key: "HIDROGENACION",   label: "HIDROGENACIÓN" },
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
        s.updated_at,
      ].join(":")
    )
    .join("|");
}

const PRESENCE_TIMEOUT_MS = 2 * 60 * 1000;

/* ─── Helpers ─────────────────────────────────────────────────────────────── */
const STATUS_META = {
  pendiente:  { label: "PENDIENTE",  text: "#b45309", border: "#f59e0b", bg: "#fffbeb" },
  en_proceso: { label: "EN PROCESO", text: "#1d4ed8", border: "#3b82f6", bg: "#eff6ff" },
  completada: { label: "COMPLETADA", text: "#065f46", border: "#10b981", bg: "#ecfdf5" },
  rechazada:  { label: "RECHAZADA",  text: "#991b1b", border: "#ef4444", bg: "#fef2f2" },
};

function elapsed(dateStr) {
  if (!dateStr) return "—";
  const d = new Date(String(dateStr).replace(" ", "T") + (String(dateStr).includes("Z") ? "" : "Z"));
  const s = Math.max(0, Math.floor((Date.now() - d.getTime()) / 1000));
  if (s < 60)   return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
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
      const normalized = (data || []).map(s => ({
        ...s,
        unread_chat: Number(s.unread_chat) || 0,
      }));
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
      setSamples(normalized);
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
    // Respaldo lento; lo diario llega por socket presence-updated
    const id = setInterval(loadPresence, 120000);
    return () => clearInterval(id);
  }, [loadPresence]);

  // Recalcular online/offline en local sin pegarle al servidor
  useEffect(() => {
    const id = setInterval(() => {
      const now = Date.now();
      setPresence(prev => {
        let changed = false;
        const next = prev.map(p => {
          const online = (now - (p.lastSeen || 0)) < PRESENCE_TIMEOUT_MS;
          if (online !== p.online) changed = true;
          return online === p.online ? p : { ...p, online };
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
              ? { ...s, unread_chat: (Number(s.unread_chat) || 0) + 1 }
              : s
          );
          if (!prev.some(s => Number(s.id) === sampleId)) return prev;
          prevRef.current = Object.fromEntries(next.map(s => [s.id, s]));
          fingerprintRef.current = samplesFingerprint(next);
          return next;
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
        return [...others, { plant, online: true, lastSeen }];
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

  /* Columnas — ambas vistas muestran lo crítico para pared/TV */
  const COLS_NORMAL = [
    { label: "Ticket",   w: "7%"  },
    { label: "Material", w: "18%" },
    { label: "Código",   w: "10%" },
    { label: "Orden",    w: "11%" },
    { label: "Paso",     w: "12%" },
    { label: "Estado",   w: "12%" },
    { label: "Msg",      w: "5%",  align: "center" },
    { label: "Planta",   w: "13%" },
    { label: "Tiempo",   w: "12%", align: "right" },
  ];
  const COLS_TV = [
    { label: "Ticket",   w: "8%"  },
    { label: "Material", w: "20%" },
    { label: "Código",   w: "11%" },
    { label: "Orden",    w: "12%" },
    { label: "Paso",     w: "13%" },
    { label: "Estado",   w: "13%" },
    { label: "Msg",      w: "6%",  align: "center" },
    { label: "Tiempo",   w: "17%", align: "right" },
  ];
  const cols    = tvMode ? COLS_TV : COLS_NORMAL;
  const colSpan = cols.length;

  /* Filas compactas para caber más en TV; código/orden más grandes */
  const rowPad    = tvMode ? "10px 16px" : "8px 14px";
  const ticketSz  = tvMode ? "1.7rem"    : "1.35rem";
  const productSz = tvMode ? "1.15rem"   : "0.95rem";
  const codeSz    = tvMode ? "1.45rem"   : "1.25rem";
  const orderSz   = tvMode ? "1.45rem"   : "1.25rem";
  const timeSz    = tvMode ? "1.2rem"    : "1.05rem";
  const plantSz   = tvMode ? "0.95rem"   : "0.85rem";
  const shiftSz   = tvMode ? "0.85rem"   : "0.75rem";
  const stepSz    = tvMode ? "1.15rem"   : "0.95rem";
  const dotSz     = tvMode ? 12          : 10;
  const badgePad  = tvMode ? "4px 12px"  : "3px 10px";
  const badgeSz   = tvMode ? "0.8rem"    : "0.7rem";
  const badgeDot  = tvMode ? 8           : 6;
  const borderL   = tvMode ? "5px"       : "4px";
  const emptyPad  = tvMode ? "120px 20px": "80px 20px";
  const emptySz   = tvMode ? "1.4rem"    : "1rem";
  const headPad   = tvMode ? "8px 16px"  : "7px 14px";
  const headSz    = tvMode ? "0.7rem"    : "0.62rem";

  return (
    <>
      <style>{STYLES}</style>

      <div style={{ height: `${(100 / scale).toFixed(4)}vh`, overflow: "hidden", background: "#f0f2f8", color: "#1e2840", fontFamily: "'Red Hat Display','Poppins',sans-serif", display: "flex", flexDirection: "column", zoom: scale }}>

        {/* ── HEADER ── */}
        <header style={{ background: "#fff", borderBottom: "2px solid #e4e8f4", padding: "0 2rem", height: tvMode ? "72px" : "64px", display: "flex", alignItems: "center", justifyContent: "space-between", flexShrink: 0, boxShadow: "0 1px 8px rgba(99,102,241,0.07)", gap: 16 }}>

          {/* Logo + TV toggle */}
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <div style={{ width: 10, height: 10, borderRadius: "50%", background: "#6366f1", boxShadow: "0 0 8px rgba(99,102,241,0.5)" }} />
              <span style={{ fontWeight: 800, fontSize: tvMode ? "1.15rem" : "1rem", letterSpacing: "0.1em", color: "#4f46e5", textTransform: "uppercase" }}>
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
              {soundOn ? "Sonido" : "Activar sonido"}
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
              {tvMode ? "Modo TV" : "Normal"}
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
              {isFs ? "Salir" : "Completa"}
            </button>
          </div>

          {/* Título */}
          <div style={{ textAlign: "center", flex: 1 }}>
            <p style={{ fontWeight: 700, fontSize: tvMode ? "0.85rem" : "0.7rem", letterSpacing: "0.22em", color: "#94a3b8", textTransform: "uppercase", lineHeight: 1 }}>
              Tablero de Muestras en Curso
            </p>
          </div>

          {/* Reloj */}
          <div style={{ textAlign: "right" }}>
            <p style={{ fontFamily: "'Red Hat Mono',monospace", fontWeight: 600, fontSize: tvMode ? "1.7rem" : "1.35rem", color: "#1e2840", letterSpacing: "0.06em", lineHeight: 1 }}>
              {hh}<span style={{ opacity: now.getSeconds() % 2 === 0 ? 1 : 0.25, transition: "opacity .1s" }}>:</span>{mm}<span style={{ opacity: now.getSeconds() % 2 === 0 ? 1 : 0.25, transition: "opacity .1s" }}>:</span>{ss}
            </p>
            <p style={{ fontSize: tvMode ? "0.8rem" : "0.65rem", color: "#94a3b8", letterSpacing: "0.06em", marginTop: 3 }}>{date}</p>
          </div>
        </header>

        {/* ── TABLA ── */}
        <div style={{ flex: 1, overflowY: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", tableLayout: "fixed" }}>
            <thead style={{ position: "sticky", top: 0, zIndex: 2 }}>
              <tr style={{ background: "#e8ebf6", borderBottom: "2px solid #c9d0e8", boxShadow: "0 2px 6px rgba(30,40,64,0.06)" }}>
                {cols.map(col => (
                  <th
                    key={col.label}
                    style={{
                      width: col.w,
                      padding: headPad,
                      textAlign: col.align || "left",
                      fontSize: headSz,
                      fontWeight: 800,
                      letterSpacing: "0.16em",
                      color: "#4a5a86",
                      textTransform: "uppercase",
                    }}
                  >
                    {col.label}
                  </th>
                ))}
              </tr>
            </thead>

            <tbody>
              {samples.length === 0 ? (
                <tr>
                  <td colSpan={colSpan} style={{ padding: emptyPad, textAlign: "center", color: "#94a3b8", fontSize: emptySz, letterSpacing: "0.15em", fontWeight: 600 }}>
                    — SIN MUESTRAS ACTIVAS —
                  </td>
                </tr>
              ) : samples.map((s, idx) => {
                const meta  = STATUS_META[s.status] || STATUS_META.pendiente;
                const isNew = animIds.has(s.id);
                const hasMsg = (Number(s.unread_chat) || 0) > 0 || alarmMsgIds.has(Number(s.id));
                const msgSize = tvMode ? 20 : 16;
                const monoNum = {
                  fontFamily: "'Red Hat Mono',monospace",
                  fontWeight: 900,
                  color: "#1e2840",
                  whiteSpace: "nowrap",
                  letterSpacing: "0.02em",
                };

                return (
                  <tr
                    key={`${s.id}-${s.status}-${s.current_step}-${s.unread_chat}`}
                    className={isNew ? "row-flip" : ""}
                    style={{
                      borderLeft: `${borderL} solid ${hasMsg ? "#ea580c" : meta.border}`,
                      background: hasMsg
                        ? (idx % 2 === 0 ? "#fff7ed" : "#ffedd5")
                        : (idx % 2 === 0 ? "#ffffff" : "#f6f7fc"),
                      borderBottom: hasMsg ? "1px solid #fdba74" : "1px solid #e4e7f2",
                      boxShadow: hasMsg ? "inset 0 0 0 1px rgba(234,88,12,0.18)" : "none",
                      animationDelay: isNew ? `${idx * 35}ms` : "0ms",
                    }}
                  >
                    {/* TICKET */}
                    <td style={{ padding: rowPad }}>
                      <span style={{ fontFamily: "'Red Hat Mono',monospace", fontWeight: 900, fontSize: ticketSz, color: hasMsg ? "#c2410c" : "#4338ca", letterSpacing: "-0.02em" }}>
                        #{s.ticket || s.id}
                      </span>
                    </td>

                    {/* MATERIAL */}
                    <td style={{ padding: rowPad }}>
                      <p style={{ fontWeight: 800, fontSize: productSz, color: "#1e2840", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", letterSpacing: "0.01em" }}>
                        {s.product}
                      </p>
                    </td>

                    {/* CÓDIGO */}
                    <td style={{ padding: rowPad }}>
                      {(s.material_code || s.batch) ? (
                        <span style={{ ...monoNum, fontSize: codeSz }}>{s.material_code || s.batch}</span>
                      ) : (
                        <span style={{ color: "#cbd5e1", fontSize: codeSz, fontWeight: 700 }}>—</span>
                      )}
                    </td>

                    {/* ORDEN — siempre visible */}
                    <td style={{ padding: rowPad }}>
                      {s.order_code ? (
                        <span style={{ ...monoNum, fontSize: orderSz }}>{s.order_code}</span>
                      ) : (
                        <span style={{ color: "#cbd5e1", fontSize: orderSz, fontWeight: 700 }}>—</span>
                      )}
                    </td>

                    {/* PASO */}
                    <td style={{ padding: rowPad }}>
                      {s.current_step ? (
                        <div style={{ display: "flex", alignItems: "center", gap: tvMode ? 12 : 10 }}>
                          <span style={{
                            width: dotSz, height: dotSz, borderRadius: "50%", flexShrink: 0,
                            background: s.step_color || meta.border,
                            boxShadow: s.status === "en_proceso" ? `0 0 ${tvMode ? 10 : 6}px ${s.step_color || meta.border}` : "none",
                          }} />
                          <span style={{ fontSize: stepSz, fontWeight: 800, color: "#1e2840" }}>
                            {s.current_step}
                          </span>
                        </div>
                      ) : (
                        <span style={{ color: "#cbd5e1", fontSize: stepSz, fontWeight: 700 }}>—</span>
                      )}
                    </td>

                    {/* ESTADO */}
                    <td style={{ padding: rowPad }}>
                      <div style={{ display: "inline-flex", alignItems: "center", gap: tvMode ? 10 : 7, padding: badgePad, borderRadius: tvMode ? 10 : 8, border: `2px solid ${meta.border}`, background: meta.bg }}>
                        {s.status === "en_proceso" && (
                          <span className="live-dot" style={{ width: badgeDot, height: badgeDot, borderRadius: "50%", background: meta.border, flexShrink: 0 }} />
                        )}
                        <span style={{ fontWeight: 800, fontSize: badgeSz, letterSpacing: "0.08em", color: meta.text }}>
                          {meta.label}
                        </span>
                      </div>
                    </td>

                    {/* MSG */}
                    <td style={{ padding: rowPad, textAlign: "center" }}>
                      <div
                        className={hasMsg ? "msg-alert" : ""}
                        title={hasMsg ? `${s.unread_chat} mensaje(s) pendiente(s)` : "Sin mensajes pendientes"}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          width: tvMode ? 34 : 28,
                          height: tvMode ? 34 : 28,
                          borderRadius: "50%",
                          background: hasMsg ? "#ea580c" : "#e2e8f0",
                          color: hasMsg ? "#fff" : "#94a3b8",
                        }}
                      >
                        <IconMsg size={msgSize} />
                      </div>
                    </td>

                    {/* PLANTA / TURNO — una sola línea para compactar filas */}
                    {!tvMode && (
                      <td style={{ padding: rowPad }}>
                        {(s.plant || s.shift) ? (
                          <p style={{ fontSize: plantSz, color: "#1e2840", fontWeight: 800, letterSpacing: "0.03em", lineHeight: 1.2, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                            {s.plant || "—"}
                            {s.shift ? (
                              <span style={{ fontSize: shiftSz, color: "#475569", fontWeight: 700 }}> · T:{s.shift}</span>
                            ) : null}
                          </p>
                        ) : <span style={{ color: "#cbd5e1", fontWeight: 700 }}>—</span>}
                      </td>
                    )}

                    {/* TIEMPO — siempre visible */}
                    <td style={{ padding: rowPad, textAlign: "right" }}>
                      <span style={{ ...monoNum, fontSize: timeSz }}>
                        {elapsed(s.updated_at)}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* ── CONTROL ZOOM (flotante) ── */}
        <div style={{ position: "fixed", bottom: 76, right: 20, zIndex: 100, display: "flex", alignItems: "center", gap: 6, background: "rgba(255,255,255,0.92)", backdropFilter: "blur(8px)", border: "1px solid #e0e4f0", borderRadius: 999, padding: "6px 10px", boxShadow: "0 2px 12px rgba(99,102,241,0.12)" }}>
          <button className="ctrl-btn" onClick={() => changeScale(-0.05)}>−</button>
          <span style={{ fontFamily: "'Red Hat Mono',monospace", fontSize: "0.72rem", fontWeight: 700, color: "#6b7aaa", minWidth: 36, textAlign: "center" }}>{Math.round(scale * 100)}%</span>
          <button className="ctrl-btn" onClick={() => changeScale(+0.05)}>+</button>
        </div>

        {/* ── FOOTER ── */}
        <footer style={{ background: "#fff", borderTop: "2px solid #e4e8f4", padding: tvMode ? "12px 2rem" : "10px 2rem", display: "flex", alignItems: "center", justifyContent: "space-between", flexShrink: 0, boxShadow: "0 -1px 8px rgba(99,102,241,0.05)" }}>

          {/* Izquierda: EN VIVO + dots presencia */}
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span className="live-dot" style={{ width: 8, height: 8, borderRadius: "50%", background: "#6366f1" }} />
              <span style={{ fontSize: tvMode ? "0.8rem" : "0.65rem", fontWeight: 700, letterSpacing: "0.18em", color: "#6366f1", textTransform: "uppercase" }}>En vivo</span>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: tvMode ? 16 : 10, borderLeft: "1.5px solid #e0e4f0", paddingLeft: tvMode ? 16 : 10 }}>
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
                const never  = !p; // nunca ha hecho ping
                const dotColor = online ? "#22c55e" : never ? "#94a3b8" : "#ef4444";
                const textColor = online ? "#15803d" : never ? "#94a3b8" : "#b91c1c";
                return (
                  <div key={planta.key} style={{ display: "flex", alignItems: "center", gap: 5 }}
                    title={`${planta.label} — ${online ? "En línea" : never ? "Sin actividad" : "Desconectado"}`}>
                    <span style={{
                      width: tvMode ? 12 : 9,
                      height: tvMode ? 12 : 9,
                      borderRadius: "50%",
                      background: dotColor,
                      boxShadow: online ? "0 0 7px rgba(34,197,94,0.8)" : "none",
                      flexShrink: 0,
                      animation: online ? "blink-dot 2s ease-in-out infinite" : "none",
                    }} />
                    <span style={{ fontSize: tvMode ? "0.72rem" : "0.58rem", fontWeight: 800, letterSpacing: "0.07em", color: textColor, textTransform: "uppercase" }}>
                      {planta.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Centro: leyenda de estados */}
          <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
            {Object.entries(STATUS_META).map(([k, m]) => (
              <div key={k} style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <span style={{ width: tvMode ? 9 : 6, height: tvMode ? 9 : 6, borderRadius: "50%", background: m.border }} />
                <span style={{ fontSize: tvMode ? "0.75rem" : "0.6rem", color: m.text, letterSpacing: "0.1em", fontWeight: 600 }}>{m.label}</span>
              </div>
            ))}
          </div>

          {/* Derecha: última actualización */}
          <p style={{ fontSize: tvMode ? "0.75rem" : "0.62rem", color: "#94a3b8", fontFamily: "'Red Hat Mono',monospace" }}>
            {lastUpdate
              ? `Actualizado ${String(lastUpdate.getHours()).padStart(2,"0")}:${String(lastUpdate.getMinutes()).padStart(2,"0")}:${String(lastUpdate.getSeconds()).padStart(2,"0")}`
              : "Cargando..."}
          </p>
        </footer>
      </div>
    </>
  );
}
