const express = require('express');
const { body } = require('express-validator');
const settingsController = require('../controllers/settingsController');
const { authenticate, authorize } = require('../middleware/auth');
const validateRequest = require('../middleware/validate');

const router = express.Router();

router.use(authenticate);

router.get('/', settingsController.getSettings);

router.put(
  '/',
  authorize('Admin'),
  [
    body('emailEnabled').optional().isBoolean(),
    body('smtpPort').optional().isInt({ min: 1, max: 65535 }),
    body('telegramEnabled').optional().isBoolean(),
    body('cooldownSeconds').optional().isInt({ min: 30, max: 86400 })
  ],
  validateRequest,
  settingsController.updateSettings
);

router.post('/test-notification', authorize('Admin'), settingsController.sendTestNotification);
router.get('/audit-logs', authorize('Admin'), settingsController.getAuditLogs);

module.exports = router;
