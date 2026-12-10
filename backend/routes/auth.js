const express = require('express');
const { rateLimit } = require('express-rate-limit');
const { register, login, refresh, logout, logoutAll } = require('../controllers/authController');
const auth = require('../middleware/auth');
const { requireTrustedOrigin } = require('../config/authCookies');

const router = express.Router();
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts. Try again later.' }
});

// POST /api/auth/register
router.post('/register', requireTrustedOrigin, loginLimiter, register);

// POST /api/auth/login
router.post('/login', requireTrustedOrigin, loginLimiter, login);

// POST /api/auth/refresh
router.post('/refresh', requireTrustedOrigin, refresh);

// POST /api/auth/logout
router.post('/logout', requireTrustedOrigin, logout);

// POST /api/auth/logout-all
router.post('/logout-all', requireTrustedOrigin, auth, logoutAll);

module.exports = router; 