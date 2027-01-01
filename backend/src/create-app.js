'use strict';

const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const { contactRouter } = require('./routes/contact');
const { publicRouter } = require('./routes/public');
const { chatRouter, adminRouter } = require('./routes/chat');

function createApp({ db, config }) {
  const app = express();

  // Vercel puts one proxy in front of the app; needed for per-visitor rate limits.
  app.set('trust proxy', 1);
  app.use(helmet());

  // Browsers on other sites are refused. Requests without an Origin header
  // (health checks, curl) are not browser cross-site requests.
  app.use((req, res, next) => {
    const origin = req.get('origin');
    if (origin && !config.allowedOrigins.includes(origin)) {
      return res.status(403).json({ error: 'Origin not allowed.' });
    }
    return next();
  });
  app.use(cors({ origin: config.allowedOrigins, methods: ['GET', 'POST', 'DELETE'] }));
  app.use(express.json({ limit: '20kb' }));

  app.get('/', (req, res) => res.json({ service: 'portfolio-api', health: '/api/health' }));

  app.get('/api/health', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
      // Reading the table proves both the connection and the migration.
      await db.query('SELECT 1 FROM contact_messages LIMIT 1');
      res.json({ status: 'ok', database: 'connected' });
    } catch (error) {
      console.error('Health check failed:', error.message);
      res.status(503).json({ status: 'error', database: 'unavailable' });
    }
  });

  app.use('/api', publicRouter({ db }));
  app.use('/api/contact', contactRouter({ db, limit: config.contactLimit }));

  app.use('/api/chat', chatRouter({ db, config }));
  app.use('/api/admin', adminRouter({ db, config }));

  app.use((req, res) => res.status(404).json({ error: 'Not found.' }));

  // Internal details are logged, never returned to the client.
  app.use((error, req, res, next) => {
    if (error.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON.' });
    if (error.type === 'entity.too.large') return res.status(413).json({ error: 'Request is too large.' });
    console.error(error);
    if (res.headersSent) return next(error);
    return res.status(500).json({ error: 'Something went wrong. Please try again later.' });
  });

  return app;
}

module.exports = { createApp };
