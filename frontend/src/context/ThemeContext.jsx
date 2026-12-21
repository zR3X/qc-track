import { createContext, useContext, useEffect } from "react";

const ThemeContext = createContext(null);

/** Tema fijo en claro — el toggle queda deshabilitado en toda la web. */
export function ThemeProvider({ children }) {
  useEffect(() => {
    document.documentElement.classList.remove("dark");
    try { localStorage.setItem("qc_theme", "light"); } catch {}
  }, []);

  return (
    <ThemeContext.Provider value={{ dark: false, toggle: () => {} }}>
      {children}
    </ThemeContext.Provider>
  );
}

export const useTheme = () => useContext(ThemeContext);
