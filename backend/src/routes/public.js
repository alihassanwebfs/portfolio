'use strict';

const express = require('express');
const social = require('../services/social');

// What any visitor may see: whether the owner is online, and live stories.
function publicRouter({ db }) {
  const router = express.Router();

  router.get('/status', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const [presence, stories] = await Promise.all([social.getPresence(db), social.listStories(db)]);
    res.json({ ...presence, stories });
  });

  router.get('/stories/:id/image', async (req, res) => {
    const image = /^[1-9]\d{0,14}$/.test(req.params.id) && await social.getStoryImage(db, req.params.id);
    if (!image) return res.status(404).json({ error: 'Story not found.' });
    // The site is on another origin, so the picture must be embeddable there.
    res.set({ 'Cross-Origin-Resource-Policy': 'cross-origin', 'Cache-Control': 'public, max-age=60' });
    return res.type('image/jpeg').send(image);
  });

  return router;
}

module.exports = { publicRouter };
