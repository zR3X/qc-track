import { useState, useEffect, useRef, useCallback } from "react";
import axios from "axios";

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
  .row-flip { animation: flip-in 0.45s cubic-bezier(.22,.61,.36,1) both; }
  .live-dot { animation: blink-dot 1.4s ease-in-out infinite; }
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

/* ─── Plantas fijas ──────────────────────────────────────────────────────── */
const PLANTAS = [
  { key: "HIDROGENACION", label: "HIDROGENACIÓN" },
  { key: "MULTIPROPOSITOS", label: "MULTIPROPÓSITOS" },
  { key: "NITRILOS", label: "NITRILOS" },
  { key: "QUATERNARIOS", label: "QUATERNARIOS" },
];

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
  const prevRef = useRef({});
  const now = useClock();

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

  const load = useCallback(async () => {
    try {
      const { data } = await axios.get("/api/display/samples");
      const changed = new Set();
      data.forEach(s => {
        const prev = prevRef.current[s.id];
        if (!prev || prev.status !== s.status || prev.current_step !== s.current_step)
          changed.add(s.id);
      });
      prevRef.current = Object.fromEntries(data.map(s => [s.id, s]));
      setAnimIds(changed);
      setSamples(data);
      setLastUpdate(new Date());
      setTimeout(() => setAnimIds(new Set()), 700);
    } catch (e) {
      console.error("display load:", e);
    }
  }, []);

  useEffect(() => {
    load();
    const id = setInterval(load, 20000);
    return () => clearInterval(id);
  }, [load]);

  // Presencia de plantas operador
  const loadPresence = useCallback(async () => {
    try {
      const { data } = await axios.get("/api/presence");
      setPresence(data);
    } catch {}
  }, []);
  useEffect(() => {
    loadPresence();
    const id = setInterval(loadPresence, 15000);
    return () => clearInterval(id);
  }, [loadPresence]);

  useEffect(() => {
    const es = new EventSource("/api/events");
    const refresh = () => load();
    es.addEventListener("new-sample",     refresh);
    es.addEventListener("sample-updated", refresh);
    return () => es.close();
  }, [load]);

  /* Clock */
  const hh   = String(now.getHours()).padStart(2, "0");
  const mm   = String(now.getMinutes()).padStart(2, "0");
  const ss   = String(now.getSeconds()).padStart(2, "0");
  const date = `${DAYS[now.getDay()]} ${now.getDate()} ${MONTHS[now.getMonth()]} ${now.getFullYear()}`;

  /* Columnas según modo */
  const COLS_NORMAL = [
    { label: "Ticket",              w: "7%"  },
    { label: "Material / Producto", w: "28%" },
    { label: "Orden",               w: "12%" },
    { label: "Paso actual",         w: "18%" },
    { label: "Estado",              w: "16%" },
    { label: "Planta / Turno",      w: "13%" },
    { label: "Tiempo",              w: "6%"  },
  ];
  const COLS_TV = [
    { label: "Ticket",              w: "10%" },
    { label: "Material / Producto", w: "37%" },
    { label: "Paso actual",         w: "27%" },
    { label: "Estado",              w: "26%" },
  ];
  const cols    = tvMode ? COLS_TV : COLS_NORMAL;
  const colSpan = cols.length;

  /* Tamaños adaptativos */
  const rowPad    = tvMode ? "26px 28px" : "18px 20px";
  const ticketSz  = tvMode ? "2rem"      : "1.5rem";
  const productSz = tvMode ? "1.3rem"    : "0.9rem";
  const batchSz   = tvMode ? "0.85rem"   : "0.65rem";
  const stepSz    = tvMode ? "1.45rem"   : "1.1rem";
  const dotSz     = tvMode ? 18          : 13;
  const badgePad  = tvMode ? "8px 18px"  : "5px 12px";
  const badgeSz   = tvMode ? "0.9rem"    : "0.68rem";
  const badgeDot  = tvMode ? 10          : 7;
  const borderL   = tvMode ? "6px"       : "4px";
  const emptyPad  = tvMode ? "120px 20px": "80px 20px";
  const emptySz   = tvMode ? "1.4rem"    : "1rem";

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
            <thead>
              <tr style={{ background: "#eaecf6", borderBottom: "2px solid #d8dcef" }}>
                {cols.map(col => (
                  <th key={col.label} style={{ width: col.w, padding: tvMode ? "16px 28px" : "13px 20px", textAlign: "left", fontSize: tvMode ? "0.75rem" : "0.6rem", fontWeight: 700, letterSpacing: "0.2em", color: "#6b7aaa", textTransform: "uppercase" }}>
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

                return (
                  <tr
                    key={`${s.id}-${s.status}-${s.current_step}`}
                    className={isNew ? "row-flip" : ""}
                    style={{
                      borderLeft: `${borderL} solid ${meta.border}`,
                      background: idx % 2 === 0 ? "#ffffff" : "#f8f9fd",
                      borderBottom: "1px solid #e8eaf2",
                      animationDelay: isNew ? `${idx * 35}ms` : "0ms",
                    }}
                  >
                    {/* TICKET */}
                    <td style={{ padding: rowPad }}>
                      <span style={{ fontFamily: "'Red Hat Mono',monospace", fontWeight: 900, fontSize: ticketSz, color: "#4f46e5" }}>
                        #{s.id}
                      </span>
                    </td>

                    {/* PRODUCTO / MATERIAL */}
                    <td style={{ padding: rowPad }}>
                      <p style={{ fontWeight: 700, fontSize: productSz, color: "#1e2840", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                        {s.product}
                      </p>
                      {s.batch && (
                        <p style={{ fontSize: batchSz, color: "#94a3b8", marginTop: 3, fontFamily: "'Red Hat Mono',monospace" }}>
                          {s.batch}
                        </p>
                      )}
                    </td>

                    {/* ORDEN — solo en modo normal */}
                    {!tvMode && (
                      <td style={{ padding: rowPad }}>
                        <span style={{ fontFamily: "'Red Hat Mono',monospace", fontSize: "0.75rem", color: "#64748b", fontWeight: 500 }}>
                          {s.order_code || "—"}
                        </span>
                      </td>
                    )}

                    {/* PASO ACTUAL */}
                    <td style={{ padding: rowPad }}>
                      {s.current_step ? (
                        <div style={{ display: "flex", alignItems: "center", gap: tvMode ? 12 : 10 }}>
                          <span style={{
                            width: dotSz, height: dotSz, borderRadius: "50%", flexShrink: 0,
                            background: s.step_color || meta.border,
                            boxShadow: s.status === "en_proceso" ? `0 0 ${tvMode ? 10 : 6}px ${s.step_color || meta.border}` : "none",
                          }} />
                          <span style={{ fontSize: stepSz, fontWeight: 700, color: "#1e2840" }}>
                            {s.current_step}
                          </span>
                        </div>
                      ) : (
                        <span style={{ color: "#cbd5e1", fontSize: stepSz }}>—</span>
                      )}
                    </td>

                    {/* ESTADO */}
                    <td style={{ padding: rowPad }}>
                      <div style={{ display: "inline-flex", alignItems: "center", gap: tvMode ? 10 : 7, padding: badgePad, borderRadius: tvMode ? 10 : 6, border: `1.5px solid ${meta.border}55`, background: meta.bg }}>
                        {s.status === "en_proceso" && (
                          <span className="live-dot" style={{ width: badgeDot, height: badgeDot, borderRadius: "50%", background: meta.border, flexShrink: 0 }} />
                        )}
                        <span style={{ fontWeight: 800, fontSize: badgeSz, letterSpacing: "0.1em", color: meta.text }}>
                          {meta.label}
                        </span>
                      </div>
                    </td>

                    {/* PLANTA / TURNO — solo en modo normal */}
                    {!tvMode && (
                      <td style={{ padding: rowPad }}>
                        {(s.plant || s.shift) ? (
                          <div>
                            {s.plant && <p style={{ fontSize: "0.75rem", color: "#475569", fontWeight: 600 }}>{s.plant}</p>}
                            {s.shift && <p style={{ fontSize: "0.65rem", color: "#94a3b8", marginTop: 1 }}>T: {s.shift}</p>}
                          </div>
                        ) : <span style={{ color: "#cbd5e1" }}>—</span>}
                      </td>
                    )}

                    {/* TIEMPO — solo en modo normal */}
                    {!tvMode && (
                      <td style={{ padding: rowPad, textAlign: "right" }}>
                        <span style={{ fontFamily: "'Red Hat Mono',monospace", fontSize: "0.75rem", color: "#94a3b8", fontWeight: 500 }}>
                          {elapsed(s.updated_at)}
                        </span>
                      </td>
                    )}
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
              {PLANTAS.map(planta => {
                const p = presence.find(x => x.plant === planta.key);
                const online = p?.online ?? false;
                const nunca  = !p; // nunca ha hecho ping
                const dotColor = online ? "#22c55e" : nunca ? "#94a3b8" : "#ef4444";
                const textColor = online ? "#15803d" : nunca ? "#94a3b8" : "#b91c1c";
                return (
                  <div key={planta.key} style={{ display: "flex", alignItems: "center", gap: 5 }}
                    title={`${planta.key} — ${online ? "En línea" : nunca ? "Sin actividad" : "Desconectado"}`}>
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
