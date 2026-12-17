const express = require('express');
const { body, param } = require('express-validator');
const alertController = require('../controllers/alertController');
const { authenticate, authorize } = require('../middleware/auth');
const validateRequest = require('../middleware/validate');

const router = express.Router();

router.use(authenticate);

router.get('/', alertController.getAlertRules);

router.post(
  '/',
  authorize('Admin', 'DevOps Engineer'),
  [
    body('name').trim().notEmpty().withMessage('Rule name is required.'),
    body('metric').isIn(['cpu', 'memory', 'disk', 'availability', 'container_stopped']),
    body('operator').optional().isIn(['>', '>=', '<', '<=', '==']),
    body('threshold').isNumeric().withMessage('Numeric threshold is required.'),
    body('severity').optional().isIn(['INFO', 'WARNING', 'CRITICAL']),
    body('targetOs').optional().isIn(['All', 'Linux', 'Windows']),
    body('enabled').optional().isBoolean()
  ],
  validateRequest,
  alertController.createAlertRule
);

router.put(
  '/:id',
  authorize('Admin', 'DevOps Engineer'),
  [param('id').isMongoId()],
  validateRequest,
  alertController.updateAlertRule
);

router.delete(
  '/:id',
  authorize('Admin'),
  [param('id').isMongoId()],
  validateRequest,
  alertController.deleteAlertRule
);

module.exports = router;
