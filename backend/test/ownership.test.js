const test = require('node:test');
const assert = require('node:assert/strict');
const Blog = require('../models/Blog');
const Bookmark = require('../models/Bookmark');
const File = require('../models/File');
const Folder = require('../models/Folder');
const { updateBlog } = require('../controllers/blogController');
const { createFolder, updateFile } = require('../controllers/fileController');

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

test('blog updates are owner-scoped and ignore protected fields', async () => {
  let saved = false;
  const blog = {
    userId: 'owner-id',
    views: 7,
    title: 'Before',
    save: async () => { saved = true; }
  };
  let query;
  const restore = replaceMethod(Blog, 'findOne', async (filter) => {
    query = filter;
    return blog;
  });
  const response = createResponse();

  try {
    await updateBlog({
      params: { id: 'blog-id' },
      user: { _id: 'owner-id' },
      body: { title: 'After', userId: 'attacker-id', views: 999 }
    }, response);
    assert.deepEqual(query, { _id: 'blog-id', userId: 'owner-id' });
    assert.equal(blog.title, 'After');
    assert.equal(blog.userId, 'owner-id');
    assert.equal(blog.views, 7);
    assert.equal(saved, true);
  } finally {
    restore();
  }
});

test('unpublishing a blog removes its saved-post references', async () => {
  const blog = {
    _id: 'blog-id',
    userId: 'owner-id',
    status: 'published',
    save: async () => {}
  };
  let removedFor;
  const restoreBlog = replaceMethod(Blog, 'findOne', async () => blog);
  const restoreBookmarks = replaceMethod(Bookmark, 'deleteMany', async (query) => {
    removedFor = query;
  });
  const response = createResponse();

  try {
    await updateBlog({
      params: { id: 'blog-id' },
      user: { _id: 'owner-id' },
      body: { status: 'archived' }
    }, response);
    assert.equal(blog.status, 'archived');
    assert.deepEqual(removedFor, { blogId: 'blog-id' });
  } finally {
    restoreBlog();
    restoreBookmarks();
  }
});

test('file updates are owner-scoped and only apply editable fields', async () => {
  let query;
  let updates;
  const restore = replaceMethod(File, 'findOneAndUpdate', async (filter, patch) => {
    query = filter;
    updates = patch;
    return { _id: 'file-id', content: 'new content' };
  });
  const response = createResponse();

  try {
    await updateFile({
      params: { id: 'file-id' },
      user: { _id: 'owner-id' },
      body: { content: 'new content', userId: 'attacker-id', type: 'folder' }
    }, response);
    assert.deepEqual(query, { _id: 'file-id', userId: 'owner-id' });
    assert.deepEqual(updates, { content: 'new content' });
    assert.equal(response.statusCode, 200);
  } finally {
    restore();
  }
});

test('folder creation rejects a parent owned by another user', async () => {
  const restore = replaceMethod(Folder, 'findOne', () => ({
    select: async () => null
  }));
  const response = createResponse();

  try {
    await createFolder({
      body: { name: 'child', parentId: '507f1f77bcf86cd799439011' },
      user: { _id: 'owner-id' }
    }, response);
    assert.equal(response.statusCode, 404);
    assert.deepEqual(response.body, { error: 'Parent folder not found' });
  } finally {
    restore();
  }
});
