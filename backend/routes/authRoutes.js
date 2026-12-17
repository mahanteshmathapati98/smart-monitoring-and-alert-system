const express = require('express');
const { body, param } = require('express-validator');
const authController = require('../controllers/authController');
const { authenticate, authorize } = require('../middleware/auth');
const validateRequest = require('../middleware/validate');
const { authLimiter } = require('../middleware/rateLimiter');
const { ROLES } = require('../models/User');

const router = express.Router();

router.post(
  '/register',
  authLimiter,
  [
    body('name').trim().isLength({ min: 2, max: 80 }).withMessage('Name must be 2-80 characters.'),
    body('email').isEmail().withMessage('Valid email is required.'),
    body('password')
      .isLength({ min: 8 })
      .withMessage('Password must be at least 8 characters long.')
  ],
  validateRequest,
  authController.register
);

router.post(
  '/login',
  authLimiter,
  [
    body('email').isEmail().withMessage('Valid email is required.'),
    body('password').notEmpty().withMessage('Password is required.')
  ],
  validateRequest,
  authController.login
);

router.get('/profile', authenticate, authController.getProfile);

router.put(
  '/profile',
  authenticate,
  [
    body('name').optional().trim().isLength({ min: 2, max: 80 }),
    body('newPassword').optional().isLength({ min: 8 })
  ],
  validateRequest,
  authController.updateProfile
);

router.get('/users', authenticate, authorize('Admin'), authController.listUsers);

router.patch(
  '/users/:id/role',
  authenticate,
  authorize('Admin'),
  [
    param('id').isMongoId(),
    body('role').optional().isIn(ROLES).withMessage(`Role must be one of: ${ROLES.join(', ')}`),
    body('isActive').optional().isBoolean()
  ],
  validateRequest,
  authController.updateUserRole
);

module.exports = router;
