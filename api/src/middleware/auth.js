const { verifyToken } = require('../utils/jwt');

/**
 * Verifies the JWT and attaches the decoded claims to req.user.
 * Role-based access control is NEVER trusted from the client beyond this
 * point - every downstream route re-checks req.user.role server-side.
 */
function authenticate(req, res, next) {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) {
    return res.status(401).json({ error: 'Missing or malformed Authorization header' });
  }
  try {
    req.user = verifyToken(token);
    return next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

/**
 * Returns middleware that only allows the given roles through.
 * Usage: requireRole('operator', 'admin')
 */
function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Not authenticated' });
    }
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ error: `Role '${req.user.role}' is not permitted to access this resource` });
    }
    return next();
  };
}

/**
 * Restricts household/agent roles to their own site_id, regardless of what
 * :siteId is requested in the URL. Operator/regulator/investor/admin are
 * considered portfolio-wide and pass through unscoped (application-level
 * queries still filter by role elsewhere as needed).
 */
function enforceSiteScope(req, res, next) {
  const scopedRoles = ['household', 'agent'];
  if (scopedRoles.includes(req.user.role)) {
    const requestedSiteId = req.params.siteId;
    if (requestedSiteId && req.user.site_id && requestedSiteId !== req.user.site_id) {
      return res.status(403).json({ error: 'Cannot access another site\'s data' });
    }
  }
  return next();
}

module.exports = { authenticate, requireRole, enforceSiteScope };
