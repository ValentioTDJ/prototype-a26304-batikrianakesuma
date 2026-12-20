const { Pool } = require('pg');
const env = require('./env');

const shouldUseSsl =
  env.dbSsl || /sslmode=require|neon\.tech|supabase\.co/i.test(env.databaseUrl || '');

const pool = new Pool({
  connectionString: env.databaseUrl || undefined,
  ssl: shouldUseSsl ? { rejectUnauthorized: false } : false,
  max: 5,
});

pool.on('error', (err) => {
  console.error('PostgreSQL pool error:', err.message);
});

const query = (text, params) => pool.query(text, params);

const checkConnection = async () => {
  try {
    await pool.query('SELECT 1');
    return true;
  } catch {
    return false;
  }
};

module.exports = {
  pool,
  query,
  checkConnection,
};
