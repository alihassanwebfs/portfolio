'use strict';

const ONLINE_SECONDS = 45;

async function touchPresence(db, secondsAgo = 0) {
  await db.query(
    `INSERT INTO owner_presence (id, last_seen) VALUES (1, now() - make_interval(secs => $1))
     ON CONFLICT (id) DO UPDATE SET last_seen = EXCLUDED.last_seen`,
    [secondsAgo],
  );
}

// Marks the owner offline at once instead of waiting for the timeout.
const goOffline = (db) => touchPresence(db, ONLINE_SECONDS + 1);

async function getPresence(db) {
  const { rows } = await db.query(
    `SELECT last_seen, last_seen > now() - make_interval(secs => $1) AS online
     FROM owner_presence WHERE id = 1`,
    [ONLINE_SECONDS],
  );
  return { online: Boolean(rows[0]?.online), lastSeen: rows[0]?.last_seen || null };
}

async function listStories(db) {
  const { rows } = await db.query(
    'SELECT id, created_at, expires_at FROM stories WHERE expires_at > now() ORDER BY id LIMIT 20',
  );
  return rows;
}

async function addStory(db, image) {
  // Expired pictures are removed whenever a new one arrives.
  await db.query('DELETE FROM stories WHERE expires_at <= now()');
  const { rows } = await db.query('INSERT INTO stories (image) VALUES ($1) RETURNING id, created_at, expires_at', [image]);
  return rows[0];
}

async function getStoryImage(db, id) {
  const { rows } = await db.query('SELECT image FROM stories WHERE id = $1 AND expires_at > now()', [id]);
  return rows[0]?.image || null;
}

async function deleteStory(db, id) {
  const { rowCount } = await db.query('DELETE FROM stories WHERE id = $1', [id]);
  return rowCount === 1;
}

module.exports = { touchPresence, goOffline, getPresence, listStories, addStory, getStoryImage, deleteStory };
