const mongoose = require('mongoose');
const Blog = require('../models/Blog');
const ContentReport = require('../models/ContentReport');

const submitReport = async (req, res) => {
  try {
    const { blogId } = req.params;
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';

    if (!mongoose.Types.ObjectId.isValid(blogId)) {
      return res.status(400).json({ error: 'Invalid blog ID' });
    }
    if (!reason || reason.length > 1000) {
      return res.status(400).json({ error: 'Report reason must be between 1 and 1000 characters' });
    }

    const blog = await Blog.findOne({ _id: blogId, status: 'published' }).select('_id');
    if (!blog) {
      return res.status(404).json({ error: 'Blog not found' });
    }

    const report = await ContentReport.create({
      reporterId: req.user._id,
      blogId,
      reason
    });
    res.status(201).json({
      id: report._id,
      status: report.status,
      message: 'Report submitted for review'
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ error: 'You already have a pending report for this post' });
    }
    console.error('Submit content report error:', error);
    res.status(500).json({ error: 'Could not submit report' });
  }
};

module.exports = { submitReport };
