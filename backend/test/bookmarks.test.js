const test = require('node:test');
const assert = require('node:assert/strict');
const Bookmark = require('../models/Bookmark');
const Blog = require('../models/Blog');
const {
  createBookmark,
  deleteBookmark,
  getBookmarkStatus
} = require('../controllers/bookmarkController');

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

const blogId = '507f1f77bcf86cd799439011';

test('bookmark relation has a unique user/blog index', () => {
  const uniqueIndex = Bookmark.schema.indexes().find(([keys, options]) =>
    keys.userId === 1 && keys.blogId === 1 && options.unique
  );
  assert.ok(uniqueIndex);
});

test('bookmark creation is an owner-scoped idempotent upsert', async () => {
  let blogQuery;
  let bookmarkQuery;
  let update;
  let options;
  const restoreBlog = replaceMethod(Blog, 'findOne', (query) => {
    blogQuery = query;
    return { select: async () => ({ _id: blogId }) };
  });
  const restoreBookmark = replaceMethod(Bookmark, 'findOneAndUpdate', async (query, patch, opts) => {
    bookmarkQuery = query;
    update = patch;
    options = opts;
    return {};
  });
  const response = createResponse();

  try {
    await createBookmark({
      params: { blogId },
      user: { _id: 'owner-id' }
    }, response);
    assert.deepEqual(blogQuery, { _id: blogId, status: 'published' });
    assert.deepEqual(bookmarkQuery, { userId: 'owner-id', blogId });
    assert.deepEqual(update, { $setOnInsert: { userId: 'owner-id', blogId } });
    assert.equal(options.upsert, true);
    assert.deepEqual(response.body, { bookmarked: true });
  } finally {
    restoreBlog();
    restoreBookmark();
  }
});

test('unpublished blogs cannot be bookmarked', async () => {
  let created = false;
  const restoreBlog = replaceMethod(Blog, 'findOne', () => ({
    select: async () => null
  }));
  const restoreBookmark = replaceMethod(Bookmark, 'findOneAndUpdate', async () => {
    created = true;
  });
  const response = createResponse();

  try {
    await createBookmark({
      params: { blogId },
      user: { _id: 'owner-id' }
    }, response);
    assert.equal(response.statusCode, 404);
    assert.equal(created, false);
  } finally {
    restoreBlog();
    restoreBookmark();
  }
});

test('bookmark status and removal are scoped to the current user', async () => {
  let statusQuery;
  let deleteQuery;
  const restoreBlog = replaceMethod(Blog, 'findOne', () => ({
    select: async () => ({ _id: blogId })
  }));
  const restoreExists = replaceMethod(Bookmark, 'exists', async (query) => {
    statusQuery = query;
    return { _id: 'bookmark-id' };
  });
  const restoreDelete = replaceMethod(Bookmark, 'deleteOne', async (query) => {
    deleteQuery = query;
  });
  const statusResponse = createResponse();
  const deleteResponse = createResponse();

  try {
    await getBookmarkStatus({
      params: { blogId },
      user: { _id: 'owner-id' }
    }, statusResponse);
    await deleteBookmark({
      params: { blogId },
      user: { _id: 'owner-id' }
    }, deleteResponse);
    assert.deepEqual(statusQuery, { userId: 'owner-id', blogId });
    assert.deepEqual(deleteQuery, { userId: 'owner-id', blogId });
    assert.deepEqual(statusResponse.body, { bookmarked: true });
    assert.deepEqual(deleteResponse.body, { bookmarked: false });
  } finally {
    restoreBlog();
    restoreExists();
    restoreDelete();
  }
});
