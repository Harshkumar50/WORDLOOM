const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const {
  ACCESS_TOKEN_TTL,
  generateAccessToken,
  generateRotatedRefreshToken,
  generateRefreshToken,
  hashRefreshToken
} = require('../utils/authTokens');
const {
  getAllowedOrigins,
  getRefreshCookieOptions,
  requireTrustedOrigin
} = require('../config/authCookies');

test('access tokens are short-lived and signed with the configured access secret', () => {
  const previousSecret = process.env.JWT_ACCESS_SECRET;
  process.env.JWT_ACCESS_SECRET = 'test-secret-with-more-than-thirty-two-bytes';

  try {
    const token = generateAccessToken('user-123');
    const payload = jwt.verify(token, process.env.JWT_ACCESS_SECRET);
    assert.equal(payload.userId, 'user-123');
    assert.equal(payload.exp - payload.iat, 15 * 60);
    assert.equal(ACCESS_TOKEN_TTL, '15m');
  } finally {
    if (previousSecret === undefined) {
      delete process.env.JWT_ACCESS_SECRET;
    } else {
      process.env.JWT_ACCESS_SECRET = previousSecret;
    }
  }
});

test('access tokens reject the documented placeholder secret', () => {
  const previousSecret = process.env.JWT_ACCESS_SECRET;
  process.env.JWT_ACCESS_SECRET = 'replace-with-at-least-64-random-hex-characters';

  try {
    assert.throws(() => generateAccessToken('user-123'), /non-placeholder value/);
  } finally {
    if (previousSecret === undefined) {
      delete process.env.JWT_ACCESS_SECRET;
    } else {
      process.env.JWT_ACCESS_SECRET = previousSecret;
    }
  }
});

test('refresh tokens are opaque and only their hash is persisted', () => {
  const token = generateRefreshToken();
  assert.equal(token.length, 43);
  assert.match(hashRefreshToken(token), /^[a-f0-9]{64}$/);
  assert.notEqual(hashRefreshToken(token), token);
});

test('concurrent rotations deterministically produce the same opaque replacement token', () => {
  const previousSecret = process.env.JWT_ACCESS_SECRET;
  process.env.JWT_ACCESS_SECRET = 'test-secret-with-more-than-thirty-two-bytes';

  try {
    const token = generateRotatedRefreshToken('session-id', 'previous-token-hash');
    assert.equal(token, generateRotatedRefreshToken('session-id', 'previous-token-hash'));
    assert.equal(token.length, 43);
    assert.notEqual(token, 'previous-token-hash');
  } finally {
    if (previousSecret === undefined) delete process.env.JWT_ACCESS_SECRET;
    else process.env.JWT_ACCESS_SECRET = previousSecret;
  }
});

test('refresh cookie is HttpOnly and SameSite; production cookies require Secure', () => {
  const previousEnvironment = process.env.NODE_ENV;
  const previousSameSite = process.env.AUTH_COOKIE_SAME_SITE;
  process.env.NODE_ENV = 'production';
  process.env.AUTH_COOKIE_SAME_SITE = 'strict';

  try {
    const options = getRefreshCookieOptions();
    assert.equal(options.httpOnly, true);
    assert.equal(options.secure, true);
    assert.equal(options.sameSite, 'strict');
    assert.equal(options.path, '/api/auth');
  } finally {
    if (previousEnvironment === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousEnvironment;
    if (previousSameSite === undefined) delete process.env.AUTH_COOKIE_SAME_SITE;
    else process.env.AUTH_COOKIE_SAME_SITE = previousSameSite;
  }
});

test('cookie-backed authentication rejects untrusted or headerless requests', () => {
  const previousEnvironment = process.env.NODE_ENV;
  const previousOrigins = process.env.ALLOWED_ORIGINS;
  process.env.NODE_ENV = 'test';
  process.env.ALLOWED_ORIGINS = 'https://wordloom.example';
  const response = {
    statusCode: null,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    }
  };
  let nextCalled = false;

  try {
    requireTrustedOrigin({
      get: (name) => name === 'origin' ? 'https://evil.example' : '1'
    }, response, () => { nextCalled = true; });
    assert.equal(response.statusCode, 403);
    assert.equal(nextCalled, false);

    const accepted = {
      get: (name) => name === 'origin' ? 'https://wordloom.example' : '1'
    };
    requireTrustedOrigin(accepted, response, () => { nextCalled = true; });
    assert.equal(nextCalled, true);
  } finally {
    if (previousEnvironment === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousEnvironment;
    if (previousOrigins === undefined) delete process.env.ALLOWED_ORIGINS;
    else process.env.ALLOWED_ORIGINS = previousOrigins;
  }
});

test('production requires an explicit exact-origin CORS allowlist', () => {
  const previousEnvironment = process.env.NODE_ENV;
  const previousOrigins = process.env.ALLOWED_ORIGINS;
  process.env.NODE_ENV = 'production';
  delete process.env.ALLOWED_ORIGINS;

  try {
    assert.throws(() => getAllowedOrigins(), /ALLOWED_ORIGINS must be configured/);
    process.env.ALLOWED_ORIGINS = 'https://frontend.example,https://preview.example';
    assert.deepEqual(getAllowedOrigins(), [
      'https://frontend.example',
      'https://preview.example'
    ]);
  } finally {
    if (previousEnvironment === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousEnvironment;
    if (previousOrigins === undefined) delete process.env.ALLOWED_ORIGINS;
    else process.env.ALLOWED_ORIGINS = previousOrigins;
  }
});
