const AuditLog = require('../models/AuditLog');

async function recordAudit({
  user = null,
  action,
  resourceType,
  resourceId = null,
  details = {},
  ipAddress = null,
  status = 'SUCCESS'
}) {
  try {
    await AuditLog.create({
      userId: user ? user._id || user.id : null,
      userEmail: user ? user.email : 'system',
      userRole: user ? user.role : 'System',
      action,
      resourceType,
      resourceId: resourceId ? String(resourceId) : null,
      details,
      ipAddress,
      status
    });
  } catch (err) {
    // Audit logging should never crash the primary request
    console.error('[AuditService] Failed to write audit log:', err.message);
  }
}

module.exports = { recordAudit };
