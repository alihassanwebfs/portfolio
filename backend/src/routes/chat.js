'use strict';

const crypto = require('node:crypto');
const express = require('express');
const { rateLimit } = require('express-rate-limit');
const chat = require('../services/chat');
const social = require('../services/social');
const { listMessages, setMessageStatus, deleteMessage } = require('../services/messages');
const { EMAIL_PATTERN } = require('../validation');

const SESSION_MS = 12 * 60 * 60 * 1000;
const MAX_PER_CONVERSATION = 500;
const MAX_STORIES = 10;
const isJpeg = (data) => Buffer.isBuffer(data) && data.length > 100 && data.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]));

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
    const email = text(req.body?.email);
    const message = text(req.body?.message);
    const fields = {};
    if (name.length < 2 || name.length > 60) fields.name = 'Enter your name (2 to 60 characters).';
    if (email && (email.length > 100 || !EMAIL_PATTERN.test(email))) fields.email = 'Enter a valid email address or leave it empty.';
    if (!message || message.length > 1000) fields.message = 'Write a message of up to 1000 characters.';
    if (Object.keys(fields).length) return res.status(422).json({ error: Object.values(fields)[0], fields });
    return res.status(201).json(await chat.createConversation(db, { name, email, message }));
  });

  async function authorise(req, res, next) {
    const { id } = req.params;
    if (!isId(id) || !(await chat.ownsConversation(db, id, bearer(req)))) {
      return res.status(404).json({ error: 'Conversation not found.' });
    }
    return next();
  }

  router.get('/:id/messages', authorise, async (req, res) => {
    const { id } = req.params;
    const messages = await chat.listChatMessages(db, id, after(req));
    // "seen" is the newest message the visitor has actually had on screen.
    if (isId(req.query.seen)) await chat.markVisitorSeen(db, id, req.query.seen);
    res.json({ messages, ...await chat.conversationState(db, id) });
  });

  router.post('/:id/messages/:message/like', limiter(60, 60 * 1000), authorise, async (req, res) => {
    const { id, message } = req.params;
    const done = isId(message) && await chat.setLike(db, id, message, 'visitor', req.body?.liked === true);
    return done ? res.status(204).end() : res.status(404).json({ error: 'Message not found.' });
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
  const username = config.adminUsername || '';
  const password = config.adminPassword || '';
  const sign = (expires) => crypto.createHmac('sha256', password).update(String(expires)).digest('base64url');
  const same = (a, b) => crypto.timingSafeEqual(
    crypto.createHash('sha256').update(a).digest(),
    crypto.createHash('sha256').update(b).digest(),
  );

  router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (!username || password.length < 12) return res.status(503).json({ error: 'The inbox is not configured.' });
    return next();
  });

  router.post('/login', limiter(10, 15 * 60 * 1000, { skipSuccessfulRequests: true }), (req, res) => {
    // Both are always compared, so timing does not reveal which one was wrong.
    const nameOk = same(text(req.body?.username), username);
    const passwordOk = same(text(req.body?.password), password);
    if (!nameOk || !passwordOk) return res.status(401).json({ error: 'Wrong username or password.' });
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
    // Only an inbox that is on screen counts as "online".
    if (req.query.active === '1') await social.touchPresence(db);
    res.json({ conversations: await chat.listConversations(db) });
  });

  router.get('/conversations/:id/messages', async (req, res) => {
    const { id } = req.params;
    if (!isId(id)) return res.status(404).json({ error: 'Conversation not found.' });
    const messages = await chat.listChatMessages(db, id, after(req));
    if (req.query.seen === '1' && messages.length) await chat.markSeen(db, id, messages.at(-1).id);
    return res.json({ messages, ...await chat.conversationState(db, id) });
  });

  router.post('/conversations/:id/messages/:message/like', async (req, res) => {
    const { id, message } = req.params;
    const done = isId(id) && isId(message) && await chat.setLike(db, id, message, 'owner', req.body?.liked === true);
    return done ? res.status(204).end() : res.status(404).json({ error: 'Message not found.' });
  });

  router.post('/offline', async (req, res) => {
    await social.goOffline(db);
    res.status(204).end();
  });

  router.get('/stories', async (req, res) => {
    res.json({ stories: await social.listStories(db) });
  });

  // The browser shrinks the picture and sends it as a JPEG.
  router.post('/stories', express.raw({ type: 'image/jpeg', limit: '1mb' }), async (req, res) => {
    if (!isJpeg(req.body)) return res.status(422).json({ error: 'Choose a picture file.' });
    if ((await social.listStories(db)).length >= MAX_STORIES) {
      return res.status(429).json({ error: `You already have ${MAX_STORIES} stories. Delete one first.` });
    }
    return res.status(201).json(await social.addStory(db, req.body));
  });

  router.delete('/stories/:id', async (req, res) => {
    const deleted = isId(req.params.id) && await social.deleteStory(db, req.params.id);
    return deleted ? res.status(204).end() : res.status(404).json({ error: 'Story not found.' });
  });

  router.post('/conversations/:id/messages', async (req, res) => {
    const body = readBody(req, res);
    if (!body) return undefined;
    const saved = isId(req.params.id) && await chat.addMessage(db, req.params.id, 'owner', body);
    if (!saved) return res.status(404).json({ error: 'Conversation not found.' });
    return res.status(201).json(saved);
  });

  router.delete('/conversations/:id', async (req, res) => {
    const deleted = isId(req.params.id) && await chat.deleteConversation(db, req.params.id);
    return deleted ? res.status(204).end() : res.status(404).json({ error: 'Conversation not found.' });
  });

  // Messages sent through the contact form.
  router.get('/messages', async (req, res) => {
    res.json({ messages: await listMessages(db, 100) });
  });

  router.post('/messages/:id/read', async (req, res) => {
    const updated = isId(req.params.id) && await setMessageStatus(db, req.params.id, 'read');
    return updated ? res.json(updated) : res.status(404).json({ error: 'Message not found.' });
  });

  router.delete('/messages/:id', async (req, res) => {
    const deleted = isId(req.params.id) && await deleteMessage(db, req.params.id);
    return deleted ? res.status(204).end() : res.status(404).json({ error: 'Message not found.' });
  });

  return router;
}

module.exports = { chatRouter, adminRouter };
