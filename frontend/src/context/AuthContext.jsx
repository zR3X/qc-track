import { createContext, useContext, useState, useEffect, useCallback } from "react";
import axios from "axios";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = localStorage.getItem("qc_token");
    if (token) {
      axios.defaults.headers.common["Authorization"] = `Bearer ${token}`;
      axios.get("/api/auth/me")
        .then(res => setUser(res.data))
        .catch(() => { localStorage.removeItem("qc_token"); delete axios.defaults.headers.common["Authorization"]; })
        .finally(() => setLoading(false));
    } else {
      setLoading(false);
    }
  }, []);

  /** login(pin, { analyst_group }) — el turno lo fija el servidor por horario. */
  const login = async (pin, opts = {}) => {
    const body = { pin };
    if (opts.analyst_group) body.analyst_group = opts.analyst_group;
    const res = await axios.post("/api/auth/login", body);
    const { token, user: next } = res.data;
    localStorage.setItem("qc_token", token);
    axios.defaults.headers.common["Authorization"] = `Bearer ${token}`;
    setUser(next);
    return next;
  };

  const updateLabSession = useCallback(async (payload) => {
    const { data } = await axios.put("/api/auth/shift", payload);
    setUser((u) => (u ? {
      ...u,
      analyst_shift: data.analyst_shift ?? u.analyst_shift,
      analyst_group: data.analyst_group ?? u.analyst_group,
    } : u));
    return data;
  }, []);

  const logout = () => {
    localStorage.removeItem("qc_token");
    delete axios.defaults.headers.common["Authorization"];
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, updateLabSession }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
