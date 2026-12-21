// Segundo proceso de PM2: mismo código que qk-track, con base y puerto propios.
// Estas variables tienen prioridad sobre backend\.env (dotenv no pisa variables ya definidas).
module.exports = {
  apps: [
    {
      name: "qk-track-pruebas",
      script: "server.js",
      cwd: __dirname,
      env: {
        NODE_ENV: "production",
        APP_ENV: "pruebas",
        PORT: 4055,
        DB_NAME: "qk-cc-muestras-pruebas",
        // Resultado del Análisis por parámetro: activo por defecto; "0" lo apaga.
        ANALYSIS_PARAMS_ENABLED: "1",
      },
    },
  ],
};
