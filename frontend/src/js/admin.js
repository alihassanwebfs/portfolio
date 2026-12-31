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

  const emailLink = inbox.querySelector('.thread-email');
  const removeChat = inbox.querySelector('.thread-delete');
  const chats = inbox.querySelector('.inbox');
  const forms = document.getElementById('forms');
  const formsList = forms.querySelector('.forms-list');
  const tabs = [...inbox.querySelectorAll('[data-tab]')];
  const when = (value) => new Date(value).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });

  let token = sessionStorage.getItem('inbox-token');
  let current = null;
  let timer;

  function closeThread() {
    current = null;
    log.replaceChildren();
    sendForm.hidden = removeChat.hidden = emailLink.hidden = true;
    title.textContent = 'Select a chat';
  }

  function signOut(message = '') {
    token = null;
    closeThread();
    formsList.replaceChildren();
    sessionStorage.removeItem('inbox-token');
    clearTimeout(timer);
    list.replaceChildren();
    document.title = 'Admin panel';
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
    name.textContent = conversation.name;
    const meta = document.createElement('small');
    meta.textContent = [conversation.email, when(conversation.last_message_at)].filter(Boolean).join(' · ');
    const preview = document.createElement('span');
    preview.textContent = conversation.last_body;
    button.append(name, meta, preview);
    if (conversation.unread && conversation.id !== current) {
      const badge = document.createElement('b');
      badge.className = 'chat-badge';
      badge.textContent = conversation.unread;
      button.append(badge);
    }
    button.addEventListener('click', () => {
      current = conversation.id;
      title.textContent = conversation.name;
      emailLink.textContent = conversation.email;
      emailLink.href = `mailto:${conversation.email}`;
      emailLink.hidden = !conversation.email;
      log.replaceChildren();
      sendForm.hidden = removeChat.hidden = false;
      refresh();
    });
    row.append(button);
    return row;
  }

  function actionButton(label, action) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'button outline';
    button.textContent = label;
    button.addEventListener('click', async () => {
      button.disabled = true;
      try {
        await action();
        await refresh();
      } catch (problem) {
        button.disabled = false;
        threadError.textContent = problem.message;
      }
    });
    return button;
  }

  function formCard(message) {
    const card = document.createElement('article');
    card.className = 'card';
    const add = (tag, text) => {
      const element = document.createElement(tag);
      element.textContent = text;
      card.append(element);
      return element;
    };
    add('h2', message.subject);
    add('p', `${message.name} · ${when(message.created_at)}${message.status === 'new' ? ' · NEW' : ''}`).className = 'meta';
    add('p', message.message).className = 'form-body';
    const reply = add('a', `Reply by email to ${message.email}`);
    reply.href = `mailto:${message.email}?subject=${encodeURIComponent(`Re: ${message.subject}`)}`;
    const actions = add('div', '');
    actions.className = 'actions';
    if (message.status === 'new') {
      actions.append(actionButton('Mark as read', () => request(`/admin/messages/${message.id}/read`, { token, body: {} })));
    }
    actions.append(actionButton('Delete', async () => {
      if (confirm('Delete this message permanently?')) await request(`/admin/messages/${message.id}`, { token, method: 'DELETE' });
    }));
    return card;
  }

  let formsShown = '';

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
      const { messages: submissions } = await request('/admin/messages', { token });
      const fresh = submissions.filter((m) => m.status === 'new').length;
      // Redraw only on change, so buttons keep focus between polls.
      const signature = JSON.stringify(submissions.map((m) => [m.id, m.status]));
      if (signature !== formsShown) {
        formsShown = signature;
        formsList.replaceChildren(...submissions.map(formCard));
        forms.querySelector('.forms-empty').hidden = submissions.length > 0;
      }
      tabs[1].textContent = fresh ? `Contact form (${fresh})` : 'Contact form';
      tabs[0].textContent = unread ? `Chats (${unread})` : 'Chats';
      document.title = unread + fresh ? `(${unread + fresh}) Admin panel` : 'Admin panel';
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
    formsShown = '';
    inbox.hidden = false;
    poll();
  }

  login.addEventListener('submit', async (event) => {
    event.preventDefault();
    const output = login.querySelector('.error');
    output.textContent = '';
    try {
      ({ token } = await request('/admin/login', { body: { username: login.elements.username.value, password: login.elements.password.value } }));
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

  removeChat.addEventListener('click', async () => {
    if (!confirm('Delete this whole conversation permanently?')) return;
    try {
      await request(`/admin/conversations/${current}`, { token, method: 'DELETE' });
      closeThread();
      await refresh();
    } catch (problem) {
      threadError.textContent = problem.message;
    }
  });

  tabs.forEach((tab) => tab.addEventListener('click', () => {
    tabs.forEach((other) => other.setAttribute('aria-pressed', String(other === tab)));
    chats.hidden = tab.dataset.tab !== 'chats';
    forms.hidden = tab.dataset.tab !== 'forms';
  }));

  document.getElementById('logout').addEventListener('click', () => signOut());
  if (token) open();
})();
