const mongoose = require('mongoose');

const refreshSessionSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },
  tokenHash: {
    type: String,
    required: true,
    unique: true
  },
  previousTokenHashes: [{
    type: String
  }],
  lastRotatedAt: {
    type: Date
  },
  expiresAt: {
    type: Date,
    required: true
  },
  absoluteExpiresAt: {
    type: Date,
    required: true
  }
}, {
  timestamps: true
});

refreshSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
refreshSessionSchema.index({ previousTokenHashes: 1 });

module.exports = mongoose.model('RefreshSession', refreshSessionSchema);
