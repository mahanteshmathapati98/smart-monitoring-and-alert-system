const mongoose = require('mongoose');
const axios = require('axios');
const Server = require('../models/Server');
const Alert = require('../models/Alert');
const MonitoringHistory = require('../models/MonitoringHistory');
const AnomalyEvent = require('../models/AnomalyEvent');
const config = require('../config/env');
const AppError = require('../utils/AppError');
const prometheusService = require('../services/prometheusService');
const dockerService = require('../services/dockerService');
const monitoringCollector = require('../services/monitoringCollector');
const { broadcast } = require('../services/wsService');

async function getOverview(req, res, next) {
  try {
    const [servers, activeAlertsCount, recentAlerts, anomaliesCount] = await Promise.all([
      Server.find({}).sort({ name: 1 }),
      Alert.countDocuments({ status: 'active' }),
      Alert.find({}).sort({ triggeredAt: -1 }).limit(10),
      AnomalyEvent.countDocuments({ acknowledged: false })
    ]);

    const summary = {
      totalServers: servers.length,
      healthyServers: servers.filter((s) => s.status === 'Healthy').length,
      warningServers: servers.filter((s) => s.status === 'Warning').length,
      criticalServers: servers.filter((s) => s.status === 'Critical').length,
      offlineServers: servers.filter((s) => s.status === 'Offline' || s.status === 'Unknown').length,
      activeAlerts: activeAlertsCount,
      unacknowledgedAnomalies: anomaliesCount
    };

    const telemetry = monitoringCollector.getTelemetryStatus();

    return res.json({
      success: true,
      summary,
      telemetry,
      servers,
      recentAlerts
    });
  } catch (err) {
    return next(err);
  }
}

async function getServerMonitoring(req, res, next) {
  try {
    const server = await Server.findById(req.params.id);
    if (!server) {
      return next(new AppError('Server not found.', 404));
    }

    const minutes = Math.min(1440, Math.max(5, parseInt(req.query.minutes, 10) || 60));
    const instance = `${server.hostname}:${server.port}`;
    const promHealth = await prometheusService.checkPrometheusHealth();

    let timeSeries = [];
    let source = 'prometheus';
    let promError = promHealth.error;

    if (promHealth.connected) {
      try {
        timeSeries = await prometheusService.fetchServerTimeSeries(instance, server.os, minutes);
      } catch (err) {
        promError = err.message;
      }
    }

    // Fallback to stored summary history in MongoDB when Prometheus range returns empty
    if (timeSeries.length === 0) {
      const since = new Date(Date.now() - minutes * 60 * 1000);
      const historyRows = await MonitoringHistory.find({
        serverId: server._id,
        timestamp: { $gte: since }
      }).sort({ timestamp: 1 });

      if (historyRows.length > 0) {
        source = 'mongodb_history';
        timeSeries = historyRows.map((h) => ({
          timestamp: h.timestamp.toISOString(),
          cpuPercent: h.cpuPercent,
          memoryPercent: h.memoryPercent,
          diskPercent: h.diskPercent,
          networkRxBps: h.networkRxBps,
          networkTxBps: h.networkTxBps,
          status: h.status
        }));
      }
    }

    return res.json({
      success: true,
      server,
      prometheusConnected: promHealth.connected,
      prometheusError: promError,
      source,
      timeSeries
    });
  } catch (err) {
    return next(err);
  }
}

async function getMonitoringHistory(req, res, next) {
  try {
    const { serverId, minutes = 180, limit = 300 } = req.query;
    const since = new Date(Date.now() - Math.max(5, parseInt(minutes, 10) || 180) * 60 * 1000);
    const filter = { timestamp: { $gte: since } };
    if (serverId) filter.serverId = serverId;

    const history = await MonitoringHistory.find(filter)
      .sort({ timestamp: 1 })
      .limit(Math.min(1000, parseInt(limit, 10) || 300));

    return res.json({
      success: true,
      data: history
    });
  } catch (err) {
    return next(err);
  }
}

async function getHealthStatus(req, res) {
  const mongoOk = mongoose.connection.readyState === 1;
  const prom = await prometheusService.checkPrometheusHealth();

  let alertmanagerOk = false;
  let alertmanagerErr = null;
  try {
    const amRes = await axios.get(`${config.alertmanagerUrl}/-/healthy`, { timeout: 3000 });
    alertmanagerOk = amRes.status === 200;
  } catch (err) {
    alertmanagerErr = err.message;
  }

  let pythonMonitorOk = false;
  let pythonMonitorErr = null;
  try {
    const pyRes = await axios.get(`${config.pythonMonitorUrl}/health`, { timeout: 3000 });
    pythonMonitorOk = pyRes.status === 200;
  } catch (err) {
    pythonMonitorErr = err.message;
  }

  const dockerStatus = await dockerService.listContainers();

  return res.status(mongoOk ? 200 : 503).json({
    success: mongoOk,
    service: 'smart-server-monitoring-backend',
    timestamp: new Date().toISOString(),
    dependencies: {
      mongodb: { connected: mongoOk },
      prometheus: prom,
      alertmanager: { connected: alertmanagerOk, error: alertmanagerErr },
      pythonMonitor: { connected: pythonMonitorOk, error: pythonMonitorErr },
      docker: { connected: dockerStatus.available, error: dockerStatus.error }
    }
  });
}

async function getAnomalies(req, res, next) {
  try {
    const { limit = 50, acknowledged } = req.query;
    const filter = {};
    if (acknowledged === 'true') filter.acknowledged = true;
    if (acknowledged === 'false') filter.acknowledged = false;

    const anomalies = await AnomalyEvent.find(filter)
      .sort({ detectedAt: -1 })
      .limit(Math.min(200, parseInt(limit, 10) || 50));

    return res.json({
      success: true,
      data: anomalies
    });
  } catch (err) {
    return next(err);
  }
}

async function ingestAnomalyWebhook(req, res, next) {
  try {
    const secret = req.headers['x-webhook-secret'];
    if (secret !== config.alertWebhookSecret) {
      return next(new AppError('Invalid webhook secret.', 401));
    }

    const { instance, metric, observedValue, baselineMean, baselineStd, zScore, summary, severity } = req.body;
    let server = null;
    if (instance) {
      const [host, portStr] = instance.split(':');
      server = await Server.findOne({
        hostname: host,
        ...(portStr ? { port: parseInt(portStr, 10) } : {})
      });
    }

    const event = await AnomalyEvent.create({
      serverId: server ? server._id : null,
      serverName: server ? server.name : instance || 'Unknown',
      instance: instance || 'unknown',
      metric,
      observedValue,
      baselineMean,
      baselineStd,
      zScore,
      severity: severity === 'INFO' ? 'INFO' : 'WARNING',
      summary
    });

    broadcast('anomaly:detected', event);

    return res.status(201).json({
      success: true,
      data: event
    });
  } catch (err) {
    return next(err);
  }
}

async function acknowledgeAnomaly(req, res, next) {
  try {
    const event = await AnomalyEvent.findByIdAndUpdate(
      req.params.id,
      { acknowledged: true },
      { new: true }
    );
    if (!event) {
      return next(new AppError('Anomaly event not found.', 404));
    }
    return res.json({ success: true, data: event });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getOverview,
  getServerMonitoring,
  getMonitoringHistory,
  getHealthStatus,
  getAnomalies,
  ingestAnomalyWebhook,
  acknowledgeAnomaly
};
