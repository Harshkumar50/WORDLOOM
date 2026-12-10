require('dotenv').config();

const mongoose = require('mongoose');
const app = require('./app');

const PORT = Number(process.env.PORT || 5000);
const mongoUri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/wordloom';

const startServer = () => app.listen(PORT, '0.0.0.0', () => {
  console.log(`Server running on port ${PORT}`);
});

if (require.main === module) {
  let server;
  let isShuttingDown = false;

  const shutdown = async (signal) => {
    if (isShuttingDown) return;
    isShuttingDown = true;
    console.log(`${signal} received; shutting down gracefully`);

    try {
      if (server) {
        await new Promise((resolve, reject) => {
          server.close((error) => error ? reject(error) : resolve());
        });
      }
      await mongoose.disconnect();
    } catch (error) {
      console.error('Error during graceful shutdown:', error);
      process.exitCode = 1;
    }
  };

  process.once('SIGTERM', () => { void shutdown('SIGTERM'); });
  process.once('SIGINT', () => { void shutdown('SIGINT'); });

  mongoose.connect(mongoUri)
    .then(() => {
      console.log('Connected to MongoDB');
      server = startServer();
    })
    .catch((error) => {
      console.error('MongoDB connection error:', error.message);
      process.exitCode = 1;
    });
}

module.exports = { app, startServer };
