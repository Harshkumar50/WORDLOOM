const COOKIE_NAME = 'wordloom_refresh';
const COOKIE_PATH = '/api/auth';

const getRefreshCookieOptions = () => {
  const sameSite = (process.env.AUTH_COOKIE_SAME_SITE || 'lax').toLowerCase();
  if (!['strict', 'lax', 'none'].includes(sameSite)) {
    throw new Error('AUTH_COOKIE_SAME_SITE must be strict, lax, or none.');
  }

  const secure = process.env.NODE_ENV === 'production' || sameSite === 'none';
  return {
    httpOnly: true,
    secure,
    sameSite,
    path: COOKIE_PATH,
    maxAge: 7 * 24 * 60 * 60 * 1000
  };
};

const getAllowedOrigins = () => {
  const configuredOrigins = process.env.ALLOWED_ORIGINS;
  if (configuredOrigins) {
    return configuredOrigins.split(',').map((origin) => origin.trim()).filter(Boolean);
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error('ALLOWED_ORIGINS must be configured in production.');
  }

  return [
    'http://localhost:5173',
    'http://127.0.0.1:5173',
    'http://localhost:4173',
    'http://127.0.0.1:4173'
  ];
};

const requireTrustedOrigin = (req, res, next) => {
  const origin = req.get('origin');
  const csrfHeader = req.get('x-csrf-protection');
  const allowedOrigins = getAllowedOrigins();

  if (!origin || !allowedOrigins.includes(origin) || csrfHeader !== '1') {
    return res.status(403).json({ error: 'Request origin could not be verified' });
  }

  next();
};

module.exports = {
  COOKIE_NAME,
  getRefreshCookieOptions,
  getAllowedOrigins,
  requireTrustedOrigin
};
