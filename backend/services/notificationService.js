const axios = require('axios');
const nodemailer = require('nodemailer');
const NotificationSetting = require('../models/NotificationSetting');
const config = require('../config/env');

async function getEffectiveSettings() {
  let doc = await NotificationSetting.findOne({ singletonKey: 'default' });
  if (!doc) {
    doc = await NotificationSetting.create({
      singletonKey: 'default',
      emailEnabled: Boolean(config.smtp.host && config.smtp.user && config.smtp.to),
      smtpHost: config.smtp.host,
      smtpPort: config.smtp.port,
      smtpSecure: config.smtp.secure,
      smtpUser: config.smtp.user,
      smtpPass: config.smtp.pass,
      smtpFrom: config.smtp.from,
      emailRecipients: config.smtp.to
        ? config.smtp.to.split(',').map((s) => s.trim()).filter(Boolean)
        : [],
      telegramEnabled: Boolean(config.telegram.botToken && config.telegram.chatId),
      telegramBotToken: config.telegram.botToken,
      telegramChatId: config.telegram.chatId,
      cooldownSeconds: config.alertCooldownSeconds
    });
  }
  return doc;
}

function formatAlertText(alert, isResolved = false) {
  const stateLabel = isResolved ? 'RESOLVED' : alert.severity;
  const lines = [
    `[${stateLabel}] ${alert.alertName}`,
    `Server: ${alert.serverName || alert.instance || 'System'}`,
    `Message: ${alert.message}`,
    `Time: ${new Date(isResolved ? alert.resolvedAt || Date.now() : alert.triggeredAt).toISOString()}`
  ];
  if (alert.metricValue !== null && alert.metricValue !== undefined) {
    lines.push(`Metric Value: ${Number(alert.metricValue).toFixed(2)}`);
  }
  return lines.join('\n');
}

async function sendEmailNotification(settings, subject, textBody) {
  if (!settings.emailEnabled || !settings.smtpHost || !settings.emailRecipients?.length) {
    return { sent: false, reason: 'Email notifications disabled or incomplete SMTP configuration' };
  }

  const transporter = nodemailer.createTransport({
    host: settings.smtpHost,
    port: settings.smtpPort || 587,
    secure: Boolean(settings.smtpSecure),
    auth: settings.smtpUser
      ? {
          user: settings.smtpUser,
          pass: settings.smtpPass
        }
      : undefined
  });

  await transporter.sendMail({
    from: settings.smtpFrom || 'alerts@monitoring.local',
    to: settings.emailRecipients.join(', '),
    subject,
    text: textBody
  });

  return { sent: true };
}

async function sendTelegramNotification(settings, textBody) {
  if (!settings.telegramEnabled || !settings.telegramBotToken || !settings.telegramChatId) {
    return { sent: false, reason: 'Telegram notifications disabled or missing bot token / chat ID' };
  }

  const url = `https://api.telegram.org/bot${settings.telegramBotToken}/sendMessage`;
  await axios.post(
    url,
    {
      chat_id: settings.telegramChatId,
      text: textBody
    },
    { timeout: 8000 }
  );

  return { sent: true };
}

async function dispatchAlertNotification(alert, { isResolved = false } = {}) {
  const settings = await getEffectiveSettings();

  if (isResolved && !settings.notifyOnResolved) {
    return { skipped: true, reason: 'Resolved notifications disabled' };
  }
  if (!isResolved && !settings.notifyOnSeverities.includes(alert.severity)) {
    return { skipped: true, reason: `Severity ${alert.severity} filtered by notification rules` };
  }

  // Cooldown & deduplication check
  if (!isResolved && settings.deduplicationEnabled && alert.lastNotifiedAt) {
    const elapsedSeconds = (Date.now() - new Date(alert.lastNotifiedAt).getTime()) / 1000;
    if (elapsedSeconds < (settings.cooldownSeconds || config.alertCooldownSeconds)) {
      return {
        skipped: true,
        reason: `Cooldown active (${Math.ceil(settings.cooldownSeconds - elapsedSeconds)}s remaining)`
      };
    }
  }

  const textBody = formatAlertText(alert, isResolved);
  const subject = `[Smart Monitor] ${isResolved ? 'RESOLVED' : alert.severity}: ${alert.alertName} (${alert.serverName || alert.instance})`;
  const results = { email: null, telegram: null };

  try {
    results.email = await sendEmailNotification(settings, subject, textBody);
  } catch (err) {
    results.email = { sent: false, error: err.message };
    console.error('[NotificationService] Email error:', err.message);
  }

  try {
    results.telegram = await sendTelegramNotification(settings, textBody);
  } catch (err) {
    results.telegram = { sent: false, error: err.message };
    console.error('[NotificationService] Telegram error:', err.message);
  }

  if (results.email?.sent || results.telegram?.sent) {
    alert.lastNotifiedAt = new Date();
    alert.notificationCount = (alert.notificationCount || 0) + 1;
    await alert.save();
  }

  return results;
}

module.exports = {
  getEffectiveSettings,
  sendEmailNotification,
  sendTelegramNotification,
  dispatchAlertNotification
};
