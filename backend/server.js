const http = require('http');
const app = require('./app');
const config = require('./config/env');
const { connectDatabase, disconnectDatabase } = require('./config/db');
const { seedDefaults } = require('./services/seedService');
const { initWebSocketServer } = require('./services/wsService');
const { startCollector, stopCollector } = require('./services/monitoringCollector');

async function bootstrap() {
  try {
    await connectDatabase();
    console.log('[Database] Connected to MongoDB');

    await seedDefaults();

    const httpServer = http.createServer(app);
    initWebSocketServer(httpServer);

    httpServer.listen(config.port, () => {
      console.log(`[Server] Smart Server Monitoring API listening on port ${config.port}`);
    });

    startCollector();

    const shutdown = async (signal) => {
      console.log(`[Server] Received ${signal}, shutting down gracefully...`);
      stopCollector();
      httpServer.close(async () => {
        await disconnectDatabase();
        process.exit(0);
      });
    };

    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('SIGTERM', () => shutdown('SIGTERM'));
  } catch (err) {
    console.error('[Bootstrap] Fatal startup error:', err);
    process.exit(1);
  }
}

bootstrap();
