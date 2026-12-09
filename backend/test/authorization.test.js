const test = require('node:test');
const assert = require('node:assert/strict');
const User = require('../models/User');
const { requireAdmin, requireRole } = require('../middleware/authorization');

const createResponse = () => ({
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
});

test('new and legacy users resolve to USER by default', () => {
  assert.equal(User.schema.path('role').defaultValue, 'USER');
  assert.deepEqual(User.schema.path('role').enumValues, ['USER', 'ADMIN']);
});

test('admin middleware allows admins and rejects ordinary users', () => {
  let nextCalled = false;
  const allowed = requireAdmin(
    { user: { role: 'ADMIN' } },
    createResponse(),
    () => { nextCalled = true; }
  );
  assert.equal(allowed, undefined);
  assert.equal(nextCalled, true);

  const response = createResponse();
  requireAdmin({ user: { role: 'USER' } }, response, () => {
    assert.fail('A USER must not pass the admin middleware');
  });
  assert.equal(response.statusCode, 403);
  assert.deepEqual(response.body, { error: 'Forbidden' });
});

test('missing role never grants admin access but remains compatible as USER', () => {
  const adminResponse = createResponse();
  requireAdmin({ user: {} }, adminResponse, () => {
    assert.fail('A user without a role must not pass admin middleware');
  });
  assert.equal(adminResponse.statusCode, 403);

  let nextCalled = false;
  requireRole('USER')({ user: {} }, createResponse(), () => {
    nextCalled = true;
  });
  assert.equal(nextCalled, true);
});
