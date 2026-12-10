const test = require('node:test');
const assert = require('node:assert/strict');
const Blog = require('../models/Blog');
const BlogAnalytics = require('../models/BlogAnalytics');
const BlogLike = require('../models/BlogLike');
const Bookmark = require('../models/Bookmark');
const File = require('../models/File');
const { publishBlog, getBlog, deleteBlog } = require('../controllers/blogController');

const userId = '507f1f77bcf86cd799439011';
const fileId = '507f1f77bcf86cd799439012';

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

test('publishing creates a blog only from a file owned by the caller', async () => {
  let fileQuery;
  const restoreFile = replaceMethod(File, 'findOne', async (query) => {
    fileQuery = query;
    return { _id: fileId, name: 'draft.md', content: '# Hello' };
  });
  const restoreBlogFind = replaceMethod(Blog, 'findOne', async () => null);
  let savedBlog;
  const restoreSave = replaceMethod(Blog.prototype, 'save', async function save() {
    savedBlog = this;
    return this;
  });
  const response = createResponse();

  try {
    await publishBlog({
      body: { fileId, title: 'Hello World', tags: [] },
      user: { _id: userId }
    }, response);
    assert.deepEqual(fileQuery, { _id: fileId, userId });
    assert.equal(response.statusCode, 201);
    assert.equal(savedBlog.userId.toString(), userId);
    assert.equal(savedBlog.fileId.toString(), fileId);
    assert.equal(savedBlog.slug, 'hello-world');
  } finally {
    restoreFile();
    restoreBlogFind();
    restoreSave();
  }
});

test('owned blog reads include the caller in the query', async () => {
  const blog = { _id: fileId, title: 'Owned post' };
  let query;
  const restore = replaceMethod(Blog, 'findOne', (filter) => {
    query = filter;
    return { populate: async () => blog };
  });
  const response = createResponse();

  try {
    await getBlog({
      params: { id: fileId },
      user: { _id: userId }
    }, response);
    assert.deepEqual(query, { _id: fileId, userId });
    assert.equal(response.body, blog);
  } finally {
    restore();
  }
});

test('blog deletion is owner-scoped and removes dependent analytics and interactions', async () => {
  let query;
  const restoreBlog = replaceMethod(Blog, 'findOneAndDelete', async (filter) => {
    query = filter;
    return { _id: fileId };
  });
  const deleted = [];
  const restoreAnalytics = replaceMethod(BlogAnalytics, 'deleteMany', async () => deleted.push('analytics'));
  const restoreLikes = replaceMethod(BlogLike, 'deleteMany', async () => deleted.push('likes'));
  const restoreBookmarks = replaceMethod(Bookmark, 'deleteMany', async () => deleted.push('bookmarks'));
  const response = createResponse();

  try {
    await deleteBlog({
      params: { id: fileId },
      user: { _id: userId }
    }, response);
    assert.deepEqual(query, { _id: fileId, userId });
    assert.deepEqual(deleted.sort(), ['analytics', 'bookmarks', 'likes']);
    assert.equal(response.statusCode, 200);
  } finally {
    restoreBlog();
    restoreAnalytics();
    restoreLikes();
    restoreBookmarks();
  }
});

test('publishing rejects files owned by another user', async () => {
  const restoreFile = replaceMethod(File, 'findOne', async () => null);
  const response = createResponse();

  try {
    await publishBlog({
      body: { fileId, title: 'Unauthorized' },
      user: { _id: userId }
    }, response);
    assert.equal(response.statusCode, 404);
  } finally {
    restoreFile();
  }
});
