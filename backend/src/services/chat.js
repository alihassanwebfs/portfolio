'use strict';

const crypto = require('node:crypto');

const hash = (token) => crypto.createHash('sha256').update(token).digest('hex');

async function createConversation(db, { name, email, message }) {
  // Only the hash is stored, so a database leak does not expose visitor tokens.
  const token = crypto.randomBytes(32).toString('base64url');
  // One statement, so a conversation is never saved without its first message.
  const { rows } = await db.query(
    `WITH c AS (
       INSERT INTO chat_conversations (token_hash, visitor_name, visitor_email)
       VALUES ($1, $2, $3) RETURNING id
     ), m AS (
       INSERT INTO chat_messages (conversation_id, sender, body) SELECT id, 'visitor', $4 FROM c
     )
     SELECT id FROM c`,
    [hash(token), name, email, message],
  );
  return { id: rows[0].id, token };
}

async function ownsConversation(db, id, token) {
  const { rows } = await db.query(
    'SELECT 1 FROM chat_conversations WHERE id = $1 AND token_hash = $2',
    [id, hash(token)],
  );
  return rows.length === 1;
}

// Updating the conversation first locks its row, so message ids within one
// conversation are committed in order and polling by id never skips one.
async function addMessage(db, conversationId, sender, body) {
  const { rows } = await db.query(
    `WITH c AS (
       UPDATE chat_conversations SET last_message_at = now() WHERE id = $1 RETURNING id
     )
     INSERT INTO chat_messages (conversation_id, sender, body)
     SELECT id, $2, $3 FROM c
     RETURNING id, sender, body, created_at`,
    [conversationId, sender, body],
  );
  return rows[0] || null;
}

async function listChatMessages(db, conversationId, after = 0) {
  const { rows } = await db.query(
    `SELECT id, sender, body, created_at FROM chat_messages
     WHERE conversation_id = $1 AND id > $2 ORDER BY id LIMIT 200`,
    [conversationId, after],
  );
  return rows;
}

async function countMessages(db, conversationId) {
  const { rows } = await db.query(
    'SELECT count(*)::int AS total FROM chat_messages WHERE conversation_id = $1',
    [conversationId],
  );
  return rows[0].total;
}

async function listConversations(db) {
  const { rows } = await db.query(
    `SELECT c.id, c.visitor_name AS name, c.visitor_email AS email, c.last_message_at,
            (SELECT body FROM chat_messages m WHERE m.conversation_id = c.id ORDER BY id DESC LIMIT 1) AS last_body,
            (SELECT count(*)::int FROM chat_messages m
              WHERE m.conversation_id = c.id AND m.sender = 'visitor' AND m.id > c.owner_seen_id) AS unread
     FROM chat_conversations c
     WHERE EXISTS (SELECT 1 FROM chat_messages m WHERE m.conversation_id = c.id)
     ORDER BY c.last_message_at DESC
     LIMIT 100`,
  );
  return rows;
}

async function deleteConversation(db, id) {
  const { rowCount } = await db.query('DELETE FROM chat_conversations WHERE id = $1', [id]);
  return rowCount === 1;
}

async function markSeen(db, conversationId, messageId) {
  await db.query(
    'UPDATE chat_conversations SET owner_seen_id = GREATEST(owner_seen_id, $2) WHERE id = $1',
    [conversationId, messageId],
  );
}

module.exports = {
  createConversation, ownsConversation, addMessage, listChatMessages, countMessages, listConversations, markSeen, deleteConversation,
};
