const app = require('./src/app');
const env = require('./src/config/env');
const db = require('./src/config/db');

const server = app.listen(env.port, () => {
  console.log(`Server Batik Riana Kesuma berjalan di http://localhost:${env.port}`);
});

const shutdown = async (signal) => {
  console.log(`Menerima ${signal}, menutup server...`);
  server.close(async () => {
    await db.pool.end().catch(() => {});
    process.exit(0);
  });
};

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
