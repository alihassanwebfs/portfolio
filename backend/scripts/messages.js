'use strict';

// Owner tool for reading contact messages. There is deliberately no public
// endpoint for this, so no admin login has to be protected.
//   npm run messages               list the latest messages
//   npm run messages -- read 3     mark message 3 as read
//   npm run messages -- archive 3  archive message 3

const { loadConfig } = require('../src/config');
const { createPool } = require('../src/db');
const { listMessages, setMessageStatus } = require('../src/services/messages');

async function main() {
  const [action, id] = process.argv.slice(2);
  const db = createPool(loadConfig().databaseUrl);
  try {
    if (!action) {
      const rows = await listMessages(db);
      if (!rows.length) return console.log('No messages yet.');
      for (const row of rows) {
        // Strip control characters so a message cannot manipulate the terminal.
        const clean = (text) => text.replace(/[\u0000-\u0009\u000B-\u001F\u007F-\u009F]/g, '');
        console.log(`\n#${row.id} [${row.status}] ${row.created_at.toLocaleString()}`);
        console.log(`From: ${clean(row.name)} <${clean(row.email)}>`);
        console.log(`Subject: ${clean(row.subject)}\n${clean(row.message)}`);
      }
      return undefined;
    }

    const status = { read: 'read', archive: 'archived' }[action];
    if (!status || !/^\d+$/.test(id || '')) {
      process.exitCode = 1;
      return console.log('Usage: npm run messages -- [read|archive <id>]');
    }
    const updated = await setMessageStatus(db, id, status);
    return console.log(updated ? `Message ${updated.id} is now ${updated.status}.` : 'Message not found.');
  } finally {
    await db.end();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
