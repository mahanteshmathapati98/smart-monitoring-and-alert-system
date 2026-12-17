const express = require('express');
const { body, param } = require('express-validator');
const serverController = require('../controllers/serverController');
const { authenticate, authorize } = require('../middleware/auth');
const validateRequest = require('../middleware/validate');

const router = express.Router();

router.use(authenticate);

router.get('/', serverController.getServers);

router.post(
  '/',
  authorize('Admin', 'DevOps Engineer'),
  [
    body('name').trim().isLength({ min: 2, max: 100 }).withMessage('Server name is required.'),
    body('hostname').trim().notEmpty().withMessage('IP address or hostname is required.'),
    body('port').optional().isInt({ min: 1, max: 65535 }),
    body('os').isIn(['Linux', 'Windows']).withMessage('OS must be Linux or Windows.'),
    body('environment').optional().isIn(['Development', 'Testing', 'Production'])
  ],
  validateRequest,
  serverController.createServer
);

router.get('/:id', [param('id').isMongoId()], validateRequest, serverController.getServerById);

router.put(
  '/:id',
  authorize('Admin', 'DevOps Engineer'),
  [
    param('id').isMongoId(),
    body('name').optional().trim().isLength({ min: 2, max: 100 }),
    body('hostname').optional().trim().notEmpty(),
    body('port').optional().isInt({ min: 1, max: 65535 }),
    body('os').optional().isIn(['Linux', 'Windows']),
    body('environment').optional().isIn(['Development', 'Testing', 'Production'])
  ],
  validateRequest,
  serverController.updateServer
);

router.delete(
  '/:id',
  authorize('Admin', 'DevOps Engineer'),
  [param('id').isMongoId()],
  validateRequest,
  serverController.deleteServer
);

module.exports = router;
