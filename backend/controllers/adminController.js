const mongoose = require('mongoose');
const User = require('../models/User');
const Blog = require('../models/Blog');
const Bookmark = require('../models/Bookmark');
const ContentReport = require('../models/ContentReport');
const ActivityLog = require('../models/ActivityLog');
const RefreshSession = require('../models/RefreshSession');

const pageParams = (query) => {
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const limit = Math.min(50, Math.max(1, Number.parseInt(query.limit, 10) || 20));
  return { page, limit, skip: (page - 1) * limit };
};

const isValidId = (id) => mongoose.Types.ObjectId.isValid(id);

const logAdminAction = async (actorId, action, targetType, targetId, details = {}) => {
  await ActivityLog.create({ actorId, action, targetType, targetId, details });
};

const getDashboard = async (req, res) => {
  try {
    const [
      userCount,
      activeUserCount,
      blogCount,
      publishedBlogCount,
      draftBlogCount,
      pendingReportCount,
      recentActivity
    ] = await Promise.all([
      User.countDocuments(),
      User.countDocuments({ isActive: true }),
      Blog.countDocuments(),
      Blog.countDocuments({ status: 'published' }),
      Blog.countDocuments({ status: 'draft' }),
      ContentReport.countDocuments({ status: 'pending' }),
      ActivityLog.find().sort({ createdAt: -1 }).limit(10).populate('actorId', 'email')
    ]);

    res.json({
      userCount,
      activeUserCount,
      blogCount,
      publishedBlogCount,
      draftBlogCount,
      pendingReportCount,
      recentActivity
    });
  } catch (error) {
    console.error('Get admin dashboard error:', error);
    res.status(500).json({ error: 'Could not load admin dashboard' });
  }
};

const listUsers = async (req, res) => {
  try {
    const { page, limit, skip } = pageParams(req.query);
    const query = {};
    if (req.query.role === 'USER' || req.query.role === 'ADMIN') {
      query.role = req.query.role;
    }
    if (req.query.active === 'true') query.isActive = true;
    if (req.query.active === 'false') query.isActive = false;
    if (typeof req.query.search === 'string' && req.query.search.trim()) {
      const search = req.query.search.trim().slice(0, 100);
      const escapedSearch = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      query.email = { $regex: escapedSearch, $options: 'i' };
    }

    const [users, total] = await Promise.all([
      User.find(query)
        .select('_id email role isActive createdAt')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
      User.countDocuments(query)
    ]);
    res.json({ users, total, page, totalPages: Math.ceil(total / limit) });
  } catch (error) {
    console.error('List admin users error:', error);
    res.status(500).json({ error: 'Could not load users' });
  }
};

const updateUserRole = async (req, res) => {
  try {
    const { id } = req.params;
    const { role } = req.body || {};
    if (!isValidId(id)) return res.status(400).json({ error: 'Invalid user ID' });
    if (!['USER', 'ADMIN'].includes(role)) {
      return res.status(400).json({ error: 'Role must be USER or ADMIN' });
    }
    if (id.toLowerCase() === req.user._id.toString().toLowerCase()) {
      return res.status(400).json({ error: 'You cannot change your own role' });
    }

    const target = await User.findById(id);
    if (!target) return res.status(404).json({ error: 'User not found' });
    const currentRole = target.role || 'USER';
    if (currentRole === role) {
      return res.json({ user: { _id: target._id, email: target.email, role, isActive: target.isActive } });
    }
    if (role === 'ADMIN' && !target.isActive) {
      return res.status(409).json({ error: 'Reactivate the account before granting admin access' });
    }

    if (currentRole === 'ADMIN' && role !== 'ADMIN' && target.isActive) {
      const activeAdmins = await User.countDocuments({ role: 'ADMIN', isActive: true });
      if (activeAdmins <= 1) {
        return res.status(409).json({ error: 'The last active admin cannot be demoted' });
      }
    }

    const updatedUser = await User.findOneAndUpdate(
      { _id: id },
      { $set: { role } },
      { new: true, runValidators: true }
    ).select('_id email role isActive');
    await logAdminAction(req.user._id, 'user.role.updated', 'user', target._id, {
      from: currentRole,
      to: role
    });
    res.json({ user: updatedUser });
  } catch (error) {
    console.error('Update user role error:', error);
    res.status(500).json({ error: 'Could not update user role' });
  }
};

const updateUserStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { isActive } = req.body || {};
    if (!isValidId(id)) return res.status(400).json({ error: 'Invalid user ID' });
    if (typeof isActive !== 'boolean') {
      return res.status(400).json({ error: 'isActive must be a boolean' });
    }
    if (id.toLowerCase() === req.user._id.toString().toLowerCase() && !isActive) {
      return res.status(400).json({ error: 'You cannot deactivate your own account' });
    }

    const target = await User.findById(id);
    if (!target) return res.status(404).json({ error: 'User not found' });
    if (target.isActive && !isActive && target.role === 'ADMIN') {
      const activeAdmins = await User.countDocuments({ role: 'ADMIN', isActive: true });
      if (activeAdmins <= 1) {
        return res.status(409).json({ error: 'The last active admin cannot be deactivated' });
      }
    }

    const updatedUser = await User.findOneAndUpdate(
      { _id: id },
      { $set: { isActive } },
      { new: true, runValidators: true }
    ).select('_id email role isActive');
    if (!isActive) {
      await RefreshSession.deleteMany({ userId: target._id });
    }
    await logAdminAction(req.user._id, 'user.status.updated', 'user', target._id, {
      isActive
    });
    res.json({ user: updatedUser });
  } catch (error) {
    console.error('Update user status error:', error);
    res.status(500).json({ error: 'Could not update user status' });
  }
};

const listBlogs = async (req, res) => {
  try {
    const { page, limit, skip } = pageParams(req.query);
    const query = {};
    if (['draft', 'published', 'archived'].includes(req.query.status)) {
      query.status = req.query.status;
    }
    const [blogs, total] = await Promise.all([
      Blog.find(query)
        .select('title slug status publishedAt views likes createdAt userId')
        .populate('userId', 'email')
        .sort({ updatedAt: -1 })
        .skip(skip)
        .limit(limit),
      Blog.countDocuments(query)
    ]);
    res.json({ blogs, total, page, totalPages: Math.ceil(total / limit) });
  } catch (error) {
    console.error('List admin blogs error:', error);
    res.status(500).json({ error: 'Could not load blogs' });
  }
};

const moderateBlog = async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body || {};
    if (!isValidId(id)) return res.status(400).json({ error: 'Invalid blog ID' });
    if (!['draft', 'published', 'archived'].includes(status)) {
      return res.status(400).json({ error: 'Invalid moderation status' });
    }

    const blog = await Blog.findById(id);
    if (!blog) return res.status(404).json({ error: 'Blog not found' });
    const previousStatus = blog.status;
    blog.status = status;
    await blog.save();
    if (status !== 'published') {
      await Bookmark.deleteMany({ blogId: blog._id });
    }
    await logAdminAction(req.user._id, 'blog.moderated', 'blog', blog._id, {
      from: previousStatus,
      to: status
    });
    res.json({ blog });
  } catch (error) {
    console.error('Moderate blog error:', error);
    res.status(500).json({ error: 'Could not moderate blog' });
  }
};

const listReports = async (req, res) => {
  try {
    const { page, limit, skip } = pageParams(req.query);
    const query = {};
    if (['pending', 'resolved', 'rejected'].includes(req.query.status)) {
      query.status = req.query.status;
    }
    const [reports, total] = await Promise.all([
      ContentReport.find(query)
        .populate('reporterId', 'email')
        .populate('blogId', 'title slug status userId')
        .populate('reviewedBy', 'email')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
      ContentReport.countDocuments(query)
    ]);
    res.json({ reports, total, page, totalPages: Math.ceil(total / limit) });
  } catch (error) {
    console.error('List content reports error:', error);
    res.status(500).json({ error: 'Could not load content reports' });
  }
};

const reviewReport = async (req, res) => {
  try {
    const { id } = req.params;
    const { status, reviewNote = '' } = req.body || {};
    if (!isValidId(id)) return res.status(400).json({ error: 'Invalid report ID' });
    if (!['resolved', 'rejected'].includes(status)) {
      return res.status(400).json({ error: 'Status must be resolved or rejected' });
    }
    if (typeof reviewNote !== 'string' || reviewNote.length > 500) {
      return res.status(400).json({ error: 'Review note must be 500 characters or fewer' });
    }

    const report = await ContentReport.findById(id);
    if (!report) return res.status(404).json({ error: 'Report not found' });
    if (report.status !== 'pending') {
      return res.status(409).json({ error: 'Report has already been reviewed' });
    }
    report.status = status;
    report.reviewedBy = req.user._id;
    report.reviewedAt = new Date();
    report.reviewNote = reviewNote.trim();
    await report.save();
    await logAdminAction(req.user._id, `report.${status}`, 'report', report._id, {
      blogId: report.blogId
    });
    res.json({ report });
  } catch (error) {
    console.error('Review content report error:', error);
    res.status(500).json({ error: 'Could not review report' });
  }
};

const listActivity = async (req, res) => {
  try {
    const { page, limit, skip } = pageParams(req.query);
    const [activity, total] = await Promise.all([
      ActivityLog.find()
        .populate('actorId', 'email')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
      ActivityLog.countDocuments()
    ]);
    res.json({ activity, total, page, totalPages: Math.ceil(total / limit) });
  } catch (error) {
    console.error('List admin activity error:', error);
    res.status(500).json({ error: 'Could not load activity' });
  }
};

module.exports = {
  getDashboard,
  listUsers,
  updateUserRole,
  updateUserStatus,
  listBlogs,
  moderateBlog,
  listReports,
  reviewReport,
  listActivity
};
