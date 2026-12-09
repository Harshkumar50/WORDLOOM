const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');

process.env.NODE_ENV = 'test';
process.env.JWT_ACCESS_SECRET = 'test-secret-with-more-than-thirty-two-bytes';
process.env.ALLOWED_ORIGINS = 'http://localhost:5173';
process.env.TRUST_PROXY = '1';

const app = require('../app');
const User = require('../models/User');
assert.equal(app.get('trust proxy'), 1);

const userIds = {
  user: '507f1f77bcf86cd799439011',
  admin: '507f1f77bcf86cd799439012',
  inactive: '507f1f77bcf86cd799439013'
};

const restoreFindById = User.findById;
User.findById = async (id) => {
  if (id === userIds.user) return { _id: id, role: 'USER', isActive: true };
  if (id === userIds.admin) return { _id: id, role: 'ADMIN', isActive: true };
  if (id === userIds.inactive) return { _id: id, role: 'ADMIN', isActive: false };
  return null;
};

let server;
let baseUrl;
test.before(async () => {
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
  User.findById = restoreFindById;
  await new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  });
});

const tokenFor = (userId) => jwt.sign({ userId }, process.env.JWT_ACCESS_SECRET, { expiresIn: '5m' });

test('health stays live while readiness requires a MongoDB connection', async () => {
  const health = await fetch(`${baseUrl}/api/health`);
  assert.equal(health.status, 200);
  assert.equal((await health.json()).status, 'ok');

  const readiness = await fetch(`${baseUrl}/api/ready`);
  assert.equal(readiness.status, 503);
  assert.equal((await readiness.json()).status, 'not_ready');
});

test('admin endpoints reject missing and invalid credentials', async () => {
  const missing = await fetch(`${baseUrl}/api/admin/dashboard`);
  assert.equal(missing.status, 401);

  const invalid = await fetch(`${baseUrl}/api/admin/dashboard`, {
    headers: { Authorization: 'Bearer invalid-token' }
  });
  assert.equal(invalid.status, 401);
});

test('admin endpoints reject USER and inactive accounts', async () => {
  const userResponse = await fetch(`${baseUrl}/api/admin/dashboard`, {
    headers: { Authorization: `Bearer ${tokenFor(userIds.user)}` }
  });
  assert.equal(userResponse.status, 403);

  const inactiveResponse = await fetch(`${baseUrl}/api/admin/dashboard`, {
    headers: { Authorization: `Bearer ${tokenFor(userIds.inactive)}` }
  });
  assert.equal(inactiveResponse.status, 401);
  assert.equal((await inactiveResponse.json()).code, 'ACCOUNT_DISABLED');
});

test('ADMIN passes the shared admin guard for all mounted admin paths', async () => {
  const response = await fetch(`${baseUrl}/api/admin/not-a-route`, {
    headers: { Authorization: `Bearer ${tokenFor(userIds.admin)}` }
  });
  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), { error: 'Not found' });
});

test('bookmark endpoints reject unauthenticated callers', async () => {
  const response = await fetch(`${baseUrl}/api/bookmarks`);
  assert.equal(response.status, 401);
});
