const mongoose = require('mongoose');

/**
 * Stores statistical anomaly warnings detected by the Python anomaly engine.
 * Kept strictly separate from confirmed threshold-based failure alerts.
 */
const anomalyEventSchema = new mongoose.Schema(
  {
    serverId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Server',
      default: null,
      index: true
    },
    serverName: {
      type: String,
      required: true
    },
    instance: {
      type: String,
      required: true
    },
    metric: {
      type: String,
      enum: ['cpu', 'memory', 'network_rx', 'network_tx'],
      required: true
    },
    observedValue: {
      type: Number,
      required: true
    },
    baselineMean: {
      type: Number,
      required: true
    },
    baselineStd: {
      type: Number,
      required: true
    },
    zScore: {
      type: Number,
      required: true
    },
    severity: {
      type: String,
      enum: ['INFO', 'WARNING'],
      default: 'WARNING'
    },
    summary: {
      type: String,
      required: true
    },
    acknowledged: {
      type: Boolean,
      default: false
    },
    detectedAt: {
      type: Date,
      default: Date.now
    }
  },
  { timestamps: true }
);

anomalyEventSchema.index({ detectedAt: -1 });
anomalyEventSchema.index({ detectedAt: 1 }, { expireAfterSeconds: 30 * 24 * 60 * 60 });

module.exports = mongoose.model('AnomalyEvent', anomalyEventSchema);
