import { createContext, useContext, useState, useCallback } from "react";

const NavActionsContext = createContext(null);

export function NavActionsProvider({ children }) {
  const [navActions, setNavActionsState] = useState(null);
  const [navCenter, setNavCenterState] = useState(null);
  const [navLeading, setNavLeadingState] = useState(null);

  const setNavActions = useCallback((node) => {
    setNavActionsState(node);
  }, []);

  const setNavCenter = useCallback((node) => {
    setNavCenterState(node);
  }, []);

  const setNavLeading = useCallback((node) => {
    setNavLeadingState(node);
  }, []);

  return (
    <NavActionsContext.Provider
      value={{ navActions, setNavActions, navCenter, setNavCenter, navLeading, setNavLeading }}
    >
      {children}
    </NavActionsContext.Provider>
  );
}

export const useNavActions = () => useContext(NavActionsContext);
