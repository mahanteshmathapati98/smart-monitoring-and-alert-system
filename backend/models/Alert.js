const mongoose = require('mongoose');

const alertSchema = new mongoose.Schema(
  {
    fingerprint: {
      type: String,
      required: true,
      index: true
    },
    alertName: {
      type: String,
      required: true,
      trim: true
    },
    serverId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Server',
      default: null,
      index: true
    },
    serverName: {
      type: String,
      default: 'System'
    },
    instance: {
      type: String,
      default: ''
    },
    containerId: {
      type: String,
      default: null
    },
    containerName: {
      type: String,
      default: null
    },
    severity: {
      type: String,
      enum: ['INFO', 'WARNING', 'CRITICAL'],
      default: 'WARNING',
      index: true
    },
    status: {
      type: String,
      enum: ['active', 'resolved'],
      default: 'active',
      index: true
    },
    category: {
      type: String,
      enum: ['cpu', 'memory', 'disk', 'availability', 'container', 'network', 'other'],
      default: 'other'
    },
    source: {
      type: String,
      enum: ['prometheus', 'alertmanager', 'threshold_engine', 'docker'],
      default: 'threshold_engine'
    },
    message: {
      type: String,
      required: true
    },
    metricValue: {
      type: Number,
      default: null
    },
    thresholdValue: {
      type: Number,
      default: null
    },
    acknowledged: {
      type: Boolean,
      default: false,
      index: true
    },
    acknowledgedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    acknowledgedByName: {
      type: String,
      default: null
    },
    acknowledgedAt: {
      type: Date,
      default: null
    },
    triggeredAt: {
      type: Date,
      default: Date.now,
      index: true
    },
    resolvedAt: {
      type: Date,
      default: null
    },
    lastNotifiedAt: {
      type: Date,
      default: null
    },
    notificationCount: {
      type: Number,
      default: 0
    }
  },
  { timestamps: true }
);

alertSchema.index({ status: 1, triggeredAt: -1 });
alertSchema.index({ fingerprint: 1, status: 1 });

module.exports = mongoose.model('Alert', alertSchema);
