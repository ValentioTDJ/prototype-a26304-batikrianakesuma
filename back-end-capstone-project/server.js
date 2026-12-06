const app = require('./src/app');
const env = require('./src/config/env');
const db = require('./src/config/db');

const server = app.listen(env.port, () => {
  console.log(
    `[Batik Riana Kesuma API] Server berjalan di http://localhost:${env.port} (${env.nodeEnv})`
  );
  console.log(`[Batik Riana Kesuma API] FastAPI Inference URL: ${env.aiApiUrl}${env.aiChatEndpoint}`);
});

const shutdown = (signal) => {
  console.log(`\nMenerima sinyal ${signal}, menutup server...`);
  server.close(async () => {
    try {
      await db.pool.end();
      console.log('Pool PostgreSQL ditutup. Proses berhenti dengan aman.');
      process.exit(0);
    } catch (err) {
      console.error('Gagal menutup pool PostgreSQL:', err.message);
      process.exit(1);
    }
  });
};

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
