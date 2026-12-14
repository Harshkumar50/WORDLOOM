const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const mongoose = require('mongoose');

process.env.NODE_ENV = 'test';
process.env.JWT_ACCESS_SECRET = 'test-secret-with-more-than-thirty-two-bytes';
process.env.ALLOWED_ORIGINS = 'https://frontend.example';
delete process.env.VERCEL;

const app = require('../app');
const Blog = require('../models/Blog');
const Folder = require('../models/Folder');
const RefreshSession = require('../models/RefreshSession');
const User = require('../models/User');
const { getMongoUri } = require('../config/database');
const serverlessApp = require('../server');

const origin = 'https://frontend.example';
const replacedMethods = [];
let server;
let baseUrl;

const replaceMethod = (object, name, replacement) => {
  const original = object[name];
  object[name] = replacement;
  replacedMethods.push(() => { object[name] = original; });
};

test.before(async () => {
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
  while (replacedMethods.length) replacedMethods.pop()();
  await new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  });
});

test('credentialed auth preflights allow configured origins and reject unknown origins', async () => {
  const allowed = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'OPTIONS',
    headers: {
      Origin: origin,
      'Access-Control-Request-Method': 'POST',
      'Access-Control-Request-Headers': 'authorization,content-type,x-csrf-protection'
    }
  });

  assert.equal(allowed.status, 204);
  assert.equal(allowed.headers.get('access-control-allow-origin'), origin);
  assert.equal(allowed.headers.get('access-control-allow-credentials'), 'true');
  assert.match(allowed.headers.get('access-control-expose-headers'), /retry-after/i);
  assert.match(allowed.headers.get('access-control-allow-methods'), /POST/i);
  assert.match(allowed.headers.get('access-control-allow-headers'), /authorization/i);
  assert.match(allowed.headers.get('access-control-allow-headers'), /x-csrf-protection/i);

  const rejected = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'OPTIONS',
    headers: {
      Origin: 'https://untrusted.example',
      'Access-Control-Request-Method': 'POST'
    }
  });

  assert.equal(rejected.status, 403);
  assert.equal(rejected.headers.get('access-control-allow-origin'), null);
});

test('Vercel rewrites frontend API paths to the deployed backend without changing Docker routing', () => {
  const frontendConfig = JSON.parse(fs.readFileSync(
    path.join(__dirname, '..', '..', 'frontend', 'vercel.json'),
    'utf8'
  ));
  const backendConfig = JSON.parse(fs.readFileSync(
    path.join(__dirname, '..', 'vercel.json'),
    'utf8'
  ));
  const rewrites = frontendConfig.rewrites;

  assert.ok(rewrites.some((rewrite) =>
    rewrite.source === '/api/:path*' &&
    rewrite.destination === 'https://wordloom-beryl.vercel.app/api/:path*'
  ));
  assert.ok(rewrites.some((rewrite) =>
    rewrite.source === '/api' &&
    rewrite.destination === 'https://wordloom-beryl.vercel.app/api'
  ));
  assert.ok(backendConfig.routes.some((route) =>
    route.src === '/(.*)' && route.dest === 'server.js'
  ));
  assert.equal(serverlessApp, app);
  assert.equal(typeof serverlessApp, 'function');
  assert.match(
    fs.readFileSync(path.join(__dirname, '..', '..', 'frontend', 'nginx.conf'), 'utf8'),
    /location\s+\/api\/\s*\{[\s\S]*proxy_pass\s+http:\/\/backend:5000;/
  );
});

test('public blog API and Vercel request path establish MongoDB connectivity', async () => {
  let connectUri;
  let aggregationPipeline;
  const expectedBlogs = [{ _id: 'public-blog', title: 'Public blog' }];
  const previousVercel = process.env.VERCEL;
  const previousMongoUri = process.env.MONGODB_URI;
  const originalConnect = mongoose.connect;
  const originalAggregate = Blog.aggregate;
  const originalCountDocuments = Blog.countDocuments;

  process.env.VERCEL = '1';
  process.env.MONGODB_URI = 'mongodb://configured.example/wordloom';
  mongoose.connect = async (uri) => {
    connectUri = uri;
    return mongoose;
  };
  Blog.aggregate = async (pipeline) => {
    aggregationPipeline = pipeline;
    return expectedBlogs;
  };
  Blog.countDocuments = async (query) => {
    assert.deepEqual(query, { status: 'published' });
    return expectedBlogs.length;
  };

  try {
    const response = await fetch(`${baseUrl}/api/blogs/public`, {
      headers: { Origin: origin }
    });
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.equal(connectUri, process.env.MONGODB_URI);
    assert.equal(aggregationPipeline[0].$match.status, 'published');
    assert.deepEqual(body.blogs, expectedBlogs);
    assert.equal(body.total, 1);
  } finally {
    mongoose.connect = originalConnect;
    Blog.aggregate = originalAggregate;
    Blog.countDocuments = originalCountDocuments;
    if (previousVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = previousVercel;
    if (previousMongoUri === undefined) delete process.env.MONGODB_URI;
    else process.env.MONGODB_URI = previousMongoUri;
  }
});

test('Vercel API requests return an explicit 503 when MongoDB cannot connect', async () => {
  const previousVercel = process.env.VERCEL;
  const previousMongoUri = process.env.MONGODB_URI;
  const originalConnect = mongoose.connect;
  process.env.VERCEL = '1';
  process.env.MONGODB_URI = 'mongodb://unavailable.example/wordloom';
  mongoose.connect = async () => {
    throw new Error('database unavailable');
  };

  try {
    const response = await fetch(`${baseUrl}/api/blogs/public`, {
      headers: { Origin: origin }
    });
    const body = await response.json();

    assert.equal(response.status, 503);
    assert.equal(body.status, 'not_ready');
    assert.equal(body.database, 'disconnected');
  } finally {
    mongoose.connect = originalConnect;
    if (previousVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = previousVercel;
    if (previousMongoUri === undefined) delete process.env.MONGODB_URI;
    else process.env.MONGODB_URI = previousMongoUri;
  }
});

test('registration, login, refresh, and logout work through credentialed HTTP routes', async () => {
  let registeredUser;
  let activeSession;
  let folderCreated = false;
  let sessionRevoked = false;

  replaceMethod(User.prototype, 'save', async function save() {
    this.role = 'USER';
    this.isActive = true;
    registeredUser = this;
    return this;
  });
  replaceMethod(User.prototype, 'comparePassword', async function comparePassword(password) {
    return password === 'password123';
  });
  replaceMethod(User, 'findOne', async () => registeredUser);
  replaceMethod(User, 'findById', async () => registeredUser);
  replaceMethod(Folder.prototype, 'save', async function save() {
    folderCreated = this.name === 'My Documents';
    return this;
  });
  replaceMethod(RefreshSession, 'create', async (session) => {
    activeSession = {
      ...session,
      _id: 'session-id',
      previousTokenHashes: [],
      lastRotatedAt: undefined
    };
    return activeSession;
  });
  replaceMethod(RefreshSession, 'findOne', async () => activeSession);
  replaceMethod(RefreshSession, 'findOneAndUpdate', async (_filter, update) => {
    Object.assign(activeSession, update.$set);
    activeSession.previousTokenHashes.push(...update.$push.previousTokenHashes.$each);
    return activeSession;
  });
  replaceMethod(RefreshSession, 'deleteOne', async () => {
    sessionRevoked = true;
    activeSession = null;
  });

  const postAuth = (endpoint, body, cookie) => fetch(`${baseUrl}/api/auth/${endpoint}`, {
    method: 'POST',
    headers: {
      Origin: origin,
      'Content-Type': 'application/json',
      'X-CSRF-Protection': '1',
      ...(cookie ? { Cookie: cookie } : {})
    },
    body: body === undefined ? undefined : JSON.stringify(body)
  });

  const registerResponse = await postAuth('register', {
    email: 'User@Example.com',
    password: 'password123'
  });
  const registerBody = await registerResponse.json();
  const initialCookie = registerResponse.headers.get('set-cookie').split(';', 1)[0];

  assert.equal(registerResponse.status, 201);
  assert.equal(registerBody.user.email, 'user@example.com');
  assert.equal(registerResponse.headers.get('access-control-allow-origin'), origin);
  assert.equal(registerResponse.headers.get('access-control-allow-credentials'), 'true');
  assert.equal(folderCreated, true);
  assert.ok(initialCookie.startsWith('wordloom_refresh='));

  const loginResponse = await postAuth('login', {
    email: 'user@example.com',
    password: 'password123'
  });
  assert.equal(loginResponse.status, 200);
  assert.ok((await loginResponse.json()).accessToken);

  const refreshResponse = await postAuth('refresh', undefined, initialCookie);
  const refreshBody = await refreshResponse.json();
  const rotatedCookie = refreshResponse.headers.get('set-cookie').split(';', 1)[0];
  assert.equal(refreshResponse.status, 200);
  assert.ok(refreshBody.accessToken);
  assert.notEqual(rotatedCookie, initialCookie);

  const logoutResponse = await postAuth('logout', undefined, rotatedCookie);
  assert.equal(logoutResponse.status, 200);
  assert.equal(sessionRevoked, true);
});

test('production MongoDB configuration has no localhost fallback', () => {
  const previousEnvironment = process.env.NODE_ENV;
  const previousVercel = process.env.VERCEL;
  const previousMongoUri = process.env.MONGODB_URI;
  process.env.NODE_ENV = 'production';
  process.env.VERCEL = '1';
  delete process.env.MONGODB_URI;

  try {
    assert.throws(() => getMongoUri(), /MONGODB_URI must be configured/);
    process.env.MONGODB_URI = 'mongodb+srv://cluster.example/wordloom';
    assert.equal(getMongoUri(), process.env.MONGODB_URI);
  } finally {
    if (previousEnvironment === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousEnvironment;
    if (previousVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = previousVercel;
    if (previousMongoUri === undefined) delete process.env.MONGODB_URI;
    else process.env.MONGODB_URI = previousMongoUri;
  }
});
