const PDFDocument = require('pdfkit');
const MonitoringHistory = require('../models/MonitoringHistory');
const Alert = require('../models/Alert');
const Server = require('../models/Server');

function resolveDateRange(range = 'daily', startDate, endDate) {
  const end = endDate ? new Date(endDate) : new Date();
  let start;
  if (startDate) {
    start = new Date(startDate);
  } else {
    const hours = range === 'monthly' ? 24 * 30 : range === 'weekly' ? 24 * 7 : 24;
    start = new Date(end.getTime() - hours * 60 * 60 * 1000);
  }
  return { start, end };
}

async function buildReportData({ range = 'daily', startDate, endDate, serverId }) {
  const { start, end } = resolveDateRange(range, startDate, endDate);
  const historyFilter = {
    timestamp: { $gte: start, $lte: end }
  };
  const alertFilter = {
    triggeredAt: { $gte: start, $lte: end }
  };

  if (serverId) {
    historyFilter.serverId = serverId;
    alertFilter.serverId = serverId;
  }

  const [historyRows, alerts, servers] = await Promise.all([
    MonitoringHistory.find(historyFilter).sort({ timestamp: 1 }),
    Alert.find(alertFilter).sort({ triggeredAt: -1 }),
    Server.find(serverId ? { _id: serverId } : {}).sort({ name: 1 })
  ]);

  // Aggregate per-server performance & uptime % from stored MonitoringHistory
  const perServerMap = new Map();
  for (const srv of servers) {
    perServerMap.set(String(srv._id), {
      serverId: String(srv._id),
      serverName: srv.name,
      os: srv.os,
      environment: srv.environment,
      samples: 0,
      onlineSamples: 0,
      cpuSum: 0,
      cpuCount: 0,
      cpuMax: null,
      memSum: 0,
      memCount: 0,
      memMax: null,
      diskSum: 0,
      diskCount: 0,
      uptimePercentage: null,
      avgCpu: null,
      avgMemory: null,
      avgDisk: null
    });
  }

  for (const row of historyRows) {
    const key = String(row.serverId);
    if (!perServerMap.has(key)) {
      perServerMap.set(key, {
        serverId: key,
        serverName: row.serverName,
        os: 'Unknown',
        environment: 'Unknown',
        samples: 0,
        onlineSamples: 0,
        cpuSum: 0,
        cpuCount: 0,
        cpuMax: null,
        memSum: 0,
        memCount: 0,
        memMax: null,
        diskSum: 0,
        diskCount: 0,
        uptimePercentage: null,
        avgCpu: null,
        avgMemory: null,
        avgDisk: null
      });
    }
    const entry = perServerMap.get(key);
    entry.samples += 1;
    if (row.status !== 'Offline' && row.status !== 'Unknown') {
      entry.onlineSamples += 1;
    }
    if (typeof row.cpuPercent === 'number') {
      entry.cpuSum += row.cpuPercent;
      entry.cpuCount += 1;
      entry.cpuMax = entry.cpuMax === null ? row.cpuPercent : Math.max(entry.cpuMax, row.cpuPercent);
    }
    if (typeof row.memoryPercent === 'number') {
      entry.memSum += row.memoryPercent;
      entry.memCount += 1;
      entry.memMax = entry.memMax === null ? row.memoryPercent : Math.max(entry.memMax, row.memoryPercent);
    }
    if (typeof row.diskPercent === 'number') {
      entry.diskSum += row.diskPercent;
      entry.diskCount += 1;
    }
  }

  const serverSummaries = Array.from(perServerMap.values()).map((s) => ({
    serverId: s.serverId,
    serverName: s.serverName,
    os: s.os,
    environment: s.environment,
    samples: s.samples,
    uptimePercentage: s.samples > 0 ? Number(((s.onlineSamples / s.samples) * 100).toFixed(2)) : null,
    avgCpu: s.cpuCount > 0 ? Number((s.cpuSum / s.cpuCount).toFixed(2)) : null,
    maxCpu: s.cpuMax !== null ? Number(s.cpuMax.toFixed(2)) : null,
    avgMemory: s.memCount > 0 ? Number((s.memSum / s.memCount).toFixed(2)) : null,
    maxMemory: s.memMax !== null ? Number(s.memMax.toFixed(2)) : null,
    avgDisk: s.diskCount > 0 ? Number((s.diskSum / s.diskCount).toFixed(2)) : null
  }));

  const alertStats = {
    total: alerts.length,
    active: alerts.filter((a) => a.status === 'active').length,
    resolved: alerts.filter((a) => a.status === 'resolved').length,
    critical: alerts.filter((a) => a.severity === 'CRITICAL').length,
    warning: alerts.filter((a) => a.severity === 'WARNING').length,
    info: alerts.filter((a) => a.severity === 'INFO').length
  };

  return {
    period: {
      range,
      start: start.toISOString(),
      end: end.toISOString()
    },
    serverSummaries,
    alertStats,
    timeSeries: historyRows
  };
}

async function getReports(req, res, next) {
  try {
    const { range = 'daily', startDate, endDate, serverId } = req.query;
    const report = await buildReportData({ range, startDate, endDate, serverId });
    return res.json({
      success: true,
      data: report
    });
  } catch (err) {
    return next(err);
  }
}

async function exportReport(req, res, next) {
  try {
    const { format = 'csv', range = 'daily', startDate, endDate, serverId } = req.query;
    const report = await buildReportData({ range, startDate, endDate, serverId });

    if (format === 'pdf') {
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="monitoring-report-${range}.pdf"`
      );

      const doc = new PDFDocument({ margin: 40 });
      doc.pipe(res);

      doc.fontSize(18).text('Smart Server Monitoring & Alert System - Report', { underline: true });
      doc.moveDown(0.5);
      doc.fontSize(10).text(`Period (${report.period.range}): ${report.period.start} to ${report.period.end}`);
      doc.moveDown();

      doc.fontSize(13).text('Alert Summary');
      doc.fontSize(10).text(
        `Total Alerts: ${report.alertStats.total} | Active: ${report.alertStats.active} | Resolved: ${report.alertStats.resolved} | Critical: ${report.alertStats.critical} | Warning: ${report.alertStats.warning}`
      );
      doc.moveDown();

      doc.fontSize(13).text('Server Performance & Uptime Summary');
      doc.moveDown(0.5);

      if (report.serverSummaries.length === 0) {
        doc.fontSize(10).text('No stored monitoring samples available for the selected range.');
      } else {
        for (const s of report.serverSummaries) {
          doc
            .fontSize(10)
            .text(
              `${s.serverName} (${s.os} / ${s.environment}) - Samples: ${s.samples} | Uptime: ${
                s.uptimePercentage !== null ? `${s.uptimePercentage}%` : 'N/A'
              } | Avg CPU: ${s.avgCpu !== null ? `${s.avgCpu}%` : 'N/A'} | Avg RAM: ${
                s.avgMemory !== null ? `${s.avgMemory}%` : 'N/A'
              } | Avg Disk: ${s.avgDisk !== null ? `${s.avgDisk}%` : 'N/A'}`
            );
        }
      }

      doc.end();
      return;
    }

    // Default: CSV export
    const header = [
      'Server Name',
      'OS',
      'Environment',
      'Samples',
      'Uptime (%)',
      'Avg CPU (%)',
      'Max CPU (%)',
      'Avg Memory (%)',
      'Max Memory (%)',
      'Avg Disk (%)'
    ].join(',');

    const lines = report.serverSummaries.map((s) =>
      [
        `"${String(s.serverName).replace(/"/g, '""')}"`,
        s.os,
        s.environment,
        s.samples,
        s.uptimePercentage ?? '',
        s.avgCpu ?? '',
        s.maxCpu ?? '',
        s.avgMemory ?? '',
        s.maxMemory ?? '',
        s.avgDisk ?? ''
      ].join(',')
    );

    const csvContent = [header, ...lines].join('\n');
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="monitoring-report-${range}.csv"`
    );
    return res.send(csvContent);
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getReports,
  exportReport
};
