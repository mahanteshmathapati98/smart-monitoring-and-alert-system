const bcrypt = require('bcryptjs');
const { User } = require('../models/User');
const AlertRule = require('../models/AlertRule');
const Server = require('../models/Server');
const NotificationSetting = require('../models/NotificationSetting');
const config = require('../config/env');

const DEFAULT_ALERT_RULES = [
  {
    name: 'High CPU Utilization',
    metric: 'cpu',
    operator: '>',
    threshold: 80,
    durationSeconds: 60,
    severity: 'WARNING',
    targetOs: 'All',
    enabled: true,
    description: 'Triggers when server CPU usage exceeds 80%.'
  },
  {
    name: 'Critical Memory Utilization',
    metric: 'memory',
    operator: '>',
    threshold: 90,
    durationSeconds: 60,
    severity: 'CRITICAL',
    targetOs: 'All',
    enabled: true,
    description: 'Triggers when RAM usage exceeds 90%.'
  },
  {
    name: 'High Disk Storage Usage',
    metric: 'disk',
    operator: '>',
    threshold: 85,
    durationSeconds: 120,
    severity: 'WARNING',
    targetOs: 'All',
    enabled: true,
    description: 'Triggers when disk utilization exceeds 85%.'
  },
  {
    name: 'Server Unavailable',
    metric: 'availability',
    operator: '==',
    threshold: 0,
    durationSeconds: 30,
    severity: 'CRITICAL',
    targetOs: 'All',
    enabled: true,
    description: 'Triggers when exporter endpoint fails to respond.'
  },
  {
    name: 'Container Stopped Unexpectedly',
    metric: 'container_stopped',
    operator: '==',
    threshold: 1,
    durationSeconds: 0,
    severity: 'CRITICAL',
    targetOs: 'All',
    enabled: true,
    description: 'Triggers when a running Docker container stops unexpectedly.'
  }
];

async function seedDefaults() {
  // Seed default alert rules if empty
  for (const rule of DEFAULT_ALERT_RULES) {
    await AlertRule.updateOne({ name: rule.name }, { $setOnInsert: rule }, { upsert: true });
  }

  // Ensure default notification settings doc exists
  await NotificationSetting.updateOne(
    { singletonKey: 'default' },
    {
      $setOnInsert: {
        singletonKey: 'default',
        cooldownSeconds: config.alertCooldownSeconds,
        deduplicationEnabled: true
      }
    },
    { upsert: true }
  );

  // Seed default Admin user only if database has zero users and SEED_DEFAULT_ADMIN is enabled
  if (config.seedDefaultAdmin) {
    const userCount = await User.countDocuments();
    if (userCount === 0) {
      const passwordHash = await bcrypt.hash(config.defaultAdminPassword, 12);
      await User.create({
        name: 'System Administrator',
        email: config.defaultAdminEmail,
        passwordHash,
        role: 'Admin'
      });
      console.log(`[Seed] Created initial Admin account (${config.defaultAdminEmail})`);
    }
  }

  // Register default local Docker Linux Node Exporter & Windows Exporter targets if no servers exist
  const serverCount = await Server.countDocuments();
  if (serverCount === 0) {
    await Server.insertMany([
      {
        name: 'WSL2-Docker-Host',
        hostname: 'node-exporter',
        port: 9100,
        os: 'Linux',
        environment: 'Development',
        exporterType: 'node_exporter',
        status: 'Offline',
        description: 'Docker/WSL2 Linux Node Exporter target',
        tags: ['docker', 'wsl2', 'linux']
      },
      {
        name: 'Windows-Local-Host',
        hostname: 'host.docker.internal',
        port: 9182,
        os: 'Windows',
        environment: 'Development',
        exporterType: 'windows_exporter',
        status: 'Offline',
        description: 'Local Windows 10/11 machine monitored via windows_exporter',
        tags: ['windows', 'host']
      }
    ]);
  }
}

module.exports = { seedDefaults, DEFAULT_ALERT_RULES };
