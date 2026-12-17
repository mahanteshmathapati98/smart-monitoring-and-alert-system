const Alert = require('../models/Alert');
const AlertRule = require('../models/AlertRule');
const AppError = require('../utils/AppError');
const alertService = require('../services/alertService');
const { recordAudit } = require('../services/auditService');

async function getAlerts(req, res, next) {
  try {
    const {
      status = '',
      severity = '',
      category = '',
      search = '',
      acknowledged = '',
      page = 1,
      limit = 50
    } = req.query;

    const query = {};
    if (status) query.status = status;
    if (severity) query.severity = severity;
    if (category) query.category = category;
    if (acknowledged === 'true') query.acknowledged = true;
    if (acknowledged === 'false') query.acknowledged = false;

    if (search.trim()) {
      const regex = new RegExp(search.trim(), 'i');
      query.$or = [
        { alertName: regex },
        { serverName: regex },
        { message: regex },
        { instance: regex }
      ];
    }

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 50));

    const [alerts, total] = await Promise.all([
      Alert.find(query)
        .sort({ triggeredAt: -1 })
        .skip((pageNum - 1) * limitNum)
        .limit(limitNum),
      Alert.countDocuments(query)
    ]);

    return res.json({
      success: true,
      data: alerts,
      pagination: {
        total,
        page: pageNum,
        limit: limitNum,
        pages: Math.ceil(total / limitNum)
      }
    });
  } catch (err) {
    return next(err);
  }
}

async function getActiveAlerts(req, res, next) {
  try {
    const alerts = await Alert.find({ status: 'active' }).sort({ triggeredAt: -1 });
    return res.json({
      success: true,
      data: alerts
    });
  } catch (err) {
    return next(err);
  }
}

async function getAlertHistory(req, res, next) {
  try {
    const { limit = 100 } = req.query;
    const alerts = await Alert.find({ status: 'resolved' })
      .sort({ resolvedAt: -1, triggeredAt: -1 })
      .limit(Math.min(200, parseInt(limit, 10) || 100));

    return res.json({
      success: true,
      data: alerts
    });
  } catch (err) {
    return next(err);
  }
}

async function acknowledgeAlert(req, res, next) {
  try {
    const alert = await Alert.findById(req.params.id);
    if (!alert) {
      return next(new AppError('Alert not found.', 404));
    }

    alert.acknowledged = true;
    alert.acknowledgedBy = req.user._id;
    alert.acknowledgedByName = req.user.name;
    alert.acknowledgedAt = new Date();
    await alert.save();

    await recordAudit({
      user: req.user,
      action: 'ALERT_ACKNOWLEDGED',
      resourceType: 'Alert',
      resourceId: alert._id,
      details: { alertName: alert.alertName, serverName: alert.serverName },
      ipAddress: req.ip
    });

    return res.json({
      success: true,
      data: alert
    });
  } catch (err) {
    return next(err);
  }
}

async function handleAlertmanagerWebhook(req, res, next) {
  try {
    const processed = await alertService.processAlertmanagerWebhook(req.body);
    return res.json({
      success: true,
      processedCount: processed.length,
      processed
    });
  } catch (err) {
    return next(err);
  }
}

async function getAlertRules(req, res, next) {
  try {
    const rules = await AlertRule.find({}).sort({ createdAt: 1 });
    return res.json({
      success: true,
      data: rules
    });
  } catch (err) {
    return next(err);
  }
}

async function createAlertRule(req, res, next) {
  try {
    const rule = await AlertRule.create({
      ...req.body,
      createdBy: req.user._id
    });

    await recordAudit({
      user: req.user,
      action: 'ALERT_RULE_CREATED',
      resourceType: 'AlertRule',
      resourceId: rule._id,
      details: { name: rule.name, metric: rule.metric, threshold: rule.threshold },
      ipAddress: req.ip
    });

    return res.status(201).json({ success: true, data: rule });
  } catch (err) {
    return next(err);
  }
}

async function updateAlertRule(req, res, next) {
  try {
    const rule = await AlertRule.findByIdAndUpdate(req.params.id, req.body, {
      new: true,
      runValidators: true
    });
    if (!rule) {
      return next(new AppError('Alert rule not found.', 404));
    }

    await recordAudit({
      user: req.user,
      action: 'ALERT_RULE_UPDATED',
      resourceType: 'AlertRule',
      resourceId: rule._id,
      details: req.body,
      ipAddress: req.ip
    });

    return res.json({ success: true, data: rule });
  } catch (err) {
    return next(err);
  }
}

async function deleteAlertRule(req, res, next) {
  try {
    const rule = await AlertRule.findByIdAndDelete(req.params.id);
    if (!rule) {
      return next(new AppError('Alert rule not found.', 404));
    }

    await recordAudit({
      user: req.user,
      action: 'ALERT_RULE_DELETED',
      resourceType: 'AlertRule',
      resourceId: rule._id,
      details: { name: rule.name },
      ipAddress: req.ip
    });

    return res.json({ success: true, message: 'Alert rule deleted.' });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getAlerts,
  getActiveAlerts,
  getAlertHistory,
  acknowledgeAlert,
  handleAlertmanagerWebhook,
  getAlertRules,
  createAlertRule,
  updateAlertRule,
  deleteAlertRule
};
