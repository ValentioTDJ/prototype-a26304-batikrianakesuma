require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');

const shouldUseSsl =
  process.env.DB_SSL === 'true' ||
  /sslmode=require|neon\.tech|supabase\.co/i.test(process.env.DATABASE_URL || '');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: shouldUseSsl ? { rejectUnauthorized: false } : false,
});

async function initSchema() {
  if (!process.env.DATABASE_URL) {
    console.error('Error: DATABASE_URL belum diisi di file .env');
    process.exit(1);
  }
  const schemaPath = path.join(__dirname, 'schema.sql');
  const sql = fs.readFileSync(schemaPath, 'utf8');
  const client = await pool.connect();
  try {
    console.log('Menjalankan database/schema.sql...');
    await client.query(sql);
    console.log('Schema database berhasil disiapkan.');
  } catch (err) {
    console.error('Gagal menyiapkan schema:', err.message);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}

initSchema();
