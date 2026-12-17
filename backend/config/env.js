const dotenv = require('dotenv');
const path = require('path');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config();

const config = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: parseInt(process.env.PORT || '5000', 10),
  mongoUri: process.env.MONGO_URI || 'mongodb://localhost:27017/smart_monitoring',
  jwtSecret: process.env.JWT_SECRET || 'dev_jwt_secret_replace_in_production',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '24h',
  corsOrigins: (process.env.CORS_ORIGIN || 'http://localhost:3000,http://localhost:5173')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean),
  rateLimitWindowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS || '900000', 10),
  rateLimitMax: parseInt(process.env.RATE_LIMIT_MAX || '500', 10),
  prometheusUrl: process.env.PROMETHEUS_URL || 'http://localhost:9090',
  alertmanagerUrl: process.env.ALERTMANAGER_URL || 'http://localhost:9093',
  pythonMonitorUrl: process.env.PYTHON_MONITOR_URL || 'http://localhost:8001',
  prometheusTargetsFile: process.env.PROMETHEUS_TARGETS_FILE || '',
  metricsPollIntervalMs: parseInt(process.env.METRICS_POLL_INTERVAL_MS || '5000', 10),
  historySnapshotIntervalMs: parseInt(process.env.HISTORY_SNAPSHOT_INTERVAL_MS || '60000', 10),
  dockerSocketPath: process.env.DOCKER_SOCKET_PATH || (process.platform === 'win32' ? '//./pipe/docker_engine' : '/var/run/docker.sock'),
  alertWebhookSecret: process.env.ALERT_WEBHOOK_SECRET || 'change_webhook_secret_token',
  alertCooldownSeconds: parseInt(process.env.ALERT_COOLDOWN_SECONDS || '300', 10),
  seedDefaultAdmin: process.env.SEED_DEFAULT_ADMIN !== 'false',
  defaultAdminEmail: process.env.DEFAULT_ADMIN_EMAIL || 'admin@monitoring.local',
  defaultAdminPassword: process.env.DEFAULT_ADMIN_PASSWORD || 'ChangeMe123!',
  smtp: {
    host: process.env.SMTP_HOST || '',
    port: parseInt(process.env.SMTP_PORT || '587', 10),
    secure: process.env.SMTP_SECURE === 'true',
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.SMTP_FROM || 'alerts@monitoring.local',
    to: process.env.ALERT_EMAIL_TO || ''
  },
  telegram: {
    botToken: process.env.TELEGRAM_BOT_TOKEN || '',
    chatId: process.env.TELEGRAM_CHAT_ID || ''
  }
};

module.exports = config;
