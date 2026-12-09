const test = require('node:test');
const assert = require('node:assert/strict');
const Blog = require('../models/Blog');
const ContentReport = require('../models/ContentReport');
const { submitReport } = require('../controllers/reportController');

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

test('report submission accepts only a published post and records the reporter', async () => {
  let blogQuery;
  let reportData;
  const restoreBlog = replaceMethod(Blog, 'findOne', (query) => {
    blogQuery = query;
    return { select: async () => ({ _id: blogId }) };
  });
  const restoreCreate = replaceMethod(ContentReport, 'create', async (data) => {
    reportData = data;
    return { _id: 'report-id', status: 'pending' };
  });
  const response = createResponse();

  try {
    await submitReport({
      params: { blogId },
      body: { reason: '  This post contains abuse.  ' },
      user: { _id: 'reporter-id' }
    }, response);
    assert.deepEqual(blogQuery, { _id: blogId, status: 'published' });
    assert.deepEqual(reportData, {
      reporterId: 'reporter-id',
      blogId,
      reason: 'This post contains abuse.'
    });
    assert.equal(response.statusCode, 201);
  } finally {
    restoreBlog();
    restoreCreate();
  }
});

test('a second pending report for the same post returns conflict', async () => {
  const restoreBlog = replaceMethod(Blog, 'findOne', () => ({
    select: async () => ({ _id: blogId })
  }));
  const restoreCreate = replaceMethod(ContentReport, 'create', async () => {
    const error = new Error('Duplicate');
    error.code = 11000;
    throw error;
  });
  const response = createResponse();

  try {
    await submitReport({
      params: { blogId },
      body: { reason: 'Still concerning' },
      user: { _id: 'reporter-id' }
    }, response);
    assert.equal(response.statusCode, 409);
  } finally {
    restoreBlog();
    restoreCreate();
  }
});
