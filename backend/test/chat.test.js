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
    server = createApp({ db, config: { allowedOrigins: [], contactLimit: 100, adminUsername: 'owner', adminPassword: PASSWORD } }).listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    base = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    server.close();
    await db.end();
  });

  test('visitor and owner exchange saved messages', async () => {
    const visitor = await (await call('/chat', { body: { name: 'Client', email: 'c@example.com', message: 'Hello' } })).json();
    const path = `/chat/${visitor.id}/messages`;
    assert.equal((await call(path, { token: visitor.token, body: { body: 'I want to hire you' } })).status, 201);

    const { token } = await (await call('/admin/login', { body: { username: 'owner', password: PASSWORD } })).json();
    let list = (await (await call('/admin/conversations', { token })).json()).conversations;
    assert.equal(list[0].unread, 2);
    assert.equal(list[0].email, 'c@example.com');
    assert.equal(list[0].name, 'Client');

    await call(`/admin/conversations/${visitor.id}/messages?seen=1`, { token });
    list = (await (await call('/admin/conversations', { token })).json()).conversations;
    assert.equal(list[0].unread, 0);

    const reply = await call(`/admin/conversations/${visitor.id}/messages`, { token, body: { body: 'Sure' } });
    assert.equal(reply.status, 201);
    const { messages } = await (await call(path, { token: visitor.token })).json();
    assert.deepEqual(messages.map((m) => [m.sender, m.body]), [['visitor', 'Hello'], ['visitor', 'I want to hire you'], ['owner', 'Sure']]);
    const newer = await (await call(`${path}?after=${messages[0].id}`, { token: visitor.token })).json();
    assert.equal(newer.messages.length, 2);
  });

  test('a visitor cannot open someone else\'s chat', async () => {
    const first = await (await call('/chat', { body: { name: 'First', message: 'one' } })).json();
    const second = await (await call('/chat', { body: { name: 'Second', message: 'two' } })).json();
    assert.equal((await call(`/chat/${first.id}/messages`, { token: second.token })).status, 404);
    assert.equal((await call(`/chat/${first.id}/messages`)).status, 404);
    assert.equal((await call('/admin/conversations', { token: second.token })).status, 401);
  });

  test('the inbox rejects wrong passwords and forged or expired tokens', async () => {
    assert.equal((await call('/admin/login', { body: { username: 'owner', password: 'wrong' } })).status, 401);
    assert.equal((await call('/admin/login', { body: { username: 'other', password: PASSWORD } })).status, 401);
    for (const path of ['/admin/conversations', '/admin/messages']) assert.equal((await call(path)).status, 401);
    assert.equal((await call('/admin/conversations', { token: `${Date.now() + 100000}.forged` })).status, 401);
    assert.equal((await call('/admin/conversations', { token: '1.anything' })).status, 401);
  });

  test('the owner manages contact form messages and deletes chats', async () => {
    const { token } = await (await call('/admin/login', { body: { username: 'owner', password: PASSWORD } })).json();
    const del = (path) => fetch(`${base}/api${path}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
    const { rows } = await db.query(
      "INSERT INTO contact_messages (name, email, subject, message) VALUES ('Form', 'f@example.com', 'Subject', 'A long enough message') RETURNING id",
    );
    const { messages } = await (await call('/admin/messages', { token })).json();
    assert.ok(messages.some((m) => m.name === 'Form' && m.status === 'new'));
    assert.equal((await call(`/admin/messages/${rows[0].id}/read`, { token, body: {} })).status, 200);
    assert.equal((await del(`/admin/messages/${rows[0].id}`)).status, 204);

    const v = await (await call('/chat', { body: { name: 'Temporary', message: 'bye' } })).json();
    assert.equal((await del(`/admin/conversations/${v.id}`)).status, 204);
    assert.equal((await call(`/chat/${v.id}/messages`, { token: v.token })).status, 404);
  });

  test('read receipts and likes reach both sides', async () => {
    const { token } = await (await call('/admin/login', { body: { username: 'owner', password: PASSWORD } })).json();
    const v = await (await call('/chat', { body: { name: 'Liker', message: 'hello' } })).json();
    const path = `/chat/${v.id}/messages`;
    const admin = `/admin/conversations/${v.id}/messages`;

    let state = await (await call(path, { token: v.token })).json();
    assert.equal(Number(state.ownerSeen), 0);
    const first = state.messages[0].id;
    await call(`${admin}?seen=1`, { token });
    assert.equal((await call(`${admin}/${first}/like`, { token, body: { liked: true } })).status, 204);
    state = await (await call(`${path}?after=${first}`, { token: v.token })).json();
    assert.equal(state.ownerSeen, first);
    assert.deepEqual(state.likes, [{ id: first, owner: true, visitor: false }]);

    const reply = await (await call(admin, { token, body: { body: 'hi back' } })).json();
    await call(`${path}?seen=${reply.id}`, { token: v.token });
    assert.equal((await call(`${path}/${reply.id}/like`, { token: v.token, body: { liked: true } })).status, 204);
    state = await (await call(admin, { token })).json();
    assert.equal(state.visitorSeen, reply.id);
    assert.ok(state.likes.some((l) => l.id === reply.id && l.visitor));
    assert.equal((await call(`${path}/999999/like`, { token: v.token, body: { liked: true } })).status, 404);
  });

  test('online status and 24-hour stories', async () => {
    const { token } = await (await call('/admin/login', { body: { username: 'owner', password: PASSWORD } })).json();
    await db.query('TRUNCATE stories, owner_presence');
    assert.equal((await (await call('/status')).json()).online, false);
    await call('/admin/conversations?active=1', { token });
    assert.equal((await (await call('/status')).json()).online, true);
    await call('/admin/offline', { token, body: {} });
    assert.equal((await (await call('/status')).json()).online, false);

    const upload = (data, auth = token) => fetch(`${base}/api/admin/stories`, {
      method: 'POST', headers: { 'Content-Type': 'image/jpeg', Authorization: `Bearer ${auth}` }, body: data,
    });
    const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 1)]);
    assert.equal((await upload(jpeg, 'wrong')).status, 401);
    assert.equal((await upload(Buffer.alloc(300, 2))).status, 422);
    const story = await (await upload(jpeg)).json();
    assert.equal(Math.round((new Date(story.expires_at) - new Date(story.created_at)) / 3600000), 24);

    const image = await call(`/stories/${story.id}/image`);
    assert.equal(image.headers.get('cross-origin-resource-policy'), 'cross-origin');
    assert.deepEqual(Buffer.from(await image.arrayBuffer()), jpeg);

    await db.query("UPDATE stories SET expires_at = now() - interval '1 second'");
    assert.equal((await (await call('/status')).json()).stories.length, 0);
    assert.equal((await call(`/stories/${story.id}/image`)).status, 404);
  });

  test('empty and oversized input is refused', async () => {
    for (const bad of [{ name: 'a', message: 'hi' }, { name: 'Valid' }, { name: 'Valid', message: 'hi', email: 'nope' }]) {
      assert.equal((await call('/chat', { body: bad })).status, 422);
    }
    const v = await (await call('/chat', { body: { name: 'Valid', message: 'hi' } })).json();
    for (const body of ['   ', 'x'.repeat(1001)]) {
      assert.equal((await call(`/chat/${v.id}/messages`, { token: v.token, body: { body } })).status, 422);
    }
  });
});
