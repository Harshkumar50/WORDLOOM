const User = require('../models/User');
const Folder = require('../models/Folder');
const RefreshSession = require('../models/RefreshSession');
const {
  REFRESH_IDLE_TTL_MS,
  REFRESH_ABSOLUTE_TTL_MS,
  REFRESH_ROTATION_GRACE_MS,
  MAX_PREVIOUS_TOKEN_HASHES,
  generateAccessToken,
  generateRefreshToken,
  generateRotatedRefreshToken,
  hashRefreshToken
} = require('../utils/authTokens');
const {
  COOKIE_NAME,
  getRefreshCookieOptions
} = require('../config/authCookies');

const publicUser = (user) => ({
  _id: user._id,
  email: user.email,
  role: user.role || 'USER'
});

const setRefreshCookie = (res, token) => {
  res.cookie(COOKIE_NAME, token, getRefreshCookieOptions());
};

const clearRefreshCookie = (res) => {
  const { maxAge, ...options } = getRefreshCookieOptions();
  res.clearCookie(COOKIE_NAME, options);
};

const createRefreshSession = async (user) => {
  const token = generateRefreshToken();
  const now = Date.now();

  await RefreshSession.create({
    userId: user._id,
    tokenHash: hashRefreshToken(token),
    previousTokenHashes: [],
    expiresAt: new Date(now + REFRESH_IDLE_TTL_MS),
    absoluteExpiresAt: new Date(now + REFRESH_ABSOLUTE_TTL_MS)
  });

  return token;
};

const sendAuthenticated = async (user, res, status = 200) => {
  const accessToken = generateAccessToken(user._id);
  const refreshToken = await createRefreshSession(user);
  setRefreshCookie(res, refreshToken);
  res.status(status).json({
    accessToken,
    user: publicUser(user)
  });
};

const register = async (req, res) => {
  try {
    const body = req.body || {};
    const email = typeof body.email === 'string'
      ? body.email.trim().toLowerCase()
      : '';
    const password = body.password;

    if (!email || typeof password !== 'string') {
      return res.status(400).json({ error: 'Email and password are required' });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: 'Enter a valid email address' });
    }
    if (password.length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters' });
    }

    const user = new User({ email, password });
    await user.save();

    await new Folder({
      name: 'My Documents',
      userId: user._id,
      parentId: null,
      isOpen: true
    }).save();

    await sendAuthenticated(user, res, 201);
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ error: 'User already exists' });
    }
    console.error('Registration error:', error);
    res.status(500).json({ error: 'Server error' });
  }
};

const login = async (req, res) => {
  try {
    const body = req.body || {};
    const email = typeof body.email === 'string'
      ? body.email.trim().toLowerCase()
      : '';
    const password = body.password;

    if (!email || typeof password !== 'string' || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    const user = await User.findOne({ email });
    if (!user || !user.isActive || !(await user.comparePassword(password))) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    await sendAuthenticated(user, res);
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Server error' });
  }
};

const refresh = async (req, res) => {
  const token = req.cookies && req.cookies[COOKIE_NAME];
  if (!token) {
    clearRefreshCookie(res);
    return res.status(401).json({ error: 'Refresh session required' });
  }

  try {
    const tokenHash = hashRefreshToken(token);
    const session = await RefreshSession.findOne({
      $or: [{ tokenHash }, { previousTokenHashes: tokenHash }]
    });

    if (!session) {
      clearRefreshCookie(res);
      return res.status(401).json({ error: 'Invalid refresh session' });
    }

    const now = Date.now();
    const wasRotatedRecently = (candidateSession) => {
      if (!candidateSession.lastRotatedAt) return false;
      const age = now - new Date(candidateSession.lastRotatedAt).getTime();
      return age >= 0 && age <= REFRESH_ROTATION_GRACE_MS;
    };

    if (session.expiresAt <= now || session.absoluteExpiresAt <= now) {
      await RefreshSession.deleteOne({ _id: session._id });
      clearRefreshCookie(res);
      return res.status(401).json({ error: 'Refresh session expired' });
    }

    if (session.previousTokenHashes.includes(tokenHash)) {
      if (wasRotatedRecently(session)) {
        return res
          .set('Retry-After', '1')
          .status(409)
          .json({
            error: 'Refresh session rotated; retry with the updated cookie',
            code: 'REFRESH_TOKEN_ROTATED'
          });
      }

      await RefreshSession.deleteOne({ _id: session._id });
      clearRefreshCookie(res);
      return res.status(401).json({
        error: 'Refresh token reuse detected; sign in again',
        code: 'REFRESH_TOKEN_REUSED'
      });
    }

    const user = await User.findById(session.userId);
    if (!user || !user.isActive) {
      await RefreshSession.deleteOne({ _id: session._id });
      clearRefreshCookie(res);
      return res.status(401).json({ error: 'Invalid refresh session' });
    }

    const newToken = generateRotatedRefreshToken(session._id, tokenHash);
    const newTokenHash = hashRefreshToken(newToken);
    const expiresAt = Math.min(now + REFRESH_IDLE_TTL_MS, session.absoluteExpiresAt.getTime());
    const rotatedSession = await RefreshSession.findOneAndUpdate(
      {
        _id: session._id,
        tokenHash,
        expiresAt: { $gt: new Date(now) },
        absoluteExpiresAt: { $gt: new Date(now) }
      },
      {
        $set: {
          tokenHash: newTokenHash,
          expiresAt: new Date(expiresAt),
          lastRotatedAt: new Date(now)
        },
        $push: {
          previousTokenHashes: {
            $each: [tokenHash],
            $slice: -MAX_PREVIOUS_TOKEN_HASHES
          }
        }
      },
      { new: true, runValidators: true }
    );

    if (!rotatedSession) {
      const currentSession = await RefreshSession.findById(session._id);
      if (
        !currentSession ||
        currentSession.tokenHash !== newTokenHash ||
        !wasRotatedRecently(currentSession)
      ) {
        await RefreshSession.deleteOne({ _id: session._id });
        clearRefreshCookie(res);
        return res.status(401).json({
          error: 'Refresh token reuse detected; sign in again',
          code: 'REFRESH_TOKEN_REUSED'
        });
      }
    }

    setRefreshCookie(res, newToken);
    res.json({
      accessToken: generateAccessToken(user._id),
      user: publicUser(user)
    });
  } catch (error) {
    console.error('Refresh session error:', error);
    res.status(500).json({ error: 'Could not refresh session' });
  }
};

const logout = async (req, res) => {
  try {
    const token = req.cookies && req.cookies[COOKIE_NAME];
    if (token) {
      const tokenHash = hashRefreshToken(token);
      await RefreshSession.deleteOne({
        $or: [{ tokenHash }, { previousTokenHashes: tokenHash }]
      });
    }
    clearRefreshCookie(res);
    res.json({ message: 'Logged out successfully' });
  } catch (error) {
    console.error('Logout error:', error);
    clearRefreshCookie(res);
    res.status(500).json({ error: 'Could not log out' });
  }
};

const logoutAll = async (req, res) => {
  try {
    await RefreshSession.deleteMany({ userId: req.user._id });
    clearRefreshCookie(res);
    res.json({ message: 'Logged out from all devices' });
  } catch (error) {
    console.error('Logout all error:', error);
    res.status(500).json({ error: 'Could not log out from all devices' });
  }
};

module.exports = { register, login, refresh, logout, logoutAll };
