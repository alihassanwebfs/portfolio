'use strict';

// Every query is parameterised: user input is never concatenated into SQL.

async function createMessage(db, { name, email, subject, message }) {
  const { rows } = await db.query(
    `INSERT INTO contact_messages (name, email, subject, message)
     VALUES ($1, $2, $3, $4)
     RETURNING id, created_at`,
    [name, email, subject, message],
  );
  return rows[0];
}

async function listMessages(db, limit = 20) {
  const { rows } = await db.query(
    `SELECT id, name, email, subject, message, status, created_at, updated_at
     FROM contact_messages
     ORDER BY created_at DESC, id DESC
     LIMIT $1`,
    [limit],
  );
  return rows;
}

async function setMessageStatus(db, id, status) {
  const { rows } = await db.query(
    `UPDATE contact_messages SET status = $2, updated_at = now()
     WHERE id = $1
     RETURNING id, status, updated_at`,
    [id, status],
  );
  return rows[0] || null;
}

async function deleteMessage(db, id) {
  const { rowCount } = await db.query('DELETE FROM contact_messages WHERE id = $1', [id]);
  return rowCount === 1;
}

module.exports = { createMessage, listMessages, setMessageStatus, deleteMessage };
