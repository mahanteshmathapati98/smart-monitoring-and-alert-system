const mongoose = require('mongoose');

const serverSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100
    },
    hostname: {
      type: String,
      required: true,
      trim: true
    },
    port: {
      type: Number,
      default: 9100,
      min: 1,
      max: 65535
    },
    os: {
      type: String,
      enum: ['Linux', 'Windows'],
      required: true
    },
    environment: {
      type: String,
      enum: ['Development', 'Testing', 'Production'],
      default: 'Production',
      index: true
    },
    exporterType: {
      type: String,
      enum: ['node_exporter', 'windows_exporter'],
      default: function () {
        return this.os === 'Windows' ? 'windows_exporter' : 'node_exporter';
      }
    },
    status: {
      type: String,
      enum: ['Healthy', 'Warning', 'Critical', 'Offline', 'Unknown'],
      default: 'Offline',
      index: true
    },
    description: {
      type: String,
      trim: true,
      maxlength: 300,
      default: ''
    },
    tags: {
      type: [String],
      default: []
    },
    lastMetrics: {
      cpuPercent: { type: Number, default: null },
      memoryPercent: { type: Number, default: null },
      memoryTotalBytes: { type: Number, default: null },
      memoryUsedBytes: { type: Number, default: null },
      diskPercent: { type: Number, default: null },
      diskTotalBytes: { type: Number, default: null },
      diskUsedBytes: { type: Number, default: null },
      networkRxBps: { type: Number, default: null },
      networkTxBps: { type: Number, default: null },
      uptimeSeconds: { type: Number, default: null },
      loadAverage1m: { type: Number, default: null },
      metricsAvailable: { type: Boolean, default: false },
      exporterReachable: { type: Boolean, default: false },
      errorMessage: { type: String, default: null },
      lastUpdated: { type: Date, default: null }
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    }
  },
  { timestamps: true }
);

serverSchema.index({ hostname: 1, port: 1 }, { unique: true });
serverSchema.index({ status: 1, environment: 1 });

serverSchema.virtual('prometheusInstance').get(function () {
  return `${this.hostname}:${this.port}`;
});

serverSchema.set('toJSON', { virtuals: true });

module.exports = mongoose.model('Server', serverSchema);
