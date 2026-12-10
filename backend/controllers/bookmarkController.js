const mongoose = require('mongoose');
const Bookmark = require('../models/Bookmark');
const Blog = require('../models/Blog');

const getPagination = (query) => {
  const page = Number.parseInt(query.page, 10) || 1;
  const limit = Math.min(Number.parseInt(query.limit, 10) || 10, 50);
  return {
    page: Math.max(1, page),
    limit: Math.max(1, limit)
  };
};

const listBookmarks = async (req, res) => {
  try {
    const { page, limit } = getPagination(req.query);
    const query = { userId: req.user._id };
    const [bookmarks, total] = await Promise.all([
      Bookmark.find(query)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .populate({
          path: 'blogId',
          match: { status: 'published' },
          select: 'title excerpt slug publishedAt views likes readTime tags userId',
          populate: { path: 'userId', select: 'email' }
        }),
      Bookmark.countDocuments(query)
    ]);

    res.json({
      blogs: bookmarks.map((bookmark) => bookmark.blogId).filter(Boolean),
      totalPages: Math.ceil(total / limit),
      currentPage: page,
      total
    });
  } catch (error) {
    console.error('List bookmarks error:', error);
    res.status(500).json({ error: 'Could not load bookmarks' });
  }
};

const getBookmarkStatus = async (req, res) => {
  try {
    const { blogId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(blogId)) {
      return res.status(400).json({ error: 'Invalid blog ID' });
    }

    const blog = await Blog.findOne({ _id: blogId, status: 'published' }).select('_id');
    if (!blog) {
      return res.status(404).json({ error: 'Blog not found' });
    }

    const bookmark = await Bookmark.exists({ userId: req.user._id, blogId });
    res.json({ bookmarked: Boolean(bookmark) });
  } catch (error) {
    console.error('Get bookmark status error:', error);
    res.status(500).json({ error: 'Could not load bookmark status' });
  }
};

const createBookmark = async (req, res) => {
  try {
    const { blogId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(blogId)) {
      return res.status(400).json({ error: 'Invalid blog ID' });
    }

    const blog = await Blog.findOne({ _id: blogId, status: 'published' }).select('_id');
    if (!blog) {
      return res.status(404).json({ error: 'Blog not found' });
    }

    await Bookmark.findOneAndUpdate(
      { userId: req.user._id, blogId },
      { $setOnInsert: { userId: req.user._id, blogId } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    res.json({ bookmarked: true });
  } catch (error) {
    if (error.code === 11000) {
      return res.json({ bookmarked: true });
    }
    console.error('Create bookmark error:', error);
    res.status(500).json({ error: 'Could not save bookmark' });
  }
};

const deleteBookmark = async (req, res) => {
  try {
    const { blogId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(blogId)) {
      return res.status(400).json({ error: 'Invalid blog ID' });
    }

    await Bookmark.deleteOne({ userId: req.user._id, blogId });
    res.json({ bookmarked: false });
  } catch (error) {
    console.error('Delete bookmark error:', error);
    res.status(500).json({ error: 'Could not remove bookmark' });
  }
};

module.exports = {
  listBookmarks,
  getBookmarkStatus,
  createBookmark,
  deleteBookmark
};
