const mongoose = require('mongoose');

const contentReportSchema = new mongoose.Schema({
  reporterId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  blogId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Blog',
    required: true
  },
  reason: {
    type: String,
    required: true,
    trim: true,
    maxlength: 1000
  },
  status: {
    type: String,
    enum: ['pending', 'resolved', 'rejected'],
    default: 'pending',
    required: true
  },
  reviewedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  reviewedAt: Date,
  reviewNote: {
    type: String,
    trim: true,
    maxlength: 500
  }
}, {
  timestamps: true
});

contentReportSchema.index(
  { reporterId: 1, blogId: 1 },
  { unique: true, partialFilterExpression: { status: 'pending' } }
);
contentReportSchema.index({ status: 1, createdAt: -1 });

module.exports = mongoose.model('ContentReport', contentReportSchema);
