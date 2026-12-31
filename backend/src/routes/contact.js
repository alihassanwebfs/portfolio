'use strict';

const express = require('express');
const { rateLimit } = require('express-rate-limit');
const { validateContact } = require('../validation');
const { createMessage } = require('../services/messages');

function contactRouter({ db, limit }) {
  const router = express.Router();

  // Counted per server instance; enough to slow down casual abuse.
  const limiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Too many messages. Please try again in a few minutes.' },
  });

  router.post('/', limiter, async (req, res) => {
    if (!req.is('application/json')) {
      return res.status(415).json({ error: 'Send the request as JSON.' });
    }

    // Honeypot: people never see this field, simple bots fill it in.
    if (req.body?.website) {
      return res.status(201).json({ message: 'Thank you. Your message has been sent.' });
    }

    const { data, errors, valid } = validateContact(req.body);
    if (!valid) {
      return res.status(422).json({ error: 'Please correct the highlighted fields.', fields: errors });
    }

    const saved = await createMessage(db, data);
    return res.status(201).json({ message: 'Thank you. Your message has been sent.', id: saved.id });
  });

  router.all('/', (req, res) => res.set('Allow', 'POST').status(405).json({ error: 'Method not allowed.' }));

  return router;
}

module.exports = { contactRouter };
