import { BrowserRouter, Routes, Route, Navigate, useLocation } from "react-router-dom";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { ThemeProvider } from "./context/ThemeContext";
import CategoryHome from "./pages/CategoryHome";
import PlantSelector from "./pages/PlantSelector";
import PublicStatus from "./pages/PublicStatus";
import PublicHistory from "./pages/PublicHistory";
import OrderTrace from "./pages/OrderTrace";
import TanquesPublic from "./pages/TanquesPublic";
import MateriasPrimasPublic from "./pages/MateriasPrimasPublic";
import Login from "./pages/Login";
import Dashboard from "./pages/Dashboard";
import AdminPanel from "./pages/AdminPanel";
import Analytics from "./pages/Analytics";
import SampleDetail from "./pages/SampleDetail";
import SampleHistory from "./pages/SampleHistory";
import DisplayBoard from "./pages/DisplayBoard";
import Layout from "./components/Layout";
import OnScreenKeyboard from "./components/OnScreenKeyboard";
import UpdateBanner from "./components/UpdateBanner";
import TestEnvBanner from "./components/TestEnvBanner";
import MicroAccessGate from "./components/MicroAccessGate";
import { CategoryProvider } from "./context/CategoryContext";
import { PT_ENABLED, MICRO_ENABLED } from "./config/featureFlags";

const withCategory = (category, element) => (
  <CategoryProvider key={category} category={category}>{element}</CategoryProvider>
);
const op = (element) => withCategory("op", element);
const pt = (element) => withCategory("pt", element);
const micro = (element) => withCategory("micro", element);

function PrivateRoute({ children, roles }) {
  const { user, loading } = useAuth();
  if (loading) return (
    <div className="h-screen flex items-center justify-center bg-slate-50 dark:bg-gray-950">
      <div className="w-8 h-8 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin" />
    </div>
  );
  if (!user) return <Navigate to="/login" replace />;
  if (roles && !roles.includes(user.role)) return <Navigate to="/dashboard" replace />;
  return children;
}

/** Teclado en pantalla solo en área de analistas (no en login: ya tiene keypad propio). */
function AnalystOnScreenKeyboard() {
  const { pathname } = useLocation();
  const enabled =
    pathname.startsWith("/dashboard") ||
    pathname.startsWith("/admin") ||
    pathname.startsWith("/analytics");
  if (!enabled) return null;
  return <OnScreenKeyboard />;
}

function AppRoutes() {
  const { user } = useAuth();
  return (
    <Routes>
      {/* Entrada por defecto → órdenes. /inicio = selector de categorías (botón Inicio). */}
      <Route path="/" element={<Navigate to="/ordenes" replace />} />
      <Route path="/inicio" element={<CategoryHome />} />
      <Route path="/ordenes" element={op(<PlantSelector />)} />
      {/* Hidrogenación se dividió en dos vistas: los enlaces viejos vuelven al selector. */}
      <Route path="/ordenes/HIDROGENACION/*" element={<Navigate to="/ordenes" replace />} />
      <Route path="/ordenes/:planta" element={op(<PublicStatus />)} />
      <Route path="/ordenes/:planta/historial" element={op(<PublicHistory />)} />
      <Route path="/ordenes/:planta/historial/:id" element={op(<OrderTrace />)} />
      <Route path="/publicstatus/history" element={op(<PublicHistory />)} />
      {PT_ENABLED ? (
        <>
          <Route path="/tanques-producto" element={pt(<PlantSelector />)} />
          <Route path="/tanques-producto/:planta" element={pt(<PublicStatus />)} />
          <Route path="/tanques-producto/:planta/historial" element={pt(<PublicHistory />)} />
          <Route path="/tanques-producto/:planta/historial/:id" element={pt(<OrderTrace />)} />
          <Route path="/producto-terminado/*" element={<Navigate to="/tanques-producto" replace />} />
          <Route path="/analisis-varios" element={<Navigate to="/tanques-producto" replace />} />
        </>
      ) : (
        <>
          <Route path="/tanques-producto/*" element={<Navigate to="/inicio" replace />} />
          <Route path="/producto-terminado/*" element={<Navigate to="/inicio" replace />} />
          <Route path="/analisis-varios" element={<Navigate to="/inicio" replace />} />
          <Route path="/pt/*" element={<Navigate to="/dashboard" replace />} />
        </>
      )}
      {MICRO_ENABLED ? (
        <>
          <Route path="/microbiologia" element={micro(<MicroAccessGate><PublicStatus /></MicroAccessGate>)} />
          <Route path="/microbiologia/historial" element={micro(<MicroAccessGate><PublicHistory /></MicroAccessGate>)} />
          <Route path="/microbiologia/historial/:id" element={micro(<MicroAccessGate><OrderTrace /></MicroAccessGate>)} />
          <Route path="/microbiologia/*" element={<Navigate to="/microbiologia" replace />} />
        </>
      ) : (
        <>
          <Route path="/microbiologia/*" element={<Navigate to="/inicio" replace />} />
          <Route path="/micro/*" element={<Navigate to="/dashboard" replace />} />
        </>
      )}
      <Route path="/tanques" element={<TanquesPublic />} />
      <Route path="/materias-primas" element={<MateriasPrimasPublic />} />
      <Route path="/display" element={<DisplayBoard />} />
      <Route path="/login" element={user ? <Navigate to="/dashboard" /> : <Login />} />
      <Route path="/dashboard" element={<PrivateRoute><Layout><Dashboard /></Layout></PrivateRoute>} />
      <Route path="/dashboard/:analystId" element={<PrivateRoute><Layout><Dashboard /></Layout></PrivateRoute>} />
      <Route path="/samples/:id" element={<PrivateRoute roles={["admin","analyst"]}><Layout>{op(<SampleDetail />)}</Layout></PrivateRoute>} />
      <Route path="/samples/:id/history" element={<PrivateRoute roles={["admin"]}><Layout>{op(<SampleHistory />)}</Layout></PrivateRoute>} />
      {PT_ENABLED && (
        <>
          <Route path="/pt/samples/:id" element={<PrivateRoute roles={["admin","analyst"]}><Layout>{pt(<SampleDetail />)}</Layout></PrivateRoute>} />
          <Route path="/pt/samples/:id/history" element={<PrivateRoute roles={["admin"]}><Layout>{pt(<SampleHistory />)}</Layout></PrivateRoute>} />
        </>
      )}
      {MICRO_ENABLED && (
        <>
          <Route path="/micro/samples/:id" element={<PrivateRoute roles={["admin","analyst"]}><Layout>{micro(<SampleDetail />)}</Layout></PrivateRoute>} />
          <Route path="/micro/samples/:id/history" element={<PrivateRoute roles={["admin"]}><Layout>{micro(<SampleHistory />)}</Layout></PrivateRoute>} />
        </>
      )}
      <Route path="/admin" element={<PrivateRoute roles={["admin"]}><Layout><AdminPanel /></Layout></PrivateRoute>} />
      <Route path="/analytics" element={<PrivateRoute roles={["admin"]}><Layout><Analytics /></Layout></PrivateRoute>} />
      <Route path="*" element={<Navigate to="/ordenes" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <ThemeProvider>
        <AuthProvider>
          <AppRoutes />
          <AnalystOnScreenKeyboard />
          <UpdateBanner />
          <TestEnvBanner />
        </AuthProvider>
      </ThemeProvider>
    </BrowserRouter>
  );
}
