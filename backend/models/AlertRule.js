const mongoose = require('mongoose');

const alertRuleSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      unique: true
    },
    metric: {
      type: String,
      enum: ['cpu', 'memory', 'disk', 'availability', 'container_stopped'],
      required: true,
      index: true
    },
    operator: {
      type: String,
      enum: ['>', '>=', '<', '<=', '=='],
      default: '>'
    },
    threshold: {
      type: Number,
      required: true
    },
    durationSeconds: {
      type: Number,
      default: 60,
      min: 0
    },
    severity: {
      type: String,
      enum: ['INFO', 'WARNING', 'CRITICAL'],
      default: 'WARNING'
    },
    targetOs: {
      type: String,
      enum: ['All', 'Linux', 'Windows'],
      default: 'All'
    },
    enabled: {
      type: Boolean,
      default: true,
      index: true
    },
    description: {
      type: String,
      default: ''
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    }
  },
  { timestamps: true }
);

module.exports = mongoose.model('AlertRule', alertRuleSchema);
