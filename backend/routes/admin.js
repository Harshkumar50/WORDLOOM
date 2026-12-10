const express = require('express');
const auth = require('../middleware/auth');
const { requireAdmin } = require('../middleware/authorization');
const {
  getDashboard,
  listUsers,
  updateUserRole,
  updateUserStatus,
  listBlogs,
  moderateBlog,
  listReports,
  reviewReport,
  listActivity
} = require('../controllers/adminController');

const router = express.Router();

router.use(auth, requireAdmin);
router.get('/dashboard', getDashboard);
router.get('/users', listUsers);
router.patch('/users/:id/role', updateUserRole);
router.patch('/users/:id/status', updateUserStatus);
router.get('/blogs', listBlogs);
router.patch('/blogs/:id/status', moderateBlog);
router.get('/reports', listReports);
router.patch('/reports/:id', reviewReport);
router.get('/activity', listActivity);

module.exports = router;
