const crypto = require('crypto');
const jwt = require('jsonwebtoken');

const ACCESS_TOKEN_TTL = '15m';
const REFRESH_IDLE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const REFRESH_ABSOLUTE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const REFRESH_ROTATION_GRACE_MS = 30 * 1000;
const MAX_PREVIOUS_TOKEN_HASHES = 20;

const getAccessTokenSecret = () => {
  const secret = process.env.JWT_ACCESS_SECRET;
  if (!secret || Buffer.byteLength(secret) < 32 || secret.startsWith('replace-with-')) {
    throw new Error('JWT_ACCESS_SECRET must be a non-placeholder value of at least 32 bytes.');
  }
  return secret;
};

const generateAccessToken = (userId) => jwt.sign(
  { userId: userId.toString() },
  getAccessTokenSecret(),
  { expiresIn: ACCESS_TOKEN_TTL }
);

const generateRefreshToken = () => crypto.randomBytes(32).toString('base64url');

const generateRotatedRefreshToken = (sessionId, previousTokenHash) => crypto
  .createHmac('sha256', getAccessTokenSecret())
  .update(`${sessionId}:${previousTokenHash}`)
  .digest('base64url');

const hashRefreshToken = (token) => crypto
  .createHash('sha256')
  .update(token)
  .digest('hex');

module.exports = {
  ACCESS_TOKEN_TTL,
  REFRESH_IDLE_TTL_MS,
  REFRESH_ABSOLUTE_TTL_MS,
  REFRESH_ROTATION_GRACE_MS,
  MAX_PREVIOUS_TOKEN_HASHES,
  getAccessTokenSecret,
  generateAccessToken,
  generateRefreshToken,
  generateRotatedRefreshToken,
  hashRefreshToken
};
