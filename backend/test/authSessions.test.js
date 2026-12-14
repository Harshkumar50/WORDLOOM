const test = require('node:test');
const assert = require('node:assert/strict');
const User = require('../models/User');
const RefreshSession = require('../models/RefreshSession');
const { refresh, logout } = require('../controllers/authController');
const { COOKIE_NAME } = require('../config/authCookies');
const {
  generateRotatedRefreshToken,
  hashRefreshToken
} = require('../utils/authTokens');

const createResponse = () => ({
  statusCode: 200,
  body: null,
  cookieValue: null,
  clearedCookie: false,
  status(code) {
    this.statusCode = code;
    return this;
  },
  set(name, value) {
    this.headerName = name;
    this.headerValue = value;
    return this;
  },
  json(body) {
    this.body = body;
    return this;
  },
  cookie(name, value) {
    assert.equal(name, COOKIE_NAME);
    this.cookieValue = value;
    return this;
  },
  clearCookie(name) {
    assert.equal(name, COOKIE_NAME);
    this.clearedCookie = true;
    return this;
  }
});

const saveMethods = (model, names) => {
  const originals = Object.fromEntries(names.map((name) => [name, model[name]]));
  return () => {
    for (const [name, method] of Object.entries(originals)) {
      model[name] = method;
    }
  };
};

test('refresh rotates the cookie and never returns the refresh token in JSON', async () => {
  const restoreRefreshSession = saveMethods(RefreshSession, ['findOne', 'findOneAndUpdate']);
  const restoreUser = saveMethods(User, ['findById']);
  const previousSecret = process.env.JWT_ACCESS_SECRET;
  const oldToken = 'old-refresh-token';
  const now = Date.now();
  const session = {
    _id: 'session-id',
    userId: 'user-id',
    tokenHash: hashRefreshToken(oldToken),
    previousTokenHashes: [],
    expiresAt: new Date(now + 60_000),
    absoluteExpiresAt: new Date(now + 60_000)
  };
  process.env.JWT_ACCESS_SECRET = 'test-secret-with-more-than-thirty-two-bytes';
  RefreshSession.findOne = async () => session;
  RefreshSession.findOneAndUpdate = async (_filter, update) => {
    assert.equal(update.$set.tokenHash !== session.tokenHash, true);
    assert.deepEqual(update.$push.previousTokenHashes.$each, [session.tokenHash]);
    return session;
  };
  User.findById = async () => ({
    _id: 'user-id',
    email: 'user@example.com',
    role: 'USER',
    isActive: true
  });
  const response = createResponse();

  try {
    await refresh({ cookies: { [COOKIE_NAME]: oldToken } }, response);
    assert.equal(response.statusCode, 200);
    assert.ok(response.cookieValue);
    assert.notEqual(response.cookieValue, oldToken);
    assert.equal(response.body.user.role, 'USER');
    assert.equal(Object.prototype.hasOwnProperty.call(response.body, 'refreshToken'), false);
  } finally {
    restoreRefreshSession();
    restoreUser();
    if (previousSecret === undefined) delete process.env.JWT_ACCESS_SECRET;
    else process.env.JWT_ACCESS_SECRET = previousSecret;
  }
});

test('simultaneous refresh requests receive the same rotated token without revoking the session', async () => {
  const restoreRefreshSession = saveMethods(RefreshSession, [
    'findOne',
    'findOneAndUpdate',
    'findById',
    'deleteOne'
  ]);
  const restoreUser = saveMethods(User, ['findById']);
  const previousSecret = process.env.JWT_ACCESS_SECRET;
  const oldToken = 'simultaneous-refresh-token';
  const now = Date.now();
  const session = {
    _id: 'session-id',
    userId: 'user-id',
    tokenHash: hashRefreshToken(oldToken),
    previousTokenHashes: [],
    expiresAt: new Date(now + 60_000),
    absoluteExpiresAt: new Date(now + 60_000)
  };
  const originalHash = session.tokenHash;
  let findCount = 0;
  let releaseFinds;
  const bothFinds = new Promise((resolve) => { releaseFinds = resolve; });
  let updateCount = 0;
  let deleted = false;
  process.env.JWT_ACCESS_SECRET = 'test-secret-with-more-than-thirty-two-bytes';
  RefreshSession.findOne = async () => {
    findCount += 1;
    if (findCount === 2) releaseFinds();
    await bothFinds;
    return {
      ...session,
      tokenHash: originalHash,
      previousTokenHashes: [],
      expiresAt: new Date(now + 60_000),
      absoluteExpiresAt: new Date(now + 60_000)
    };
  };
  RefreshSession.findOneAndUpdate = async (_filter, update) => {
    updateCount += 1;
    if (updateCount > 1) return null;
    session.tokenHash = update.$set.tokenHash;
    session.lastRotatedAt = update.$set.lastRotatedAt;
    session.expiresAt = update.$set.expiresAt;
    session.previousTokenHashes.push(...update.$push.previousTokenHashes.$each);
    return session;
  };
  RefreshSession.findById = async () => session;
  RefreshSession.deleteOne = async () => { deleted = true; };
  User.findById = async () => ({
    _id: 'user-id',
    email: 'user@example.com',
    role: 'USER',
    isActive: true
  });
  const firstResponse = createResponse();
  const secondResponse = createResponse();

  try {
    await Promise.all([
      refresh({ cookies: { [COOKIE_NAME]: oldToken } }, firstResponse),
      refresh({ cookies: { [COOKIE_NAME]: oldToken } }, secondResponse)
    ]);

    const expectedToken = generateRotatedRefreshToken('session-id', originalHash);
    assert.equal(firstResponse.statusCode, 200);
    assert.equal(secondResponse.statusCode, 200);
    assert.equal(firstResponse.cookieValue, expectedToken);
    assert.equal(secondResponse.cookieValue, expectedToken);
    assert.equal(deleted, false);
  } finally {
    restoreRefreshSession();
    restoreUser();
    if (previousSecret === undefined) delete process.env.JWT_ACCESS_SECRET;
    else process.env.JWT_ACCESS_SECRET = previousSecret;
  }
});

test('a stale refresh request during the concurrency grace cannot mint a token or revoke the session', async () => {
  const restoreRefreshSession = saveMethods(RefreshSession, ['findOne', 'deleteOne']);
  const restoreUser = saveMethods(User, ['findById']);
  const previousSecret = process.env.JWT_ACCESS_SECRET;
  const oldToken = 'late-concurrent-refresh-token';
  const oldTokenHash = hashRefreshToken(oldToken);
  process.env.JWT_ACCESS_SECRET = 'test-secret-with-more-than-thirty-two-bytes';
  const replacementToken = generateRotatedRefreshToken('session-id', oldTokenHash);
  const session = {
    _id: 'session-id',
    userId: 'user-id',
    tokenHash: hashRefreshToken(replacementToken),
    previousTokenHashes: [oldTokenHash],
    lastRotatedAt: new Date(),
    expiresAt: new Date(Date.now() + 60_000),
    absoluteExpiresAt: new Date(Date.now() + 60_000)
  };
  let deleted = false;
  RefreshSession.findOne = async () => session;
  RefreshSession.deleteOne = async () => { deleted = true; };
  User.findById = async () => ({
    _id: 'user-id',
    email: 'user@example.com',
    role: 'USER',
    isActive: true
  });
  const response = createResponse();

  try {
    await refresh({ cookies: { [COOKIE_NAME]: oldToken } }, response);
    assert.equal(response.statusCode, 409);
    assert.equal(response.body.code, 'REFRESH_TOKEN_ROTATED');
    assert.equal(response.headerName, 'Retry-After');
    assert.equal(response.headerValue, '1');
    assert.equal(response.cookieValue, null);
    assert.equal(deleted, false);
  } finally {
    restoreRefreshSession();
    restoreUser();
    if (previousSecret === undefined) delete process.env.JWT_ACCESS_SECRET;
    else process.env.JWT_ACCESS_SECRET = previousSecret;
  }
});

test('reuse of a rotated refresh token revokes its session', async () => {
  const restoreRefreshSession = saveMethods(RefreshSession, ['findOne', 'deleteOne']);
  const previousSecret = process.env.JWT_ACCESS_SECRET;
  process.env.JWT_ACCESS_SECRET = 'test-secret-with-more-than-thirty-two-bytes';
  const token = 'replayed-refresh-token';
  const session = {
    _id: 'session-id',
    tokenHash: 'current-hash',
    previousTokenHashes: [hashRefreshToken(token)],
    lastRotatedAt: new Date(Date.now() - 60_000),
    expiresAt: new Date(Date.now() + 60_000),
    absoluteExpiresAt: new Date(Date.now() + 60_000)
  };
  let deleted = false;
  RefreshSession.findOne = async () => session;
  RefreshSession.deleteOne = async (filter) => {
    assert.equal(filter._id, session._id);
    deleted = true;
  };
  const response = createResponse();

  try {
    await refresh({ cookies: { [COOKIE_NAME]: token } }, response);
    assert.equal(response.statusCode, 401);
    assert.equal(response.body.code, 'REFRESH_TOKEN_REUSED');
    assert.equal(response.clearedCookie, true);
    assert.equal(deleted, true);
  } finally {
    restoreRefreshSession();
    if (previousSecret === undefined) delete process.env.JWT_ACCESS_SECRET;
    else process.env.JWT_ACCESS_SECRET = previousSecret;
  }
});

test('logout revokes the cookie-backed session idempotently', async () => {
  const restoreRefreshSession = saveMethods(RefreshSession, ['deleteOne']);
  let deletedFilter;
  RefreshSession.deleteOne = async (filter) => { deletedFilter = filter; };
  const response = createResponse();
  const token = 'logout-refresh-token';

  try {
    await logout({ cookies: { [COOKIE_NAME]: token } }, response);
    assert.deepEqual(deletedFilter.$or, [
      { tokenHash: hashRefreshToken(token) },
      { previousTokenHashes: hashRefreshToken(token) }
    ]);
    assert.equal(response.clearedCookie, true);
    assert.equal(response.statusCode, 200);
  } finally {
    restoreRefreshSession();
  }
});
