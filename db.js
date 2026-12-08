// MySQL connection settings, shared by the server and the setup script.
require('dotenv').config();

const env = process.env;

function dbConfig(extra = {}) {
  return {
    host: env.DB_HOST || env.MYSQLHOST || 'localhost',
    port: Number(env.DB_PORT || env.MYSQLPORT || 3306),
    user: env.DB_USER || env.MYSQLUSER || 'root',
    password: env.DB_PASSWORD || env.MYSQLPASSWORD || '',
    database: env.DB_NAME || env.MYSQLDATABASE || 'og_store',
    ssl: env.DB_SSL === 'true' ? { rejectUnauthorized: true } : undefined,
    decimalNumbers: true, // return DECIMAL columns as numbers
    timezone: 'Z',
    ...extra,
  };
}

module.exports = { dbConfig };
