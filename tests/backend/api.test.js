const http = require('http');
const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test_jwt_secret_for_jest';
process.env.ALERT_WEBHOOK_SECRET = 'test_webhook_secret';

const app = require('../../backend/app');
const { seedDefaults } = require('../../backend/services/seedService');
const alertService = require('../../backend/services/alertService');
const monitoringCollector = require('../../backend/services/monitoringCollector');
const Server = require('../../backend/models/Server');
const MonitoringHistory = require('../../backend/models/MonitoringHistory');

let mongoServer;
let mockPromServer;
let mockPromPort;
let exporterUp = true;
let cpuIdleRate = 0.7; // 30% CPU usage initially

function startMockPrometheus() {
  return new Promise((resolve) => {
    mockPromServer = http.createServer((req, res) => {
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname === '/-/healthy') {
        res.writeHead(200);
        return res.end('Prometheus is Healthy.\n');
      }
      if (url.pathname === '/api/v1/query') {
        const q = url.searchParams.get('query') || '';
        const now = Math.floor(Date.now() / 1000);
        let result = [];

        if (q === 'up') {
          result = [
            { metric: { instance: 'test-linux:9100' }, value: [now, exporterUp ? '1' : '0'] }
          ];
        } else if (q.includes('node_cpu_seconds_total')) {
          const cpuUsed = (1 - cpuIdleRate) * 100;
          result = [{ metric: { instance: 'test-linux:9100' }, value: [now, String(cpuUsed)] }];
        } else if (q === 'node_memory_MemTotal_bytes') {
          result = [{ metric: { instance: 'test-linux:9100' }, value: [now, '8000000000'] }];
        } else if (q === 'node_memory_MemAvailable_bytes') {
          result = [{ metric: { instance: 'test-linux:9100' }, value: [now, '4000000000'] }];
        } else if (q.includes('node_filesystem_size_bytes')) {
          result = [{ metric: { instance: 'test-linux:9100' }, value: [now, '100000000000'] }];
        } else if (q.includes('node_filesystem_avail_bytes')) {
          result = [{ metric: { instance: 'test-linux:9100' }, value: [now, '40000000000'] }];
        } else if (q.includes('node_boot_time_seconds')) {
          result = [{ metric: { instance: 'test-linux:9100' }, value: [now, '3600'] }];
        }

        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ status: 'success', data: { resultType: 'vector', result } }));
      }
      res.writeHead(404);
      res.end();
    });

    mockPromServer.listen(0, '127.0.0.1', () => {
      mockPromPort = mockPromServer.address().port;
      resolve();
    });
  });
}

describe('Smart Server Monitoring Backend API Integration Tests', () => {
  let adminToken;
  let viewerToken;
  let createdServerId;

  beforeAll(async () => {
    await startMockPrometheus();
    process.env.PROMETHEUS_URL = `http://127.0.0.1:${mockPromPort}`;

    // Re-require config/prometheus url override for test instance
    const config = require('../../backend/config/env');
    config.prometheusUrl = process.env.PROMETHEUS_URL;

    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
    await seedDefaults();
  });

  afterAll(async () => {
    monitoringCollector.stopCollector();
    await mongoose.disconnect();
    if (mongoServer) await mongoServer.stop();
    if (mockPromServer) mockPromServer.close();
  });

  describe('Authentication & RBAC', () => {
    test('should register first user or Viewer and log in seeded Admin', async () => {
      const loginRes = await request(app)
        .post('/api/auth/login')
        .send({ email: 'admin@monitoring.local', password: 'ChangeMe123!' });

      expect(loginRes.status).toBe(200);
      expect(loginRes.body.success).toBe(true);
      expect(loginRes.body.token).toBeTruthy();
      expect(loginRes.body.user.role).toBe('Admin');
      adminToken = loginRes.body.token;

      const regRes = await request(app)
        .post('/api/auth/register')
        .send({ name: 'Viewer User', email: 'viewer@test.local', password: 'Password123!' });

      expect(regRes.status).toBe(201);
      expect(regRes.body.user.role).toBe('Viewer');
      viewerToken = regRes.body.token;
    });

    test('should reject unauthenticated requests to protected routes', async () => {
      const res = await request(app).get('/api/servers');
      expect(res.status).toBe(401);
    });

    test('should block Viewer from creating servers or editing settings', async () => {
      const res = await request(app)
        .post('/api/servers')
        .set('Authorization', `Bearer ${viewerToken}`)
        .send({ name: 'unauthorized', hostname: '10.0.0.5', os: 'Linux' });

      expect(res.status).toBe(403);
    });
  });

  describe('Server Management & Real-Time Metrics / Alert Lifecycle', () => {
    test('Admin should create, list, update, and monitor a server', async () => {
      const createRes = await request(app)
        .post('/api/servers')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Test Linux Node',
          hostname: 'test-linux',
          port: 9100,
          os: 'Linux',
          environment: 'Testing'
        });

      expect(createRes.status).toBe(201);
      createdServerId = createRes.body.data._id;
      expect(createRes.body.data.name).toBe('Test Linux Node');

      const listRes = await request(app)
        .get('/api/servers')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(listRes.status).toBe(200);
      expect(listRes.body.data.some((s) => s._id === createdServerId)).toBe(true);

      const updateRes = await request(app)
        .put(`/api/servers/${createdServerId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ description: 'Updated test description' });

      expect(updateRes.status).toBe(200);
      expect(updateRes.body.data.description).toBe('Updated test description');
    });

    test('should trigger high CPU alert when CPU > 80% and auto-resolve when recovered', async () => {
      const srv = await Server.findById(createdServerId);
      await alertService.evaluateServerAlertRules(srv, {
        exporterReachable: true,
        metricsAvailable: true,
        cpuPercent: 91.5,
        memoryPercent: 50,
        diskPercent: 40
      });

      const activeRes = await request(app)
        .get('/api/alerts/active')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(activeRes.status).toBe(200);
      const cpuAlert = activeRes.body.data.find(
        (a) => a.category === 'cpu' && String(a.serverId) === String(createdServerId)
      );
      expect(cpuAlert).toBeDefined();
      expect(cpuAlert.severity).toBe('WARNING');

      // Acknowledge the alert
      const ackRes = await request(app)
        .put(`/api/alerts/${cpuAlert._id}/acknowledge`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(ackRes.status).toBe(200);
      expect(ackRes.body.data.acknowledged).toBe(true);

      // Recover CPU back to normal (30%) and ensure alert resolves
      await alertService.evaluateServerAlertRules(srv, {
        exporterReachable: true,
        metricsAvailable: true,
        cpuPercent: 30.0,
        memoryPercent: 50,
        diskPercent: 40
      });

      const historyRes = await request(app)
        .get('/api/alerts/history')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(historyRes.status).toBe(200);
      expect(historyRes.body.data.some((a) => a._id === cpuAlert._id && a.status === 'resolved')).toBe(true);
    });

    test('should trigger ServerUnavailable alert when exporter is not responding and never pretend healthy', async () => {
      const srv = await Server.findById(createdServerId);
      await alertService.evaluateServerAlertRules(srv, {
        exporterReachable: false,
        metricsAvailable: false
      });

      const activeRes = await request(app)
        .get('/api/alerts/active')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(activeRes.body.data.some((a) => a.category === 'availability')).toBe(true);

      // Recover availability
      await alertService.evaluateServerAlertRules(srv, {
        exporterReachable: true,
        metricsAvailable: true,
        cpuPercent: 25,
        memoryPercent: 40,
        diskPercent: 35
      });
    });

    test('should ingest Alertmanager webhook and Python anomaly webhook separately', async () => {
      const amRes = await request(app)
        .post('/api/alerts/webhook')
        .send({
          alerts: [
            {
              status: 'firing',
              fingerprint: 'fp123',
              labels: {
                alertname: 'HighDiskUsageLinux',
                instance: 'test-linux:9100',
                severity: 'WARNING',
                category: 'disk'
              },
              annotations: {
                description: 'Disk usage above 85%'
              }
            }
          ]
        });

      expect(amRes.status).toBe(200);
      expect(amRes.body.processedCount).toBe(1);

      const anomRes = await request(app)
        .post('/api/monitoring/anomalies/webhook')
        .set('x-webhook-secret', 'test_webhook_secret')
        .send({
          instance: 'test-linux:9100',
          metric: 'cpu',
          observedValue: 88.4,
          baselineMean: 22.1,
          baselineStd: 4.5,
          zScore: 14.7,
          summary: 'Unusual cpu spike detected'
        });

      expect(anomRes.status).toBe(201);

      const listAnom = await request(app)
        .get('/api/monitoring/anomalies')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(listAnom.status).toBe(200);
      expect(listAnom.body.data.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe('Reports, Exports, Settings & Health', () => {
    test('should generate reports from stored MonitoringHistory and export CSV and PDF', async () => {
      await MonitoringHistory.create({
        serverId: createdServerId,
        serverName: 'Test Linux Node',
        cpuPercent: 42.5,
        memoryPercent: 61.2,
        diskPercent: 55.0,
        status: 'Healthy'
      });

      const repRes = await request(app)
        .get('/api/reports?range=daily')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(repRes.status).toBe(200);
      expect(repRes.body.data.serverSummaries.length).toBeGreaterThan(0);

      const csvRes = await request(app)
        .get('/api/reports/export?format=csv&range=daily')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(csvRes.status).toBe(200);
      expect(csvRes.headers['content-type']).toContain('text/csv');
      expect(csvRes.text).toContain('Test Linux Node');

      const pdfRes = await request(app)
        .get('/api/reports/export?format=pdf&range=daily')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(pdfRes.status).toBe(200);
      expect(pdfRes.headers['content-type']).toContain('application/pdf');
    });

    test('should return health status and alert rules', async () => {
      const healthRes = await request(app).get('/api/monitoring/health');
      expect(healthRes.status).toBe(200);
      expect(healthRes.body.dependencies.mongodb.connected).toBe(true);

      const rulesRes = await request(app)
        .get('/api/alert-rules')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(rulesRes.status).toBe(200);
      expect(rulesRes.body.data.length).toBeGreaterThanOrEqual(5);
    });

    test('should delete test server', async () => {
      const delRes = await request(app)
        .delete(`/api/servers/${createdServerId}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(delRes.status).toBe(200);
    });
  });
});
