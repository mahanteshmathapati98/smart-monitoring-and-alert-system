const AuditLog = require('../models/AuditLog');
const notificationService = require('../services/notificationService');
const { recordAudit } = require('../services/auditService');

function sanitizeSettings(doc) {
  const obj = doc.toObject();
  return {
    ...obj,
    smtpPass: obj.smtpPass ? '********' : '',
    smtpPassConfigured: Boolean(obj.smtpPass),
    telegramBotToken: obj.telegramBotToken ? '********' : '',
    telegramTokenConfigured: Boolean(obj.telegramBotToken)
  };
}

async function getSettings(req, res, next) {
  try {
    const doc = await notificationService.getEffectiveSettings();
    return res.json({
      success: true,
      data: sanitizeSettings(doc)
    });
  } catch (err) {
    return next(err);
  }
}

async function updateSettings(req, res, next) {
  try {
    const doc = await notificationService.getEffectiveSettings();
    const updatable = [
      'emailEnabled',
      'smtpHost',
      'smtpPort',
      'smtpSecure',
      'smtpUser',
      'smtpFrom',
      'emailRecipients',
      'telegramEnabled',
      'telegramChatId',
      'cooldownSeconds',
      'deduplicationEnabled',
      'notifyOnSeverities',
      'notifyOnResolved'
    ];

    for (const key of updatable) {
      if (req.body[key] !== undefined) {
        doc[key] = req.body[key];
      }
    }

    // Only replace secrets if a new non-masked value was explicitly submitted
    if (req.body.smtpPass && req.body.smtpPass !== '********') {
      doc.smtpPass = req.body.smtpPass;
    }
    if (req.body.telegramBotToken && req.body.telegramBotToken !== '********') {
      doc.telegramBotToken = req.body.telegramBotToken;
    }

    doc.updatedBy = req.user._id;
    await doc.save();

    await recordAudit({
      user: req.user,
      action: 'SETTINGS_UPDATED',
      resourceType: 'NotificationSetting',
      resourceId: doc._id,
      details: {
        emailEnabled: doc.emailEnabled,
        telegramEnabled: doc.telegramEnabled,
        cooldownSeconds: doc.cooldownSeconds
      },
      ipAddress: req.ip
    });

    return res.json({
      success: true,
      data: sanitizeSettings(doc)
    });
  } catch (err) {
    return next(err);
  }
}

async function sendTestNotification(req, res, next) {
  try {
    const { channel } = req.body;
    const settings = await notificationService.getEffectiveSettings();
    const results = {};

    if (!channel || channel === 'email') {
      try {
        results.email = await notificationService.sendEmailNotification(
          settings,
          '[Smart Monitor] Test Email Notification',
          `This is a test notification triggered by ${req.user.email} at ${new Date().toISOString()}.`
        );
      } catch (err) {
        results.email = { sent: false, error: err.message };
      }
    }

    if (!channel || channel === 'telegram') {
      try {
        results.telegram = await notificationService.sendTelegramNotification(
          settings,
          `[Smart Monitor] Test Telegram Notification\nTriggered by: ${req.user.email}\nTime: ${new Date().toISOString()}`
        );
      } catch (err) {
        results.telegram = { sent: false, error: err.message };
      }
    }

    return res.json({
      success: true,
      results
    });
  } catch (err) {
    return next(err);
  }
}

async function getAuditLogs(req, res, next) {
  try {
    const limit = Math.min(200, parseInt(req.query.limit, 10) || 50);
    const logs = await AuditLog.find({}).sort({ timestamp: -1 }).limit(limit);
    return res.json({
      success: true,
      data: logs
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getSettings,
  updateSettings,
  sendTestNotification,
  getAuditLogs
};
