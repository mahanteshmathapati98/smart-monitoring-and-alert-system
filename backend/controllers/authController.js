const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { User, ROLES } = require('../models/User');
const config = require('../config/env');
const AppError = require('../utils/AppError');
const { recordAudit } = require('../services/auditService');

function signToken(user) {
  return jwt.sign(
    { sub: user._id.toString(), role: user.role, email: user.email },
    config.jwtSecret,
    { expiresIn: config.jwtExpiresIn }
  );
}

async function register(req, res, next) {
  try {
    const { name, email, password, role } = req.body;
    const normalizedEmail = email.toLowerCase().trim();

    const existing = await User.findOne({ email: normalizedEmail });
    if (existing) {
      return next(new AppError('An account with this email already exists.', 409));
    }

    // Public self-registration defaults to Viewer unless first user in an empty DB
    const userCount = await User.countDocuments();
    const assignedRole = userCount === 0 ? 'Admin' : role && ROLES.includes(role) && role === 'Viewer' ? 'Viewer' : 'Viewer';

    const passwordHash = await bcrypt.hash(password, 12);
    const user = await User.create({
      name: name.trim(),
      email: normalizedEmail,
      passwordHash,
      role: assignedRole
    });

    const token = signToken(user);
    await recordAudit({
      user,
      action: 'USER_REGISTERED',
      resourceType: 'User',
      resourceId: user._id,
      ipAddress: req.ip
    });

    return res.status(201).json({
      success: true,
      token,
      user: user.toSafeJSON()
    });
  } catch (err) {
    return next(err);
  }
}

async function login(req, res, next) {
  try {
    const { email, password } = req.body;
    const normalizedEmail = email.toLowerCase().trim();

    const user = await User.findOne({ email: normalizedEmail }).select('+passwordHash');
    if (!user || !user.isActive) {
      await recordAudit({
        action: 'USER_LOGIN_FAILED',
        resourceType: 'User',
        details: { email: normalizedEmail },
        ipAddress: req.ip,
        status: 'FAILURE'
      });
      return next(new AppError('Invalid email or password.', 401));
    }

    const matches = await user.comparePassword(password);
    if (!matches) {
      await recordAudit({
        user,
        action: 'USER_LOGIN_FAILED',
        resourceType: 'User',
        resourceId: user._id,
        ipAddress: req.ip,
        status: 'FAILURE'
      });
      return next(new AppError('Invalid email or password.', 401));
    }

    user.lastLogin = new Date();
    await user.save();

    const token = signToken(user);
    await recordAudit({
      user,
      action: 'USER_LOGIN',
      resourceType: 'User',
      resourceId: user._id,
      ipAddress: req.ip
    });

    return res.json({
      success: true,
      token,
      user: user.toSafeJSON()
    });
  } catch (err) {
    return next(err);
  }
}

async function getProfile(req, res) {
  return res.json({
    success: true,
    user: req.user.toSafeJSON()
  });
}

async function updateProfile(req, res, next) {
  try {
    const { name, currentPassword, newPassword } = req.body;
    const user = await User.findById(req.user._id).select('+passwordHash');

    if (name) {
      user.name = name.trim();
    }

    if (newPassword) {
      if (!currentPassword) {
        return next(new AppError('Current password is required to set a new password.', 400));
      }
      const valid = await user.comparePassword(currentPassword);
      if (!valid) {
        return next(new AppError('Current password is incorrect.', 401));
      }
      user.passwordHash = await bcrypt.hash(newPassword, 12);
    }

    await user.save();
    await recordAudit({
      user,
      action: 'USER_PROFILE_UPDATED',
      resourceType: 'User',
      resourceId: user._id,
      ipAddress: req.ip
    });

    return res.json({
      success: true,
      user: user.toSafeJSON()
    });
  } catch (err) {
    return next(err);
  }
}

async function listUsers(req, res, next) {
  try {
    const users = await User.find({}).sort({ createdAt: -1 });
    return res.json({
      success: true,
      users: users.map((u) => u.toSafeJSON())
    });
  } catch (err) {
    return next(err);
  }
}

async function updateUserRole(req, res, next) {
  try {
    const { role, isActive } = req.body;
    const target = await User.findById(req.params.id);
    if (!target) {
      return next(new AppError('User not found.', 404));
    }

    if (role) target.role = role;
    if (typeof isActive === 'boolean') target.isActive = isActive;
    await target.save();

    await recordAudit({
      user: req.user,
      action: 'USER_ROLE_UPDATED',
      resourceType: 'User',
      resourceId: target._id,
      details: { role: target.role, isActive: target.isActive },
      ipAddress: req.ip
    });

    return res.json({
      success: true,
      user: target.toSafeJSON()
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  register,
  login,
  getProfile,
  updateProfile,
  listUsers,
  updateUserRole
};
