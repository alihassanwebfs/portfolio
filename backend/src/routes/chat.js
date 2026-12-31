'use strict';

const crypto = require('node:crypto');
const express = require('express');
const { rateLimit } = require('express-rate-limit');
const chat = require('../services/chat');

const SESSION_MS = 12 * 60 * 60 * 1000;
const MAX_PER_CONVERSATION = 500;

// Trimmed string without NUL characters, or '' when it is not a string.
const text = (value) => (typeof value === 'string' ? value.replaceAll('\u0000', '').trim() : '');
const isId = (value) => /^[1-9]\d{0,14}$/.test(value);
const after = (req) => (isId(req.query.after) ? req.query.after : 0);
const bearer = (req) => (req.get('authorization') || '').replace(/^Bearer /, '');

function limiter(limit, windowMs, options = {}) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Too many requests. Please wait a moment.' },
    ...options,
  });
}

function readBody(req, res) {
  const body = text(req.body?.body);
  if (body && body.length <= 1000) return body;
  res.status(422).json({ error: 'Write a message of up to 1000 characters.' });
  return null;
}

// Visitor side: each conversation is opened only with its own secret token.
function chatRouter({ db, config }) {
  const router = express.Router();
  router.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

  router.post('/', limiter(config.contactLimit, 15 * 60 * 1000), async (req, res) => {
    const name = text(req.body?.name);
    const contact = text(req.body?.contact);
    if (name.length < 2 || name.length > 60 || contact.length > 100) {
      return res.status(422).json({ error: 'Enter your name (2 to 60 characters).' });
    }
    return res.status(201).json(await chat.createConversation(db, { name, contact }));
  });

  async function authorise(req, res, next) {
    const { id } = req.params;
    if (!isId(id) || !(await chat.ownsConversation(db, id, bearer(req)))) {
      return res.status(404).json({ error: 'Conversation not found.' });
    }
    return next();
  }

  router.get('/:id/messages', authorise, async (req, res) => {
    res.json({ messages: await chat.listChatMessages(db, req.params.id, after(req)) });
  });

  router.post('/:id/messages', limiter(20, 60 * 1000), authorise, async (req, res) => {
    const body = readBody(req, res);
    if (!body) return undefined;
    if (await chat.countMessages(db, req.params.id) >= MAX_PER_CONVERSATION) {
      return res.status(429).json({ error: 'This chat is full. Please use WhatsApp.' });
    }
    return res.status(201).json(await chat.addMessage(db, req.params.id, 'visitor', body));
  });

  return router;
}

// Owner side: a password login returns a signed token that expires.
function adminRouter({ db, config }) {
  const router = express.Router();
  const password = config.adminPassword || '';
  const sign = (expires) => crypto.createHmac('sha256', password).update(String(expires)).digest('base64url');
  const same = (a, b) => crypto.timingSafeEqual(
    crypto.createHash('sha256').update(a).digest(),
    crypto.createHash('sha256').update(b).digest(),
  );

  router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (password.length < 12) return res.status(503).json({ error: 'The inbox is not configured.' });
    return next();
  });

  router.post('/login', limiter(10, 15 * 60 * 1000, { skipSuccessfulRequests: true }), (req, res) => {
    if (!same(text(req.body?.password), password)) return res.status(401).json({ error: 'Wrong password.' });
    const expires = Date.now() + SESSION_MS;
    return res.json({ token: `${expires}.${sign(expires)}` });
  });

  router.use((req, res, next) => {
    const [expires, signature] = bearer(req).split('.');
    if (!signature || !(Number(expires) > Date.now()) || !same(signature, sign(expires))) {
      return res.status(401).json({ error: 'Please sign in again.' });
    }
    return next();
  });

  router.get('/conversations', async (req, res) => {
    res.json({ conversations: await chat.listConversations(db) });
  });

  router.get('/conversations/:id/messages', async (req, res) => {
    const { id } = req.params;
    if (!isId(id)) return res.status(404).json({ error: 'Conversation not found.' });
    const messages = await chat.listChatMessages(db, id, after(req));
    if (messages.length) await chat.markSeen(db, id, messages.at(-1).id);
    return res.json({ messages });
  });

  router.post('/conversations/:id/messages', async (req, res) => {
    const body = readBody(req, res);
    if (!body) return undefined;
    const saved = isId(req.params.id) && await chat.addMessage(db, req.params.id, 'owner', body);
    if (!saved) return res.status(404).json({ error: 'Conversation not found.' });
    return res.status(201).json(saved);
  });

  return router;
}

module.exports = { chatRouter, adminRouter };
