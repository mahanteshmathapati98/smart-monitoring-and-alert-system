const Server = require('../models/Server');
const MonitoringHistory = require('../models/MonitoringHistory');
const config = require('../config/env');
const prometheusService = require('./prometheusService');
const dockerService = require('./dockerService');
const alertService = require('./alertService');
const { broadcast } = require('./wsService');

let pollTimer = null;
let lastHistorySavedAt = 0;
let previousContainerStates = new Map();
let lastTelemetryStatus = {
  prometheusConnected: false,
  prometheusError: null,
  lastUpdated: null
};

function computeServerHealthStatus(metrics) {
  if (!metrics.exporterReachable) return 'Offline';
  if (!metrics.metricsAvailable) return 'Unknown';

  const cpu = metrics.cpuPercent ?? 0;
  const mem = metrics.memoryPercent ?? 0;
  const disk = metrics.diskPercent ?? 0;

  if (cpu > 95 || mem > 90 || disk > 95) return 'Critical';
  if (cpu > 80 || mem > 80 || disk > 85) return 'Warning';
  return 'Healthy';
}

async function runSingleCollectionCycle() {
  try {
    const servers = await Server.find({});
    await prometheusService.syncPrometheusTargetsFile(servers);

    const live = await prometheusService.fetchLiveServerMetrics();
    const now = new Date();

    lastTelemetryStatus = {
      prometheusConnected: live.prometheusConnected,
      prometheusError: live.error || null,
      lastUpdated: now.toISOString()
    };

    const shouldSaveHistory = Date.now() - lastHistorySavedAt >= config.historySnapshotIntervalMs;
    const historyBatch = [];

    for (const server of servers) {
      const instanceKey = `${server.hostname}:${server.port}`;
      const metrics = live.byInstance.get(instanceKey);

      let effectiveMetrics;
      if (!live.prometheusConnected) {
        effectiveMetrics = {
          exporterReachable: false,
          metricsAvailable: false,
          cpuPercent: null,
          memoryPercent: null,
          memoryTotalBytes: null,
          memoryUsedBytes: null,
          diskPercent: null,
          diskTotalBytes: null,
          diskUsedBytes: null,
          networkRxBps: null,
          networkTxBps: null,
          uptimeSeconds: null,
          loadAverage1m: null,
          errorMessage: `Prometheus unreachable: ${live.error}`,
          lastUpdated: now
        };
      } else if (!metrics) {
        effectiveMetrics = {
          exporterReachable: false,
          metricsAvailable: false,
          cpuPercent: null,
          memoryPercent: null,
          memoryTotalBytes: null,
          memoryUsedBytes: null,
          diskPercent: null,
          diskTotalBytes: null,
          diskUsedBytes: null,
          networkRxBps: null,
          networkTxBps: null,
          uptimeSeconds: null,
          loadAverage1m: null,
          errorMessage: `Target ${instanceKey} not scraped or exporter not responding`,
          lastUpdated: now
        };
      } else {
        effectiveMetrics = {
          ...metrics,
          lastUpdated: now
        };
      }

      server.lastMetrics = effectiveMetrics;
      server.status = computeServerHealthStatus(effectiveMetrics);
      await server.save();

      if (live.prometheusConnected) {
        await alertService.evaluateServerAlertRules(server, effectiveMetrics);
      }

      if (shouldSaveHistory) {
        historyBatch.push({
          serverId: server._id,
          serverName: server.name,
          timestamp: now,
          cpuPercent: effectiveMetrics.cpuPercent,
          memoryPercent: effectiveMetrics.memoryPercent,
          diskPercent: effectiveMetrics.diskPercent,
          networkRxBps: effectiveMetrics.networkRxBps,
          networkTxBps: effectiveMetrics.networkTxBps,
          uptimeSeconds: effectiveMetrics.uptimeSeconds,
          status: server.status
        });
      }
    }

    if (shouldSaveHistory && historyBatch.length > 0) {
      await MonitoringHistory.insertMany(historyBatch);
      lastHistorySavedAt = Date.now();
    }

    // Check Docker containers for unexpected stops
    const containerResult = await dockerService.listContainers();
    if (containerResult.available) {
      for (const c of containerResult.containers) {
        const prevState = previousContainerStates.get(c.id);
        const fingerprint = `docker:stopped:${c.id}`;
        if (prevState === 'running' && c.state !== 'running' && !dockerService.wasIntentionallyStopped(c.id)) {
          await alertService.triggerOrUpdateAlert({
            fingerprint,
            alertName: 'ContainerStoppedUnexpectedly',
            containerId: c.id,
            containerName: c.name,
            instance: c.name,
            severity: 'CRITICAL',
            category: 'container',
            source: 'docker',
            message: `Docker container "${c.name}" (${c.shortId}) stopped unexpectedly (state: ${c.state}).`
          });
        } else if (c.state === 'running') {
          await alertService.resolveAlertByFingerprint(fingerprint);
        }
        previousContainerStates.set(c.id, c.state);
      }
    }

    broadcast('monitoring:update', {
      telemetry: lastTelemetryStatus,
      serversCount: servers.length,
      containersAvailable: containerResult.available
    });
  } catch (err) {
    console.error('[MonitoringCollector] Cycle error:', err.message);
  }
}

function startCollector() {
  if (pollTimer) return;
  runSingleCollectionCycle();
  pollTimer = setInterval(runSingleCollectionCycle, config.metricsPollIntervalMs);
}

function stopCollector() {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
}

function getTelemetryStatus() {
  return lastTelemetryStatus;
}

module.exports = {
  startCollector,
  stopCollector,
  runSingleCollectionCycle,
  getTelemetryStatus,
  computeServerHealthStatus
};
