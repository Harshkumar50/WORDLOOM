require('dotenv').config();

const mongoose = require('mongoose');
const User = require('../models/User');

const promoteAdmin = async () => {
  const email = process.argv[2]?.trim().toLowerCase();
  const mongoUri = process.env.MONGODB_URI;

  if (!email) {
    throw new Error('Provide the existing account email to promote.');
  }
  if (!mongoUri) {
    throw new Error('MONGODB_URI must be set explicitly before promoting an admin.');
  }

  await mongoose.connect(mongoUri);
  const user = await User.findOneAndUpdate(
    {
      email,
      $or: [{ isActive: { $exists: false } }, { isActive: true }]
    },
    { $set: { role: 'ADMIN', isActive: true } },
    { new: true, runValidators: true }
  ).select('_id email role');

  if (!user) {
    throw new Error(`No active account found for ${email}. Register or reactivate it before promotion.`);
  }

  console.log(`Admin role granted to ${user.email} (${user._id}).`);
};

promoteAdmin()
  .catch((error) => {
    console.error(`Admin promotion failed: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  });
