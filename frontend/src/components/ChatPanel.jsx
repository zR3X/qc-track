import { useState, useEffect, useRef, useCallback } from "react";
import { MessageSquare, Send, X, ArrowDown, ShieldCheck, LogOut, Eye } from "lucide-react";
import axios from "axios";
import { getSocket } from "../lib/socket";
import { fmtDateTime, fmtTime } from "../utils/date";
import { useCategory } from "../context/CategoryContext";
import AnalysisResultView from "./AnalysisResultView";
import GerenteChatPinModal from "./GerenteChatPinModal";
import { hasResultRows, usesParamResults } from "../lib/analysis-results";
import { getGerenteAuth, saveGerenteAuth, clearGerenteAuth } from "../lib/gerente-chat";

/** El chat es anónimo en pantalla: solo se muestra el rol (el nombre queda guardado en BD). El gerente sí lleva su nombre. */
const ROLE_LABELS = { operator: "Operador", jefe_turno: "Jefe de turno", gerente: "Gerente de producción" };
const roleLabel = (role) => ROLE_LABELS[role] || "Analista";
const isOperatorRole = (role) => role === "operator";
const READ_BY_ANALYST = ["operator", "gerente"];
const READ_BY_OPERATOR = ["analyst", "jefe_turno", "gerente"];

/** `readOnly`: solo muestra la conversación (sin escribir ni marcar mensajes como leídos). */
export default function ChatPanel({ sampleId, sampleCode, senderName, senderRole: senderRoleProp, onClose, onRead, stepNotes = [], readOnly = false }) {
  const category = useCategory();
  const senderRole = senderRoleProp === "admin" ? "analyst" : senderRoleProp;
  const allowGerente = senderRole === "operator" && !readOnly;
  const [gerente, setGerente] = useState(() => (allowGerente ? getGerenteAuth(category) : null));
  const [gerentePinOpen, setGerentePinOpen] = useState(false);
  const [gerenteNotice, setGerenteNotice] = useState("");
  const viewerRole = gerente ? "gerente" : senderRole;
  const lastSentRef = useRef("");
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [connected, setConnected] = useState(false);
  const [pendingCount, setPendingCount] = useState(0); // mensajes llegados mientras scrolleaba arriba
  const bottomRef = useRef(null);
  const scrollRef = useRef(null);
  const inputRef = useRef(null);
  const isAtBottomRef = useRef(true);

  const scrollToBottom = useCallback((behavior = "smooth") => {
    bottomRef.current?.scrollIntoView({ behavior });
    setPendingCount(0);
  }, []);

  const checkAtBottom = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    isAtBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
    if (isAtBottomRef.current) setPendingCount(0);
  }, []);

  // Cargar historial
  useEffect(() => {
    if (!sampleId) return;
    axios.get(category.api(`/chat/${sampleId}`))
      .then(r => {
        setMessages(r.data);
        setPendingCount(0);
        // scroll instantáneo al cargar historial
        setTimeout(() => scrollToBottom("instant"), 50);
      })
      .catch(() => {});
  }, [sampleId, scrollToBottom, category]);

  // Marcar como leídos al abrir
  useEffect(() => {
    if (!sampleId || readOnly) return;
    if (senderRole === "analyst") {
      axios.put(category.api(`/chat/${sampleId}/read`)).catch(() => {});
      onRead?.(sampleId);
    }
    if (senderRole === "operator") {
      axios.put(category.api(`/chat/${sampleId}/read-operator`)).catch(() => {});
      onRead?.(sampleId);
    }
  }, [sampleId, senderRole, category, readOnly]); // onRead excluido intencionalmente

  // Socket.io
  useEffect(() => {
    if (!sampleId) return;
    const socket = getSocket();
    const room = { sampleId, category: category.id };

    // Al reconectar el servidor ya no nos tiene en la sala: se vuelve a entrar y se piden los mensajes perdidos
    const onConnect = () => {
      setConnected(true);
      socket.emit("join-room", room);
      axios.get(category.api(`/chat/${sampleId}`))
        .then(r => {
          setMessages(prev => {
            const known = new Set(r.data.map(m => m.id));
            return [...r.data, ...prev.filter(m => !known.has(m.id))];
          });
          if (isAtBottomRef.current) setTimeout(() => scrollToBottom(), 30);
          if (readOnly) return;
          axios.put(category.api(`/chat/${sampleId}/${senderRole === "analyst" ? "read" : "read-operator"}`)).catch(() => {});
          onRead?.(sampleId);
        })
        .catch(() => {});
    };
    const onDisconnect = () => setConnected(false);
    const onMessage = (msg) => {
      setMessages(prev => {
        if (prev.find(m => m.id === msg.id)) return prev;
        return [...prev, msg];
      });
      if (isAtBottomRef.current) {
        setTimeout(() => scrollToBottom(), 30);
      } else {
        setPendingCount(n => n + 1);
      }
      if (readOnly) return;
      if (senderRole === "analyst" && READ_BY_ANALYST.includes(msg.sender_role)) {
        axios.put(category.api(`/chat/${sampleId}/read`)).catch(() => {});
        onRead?.(sampleId);
      }
      if (senderRole === "operator" && READ_BY_OPERATOR.includes(msg.sender_role)) {
        axios.put(category.api(`/chat/${sampleId}/read-operator`)).catch(() => {});
        onRead?.(sampleId);
      }
    };
    const onChatError = (err) => {
      if (err?.code !== "gerente-expired") return;
      clearGerenteAuth(category);
      setGerente(null);
      setGerenteNotice(err.error || "El permiso de gerente venció, vuelve a ingresar el PIN");
      setText((prev) => prev || lastSentRef.current);
    };

    socket.emit("join-room", room);
    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    socket.on("new-message", onMessage);
    socket.on("chat-error", onChatError);
    if (socket.connected) setConnected(true);

    return () => {
      socket.emit("leave-room", room);
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
      socket.off("new-message", onMessage);
      socket.off("chat-error", onChatError);
    };
  }, [sampleId, senderRole, onRead, scrollToBottom, category, readOnly]);

  // El permiso del gerente vence con su token: al llegar la hora se vuelve a escribir como operador
  useEffect(() => {
    if (!gerente) return undefined;
    const left = new Date(gerente.expires_at).getTime() - Date.now();
    const timer = setTimeout(() => {
      clearGerenteAuth(category);
      setGerente(null);
      setGerenteNotice("El permiso de gerente venció");
    }, Math.max(0, left));
    return () => clearTimeout(timer);
  }, [gerente, category]);

  const exitGerente = () => {
    clearGerenteAuth(category);
    setGerente(null);
    setGerenteNotice("");
    inputRef.current?.focus();
  };

  const onGerenteAuthorized = (data) => {
    setGerente(saveGerenteAuth(category, data));
    setGerentePinOpen(false);
    setGerenteNotice("");
    inputRef.current?.focus();
  };

  const send = useCallback(async () => {
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    setText("");
    lastSentRef.current = body;
    getSocket().emit("send-message", {
      sampleId,
      senderName,
      senderRole: viewerRole,
      body,
      category: category.id,
      ...(gerente && { token: gerente.token }),
    });
    setSending(false);
    inputRef.current?.focus();
    setTimeout(() => scrollToBottom(), 50);
  }, [text, sending, sampleId, senderName, viewerRole, gerente, scrollToBottom, category]);

  const onKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  };

  return (
    <div className="flex flex-col h-full bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 shadow-sm dark:shadow-none overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-gray-200 dark:border-gray-800 flex-shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <MessageSquare size={15} className="text-indigo-500 dark:text-indigo-400 flex-shrink-0" />
          <div className="min-w-0">
            <p className="text-sm font-semibold text-gray-900 dark:text-white leading-tight">{category?.hasOrders === false ? "Chat del ticket" : "Chat de orden"}</p>
            {sampleCode && (
              <p className="text-xs font-mono font-bold text-indigo-600 dark:text-indigo-400 leading-tight truncate">{sampleCode}</p>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${connected ? "bg-green-400" : "bg-gray-300 dark:bg-gray-600"}`} title={connected ? "Conectado" : "Reconectando..."} />
          {onClose && (
            <button onClick={onClose} className="p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-colors rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800">
              <X size={14} />
            </button>
          )}
        </div>
      </div>

      {/* Messages */}
      <div
        ref={scrollRef}
        onScroll={checkAtBottom}
        className="flex-1 overflow-y-auto px-4 py-3 min-h-0 relative flex flex-col"
      >
        {/* Notas de pasos del analista — fijas arriba */}
        {stepNotes.length > 0 && (
          <div className="space-y-2 mb-3">
            <p className="text-[10px] font-bold uppercase tracking-widest text-green-600 dark:text-green-500 px-1">Notas del analista</p>
            {stepNotes.map((n, i) => {
              const isPassed = n.status === "passed";
              const isFailed = n.status === "failed";
              const cardCls = isPassed
                ? "bg-green-50 dark:bg-green-950/40 border-2 border-green-400 dark:border-green-600"
                : isFailed
                ? "bg-red-50 dark:bg-red-950/40 border-2 border-red-400 dark:border-red-600"
                : "bg-gray-50 dark:bg-gray-800 border-2 border-gray-200 dark:border-gray-700";
              const labelCls = isPassed
                ? "text-green-700 dark:text-green-400"
                : isFailed
                ? "text-red-700 dark:text-red-400"
                : "text-gray-500 dark:text-gray-400";
              const textCls = isPassed
                ? "text-green-900 dark:text-green-100"
                : isFailed
                ? "text-red-900 dark:text-red-100"
                : "text-gray-800 dark:text-gray-200";
              return (
                <div key={i} className={`rounded-xl px-3 py-2 ${cardCls}`}>
                  <div className="flex items-baseline justify-between gap-2 mb-0.5">
                    <p className={`text-[10px] font-black uppercase tracking-wider ${labelCls}`}>{n.step_name}</p>
                    {n.completed_at && (isPassed || isFailed) && (
                      <p className={`text-[10px] font-semibold tabular-nums opacity-75 ${labelCls}`}>{fmtDateTime(n.completed_at)}</p>
                    )}
                  </div>
                  {usesParamResults(n.step_name) && hasResultRows(n.notes) ? (
                    <div className="mt-1.5">
                      <AnalysisResultView notes={n.notes} status={n.status} />
                    </div>
                  ) : (
                    <p className={`text-sm leading-snug font-medium whitespace-pre-wrap break-words ${textCls}`}>{n.notes}</p>
                  )}
                </div>
              );
            })}
            {messages.length > 0 && <div className="border-t border-gray-100 dark:border-gray-800 mt-2" />}
          </div>
        )}

        {messages.length === 0 && stepNotes.length === 0 && (
          <div className="flex flex-col items-center justify-center flex-1 text-center py-8">
            <MessageSquare size={28} className="text-gray-200 dark:text-gray-700 mb-2" />
            <p className="text-xs text-gray-400 dark:text-gray-600">Sin mensajes aún</p>
            <p className="text-xs text-gray-300 dark:text-gray-700 mt-1">Inicia la conversación</p>
          </div>
        )}
        {/* mt-auto: los mensajes se apilan desde abajo, como WhatsApp */}
        <div className="mt-auto space-y-3">
        {messages.map(msg => {
          const isGerenteMsg = msg.sender_role === "gerente";
          const isMine = (isGerenteMsg || viewerRole === "gerente")
            ? msg.sender_role === viewerRole
            : isOperatorRole(msg.sender_role) === isOperatorRole(viewerRole);
          const theirs = msg.sender_role === "operator"
            ? "bg-orange-100 dark:bg-orange-950/50 text-orange-900 dark:text-orange-100 border border-orange-200 dark:border-orange-800/60"
            : "bg-gray-100 dark:bg-gray-800 text-gray-900 dark:text-gray-100 border border-gray-200 dark:border-gray-700";
          const bubble = isGerenteMsg
            ? `bg-amber-100 dark:bg-amber-950/60 text-amber-950 dark:text-amber-50 border-2 border-amber-400 dark:border-amber-500 shadow-sm shadow-amber-500/20 ${isMine ? "rounded-tr-sm" : "rounded-tl-sm"}`
            : isMine ? "bg-indigo-600 text-white rounded-tr-sm" : `${theirs} rounded-tl-sm`;
          return (
            <div key={msg.id} className={`flex flex-col gap-0.5 ${isMine ? "items-end" : "items-start"}`}>
              <div className={`max-w-[80%] px-3 py-2 rounded-2xl text-sm leading-relaxed break-words min-w-0 ${bubble}`}>
                {isGerenteMsg && (
                  <p className="flex items-center gap-1 text-[11px] font-extrabold uppercase tracking-wide text-amber-700 dark:text-amber-300 mb-0.5">
                    <ShieldCheck size={12} className="flex-shrink-0" aria-hidden />
                    {msg.sender_name || "Gerente"}
                  </p>
                )}
                {msg.body}
              </div>
              <div className={`flex items-center gap-1.5 px-1 ${isMine ? "flex-row-reverse" : ""}`}>
                <span className={`text-[10px] font-medium ${isGerenteMsg ? "text-amber-600 dark:text-amber-400 font-bold" : "text-gray-400 dark:text-gray-600"}`}>{roleLabel(msg.sender_role)}</span>
                <span className="text-[10px] text-gray-300 dark:text-gray-700">·</span>
                <span className="text-[10px] text-gray-300 dark:text-gray-700">{fmtDateTime(msg.created_at)}</span>
              </div>
            </div>
          );
        })}
        </div>
        <div ref={bottomRef} />
      </div>

      {/* Banner mensajes nuevos mientras scrollea arriba */}
      {pendingCount > 0 && (
        <div className="flex-shrink-0 px-3 pb-1">
          <button
            onClick={() => scrollToBottom()}
            className="w-full flex items-center justify-center gap-2 py-1.5 px-3 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold rounded-xl transition-all active:scale-95"
          >
            <ArrowDown size={12} />
            {pendingCount === 1 ? "1 mensaje nuevo" : `${pendingCount} mensajes nuevos`}
          </button>
        </div>
      )}

      {readOnly && (
        <div className="px-3 pb-3 pt-2 border-t border-gray-100 dark:border-gray-800 flex-shrink-0">
          <p className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-gray-50 dark:bg-gray-800 text-xs font-semibold text-gray-500 dark:text-gray-400">
            <Eye size={13} aria-hidden /> Solo vista · el chat no se puede usar desde aquí
          </p>
        </div>
      )}

      {/* Input */}
      {!readOnly && (
      <div className="px-3 pb-3 pt-2 border-t border-gray-100 dark:border-gray-800 flex-shrink-0">
        {gerente && (
          <div className="flex items-center gap-2 mb-2 px-2.5 py-1.5 rounded-xl bg-amber-100 dark:bg-amber-950/60 border border-amber-400 dark:border-amber-600 text-amber-900 dark:text-amber-100">
            <ShieldCheck size={14} className="flex-shrink-0 text-amber-600 dark:text-amber-400" aria-hidden />
            <p className="flex-1 min-w-0 text-xs leading-tight">
              <span className="font-bold">Escribiendo como Gerente · {gerente.name}</span>
              <span className="text-amber-700 dark:text-amber-300"> · hasta {fmtTime(gerente.expires_at)}</span>
            </p>
            <button
              type="button"
              onClick={exitGerente}
              className="flex-shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-bold text-amber-800 dark:text-amber-200 hover:bg-amber-200 dark:hover:bg-amber-900/60 transition-colors"
            >
              <LogOut size={12} aria-hidden /> Salir
            </button>
          </div>
        )}
        <div className={`flex items-end gap-2 bg-gray-50 dark:bg-gray-800 border rounded-xl px-3 py-2 focus-within:ring-1 transition-all ${
          gerente
            ? "border-amber-300 dark:border-amber-700 focus-within:border-amber-500 focus-within:ring-amber-400/30"
            : "border-gray-200 dark:border-gray-700 focus-within:border-indigo-400 dark:focus-within:border-indigo-500 focus-within:ring-indigo-400/20"
        }`}>
          <textarea
            ref={inputRef}
            value={text}
            onChange={e => setText(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Escribe un mensaje… (Enter para enviar)"
            rows={1}
            className="flex-1 bg-transparent text-sm text-gray-900 dark:text-white placeholder-gray-400 dark:placeholder-gray-600 resize-none focus:outline-none leading-relaxed"
            style={{ maxHeight: "96px" }}
          />
          <button
            onClick={send}
            disabled={!text.trim() || sending}
            aria-label="Enviar"
            className={`flex-shrink-0 w-7 h-7 rounded-lg disabled:opacity-40 disabled:cursor-not-allowed text-white flex items-center justify-center transition-all active:scale-95 ${
              gerente ? "bg-amber-500 hover:bg-amber-400" : "bg-indigo-600 hover:bg-indigo-500"
            }`}
          >
            <Send size={13} />
          </button>
        </div>
        {!gerente && (
          <div className="flex items-center justify-between gap-2 mt-1.5 px-1">
            <p className="text-[10px] text-gray-300 dark:text-gray-700">
              Enviando como <span className="font-medium text-gray-400 dark:text-gray-500">{roleLabel(senderRole)}</span>
            </p>
            {allowGerente && (
              <button
                type="button"
                onClick={() => setGerentePinOpen(true)}
                aria-label="Escribir como gerente"
                title="Escribir como gerente"
                className="w-6 h-6 inline-flex items-center justify-center rounded-md text-amber-600 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/40 transition-colors"
              >
                <ShieldCheck size={14} aria-hidden />
              </button>
            )}
          </div>
        )}
        {gerenteNotice && (
          <p role="status" className="text-[11px] font-semibold text-rose-600 dark:text-rose-400 mt-1 px-1">{gerenteNotice}</p>
        )}
      </div>
      )}
      {gerentePinOpen && (
        <GerenteChatPinModal onAuthorized={onGerenteAuthorized} onClose={() => setGerentePinOpen(false)} />
      )}
    </div>
  );
}
