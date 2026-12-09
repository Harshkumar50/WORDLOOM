const express = require('express');
const { rateLimit } = require('express-rate-limit');
const auth = require('../middleware/auth');
const { submitReport } = require('../controllers/reportController');

const router = express.Router();
const reportLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many reports submitted. Try again later.' }
});

router.post('/:blogId', auth, reportLimiter, submitReport);

module.exports = router;
