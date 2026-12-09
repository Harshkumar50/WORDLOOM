const test = require('node:test');
const assert = require('node:assert/strict');
const User = require('../models/User');
const Blog = require('../models/Blog');
const Bookmark = require('../models/Bookmark');
const ActivityLog = require('../models/ActivityLog');
const RefreshSession = require('../models/RefreshSession');
const {
  updateUserRole,
  updateUserStatus,
  moderateBlog
} = require('../controllers/adminController');

const createResponse = () => ({
  statusCode: 200,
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

const replaceMethod = (object, name, replacement) => {
  const original = object[name];
  object[name] = replacement;
  return () => { object[name] = original; };
};

const selfId = '507f1f77bcf86cd799439011';
const adminId = '507f1f77bcf86cd799439012';

test('admin role endpoint rejects changing the actor role', async () => {
  const response = createResponse();
  await updateUserRole({
    params: { id: selfId.toUpperCase() },
    body: { role: 'USER' },
    user: { _id: selfId }
  }, response);
  assert.equal(response.statusCode, 400);
});

test('the last active admin cannot be demoted', async () => {
  const restoreFind = replaceMethod(User, 'findById', async () => ({
    _id: '507f1f77bcf86cd799439012',
    role: 'ADMIN',
    isActive: true
  }));
  const restoreCount = replaceMethod(User, 'countDocuments', async () => 1);
  const response = createResponse();

  try {
    await updateUserRole({
      params: { id: '507f1f77bcf86cd799439012' },
      body: { role: 'USER' },
      user: { _id: selfId }
    }, response);
    assert.equal(response.statusCode, 409);
    assert.match(response.body.error, /last active admin/i);
  } finally {
    restoreFind();
    restoreCount();
  }
});

test('an admin cannot deactivate their own account', async () => {
  const response = createResponse();
  await updateUserStatus({
    params: { id: selfId.toUpperCase() },
    body: { isActive: false },
    user: { _id: selfId }
  }, response);
  assert.equal(response.statusCode, 400);
});

test('admin role assignment updates only the selected account and records activity', async () => {
  const restoreFind = replaceMethod(User, 'findById', async () => ({
    _id: adminId,
    email: 'member@example.com',
    role: 'USER',
    isActive: true
  }));
  let update;
  const restoreUpdate = replaceMethod(User, 'findOneAndUpdate', (filter, patch) => {
    update = { filter, patch };
    return { select: async () => ({ _id: adminId, email: 'member@example.com', role: 'ADMIN', isActive: true }) };
  });
  let activity;
  const restoreActivity = replaceMethod(ActivityLog, 'create', async (entry) => { activity = entry; });
  const response = createResponse();

  try {
    await updateUserRole({
      params: { id: adminId },
      body: { role: 'ADMIN' },
      user: { _id: selfId }
    }, response);
    assert.deepEqual(update.filter, { _id: adminId });
    assert.deepEqual(update.patch, { $set: { role: 'ADMIN' } });
    assert.equal(activity.action, 'user.role.updated');
    assert.equal(response.body.user.role, 'ADMIN');
  } finally {
    restoreFind();
    restoreUpdate();
    restoreActivity();
  }
});

test('deactivation revokes refresh sessions and is logged', async () => {
  const restoreFind = replaceMethod(User, 'findById', async () => ({
    _id: adminId,
    role: 'USER',
    isActive: true
  }));
  const restoreUpdate = replaceMethod(User, 'findOneAndUpdate', () => ({
    select: async () => ({ _id: adminId, role: 'USER', isActive: false })
  }));
  let revokedFor;
  const restoreSessions = replaceMethod(RefreshSession, 'deleteMany', async (query) => {
    revokedFor = query;
  });
  let activity;
  const restoreActivity = replaceMethod(ActivityLog, 'create', async (entry) => { activity = entry; });
  const response = createResponse();

  try {
    await updateUserStatus({
      params: { id: adminId },
      body: { isActive: false },
      user: { _id: selfId }
    }, response);
    assert.deepEqual(revokedFor, { userId: adminId });
    assert.equal(activity.action, 'user.status.updated');
    assert.equal(response.body.user.isActive, false);
  } finally {
    restoreFind();
    restoreUpdate();
    restoreSessions();
    restoreActivity();
  }
});

test('admin moderation archives posts and removes their bookmarks', async () => {
  const blog = {
    _id: adminId,
    status: 'published',
    save: async () => {}
  };
  const restoreBlog = replaceMethod(Blog, 'findById', async () => blog);
  let bookmarks;
  const restoreBookmarks = replaceMethod(Bookmark, 'deleteMany', async (query) => { bookmarks = query; });
  let activity;
  const restoreActivity = replaceMethod(ActivityLog, 'create', async (entry) => { activity = entry; });
  const response = createResponse();

  try {
    await moderateBlog({
      params: { id: adminId },
      body: { status: 'archived' },
      user: { _id: selfId }
    }, response);
    assert.equal(blog.status, 'archived');
    assert.deepEqual(bookmarks, { blogId: adminId });
    assert.equal(activity.action, 'blog.moderated');
  } finally {
    restoreBlog();
    restoreBookmarks();
    restoreActivity();
  }
});
