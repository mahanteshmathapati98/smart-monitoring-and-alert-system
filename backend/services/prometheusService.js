const axios = require('axios');
const fs = require('fs').promises;
const path = require('path');
const config = require('../config/env');

const promClient = axios.create({
  baseURL: config.prometheusUrl,
  timeout: 6000
});

async function checkPrometheusHealth() {
  try {
    const res = await promClient.get('/-/healthy');
    return {
      connected: res.status === 200,
      url: config.prometheusUrl,
      error: null
    };
  } catch (err) {
    return {
      connected: false,
      url: config.prometheusUrl,
      error: err.message || 'Unable to connect to Prometheus'
    };
  }
}

async function queryInstant(promql) {
  const res = await promClient.get('/api/v1/query', {
    params: { query: promql }
  });
  if (res.data?.status !== 'success') {
    throw new Error(res.data?.error || 'Prometheus query failed');
  }
  return res.data.data.result || [];
}

async function queryRange(promql, startIso, endIso, step = '60s') {
  const res = await promClient.get('/api/v1/query_range', {
    params: {
      query: promql,
      start: startIso,
      end: endIso,
      step
    }
  });
  if (res.data?.status !== 'success') {
    throw new Error(res.data?.error || 'Prometheus range query failed');
  }
  return res.data.data.result || [];
}

async function getTargets() {
  const res = await promClient.get('/api/v1/targets');
  if (res.data?.status !== 'success') {
    throw new Error(res.data?.error || 'Failed to fetch Prometheus targets');
  }
  return res.data.data.activeTargets || [];
}

async function getActivePrometheusAlerts() {
  const res = await promClient.get('/api/v1/alerts');
  if (res.data?.status !== 'success') {
    throw new Error(res.data?.error || 'Failed to fetch Prometheus alerts');
  }
  return res.data.data.alerts || [];
}

function extractScalarByInstance(results) {
  const map = new Map();
  for (const item of results) {
    const inst = item.metric?.instance;
    const val = parseFloat(item.value?.[1]);
    if (inst && Number.isFinite(val)) {
      map.set(inst, val);
    }
  }
  return map;
}

/**
 * Fetches live metrics for all instances currently scraped by Prometheus.
 * Returns { prometheusConnected, error, byInstance } where byInstance maps
 * `host:port` -> real Prometheus metric values (or marks offline if up == 0).
 */
async function fetchLiveServerMetrics() {
  const health = await checkPrometheusHealth();
  if (!health.connected) {
    return {
      prometheusConnected: false,
      error: health.error,
      byInstance: new Map()
    };
  }

  try {
    const [
      upRes,
      cpuLinuxRes,
      cpuWinRes,
      memTotalLinuxRes,
      memAvailLinuxRes,
      memTotalWinRes,
      memFreeWinRes,
      diskTotalLinuxRes,
      diskAvailLinuxRes,
      diskTotalWinRes,
      diskFreeWinRes,
      netRxLinuxRes,
      netTxLinuxRes,
      netRxWinRes,
      netTxWinRes,
      bootLinuxRes,
      bootWinRes,
      load1mRes
    ] = await Promise.all([
      queryInstant('up'),
      queryInstant('100 - (avg by(instance) (rate(node_cpu_seconds_total{mode="idle"}[1m])) * 100)'),
      queryInstant('100 - (avg by(instance) (rate(windows_cpu_time_seconds_total{mode="idle"}[1m])) * 100)'),
      queryInstant('node_memory_MemTotal_bytes'),
      queryInstant('node_memory_MemAvailable_bytes'),
      queryInstant('windows_memory_physical_total_bytes'),
      queryInstant('windows_memory_available_bytes or windows_os_physical_memory_free_bytes'),
      queryInstant('sum by(instance) (node_filesystem_size_bytes{fstype!~"tmpfs|overlay|squashfs",mountpoint="/"})'),
      queryInstant('sum by(instance) (node_filesystem_avail_bytes{fstype!~"tmpfs|overlay|squashfs",mountpoint="/"})'),
      queryInstant('sum by(instance) (windows_logical_disk_size_bytes{volume!~"HarddiskVolume.*"})'),
      queryInstant('sum by(instance) (windows_logical_disk_free_bytes{volume!~"HarddiskVolume.*"})'),
      queryInstant('sum by(instance) (rate(node_network_receive_bytes_total{device!="lo"}[1m]))'),
      queryInstant('sum by(instance) (rate(node_network_transmit_bytes_total{device!="lo"}[1m]))'),
      queryInstant('sum by(instance) (rate(windows_net_bytes_received_total[1m]))'),
      queryInstant('sum by(instance) (rate(windows_net_bytes_sent_total[1m]))'),
      queryInstant('time() - node_boot_time_seconds'),
      queryInstant('time() - windows_system_system_up_time'),
      queryInstant('node_load1')
    ]);

    const upMap = extractScalarByInstance(upRes);
    const cpuLinux = extractScalarByInstance(cpuLinuxRes);
    const cpuWin = extractScalarByInstance(cpuWinRes);
    const memTotalLinux = extractScalarByInstance(memTotalLinuxRes);
    const memAvailLinux = extractScalarByInstance(memAvailLinuxRes);
    const memTotalWin = extractScalarByInstance(memTotalWinRes);
    const memFreeWin = extractScalarByInstance(memFreeWinRes);
    const diskTotalLinux = extractScalarByInstance(diskTotalLinuxRes);
    const diskAvailLinux = extractScalarByInstance(diskAvailLinuxRes);
    const diskTotalWin = extractScalarByInstance(diskTotalWinRes);
    const diskFreeWin = extractScalarByInstance(diskFreeWinRes);
    const netRxLinux = extractScalarByInstance(netRxLinuxRes);
    const netTxLinux = extractScalarByInstance(netTxLinuxRes);
    const netRxWin = extractScalarByInstance(netRxWinRes);
    const netTxWin = extractScalarByInstance(netTxWinRes);
    const bootLinux = extractScalarByInstance(bootLinuxRes);
    const bootWin = extractScalarByInstance(bootWinRes);
    const load1m = extractScalarByInstance(load1mRes);

    const byInstance = new Map();

    for (const [instance, upVal] of upMap.entries()) {
      const isUp = upVal === 1;
      const isWindows = cpuWin.has(instance) || memTotalWin.has(instance);

      const cpu = isWindows ? cpuWin.get(instance) : cpuLinux.get(instance);
      const memTotal = isWindows ? memTotalWin.get(instance) : memTotalLinux.get(instance);
      const memFree = isWindows ? memFreeWin.get(instance) : memAvailLinux.get(instance);
      const memUsed = memTotal && memFree !== undefined ? Math.max(0, memTotal - memFree) : null;
      const memPercent = memTotal && memUsed !== null ? (memUsed / memTotal) * 100 : null;

      const diskTotal = isWindows ? diskTotalWin.get(instance) : diskTotalLinux.get(instance);
      const diskFree = isWindows ? diskFreeWin.get(instance) : diskAvailLinux.get(instance);
      const diskUsed = diskTotal && diskFree !== undefined ? Math.max(0, diskTotal - diskFree) : null;
      const diskPercent = diskTotal && diskUsed !== null ? (diskUsed / diskTotal) * 100 : null;

      const netRx = isWindows ? netRxWin.get(instance) : netRxLinux.get(instance);
      const netTx = isWindows ? netTxWin.get(instance) : netTxLinux.get(instance);
      const uptime = isWindows ? bootWin.get(instance) : bootLinux.get(instance);

      byInstance.set(instance, {
        exporterReachable: isUp,
        metricsAvailable: isUp && (cpu !== undefined || memPercent !== null),
        cpuPercent: isUp && cpu !== undefined ? Number(Math.min(100, Math.max(0, cpu)).toFixed(2)) : null,
        memoryPercent: isUp && memPercent !== null ? Number(Math.min(100, Math.max(0, memPercent)).toFixed(2)) : null,
        memoryTotalBytes: isUp && memTotal ? memTotal : null,
        memoryUsedBytes: isUp && memUsed !== null ? memUsed : null,
        diskPercent: isUp && diskPercent !== null ? Number(Math.min(100, Math.max(0, diskPercent)).toFixed(2)) : null,
        diskTotalBytes: isUp && diskTotal ? diskTotal : null,
        diskUsedBytes: isUp && diskUsed !== null ? diskUsed : null,
        networkRxBps: isUp && netRx !== undefined ? Number(Math.max(0, netRx).toFixed(2)) : null,
        networkTxBps: isUp && netTx !== undefined ? Number(Math.max(0, netTx).toFixed(2)) : null,
        uptimeSeconds: isUp && uptime !== undefined ? Math.max(0, Math.floor(uptime)) : null,
        loadAverage1m: isUp && load1m.has(instance) ? Number(load1m.get(instance).toFixed(2)) : null,
        errorMessage: isUp ? null : 'Exporter target is down (up == 0)'
      });
    }

    return {
      prometheusConnected: true,
      error: null,
      byInstance
    };
  } catch (err) {
    return {
      prometheusConnected: false,
      error: err.message,
      byInstance: new Map()
    };
  }
}

/**
 * Queries historical time-series for a server instance from Prometheus.
 */
async function fetchServerTimeSeries(instance, os = 'Linux', minutes = 60) {
  const end = Math.floor(Date.now() / 1000);
  const start = end - minutes * 60;
  const step = minutes <= 60 ? '30s' : minutes <= 360 ? '120s' : '300s';

  const cpuExpr =
    os === 'Windows'
      ? `100 - (avg(rate(windows_cpu_time_seconds_total{instance="${instance}",mode="idle"}[2m])) * 100)`
      : `100 - (avg(rate(node_cpu_seconds_total{instance="${instance}",mode="idle"}[2m])) * 100)`;

  const memExpr =
    os === 'Windows'
      ? `(1 - ((windows_memory_available_bytes{instance="${instance}"} or windows_os_physical_memory_free_bytes{instance="${instance}"}) / windows_memory_physical_total_bytes{instance="${instance}"})) * 100`
      : `(1 - (node_memory_MemAvailable_bytes{instance="${instance}"} / node_memory_MemTotal_bytes{instance="${instance}"})) * 100`;

  const netRxExpr =
    os === 'Windows'
      ? `sum(rate(windows_net_bytes_received_total{instance="${instance}"}[2m]))`
      : `sum(rate(node_network_receive_bytes_total{instance="${instance}",device!="lo"}[2m]))`;

  const netTxExpr =
    os === 'Windows'
      ? `sum(rate(windows_net_bytes_sent_total{instance="${instance}"}[2m]))`
      : `sum(rate(node_network_transmit_bytes_total{instance="${instance}",device!="lo"}[2m]))`;

  const [cpuSeries, memSeries, rxSeries, txSeries] = await Promise.all([
    queryRange(cpuExpr, start, end, step),
    queryRange(memExpr, start, end, step),
    queryRange(netRxExpr, start, end, step),
    queryRange(netTxExpr, start, end, step)
  ]);

  const bucketMap = new Map();
  const ingest = (series, key) => {
    const values = series[0]?.values || [];
    for (const [ts, raw] of values) {
      const val = parseFloat(raw);
      if (!Number.isFinite(val)) continue;
      if (!bucketMap.has(ts)) {
        bucketMap.set(ts, { timestamp: new Date(ts * 1000).toISOString() });
      }
      bucketMap.get(ts)[key] = Number(val.toFixed(2));
    }
  };

  ingest(cpuSeries, 'cpuPercent');
  ingest(memSeries, 'memoryPercent');
  ingest(rxSeries, 'networkRxBps');
  ingest(txSeries, 'networkTxBps');

  return Array.from(bucketMap.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([, item]) => item);
}

/**
 * Syncs Server documents in MongoDB to Prometheus file_sd_configs target JSON
 * so added/edited/deleted servers are automatically scraped by Prometheus.
 */
async function syncPrometheusTargetsFile(servers) {
  if (!config.prometheusTargetsFile) return;
  try {
    const dir = path.dirname(config.prometheusTargetsFile);
    await fs.mkdir(dir, { recursive: true });
    const payload = servers.map((srv) => ({
      targets: [`${srv.hostname}:${srv.port}`],
      labels: {
        server_id: String(srv._id),
        server_name: srv.name,
        environment: srv.environment,
        os: srv.os
      }
    }));
    await fs.writeFile(config.prometheusTargetsFile, JSON.stringify(payload, null, 2), 'utf8');
  } catch (err) {
    console.error('[PrometheusService] Could not write targets file:', err.message);
  }
}

module.exports = {
  checkPrometheusHealth,
  queryInstant,
  queryRange,
  getTargets,
  getActivePrometheusAlerts,
  fetchLiveServerMetrics,
  fetchServerTimeSeries,
  syncPrometheusTargetsFile
};
