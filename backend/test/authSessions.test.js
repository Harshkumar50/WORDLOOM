const test = require('node:test');
const assert = require('node:assert/strict');
const User = require('../models/User');
const RefreshSession = require('../models/RefreshSession');
const { refresh, logout } = require('../controllers/authController');
const { COOKIE_NAME } = require('../config/authCookies');
const { hashRefreshToken } = require('../utils/authTokens');

const createResponse = () => ({
  statusCode: 200,
  body: null,
  cookieValue: null,
  clearedCookie: false,
  status(code) {
    this.statusCode = code;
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

test('reuse of a rotated refresh token revokes its session', async () => {
  const restoreRefreshSession = saveMethods(RefreshSession, ['findOne', 'deleteOne']);
  const token = 'replayed-refresh-token';
  const session = {
    _id: 'session-id',
    tokenHash: 'current-hash',
    previousTokenHashes: [hashRefreshToken(token)]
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
