const Alert = require('../models/Alert');
const AlertRule = require('../models/AlertRule');
const Server = require('../models/Server');
const { dispatchAlertNotification } = require('./notificationService');
const { broadcast } = require('./wsService');

function evaluateCondition(value, operator, threshold) {
  if (value === null || value === undefined || !Number.isFinite(value)) return false;
  switch (operator) {
    case '>':
      return value > threshold;
    case '>=':
      return value >= threshold;
    case '<':
      return value < threshold;
    case '<=':
      return value <= threshold;
    case '==':
      return value === threshold;
    default:
      return false;
  }
}

async function triggerOrUpdateAlert({
  fingerprint,
  alertName,
  server = null,
  instance = '',
  containerId = null,
  containerName = null,
  severity = 'WARNING',
  category = 'other',
  source = 'threshold_engine',
  message,
  metricValue = null,
  thresholdValue = null
}) {
  let alert = await Alert.findOne({ fingerprint, status: 'active' });

  if (!alert) {
    alert = await Alert.create({
      fingerprint,
      alertName,
      serverId: server ? server._id : null,
      serverName: server ? server.name : containerName || instance || 'System',
      instance: instance || (server ? `${server.hostname}:${server.port}` : ''),
      containerId,
      containerName,
      severity,
      status: 'active',
      category,
      source,
      message,
      metricValue,
      thresholdValue,
      triggeredAt: new Date()
    });
    broadcast('alert:triggered', alert);
  } else {
    alert.message = message;
    alert.metricValue = metricValue;
    alert.severity = severity;
    await alert.save();
  }

  await dispatchAlertNotification(alert, { isResolved: false });
  return alert;
}

async function resolveAlertByFingerprint(fingerprint) {
  const activeAlerts = await Alert.find({ fingerprint, status: 'active' });
  for (const alert of activeAlerts) {
    alert.status = 'resolved';
    alert.resolvedAt = new Date();
    await alert.save();
    broadcast('alert:resolved', alert);
    await dispatchAlertNotification(alert, { isResolved: true });
  }
  return activeAlerts.length;
}

/**
 * Evaluates active AlertRules against a server's current metrics.
 */
async function evaluateServerAlertRules(server, metrics) {
  const rules = await AlertRule.find({ enabled: true });

  for (const rule of rules) {
    if (rule.targetOs !== 'All' && rule.targetOs !== server.os) continue;
    if (rule.metric === 'container_stopped') continue;

    const fingerprint = `rule:${rule._id}:server:${server._id}`;

    if (rule.metric === 'availability') {
      const isDown = !metrics.exporterReachable;
      if (isDown) {
        await triggerOrUpdateAlert({
          fingerprint,
          alertName: rule.name,
          server,
          severity: rule.severity,
          category: 'availability',
          source: 'threshold_engine',
          message: `Server ${server.name} (${server.hostname}:${server.port}) exporter is not responding.`,
          metricValue: 0,
          thresholdValue: 1
        });
      } else {
        await resolveAlertByFingerprint(fingerprint);
      }
      continue;
    }

    if (!metrics.exporterReachable || !metrics.metricsAvailable) {
      continue;
    }

    let metricValue = null;
    if (rule.metric === 'cpu') metricValue = metrics.cpuPercent;
    else if (rule.metric === 'memory') metricValue = metrics.memoryPercent;
    else if (rule.metric === 'disk') metricValue = metrics.diskPercent;

    if (metricValue === null || metricValue === undefined) continue;

    if (evaluateCondition(metricValue, rule.operator, rule.threshold)) {
      await triggerOrUpdateAlert({
        fingerprint,
        alertName: rule.name,
        server,
        severity: rule.severity,
        category: rule.metric,
        source: 'threshold_engine',
        message: `${rule.metric.toUpperCase()} on ${server.name} is ${metricValue.toFixed(1)}% (${rule.operator} ${rule.threshold}%).`,
        metricValue,
        thresholdValue: rule.threshold
      });
    } else {
      await resolveAlertByFingerprint(fingerprint);
    }
  }
}

/**
 * Processes incoming Alertmanager webhook payload (supports firing & resolved alerts).
 */
async function processAlertmanagerWebhook(payload) {
  const alerts = Array.isArray(payload?.alerts) ? payload.alerts : [];
  const processed = [];

  for (const item of alerts) {
    const labels = item.labels || {};
    const annotations = item.annotations || {};
    const instance = labels.instance || '';
    const alertName = labels.alertname || 'PrometheusAlert';
    const severityRaw = String(labels.severity || 'WARNING').toUpperCase();
    const severity = ['INFO', 'WARNING', 'CRITICAL'].includes(severityRaw) ? severityRaw : 'WARNING';
    const category = ['cpu', 'memory', 'disk', 'availability', 'container'].includes(labels.category)
      ? labels.category
      : 'other';

    const fingerprint = item.fingerprint
      ? `am:${item.fingerprint}`
      : `am:${alertName}:${instance}:${severity}`;

    if (item.status === 'resolved') {
      await resolveAlertByFingerprint(fingerprint);
      processed.push({ fingerprint, status: 'resolved' });
    } else {
      let server = null;
      if (instance) {
        const [host, portStr] = instance.split(':');
        server = await Server.findOne({
          hostname: host,
          ...(portStr ? { port: parseInt(portStr, 10) } : {})
        });
      }

      const alert = await triggerOrUpdateAlert({
        fingerprint,
        alertName,
        server,
        instance,
        severity,
        category,
        source: 'alertmanager',
        message: annotations.description || annotations.summary || `${alertName} firing on ${instance}`,
        metricValue: null,
        thresholdValue: null
      });
      processed.push({ fingerprint, status: 'active', id: alert._id });
    }
  }

  return processed;
}

module.exports = {
  evaluateCondition,
  triggerOrUpdateAlert,
  resolveAlertByFingerprint,
  evaluateServerAlertRules,
  processAlertmanagerWebhook
};
