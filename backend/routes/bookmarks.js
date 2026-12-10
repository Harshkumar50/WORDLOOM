const express = require('express');
const auth = require('../middleware/auth');
const {
  listBookmarks,
  getBookmarkStatus,
  createBookmark,
  deleteBookmark
} = require('../controllers/bookmarkController');

const router = express.Router();

router.use(auth);
router.get('/', listBookmarks);
router.get('/status/:blogId', getBookmarkStatus);
router.post('/:blogId', createBookmark);
router.delete('/:blogId', deleteBookmark);

module.exports = router;
