const express = require('express');
const { param, body } = require('express-validator');
const monitoringController = require('../controllers/monitoringController');
const { authenticate, authorize } = require('../middleware/auth');
const validateRequest = require('../middleware/validate');

const router = express.Router();

// Health check endpoint is open for Docker/Jenkins/load-balancer probes
router.get('/health', monitoringController.getHealthStatus);

// Internal webhook from Python anomaly detector (verified via x-webhook-secret)
router.post(
  '/anomalies/webhook',
  [
    body('metric').isIn(['cpu', 'memory', 'network_rx', 'network_tx']),
    body('observedValue').isNumeric(),
    body('baselineMean').isNumeric(),
    body('baselineStd').isNumeric(),
    body('zScore').isNumeric(),
    body('summary').isString().notEmpty()
  ],
  validateRequest,
  monitoringController.ingestAnomalyWebhook
);

router.use(authenticate);

router.get('/overview', monitoringController.getOverview);
router.get('/servers/:id', [param('id').isMongoId()], validateRequest, monitoringController.getServerMonitoring);
router.get('/history', monitoringController.getMonitoringHistory);
router.get('/anomalies', monitoringController.getAnomalies);
router.put(
  '/anomalies/:id/acknowledge',
  authorize('Admin', 'DevOps Engineer'),
  [param('id').isMongoId()],
  validateRequest,
  monitoringController.acknowledgeAnomaly
);

module.exports = router;
