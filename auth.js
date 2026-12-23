const jwt = require('jsonwebtoken');
const db = require('../db');

const JWT_SECRET = process.env.JWT_SECRET || 'youngadmk-dev-secret-change-in-prod';

function requireAdmin(allowedRoles = []) {
  return (req, res, next) => {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
    if (!token) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    try {
      const payload = jwt.verify(token, JWT_SECRET);
      if (allowedRoles.length && !allowedRoles.includes(payload.role)) {
        return res.status(403).json({ error: 'Insufficient role permissions' });
      }
      req.admin = payload;
      return next();
    } catch {
      return res.status(401).json({ error: 'Invalid or expired token' });
    }
  };
}

async function logAdminActivity(req, action, targetType = null, targetId = null, details = '') {
  try {
    await db.run(
      'INSERT INTO admin_activity_logs (admin_id, admin_username, action, target_type, target_id, details, ip_address) VALUES ($1, $2, $3, $4, $5, $6, $7)',
      [
        req.admin ? req.admin.id : null,
        req.admin ? req.admin.username : 'system',
        action,
        targetType,
        targetId ? String(targetId) : null,
        details,
        req.ip || ''
      ]
    );
  } catch {
    // Do not block main request on log failure
  }
}

module.exports = { JWT_SECRET, requireAdmin, logAdminActivity };
