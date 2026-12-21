import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, Delete, CornerDownLeft } from "lucide-react";

const SKIP_TYPES = new Set([
  "button", "submit", "reset", "checkbox", "radio", "file",
  "color", "range", "hidden", "image", "date", "datetime-local",
  "month", "time", "week",
]);

const ACUTE = {
  a: "á", e: "é", i: "í", o: "ó", u: "ú",
  A: "Á", E: "É", I: "Í", O: "Ó", U: "Ú",
};

const ALPHA_ROWS = [
  ["q", "w", "e", "r", "t", "y", "u", "i", "o", "p"],
  ["a", "s", "d", "f", "g", "h", "j", "k", "l", "ñ"],
  ["z", "x", "c", "v", "b", "n", "m"],
];

const SYMBOL_ROWS = [
  ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"],
  ["-", "/", ":", ";", "(", ")", "$", "&", "@", "\""],
  ["#", "%", "¿", "¡", "+", "=", "_", "ü", "?"],
];

const NUMPAD = [
  ["1", "2", "3"],
  ["4", "5", "6"],
  ["7", "8", "9"],
  [".", "0", "⌫"],
];

function isEditable(el) {
  if (!el || el.nodeType !== 1) return false;
  if (el.closest("[data-osk='root']")) return false;
  if (el.getAttribute("data-osk") === "off") return false;
  if (el.disabled || el.readOnly) return false;
  const tag = el.tagName;
  if (tag === "TEXTAREA") return true;
  if (tag !== "INPUT") return false;
  const type = (el.type || "text").toLowerCase();
  return !SKIP_TYPES.has(type);
}

function layoutFor(el) {
  if (!el) return "text";
  if (el.getAttribute("data-osk") === "numeric") return "numeric";
  const type = (el.type || "").toLowerCase();
  const mode = (el.dataset.oskIm || el.getAttribute("inputmode") || el.inputMode || "").toLowerCase();
  if (type === "number" || type === "tel") return "numeric";
  if (mode === "numeric" || mode === "decimal" || mode === "tel") return "numeric";
  return "text";
}

function setNativeValue(el, value) {
  const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
  if (setter) setter.call(el, value);
  else el.value = value;
  el.dispatchEvent(new Event("input", { bubbles: true }));
}

function keepFocus(el) {
  if (!el || document.activeElement === el) return;
  try { el.focus({ preventScroll: true }); } catch { el.focus(); }
}

function insertText(el, text) {
  keepFocus(el);
  const start = el.selectionStart ?? el.value.length;
  const end = el.selectionEnd ?? el.value.length;
  const next = el.value.slice(0, start) + text + el.value.slice(end);
  setNativeValue(el, next);
  const pos = start + text.length;
  try { el.setSelectionRange(pos, pos); } catch { /* type=number */ }
}

function deleteBackward(el) {
  keepFocus(el);
  const start = el.selectionStart ?? el.value.length;
  const end = el.selectionEnd ?? el.value.length;
  let next;
  let pos;
  if (start === end) {
    if (start <= 0) return;
    next = el.value.slice(0, start - 1) + el.value.slice(end);
    pos = start - 1;
  } else {
    next = el.value.slice(0, start) + el.value.slice(end);
    pos = start;
  }
  setNativeValue(el, next);
  try { el.setSelectionRange(pos, pos); } catch { /* type=number */ }
}

function suppressNativeOsk(el) {
  if (el.dataset.oskIm === undefined) {
    el.dataset.oskIm = el.getAttribute("inputmode") ?? "";
  }
  el.setAttribute("inputmode", "none");
  el.setAttribute("virtualkeyboardpolicy", "manual");
  try { navigator.virtualKeyboard?.hide?.(); } catch { /* no soportado */ }
}

function restoreNativeOsk(el) {
  if (!el || el.dataset.oskIm === undefined) return;
  const orig = el.dataset.oskIm;
  if (orig === "") el.removeAttribute("inputmode");
  else el.setAttribute("inputmode", orig);
  el.removeAttribute("virtualkeyboardpolicy");
  delete el.dataset.oskIm;
}

function Key({ children, className = "", wide, onPress, repeat = false, active = false, ariaLabel }) {
  const holdRef = useRef(null);
  const clearHold = () => {
    if (holdRef.current) {
      clearInterval(holdRef.current);
      holdRef.current = null;
    }
  };

  return (
    <button
      type="button"
      tabIndex={-1}
      aria-label={ariaLabel}
      onMouseDown={(e) => e.preventDefault()}
      onPointerDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onPress();
        if (repeat) {
          clearHold();
          holdRef.current = setInterval(onPress, 80);
        }
      }}
      onPointerUp={clearHold}
      onPointerCancel={clearHold}
      onPointerLeave={clearHold}
      className={`select-none rounded-lg font-semibold transition-all active:scale-95 touch-manipulation
        flex items-center justify-center min-h-[42px] sm:min-h-[48px]
        bg-white dark:bg-[#2e2e2e] text-gray-900 dark:text-gray-100
        border border-gray-200 dark:border-[#4a4a4a]
        shadow-sm hover:bg-indigo-50 dark:hover:bg-indigo-950/40 hover:border-indigo-300 dark:hover:border-indigo-600
        ${wide ? "flex-[1.6]" : "flex-1"}
        ${active ? "bg-indigo-600 text-white border-indigo-500 hover:bg-indigo-500 hover:border-indigo-400" : ""}
        ${className}`}
    >
      {children}
    </button>
  );
}

export default function OnScreenKeyboard() {
  const rootRef = useRef(null);
  const targetRef = useRef(null);
  const blurTimer = useRef(null);
  const lastShiftTap = useRef(0);

  const [visible, setVisible] = useState(false);
  const [layout, setLayout] = useState("text");
  const [symbols, setSymbols] = useState(false);
  const [shift, setShift] = useState(false);
  const [caps, setCaps] = useState(false);
  const [dead, setDead] = useState(false);
  const [preview, setPreview] = useState("");
  const [isPassword, setIsPassword] = useState(false);
  const visibleRef = useRef(false);
  visibleRef.current = visible;

  const hide = useCallback(() => {
    const el = targetRef.current;
    restoreNativeOsk(el);
    targetRef.current = null;
    setVisible(false);
    setSymbols(false);
    setShift(false);
    setCaps(false);
    setDead(false);
    setPreview("");
    document.documentElement.style.setProperty("--osk-height", "0px");
    document.documentElement.classList.remove("osk-open");
  }, []);

  const syncPreview = useCallback((el) => {
    if (!el) return;
    setPreview(el.value || "");
    setIsPassword((el.type || "").toLowerCase() === "password");
  }, []);

  const reveal = useCallback((el) => {
    requestAnimationFrame(() => {
      const kbH = rootRef.current?.getBoundingClientRect().height || 280;
      const rect = el.getBoundingClientRect();
      const limit = window.innerHeight - kbH - 16;
      if (rect.bottom > limit || rect.top < 8) {
        el.scrollIntoView({ block: "center", behavior: "smooth" });
      }
    });
  }, []);

  const showFor = useCallback((el) => {
    if (targetRef.current && targetRef.current !== el) restoreNativeOsk(targetRef.current);
    targetRef.current = el;
    suppressNativeOsk(el);
    setLayout(layoutFor(el));
    setSymbols(false);
    setShift(false);
    setCaps(false);
    setDead(false);
    syncPreview(el);
    setVisible(true);
    document.documentElement.classList.add("osk-open");
    reveal(el);
  }, [reveal, syncPreview]);

  const commit = useCallback((text) => {
    const el = targetRef.current;
    if (!el || !document.contains(el)) { hide(); return; }
    let out = text;
    if (dead && ACUTE[text]) {
      out = ACUTE[text];
      setDead(false);
    } else if (dead) {
      setDead(false);
    }
    insertText(el, out);
    syncPreview(el);
    if (shift && !caps) setShift(false);
  }, [dead, shift, caps, hide, syncPreview]);

  const backspace = useCallback(() => {
    const el = targetRef.current;
    if (!el || !document.contains(el)) { hide(); return; }
    if (dead) { setDead(false); return; }
    deleteBackward(el);
    syncPreview(el);
  }, [dead, hide, syncPreview]);

  const pressEnter = useCallback(() => {
    const el = targetRef.current;
    if (!el) return;
    const ev = new KeyboardEvent("keydown", { key: "Enter", code: "Enter", bubbles: true, cancelable: true });
    keepFocus(el);
    const prevented = !el.dispatchEvent(ev) || ev.defaultPrevented;
    if (prevented) {
      syncPreview(el);
      return;
    }
    if (el.tagName === "TEXTAREA") {
      insertText(el, "\n");
      syncPreview(el);
      return;
    }
    if (el.form?.requestSubmit) {
      el.form.requestSubmit();
      return;
    }
    el.blur();
    hide();
  }, [hide, syncPreview]);

  const dismiss = useCallback(() => {
    targetRef.current?.blur();
    hide();
  }, [hide]);

  const onShift = useCallback(() => {
    const now = Date.now();
    if (now - lastShiftTap.current < 400) {
      setCaps((c) => !c);
      setShift(true);
      lastShiftTap.current = 0;
      return;
    }
    lastShiftTap.current = now;
    setCaps(false);
    setShift((s) => !s);
  }, []);

  useEffect(() => {
    const onFocusIn = (e) => {
      const el = e.target;
      if (!isEditable(el)) return;
      clearTimeout(blurTimer.current);
      showFor(el);
    };

    const onFocusOut = () => {
      clearTimeout(blurTimer.current);
      blurTimer.current = setTimeout(() => {
        const active = document.activeElement;
        if (rootRef.current?.contains(active)) return;
        if (isEditable(active)) {
          showFor(active);
          return;
        }
        hide();
      }, 90);
    };

    const onPointerDown = (e) => {
      if (rootRef.current?.contains(e.target)) {
        e.preventDefault();
        return;
      }
      if (isEditable(e.target)) {
        suppressNativeOsk(e.target);
        clearTimeout(blurTimer.current);
        showFor(e.target);
      }
    };

    const onKeyDown = (e) => {
      if (!visibleRef.current) return;
      if (!e.isTrusted) return;
      if (e.key === "Escape") { dismiss(); return; }
      if (e.key.length === 1 || e.key === "Backspace" || e.key === "Enter" || e.key === "Tab") {
        hide();
      }
    };

    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", onFocusOut);
    document.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown, true);

    if (isEditable(document.activeElement)) showFor(document.activeElement);

    return () => {
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", onFocusOut);
      document.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown, true);
      clearTimeout(blurTimer.current);
    };
  }, [showFor, hide, dismiss]);

  useEffect(() => {
    if (!visible) return;
    const node = rootRef.current;
    if (!node) return;
    const applyH = () => {
      const h = Math.ceil(node.getBoundingClientRect().height);
      document.documentElement.style.setProperty("--osk-height", `${h}px`);
    };
    applyH();
    const ro = new ResizeObserver(applyH);
    ro.observe(node);
    return () => ro.disconnect();
  }, [visible, layout, symbols]);

  useEffect(() => () => {
    document.documentElement.style.setProperty("--osk-height", "0px");
    document.documentElement.classList.remove("osk-open");
  }, []);

  if (!visible) return null;

  const upper = shift || caps;
  const previewText = isPassword ? "•".repeat(preview.length) : preview;
  const caretHint = previewText || " ";

  const letter = (ch) => (upper ? ch.toUpperCase() : ch);

  const alphaPad = (
    <>
      {ALPHA_ROWS.slice(0, 2).map((row) => (
        <div key={row[0]} className="flex gap-1">
          {row.map((ch) => (
            <Key key={ch} onPress={() => commit(letter(ch))}>{letter(ch)}</Key>
          ))}
        </div>
      ))}
      <div className="flex gap-1">
        <Key wide active={shift || caps} onPress={onShift} ariaLabel="Mayúsculas" className="text-xs tracking-wide">
          {caps ? "BLOQ" : "⇧"}
        </Key>
        {ALPHA_ROWS[2].map((ch) => (
          <Key key={ch} onPress={() => commit(letter(ch))}>{letter(ch)}</Key>
        ))}
        <Key wide repeat onPress={backspace} ariaLabel="Borrar" className="text-gray-500 dark:text-gray-300">
          <Delete size={18} />
        </Key>
      </div>
      <div className="flex gap-1">
        <Key wide onPress={() => setSymbols(true)} className="text-xs font-bold">123</Key>
        <Key
          onPress={() => setDead((d) => !d)}
          active={dead}
          ariaLabel="Acento"
          className="text-base"
        >
          ´
        </Key>
        <Key wide={false} onPress={() => commit(",")}>,</Key>
        <Key onPress={() => commit(" ")} className="flex-[4] text-xs text-gray-500 dark:text-gray-400" ariaLabel="Espacio">
          espacio
        </Key>
        <Key onPress={() => commit(".")}>.</Key>
        <Key wide onPress={pressEnter} ariaLabel="Enter" className="bg-indigo-600 text-white border-indigo-500 hover:bg-indigo-500">
          <CornerDownLeft size={18} />
        </Key>
      </div>
    </>
  );

  const symbolPad = (
    <>
      {SYMBOL_ROWS.map((row, idx) => (
        <div key={idx} className="flex gap-1">
          {row.map((ch) => (
            <Key key={ch} onPress={() => commit(ch)}>{ch}</Key>
          ))}
          {idx === SYMBOL_ROWS.length - 1 && (
            <Key repeat onPress={backspace} ariaLabel="Borrar">
              <Delete size={18} />
            </Key>
          )}
        </div>
      ))}
      <div className="flex gap-1">
        <Key wide onPress={() => setSymbols(false)} className="text-xs font-bold">ABC</Key>
        <Key onPress={() => commit(",")}>,</Key>
        <Key onPress={() => commit(" ")} className="flex-[4] text-xs text-gray-500 dark:text-gray-400" ariaLabel="Espacio">
          espacio
        </Key>
        <Key onPress={() => commit(".")}>.</Key>
        <Key wide onPress={pressEnter} ariaLabel="Enter" className="bg-indigo-600 text-white border-indigo-500 hover:bg-indigo-500">
          <CornerDownLeft size={18} />
        </Key>
      </div>
    </>
  );

  const numericPad = (
    <>
      {NUMPAD.map((row) => (
        <div key={row.join("-")} className="flex gap-2 max-w-sm mx-auto w-full">
          {row.map((ch) => (
            ch === "⌫" ? (
              <Key key="bk" repeat onPress={backspace} ariaLabel="Borrar" className="min-h-[48px] text-lg">
                <Delete size={20} />
              </Key>
            ) : (
              <Key key={ch} onPress={() => commit(ch)} className="min-h-[48px] text-xl font-bold">{ch}</Key>
            )
          ))}
        </div>
      ))}
    </>
  );

  return createPortal(
    <div
      ref={rootRef}
      data-osk="root"
      role="group"
      aria-label="Teclado en pantalla"
      className="fixed inset-x-0 bottom-0 z-[200] px-2 sm:px-3 pb-[max(0.4rem,env(safe-area-inset-bottom))] pt-1.5
        bg-gray-200/95 dark:bg-[#222222]/95 backdrop-blur-md
        border-t border-gray-300 dark:border-[#3d3d3d]
        shadow-[0_-8px_30px_rgba(0,0,0,0.18)] animate-slide-up"
      onPointerDown={(e) => e.preventDefault()}
    >
      <div className="max-w-3xl mx-auto">
        <div className="flex items-center gap-2 mb-1.5 px-0.5">
          <div className="flex-1 min-w-0 h-8 px-3 rounded-lg bg-white dark:bg-[#2e2e2e] border border-gray-200 dark:border-[#4a4a4a] flex items-center">
            <p className="text-sm font-mono text-gray-800 dark:text-gray-200 truncate">
              {caretHint === " " ? <span className="text-gray-300 dark:text-gray-600">Escribe aquí</span> : caretHint}
            </p>
          </div>
          <button
            type="button"
            tabIndex={-1}
            onPointerDown={(e) => { e.preventDefault(); dismiss(); }}
            className="flex-shrink-0 min-h-[36px] px-3 rounded-lg bg-indigo-600 text-white text-xs font-bold
              hover:bg-indigo-500 active:scale-95 touch-manipulation flex items-center gap-1.5"
          >
            <ChevronDown size={14} />
            Listo
          </button>
        </div>

        <div className="space-y-1">
          {layout === "numeric" ? numericPad : symbols ? symbolPad : alphaPad}
        </div>
      </div>
    </div>,
    document.body
  );
}
