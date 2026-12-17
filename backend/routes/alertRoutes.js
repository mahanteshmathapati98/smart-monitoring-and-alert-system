const express = require('express');
const { param } = require('express-validator');
const alertController = require('../controllers/alertController');
const { authenticate, authorize } = require('../middleware/auth');
const validateRequest = require('../middleware/validate');

const router = express.Router();

// Internal Alertmanager webhook receiver on Docker network
router.post('/webhook', alertController.handleAlertmanagerWebhook);

router.use(authenticate);

router.get('/', alertController.getAlerts);
router.get('/active', alertController.getActiveAlerts);
router.get('/history', alertController.getAlertHistory);
router.put(
  '/:id/acknowledge',
  authorize('Admin', 'DevOps Engineer'),
  [param('id').isMongoId()],
  validateRequest,
  alertController.acknowledgeAlert
);

module.exports = router;
