'use strict';

const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../src/create-app');
const { createPool } = require('../src/db');
const { migrate } = require('../scripts/migrate');

const url = process.env.TEST_DATABASE_URL;
const PASSWORD = 'correct-horse-battery';

describe('live chat API', { skip: !url && 'TEST_DATABASE_URL is not set' }, () => {
  let db;
  let server;
  let base;

  const call = (path, { body, token } = {}) =>
    fetch(`${base}/api${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
      body: body && JSON.stringify(body),
    });

  before(async () => {
    db = createPool(url);
    await migrate(db);
    await db.query('TRUNCATE chat_conversations, chat_messages RESTART IDENTITY');
    server = createApp({ db, config: { allowedOrigins: [], contactLimit: 100, adminPassword: PASSWORD } }).listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    base = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    server.close();
    await db.end();
  });

  test('visitor and owner exchange saved messages', async () => {
    const visitor = await (await call('/chat', { body: { name: 'Client', contact: '0300' } })).json();
    const path = `/chat/${visitor.id}/messages`;
    assert.equal((await call(path, { token: visitor.token, body: { body: 'I want to hire you' } })).status, 201);

    const { token } = await (await call('/admin/login', { body: { password: PASSWORD } })).json();
    let list = (await (await call('/admin/conversations', { token })).json()).conversations;
    assert.equal(list[0].unread, 1);
    assert.equal(list[0].name, 'Client');

    await call(`/admin/conversations/${visitor.id}/messages`, { token });
    list = (await (await call('/admin/conversations', { token })).json()).conversations;
    assert.equal(list[0].unread, 0);

    const reply = await call(`/admin/conversations/${visitor.id}/messages`, { token, body: { body: 'Sure' } });
    assert.equal(reply.status, 201);
    const { messages } = await (await call(path, { token: visitor.token })).json();
    assert.deepEqual(messages.map((m) => [m.sender, m.body]), [['visitor', 'I want to hire you'], ['owner', 'Sure']]);
    const newer = await (await call(`${path}?after=${messages[0].id}`, { token: visitor.token })).json();
    assert.equal(newer.messages.length, 1);
  });

  test('a visitor cannot open someone else\'s chat', async () => {
    const first = await (await call('/chat', { body: { name: 'First' } })).json();
    const second = await (await call('/chat', { body: { name: 'Second' } })).json();
    assert.equal((await call(`/chat/${first.id}/messages`, { token: second.token })).status, 404);
    assert.equal((await call(`/chat/${first.id}/messages`)).status, 404);
    assert.equal((await call('/admin/conversations', { token: second.token })).status, 401);
  });

  test('the inbox rejects wrong passwords and forged or expired tokens', async () => {
    assert.equal((await call('/admin/login', { body: { password: 'wrong' } })).status, 401);
    assert.equal((await call('/admin/conversations')).status, 401);
    assert.equal((await call('/admin/conversations', { token: `${Date.now() + 100000}.forged` })).status, 401);
    assert.equal((await call('/admin/conversations', { token: '1.anything' })).status, 401);
  });

  test('empty and oversized input is refused', async () => {
    assert.equal((await call('/chat', { body: { name: 'a' } })).status, 422);
    const v = await (await call('/chat', { body: { name: 'Valid' } })).json();
    for (const body of ['   ', 'x'.repeat(1001)]) {
      assert.equal((await call(`/chat/${v.id}/messages`, { token: v.token, body: { body } })).status, 422);
    }
  });
});
