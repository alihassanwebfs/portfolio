'use strict';

(() => {
  const { request, append, lastId } = window.ChatUI;
  const login = document.getElementById('login');
  const inbox = document.getElementById('inbox');
  const list = inbox.querySelector('ul');
  const empty = inbox.querySelector('.inbox-empty');
  const log = inbox.querySelector('.chat-log');
  const title = inbox.querySelector('.thread-title');
  const sendForm = inbox.querySelector('.chat-send');
  const threadError = inbox.querySelector('.thread-error');

  let token = sessionStorage.getItem('inbox-token');
  let current = null;
  let timer;

  function signOut(message = '') {
    token = null;
    current = null;
    sessionStorage.removeItem('inbox-token');
    clearTimeout(timer);
    log.replaceChildren();
    list.replaceChildren();
    sendForm.hidden = true;
    title.textContent = 'Select a chat';
    document.title = 'Chat inbox';
    inbox.hidden = true;
    login.hidden = false;
    login.querySelector('.error').textContent = message;
  }

  function item(conversation) {
    const row = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('aria-current', String(conversation.id === current));
    const name = document.createElement('strong');
    name.textContent = conversation.contact ? `${conversation.name} · ${conversation.contact}` : conversation.name;
    const preview = document.createElement('span');
    preview.textContent = conversation.last_body;
    button.append(name, preview);
    if (conversation.unread && conversation.id !== current) {
      const badge = document.createElement('b');
      badge.className = 'chat-badge';
      badge.textContent = conversation.unread;
      button.append(badge);
    }
    button.addEventListener('click', () => {
      current = conversation.id;
      title.textContent = name.textContent;
      log.replaceChildren();
      sendForm.hidden = false;
      refresh();
    });
    row.append(button);
    return row;
  }

  async function refresh() {
    try {
      if (current) {
        const opened = current;
        const { messages } = await request(`/admin/conversations/${opened}/messages?after=${lastId(log)}`, { token });
        if (opened === current) append(log, messages, 'owner');
      }
      const { conversations } = await request('/admin/conversations', { token });
      empty.hidden = conversations.length > 0;
      list.replaceChildren(...conversations.map(item));
      const unread = conversations.reduce((sum, c) => sum + (c.id === current ? 0 : c.unread), 0);
      document.title = unread ? `(${unread}) Chat inbox` : 'Chat inbox';
      threadError.textContent = '';
    } catch (problem) {
      if (problem.status === 401) signOut(problem.message);
      else threadError.textContent = 'Connection problem. Retrying…';
    }
  }

  async function poll() {
    clearTimeout(timer);
    // Keep polling in a background tab, but slowly, so the title shows new chats.
    await refresh();
    if (token) timer = setTimeout(poll, document.hidden ? 30000 : 5000);
  }

  function open() {
    login.hidden = true;
    inbox.hidden = false;
    poll();
  }

  login.addEventListener('submit', async (event) => {
    event.preventDefault();
    const output = login.querySelector('.error');
    output.textContent = '';
    try {
      ({ token } = await request('/admin/login', { body: { password: login.elements.password.value } }));
      sessionStorage.setItem('inbox-token', token);
      login.reset();
      open();
    } catch (problem) {
      output.textContent = problem.message;
    }
  });

  sendForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const input = sendForm.elements.body;
    const button = sendForm.querySelector('button');
    const text = input.value.trim();
    if (!text || button.disabled) return;
    button.disabled = true;
    try {
      await request(`/admin/conversations/${current}/messages`, { token, body: { body: text } });
      input.value = '';
      await refresh();
    } catch (problem) {
      threadError.textContent = problem.message;
    } finally {
      button.disabled = false;
      input.focus();
    }
  });

  document.getElementById('logout').addEventListener('click', () => signOut());
  if (token) open();
})();
