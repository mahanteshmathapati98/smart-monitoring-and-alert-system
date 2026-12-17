const mongoose = require('mongoose');

/**
 * Stores low-frequency summary snapshots (e.g., 1 per minute per server)
 * for reports and long-term uptime analytics, while Prometheus handles
 * high-frequency time-series metrics.
 */
const monitoringHistorySchema = new mongoose.Schema(
  {
    serverId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Server',
      required: true,
      index: true
    },
    serverName: {
      type: String,
      required: true
    },
    timestamp: {
      type: Date,
      default: Date.now
    },
    cpuPercent: { type: Number, default: null },
    memoryPercent: { type: Number, default: null },
    diskPercent: { type: Number, default: null },
    networkRxBps: { type: Number, default: null },
    networkTxBps: { type: Number, default: null },
    uptimeSeconds: { type: Number, default: null },
    status: {
      type: String,
      enum: ['Healthy', 'Warning', 'Critical', 'Offline', 'Unknown'],
      default: 'Offline'
    }
  },
  { timestamps: false }
);

monitoringHistorySchema.index({ serverId: 1, timestamp: -1 });
// Automatically expire summaries after 90 days to prevent unbounded MongoDB growth
monitoringHistorySchema.index({ timestamp: 1 }, { expireAfterSeconds: 90 * 24 * 60 * 60 });

module.exports = mongoose.model('MonitoringHistory', monitoringHistorySchema);
