import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const BUILT_AT = new Date().toISOString();
const BUILD_ID = Date.now().toString(36);

function appVersionPlugin() {
  return {
    name: "app-version",
    apply: "build",
    generateBundle() {
      this.emitFile({
        type: "asset",
        fileName: "version.json",
        source: JSON.stringify({ version: BUILD_ID, builtAt: BUILT_AT }),
      });
    },
  };
}

export default defineConfig(({ command }) => ({
  plugins: [react(), appVersionPlugin()],
  define: {
    __APP_VERSION__: JSON.stringify(command === "build" ? BUILD_ID : "dev"),
  },
  server: {
    port: 5173,
    // Evita crash EBUSY en Windows al copiar PNGs grandes a /public
    watch: {
      ignored: ["**/public/**"],
      awaitWriteFinish: {
        stabilityThreshold: 800,
        pollInterval: 100,
      },
    },
    proxy: {
      "/socket.io": {
        target: "http://localhost:3100",
        changeOrigin: true,
        ws: true,
      },
      "/api/events": {
        target: "http://localhost:3100",
        changeOrigin: true,
        compress: false,
      },
      "/api": {
        target: "http://localhost:3100",
        changeOrigin: true,
      },
    },
  },
}));
