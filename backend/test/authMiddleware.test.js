const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const auth = require('../middleware/auth');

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

test('expired access tokens return the refreshable expiration code', async () => {
  const previousSecret = process.env.JWT_ACCESS_SECRET;
  process.env.JWT_ACCESS_SECRET = 'test-secret-with-more-than-thirty-two-bytes';
  const token = jwt.sign(
    { userId: '507f1f77bcf86cd799439011' },
    process.env.JWT_ACCESS_SECRET,
    { expiresIn: -1 }
  );
  const response = createResponse();

  try {
    await auth({ header: () => `Bearer ${token}` }, response, () => {
      assert.fail('Expired access tokens must not authenticate');
    });
    assert.equal(response.statusCode, 401);
    assert.equal(response.body.code, 'TOKEN_EXPIRED');
  } finally {
    if (previousSecret === undefined) delete process.env.JWT_ACCESS_SECRET;
    else process.env.JWT_ACCESS_SECRET = previousSecret;
  }
});

test('malformed access tokens are rejected as unauthorized', async () => {
  const previousSecret = process.env.JWT_ACCESS_SECRET;
  process.env.JWT_ACCESS_SECRET = 'test-secret-with-more-than-thirty-two-bytes';
  const response = createResponse();

  try {
    await auth({ header: () => 'Bearer not-a-jwt' }, response, () => {
      assert.fail('Malformed tokens must not authenticate');
    });
    assert.equal(response.statusCode, 401);
    assert.deepEqual(response.body, { error: 'Invalid token' });
  } finally {
    if (previousSecret === undefined) delete process.env.JWT_ACCESS_SECRET;
    else process.env.JWT_ACCESS_SECRET = previousSecret;
  }
});
