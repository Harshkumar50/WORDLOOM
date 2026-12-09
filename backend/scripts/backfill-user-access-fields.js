require('dotenv').config();

const mongoose = require('mongoose');
const User = require('../models/User');

const backfillUserAccessFields = async () => {
  if (!process.env.MONGODB_URI) {
    throw new Error('MONGODB_URI must be set explicitly before backfilling users.');
  }

  await mongoose.connect(process.env.MONGODB_URI);
  const [roles, activeStates] = await Promise.all([
    User.collection.updateMany(
      { role: { $exists: false } },
      { $set: { role: 'USER' } }
    ),
    User.collection.updateMany(
      { isActive: { $exists: false } },
      { $set: { isActive: true } }
    )
  ]);
  console.log(`Backfilled roles for ${roles.modifiedCount} account(s).`);
  console.log(`Marked ${activeStates.modifiedCount} legacy account(s) active.`);
};

backfillUserAccessFields()
  .catch((error) => {
    console.error(`User access-field backfill failed: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  });
