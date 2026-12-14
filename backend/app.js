const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const helmet = require('helmet');
const {
  getAllowedOrigins,
  getRefreshCookieOptions
} = require('./config/authCookies');
const { getAccessTokenSecret } = require('./utils/authTokens');
const { connectToDatabase } = require('./config/database');

const authRoutes = require('./routes/auth');
const fileRoutes = require('./routes/files');
const blogRoutes = require('./routes/blogs');
const bookmarkRoutes = require('./routes/bookmarks');
const adminRoutes = require('./routes/admin');
const reportRoutes = require('./routes/reports');

const app = express();
const allowedOrigins = getAllowedOrigins();

getAccessTokenSecret();
getRefreshCookieOptions();

if (process.env.TRUST_PROXY) {
  const configuredTrustProxy = process.env.TRUST_PROXY;
  const proxyHops = Number(configuredTrustProxy);
  const trustProxy = configuredTrustProxy === 'true'
    ? true
    : configuredTrustProxy === 'false'
      ? false
      : Number.isInteger(proxyHops) && proxyHops >= 0
        ? proxyHops
        : configuredTrustProxy;
  app.set('trust proxy', trustProxy);
}

app.use(helmet());
app.use(cors({
  origin: (origin, callback) => {
    if (!origin || allowedOrigins.includes(origin)) {
      callback(null, true);
      return;
    }
    callback(null, false);
  },
  allowedHeaders: ['Content-Type', 'Authorization', 'X-CSRF-Protection'],
  exposedHeaders: ['Retry-After'],
  credentials: true
}));
app.options('*', (req, res, next) => {
  const origin = req.get('origin');
  if (origin && !allowedOrigins.includes(origin)) {
    return res.sendStatus(403);
  }
  return next();
});
app.use(cookieParser());
app.use(express.json({ limit: '1mb' }));

app.use(async (req, res, next) => {
  if (process.env.VERCEL !== '1' || req.path === '/api/health') {
    return next();
  }

  try {
    await connectToDatabase();
    return next();
  } catch (error) {
    console.error('MongoDB connection error:', error.message);
    return res.status(503).json({
      status: 'not_ready',
      database: 'disconnected',
      message: 'Database is not ready yet'
    });
  }
});

app.get('/api/health', (req, res) => {
  res.status(200).json({
    status: 'ok',
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
    database: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
    environment: process.env.NODE_ENV || 'development'
  });
});

app.get('/api/ready', (req, res) => {
  if (mongoose.connection.readyState === 1) {
    return res.status(200).json({
      status: 'ready',
      database: 'connected',
      timestamp: new Date().toISOString()
    });
  }

  return res.status(503).json({
    status: 'not_ready',
    database: 'disconnected',
    timestamp: new Date().toISOString(),
    message: 'Database is not ready yet'
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/files', fileRoutes);
app.use('/api/blogs', blogRoutes);
app.use('/api/bookmarks', bookmarkRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/reports', reportRoutes);

app.use((req, res) => {
  res.status(404).json({ error: 'Not found' });
});

module.exports = app;
