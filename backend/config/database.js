const mongoose = require('mongoose');

let connectionPromise = null;

const getMongoUri = () => {
  if (process.env.MONGODB_URI) return process.env.MONGODB_URI;
  if (process.env.NODE_ENV === 'production' || process.env.VERCEL === '1') {
    throw new Error('MONGODB_URI must be configured in production.');
  }
  return 'mongodb://127.0.0.1:27017/wordloom';
};

const connectToDatabase = () => {
  if (mongoose.connection.readyState === 1) {
    return Promise.resolve(mongoose.connection);
  }

  if (!connectionPromise) {
    connectionPromise = mongoose.connect(getMongoUri())
      .then(() => {
        connectionPromise = null;
        return mongoose.connection;
      })
      .catch((error) => {
        connectionPromise = null;
        throw error;
      });
  }

  return connectionPromise;
};

module.exports = { connectToDatabase, getMongoUri };
