import { useState, useEffect } from "react";
import { useNavigate, Link } from "react-router-dom";
import { Factory, AlertCircle, Building2, ChevronLeft } from "lucide-react";
import axios from "axios";

// Convierte "HIDROGENACION" → "Hidrogenacion" para facilitar lectura
function toTitleCase(str) {
  return str
    .split(" ")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(" ");
}

export default function PlantSelector() {
  const PRIORITY = ["MULTIPROPOSITOS", "HIDROGENACION", "NITRILOS", "QUATERNARIOS"];

  const [plantas, setPlantas] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const navigate = useNavigate();
  useEffect(() => {
    axios
      .get("/api/ccr/plantas?counts=1")
      .then((r) => {
        const sorted = [...r.data].sort((a, b) => {
          const ai = PRIORITY.indexOf(a.planta.toUpperCase());
          const bi = PRIORITY.indexOf(b.planta.toUpperCase());
          if (ai !== -1 && bi !== -1) return ai - bi;
          if (ai !== -1) return -1;
          if (bi !== -1) return 1;
          return a.planta.localeCompare(b.planta);
        });
        setPlantas(sorted);
        setLoading(false);
      })
      .catch(() => {
        setError("No se pudieron cargar las plantas");
        setLoading(false);
      });
  }, []);

  return (
    <div className="min-h-screen bg-gray-100 dark:bg-gray-950 flex flex-col">

      {/* Header */}
      <header className="bg-white dark:bg-gray-900 border-b-2 border-gray-200 dark:border-gray-800 sticky top-0 z-20 shadow-sm h-16">
        <div className="w-full h-full px-5 flex items-center gap-4">
          <img src="/LogoKao.png" alt="KAO" className="h-8 w-auto flex-shrink-0" />
          <button onClick={() => navigate("/")}
            className="flex items-center gap-1 px-3 py-2 rounded-full border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-sm font-medium text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 active:scale-95 transition-all min-h-[44px] flex-shrink-0">
            <ChevronLeft size={16} /> Inicio
          </button>
          <p className="text-sm font-semibold text-gray-400 dark:text-gray-500">
            Control de Calidad
          </p>
          <div className="ml-auto">
            <Link
              to="/login"
              className="hidden sm:flex items-center px-4 py-3 rounded-xl text-sm font-semibold text-gray-400 hover:text-indigo-600 hover:bg-gray-50 active:scale-95 transition-all min-h-[48px]"
            >
              Analistas
            </Link>
          </div>
        </div>
      </header>

      {/* Main */}
      <main className="flex-1 flex flex-col items-center px-4 sm:px-6 py-6">
        <div className="w-full max-w-5xl">

          {/* Título — lenguaje simple y directo */}
          <div className="mb-6">
            <h1 className="text-3xl sm:text-4xl font-black text-gray-900 dark:text-white leading-tight mb-2">
              ¿En qué planta trabajas?
            </h1>
            <p className="text-gray-500 dark:text-gray-400 text-lg font-medium">
              Toca el nombre de tu planta
            </p>
          </div>

          {/* Loading */}
          {loading && (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="bg-white dark:bg-gray-900 border-2 border-gray-200 dark:border-gray-800 rounded-2xl overflow-hidden animate-pulse">
                  <div className="h-2 bg-gray-200 dark:bg-gray-700" />
                  <div className="p-5">
                    <div className="w-12 h-12 rounded-xl bg-gray-200 dark:bg-gray-800 mb-4" />
                    <div className="h-6 w-28 bg-gray-200 dark:bg-gray-700 rounded mb-4" />
                    <div className="h-9 w-full bg-gray-100 dark:bg-gray-800 rounded-xl" />
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Error */}
          {!loading && error && (
            <div className="bg-white dark:bg-gray-900 border-2 border-red-200 dark:border-red-800 rounded-2xl p-10 text-center">
              <AlertCircle size={52} className="mx-auto text-red-400 mb-4" />
              <p className="text-gray-800 dark:text-gray-100 font-black text-2xl mb-2">Hubo un problema</p>
              <p className="text-gray-500 dark:text-gray-400 text-lg mb-8">No se pudieron cargar las plantas</p>
              <button
                onClick={() => window.location.reload()}
                className="px-8 py-4 rounded-2xl bg-indigo-600 hover:bg-indigo-500 active:scale-95 text-white font-black text-xl transition-all shadow-md"
              >
                Intentar de nuevo
              </button>
            </div>
          )}

          {/* Sin plantas */}
          {!loading && !error && plantas.length === 0 && (
            <div className="bg-white dark:bg-gray-900 border-2 border-gray-200 dark:border-gray-800 rounded-2xl p-10 text-center">
              <Building2 size={52} className="mx-auto text-gray-300 dark:text-gray-700 mb-4" />
              <p className="text-gray-600 dark:text-gray-400 font-bold text-xl">No hay plantas disponibles</p>
            </div>
          )}

          {/* Cards de plantas */}
          {!loading && !error && plantas.length > 0 && (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {plantas.map(({ planta, activas }) => (
                <button
                  key={planta}
                  onClick={() => navigate(`/ordenes/${encodeURIComponent(planta)}`)}
                  className="group relative text-left rounded-2xl shadow-sm active:scale-[0.96] active:shadow-inner transition-all duration-150 overflow-hidden border-2 bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-700 hover:border-indigo-300 hover:shadow-md min-h-[170px]"
                >
                  {/* Barra de color arriba — siempre azul */}
                  <div className="h-2 w-full bg-indigo-400" />

                  <div className="p-5 sm:p-6">
                    {/* Ícono */}
                    <div className="w-14 h-14 rounded-xl flex items-center justify-center mb-4 bg-indigo-50 dark:bg-indigo-950/50">
                      <Factory size={28} className="text-indigo-500 dark:text-indigo-400" />
                    </div>

                    {/* Nombre de la planta — grande y legible */}
                    <h2 className="font-black text-xl text-gray-900 dark:text-white leading-tight mb-3">
                      {toTitleCase(planta)}
                    </h2>

                    {/* Badge de estado — claro y visible */}
                    {activas > 0 ? (
                      <span className="inline-flex items-center gap-2 bg-indigo-600 text-white text-base font-bold px-4 py-2 rounded-xl shadow-sm overflow-hidden">
                        <span className="relative flex h-2.5 w-2.5 flex-shrink-0 overflow-hidden">
                          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-white opacity-60" />
                          <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-white" />
                        </span>
                        {activas} {activas === 1 ? "muestra" : "muestras"}
                      </span>
                    ) : (
                      <span className="inline-flex items-center bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400 text-base font-semibold px-4 py-2 rounded-xl">
                        Sin trabajo
                      </span>
                    )}
                  </div>
                </button>
              ))}
            </div>
          )}

        </div>
      </main>

      <footer className="text-center text-gray-400 dark:text-gray-600 text-sm py-5">
        QC Track · Control de Calidad
      </footer>
    </div>
  );
}
