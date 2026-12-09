const requireRole = (...allowedRoles) => (req, res, next) => {
  if (!req.user || !allowedRoles.includes(req.user.role || 'USER')) {
    return res.status(403).json({ error: 'Forbidden' });
  }

  next();
};

module.exports = {
  requireRole,
  requireAdmin: requireRole('ADMIN')
};
