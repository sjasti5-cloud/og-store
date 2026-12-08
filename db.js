// MySQL connection settings, shared by the server and the setup script.
require('dotenv').config();

const env = process.env;

function dbConfig(extra = {}) {
  const host = env.DB_HOST || env.MYSQLHOST || 'localhost';
  const useSsl = env.DB_SSL === 'true';
  return {
    host,
    port: Number(env.DB_PORT || env.MYSQLPORT || 3306),
    user: env.DB_USER || env.MYSQLUSER || 'root',
    password: env.DB_PASSWORD || env.MYSQLPASSWORD || '',
    database: env.DB_NAME || env.MYSQLDATABASE || 'og_store',
    ssl: useSsl ? { rejectUnauthorized: true } : undefined,
    // MySQL 8 sends a key to check the password. Allow it inside Railway's private
    // network, on your own computer, or when DB_ALLOW_PUBLIC_KEY_RETRIEVAL=true.
    allowPublicKeyRetrieval: !useSsl && (
      env.DB_ALLOW_PUBLIC_KEY_RETRIEVAL === 'true' ||
      host.endsWith('.railway.internal') ||
      host === 'localhost' || host === '127.0.0.1'
    ),
    decimalNumbers: true, // return DECIMAL columns as numbers
    timezone: 'Z',
    ...extra,
  };
}

module.exports = { dbConfig };
