require("dotenv").config();
const mysql = require("mysql2/promise");

const pool = mysql.createPool({
  host:               process.env.DB_HOST     || "10.55.1.20",
  user:               process.env.DB_USER     || "root",
  password:           process.env.DB_PASSWORD || "",
  database:           process.env.DB_NAME     || "qk-cc-muestras",
  waitForConnections: true,
  connectionLimit:    10,
  charset:            "utf8mb4",
  timezone:           "+00:00",
});

// Intentar conectar con retry — NO usar process.exit(1) para evitar
// que PM2 reinicie en loop y MySQL bloquee el host por max_connect_errors
async function tryConnect(attempt = 1) {
  try {
    const conn = await pool.getConnection();
    console.log("✓ Conectado a MySQL:", process.env.DB_HOST || "10.55.1.20");
    conn.release();
  } catch (err) {
    console.error(`✗ Error al conectar a MySQL (intento ${attempt}):`, err.message);
    const wait = Math.min(5000 * attempt, 30000); // 5s, 10s, 15s ... max 30s
    console.log(`  Reintentando en ${wait / 1000}s...`);
    setTimeout(() => tryConnect(attempt + 1), wait);
  }
}

tryConnect();

module.exports = pool;