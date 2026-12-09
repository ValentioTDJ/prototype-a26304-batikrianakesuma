const dotenv = require('dotenv');

dotenv.config();

const parsePositiveInt = (value, defaultValue) => {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : defaultValue;
};

const parseCorsOrigins = (value) => {
  if (!value || !String(value).trim()) {
    return ['*'];
  }
  const origins = String(value)
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  return origins.length > 0 ? origins : ['*'];
};

const normalizeEndpoint = (value, defaultValue) => {
  const raw = (value || defaultValue).trim();
  if (!raw) return defaultValue;
  return raw.startsWith('/') ? raw : `/${raw}`;
};

const ALLOWED_FAQ_SOURCES = new Set(['auto', 'db', 'json']);
const ALLOWED_CART_STORAGE_MODES = new Set(['auto', 'db', 'memory']);

const parseFaqDataSource = (value) => {
  const normalized = String(value || 'auto').trim().toLowerCase();
  return ALLOWED_FAQ_SOURCES.has(normalized) ? normalized : 'auto';
};

const parseCartStorageMode = (value) => {
  const normalized = String(value || 'auto').trim().toLowerCase();
  return ALLOWED_CART_STORAGE_MODES.has(normalized) ? normalized : 'auto';
};

const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: parsePositiveInt(process.env.PORT, 5000),
  databaseUrl: process.env.DATABASE_URL || '',
  dbSsl: process.env.DB_SSL === 'true',
  corsOrigins: parseCorsOrigins(process.env.CORS_ORIGIN),
  aiApiUrl: (process.env.AI_API_URL || 'http://localhost:8000').replace(/\/+$/, ''),
  aiChatEndpoint: normalizeEndpoint(process.env.AI_CHAT_ENDPOINT, '/chat'),
  aiApiTimeoutMs: parsePositiveInt(process.env.AI_API_TIMEOUT_MS, 15000),
  aiApiKey: process.env.AI_API_KEY || '',
  whatsappAdminUrl: process.env.WHATSAPP_ADMIN_URL || 'https://wa.me/6281234567890',
  faqDataSource: parseFaqDataSource(process.env.FAQ_DATA_SOURCE),
  cartStorageMode: parseCartStorageMode(process.env.CART_STORAGE_MODE),
};

module.exports = env;
