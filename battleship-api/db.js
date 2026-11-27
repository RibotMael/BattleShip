import mysql from "mysql2/promise";
import dotenv from "dotenv";
dotenv.config();

console.log("→ Base utilisée :", process.env.DB_NAME);

// SSL : la plupart des bases MySQL hébergées exigent une connexion chiffrée.
//   DB_SSL=true                          active SSL
//   DB_SSL_REJECT_UNAUTHORIZED=false     accepte un certificat non reconnu (à éviter si possible)
//   DB_SSL_CA="-----BEGIN CERTIFICATE-----\n…"   certificat de l'autorité (si le fournisseur en fournit un)
// Sans DB_SSL, le comportement est inchangé (XAMPP en local).
const sslEnabled = ["true", "1"].includes(
  String(process.env.DB_SSL).toLowerCase(),
);
const ssl = sslEnabled
  ? {
      rejectUnauthorized: process.env.DB_SSL_REJECT_UNAUTHORIZED !== "false",
      ...(process.env.DB_SSL_CA
        ? { ca: process.env.DB_SSL_CA.replace(/\\n/g, "\n") }
        : {}),
    }
  : undefined;

const pool = mysql.createPool({
  host: process.env.DB_HOST,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  port: process.env.DB_PORT || 3306,
  ssl,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
});

// Test de connexion initial
pool
  .getConnection()
  .then((conn) => {
    console.log("✅ Connexion MySQL OK");
    conn.release();
  })
  .catch((err) => console.error("❌ Erreur MySQL :", err));

// Helper : exécute une requête préparée.
// Retourne [rows, fields] (comme pool.execute) : tous les appelants font
// `const [rows] = await query(...)`. Auparavant la fonction retournait déjà
// `rows`, ce qui faisait que `[rows]` récupérait la 1re ligne au lieu du tableau.
export async function query(sql, params) {
  return pool.execute(sql, params);
}

// Export par défaut du pool
export default pool;
