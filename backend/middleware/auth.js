const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { getAccessTokenSecret } = require('../utils/authTokens');

const auth = async (req, res, next) => {
  try {
    const authorization = req.header('Authorization');
    const token = authorization && authorization.startsWith('Bearer ')
      ? authorization.slice(7)
      : null;
    
    if (!token) {
      return res.status(401).json({ error: 'No token provided' });
    }

    const decoded = jwt.verify(token, getAccessTokenSecret());
    if (typeof decoded.userId !== 'string') {
      return res.status(401).json({ error: 'Invalid token' });
    }
    const user = await User.findById(decoded.userId);

    if (!user) {
      return res.status(401).json({ error: 'Invalid token' });
    }
    if (!user.isActive) {
      return res.status(401).json({ error: 'Account is inactive', code: 'ACCOUNT_DISABLED' });
    }

    req.user = user;
    next();
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      return res.status(401).json({ error: 'Token expired', code: 'TOKEN_EXPIRED' });
    }
    if (error.name === 'JsonWebTokenError' || error.name === 'NotBeforeError') {
      return res.status(401).json({ error: 'Invalid token' });
    }
    console.error('Authentication middleware error:', error);
    res.status(500).json({ error: 'Authentication could not be completed' });
  }
};

module.exports = auth; 