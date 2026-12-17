const mongoose = require('mongoose');

const notificationSettingSchema = new mongoose.Schema(
  {
    singletonKey: {
      type: String,
      default: 'default',
      unique: true
    },
    emailEnabled: {
      type: Boolean,
      default: false
    },
    smtpHost: {
      type: String,
      default: ''
    },
    smtpPort: {
      type: Number,
      default: 587
    },
    smtpSecure: {
      type: Boolean,
      default: false
    },
    smtpUser: {
      type: String,
      default: ''
    },
    smtpPass: {
      type: String,
      default: ''
    },
    smtpFrom: {
      type: String,
      default: 'alerts@monitoring.local'
    },
    emailRecipients: {
      type: [String],
      default: []
    },
    telegramEnabled: {
      type: Boolean,
      default: false
    },
    telegramBotToken: {
      type: String,
      default: ''
    },
    telegramChatId: {
      type: String,
      default: ''
    },
    cooldownSeconds: {
      type: Number,
      default: 300,
      min: 30,
      max: 86400
    },
    deduplicationEnabled: {
      type: Boolean,
      default: true
    },
    notifyOnSeverities: {
      type: [String],
      enum: ['INFO', 'WARNING', 'CRITICAL'],
      default: ['WARNING', 'CRITICAL']
    },
    notifyOnResolved: {
      type: Boolean,
      default: true
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    }
  },
  { timestamps: true }
);

module.exports = mongoose.model('NotificationSetting', notificationSettingSchema);
