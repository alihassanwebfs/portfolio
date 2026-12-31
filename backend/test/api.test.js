'use strict';

// Integration tests against a real PostgreSQL database.
// Set TEST_DATABASE_URL to a disposable database: the messages table is emptied.

const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../src/create-app');
const { createPool } = require('../src/db');
const { migrate } = require('../scripts/migrate');
const { listMessages, setMessageStatus } = require('../src/services/messages');

const url = process.env.TEST_DATABASE_URL;
const ORIGIN = 'https://site.example';
const valid = {
  name: 'Test Person',
  email: 'test@example.com',
  subject: 'Hello there',
  message: "Testing quotes '; DROP TABLE contact_messages; -- and more",
};

describe('portfolio API', { skip: !url && 'TEST_DATABASE_URL is not set' }, () => {
  let db;
  const servers = [];

  async function start(overrides = {}, database = db) {
    const app = createApp({ db: database, config: { allowedOrigins: [ORIGIN], contactLimit: 100, ...overrides } });
    const server = app.listen(0);
    servers.push(server);
    await new Promise((resolve) => server.once('listening', resolve));
    return `http://127.0.0.1:${server.address().port}`;
  }

  const post = (base, body, headers = {}) =>
    fetch(`${base}/api/contact`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN, ...headers },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    });

  let base;
  before(async () => {
    db = createPool(url);
    await migrate(db);
    await db.query('TRUNCATE contact_messages RESTART IDENTITY');
    base = await start();
  });

  after(async () => {
    for (const server of servers) server.close();
    await db.end();
  });

  test('running migrations again changes nothing', async () => {
    assert.deepEqual(await migrate(db), []);
  });

  test('health reports a connected database', async () => {
    const res = await fetch(`${base}/api/health`);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { status: 'ok', database: 'connected' });
  });

  test('a valid message is inserted, read back and updated', async () => {
    const res = await post(base, valid);
    assert.equal(res.status, 201);
    assert.equal(res.headers.get('access-control-allow-origin'), ORIGIN);

    const [row] = await listMessages(db);
    assert.equal(row.message, valid.message);
    assert.equal(row.status, 'new');

    const updated = await setMessageStatus(db, row.id, 'read');
    assert.equal(updated.status, 'read');
    assert.equal(await setMessageStatus(db, 999999, 'read'), null);
  });

  test('data persists across a new connection pool', async () => {
    const other = createPool(url);
    assert.equal((await listMessages(other))[0].email, valid.email);
    await other.end();
  });

  test('invalid fields return 422 and save nothing', async () => {
    const before = (await listMessages(db)).length;
    const res = await post(base, { name: 'a', email: 'bad', subject: '', message: 'short' });
    assert.equal(res.status, 422);
    assert.deepEqual(Object.keys((await res.json()).fields).sort(), ['email', 'message', 'name', 'subject']);
    assert.equal((await listMessages(db)).length, before);
  });

  test('honeypot submissions are dropped', async () => {
    const before = (await listMessages(db)).length;
    assert.equal((await post(base, { ...valid, website: 'spam' })).status, 201);
    assert.equal((await listMessages(db)).length, before);
  });

  test('bad requests get the right status codes', async () => {
    assert.equal((await post(base, '{oops')).status, 400);
    assert.equal((await post(base, 'x', { 'Content-Type': 'text/plain' })).status, 415);
    assert.equal((await post(base, { ...valid, message: 'x'.repeat(30000) })).status, 413);
    assert.equal((await post(base, valid, { Origin: 'https://evil.example' })).status, 403);
    assert.equal((await fetch(`${base}/api/contact`)).status, 405);
    assert.equal((await fetch(`${base}/nope`)).status, 404);
  });

  test('repeated submissions are rate limited', async () => {
    const limited = await start({ contactLimit: 2 });
    const codes = [];
    for (let i = 0; i < 3; i += 1) codes.push((await post(limited, valid)).status);
    assert.deepEqual(codes, [201, 201, 429]);
  });

  test('a database outage gives safe errors', async () => {
    const broken = { query: async () => { throw new Error('secret connection detail'); } };
    const down = await start({}, broken);
    assert.equal((await fetch(`${down}/api/health`)).status, 503);
    const res = await post(down, valid);
    assert.equal(res.status, 500);
    assert.doesNotMatch(await res.text(), /secret/);
  });
});
