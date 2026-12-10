require('dotenv').config();

const mongoose = require('mongoose');
const User = require('../models/User');

const revokeLegacyRefreshTokens = async () => {
  if (process.env.CONFIRM_LEGACY_TOKEN_REVOCATION !== 'true') {
    throw new Error('Set CONFIRM_LEGACY_TOKEN_REVOCATION=true to revoke legacy refresh tokens.');
  }
  if (!process.env.MONGODB_URI) {
    throw new Error('MONGODB_URI must be set explicitly before revoking legacy tokens.');
  }

  await mongoose.connect(process.env.MONGODB_URI);
  const result = await User.collection.updateMany(
    { refreshTokens: { $exists: true } },
    { $unset: { refreshTokens: '' } }
  );
  console.log(`Revoked legacy refresh-token data for ${result.modifiedCount} user account(s).`);
};

revokeLegacyRefreshTokens()
  .catch((error) => {
    console.error(`Legacy token revocation failed: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  });
