'use strict';

(() => {
  const UI = window.ChatUI;
  const { request, lastId } = UI;
  const threadInitial = inbox_('.thread-person .initial');
  const tray = document.getElementById('tray');
  const trayStatus = inbox_('.tray-status');
  const storyFile = document.getElementById('story-file');
  const myRing = document.getElementById('my-ring');
  let stories = [];
  let storiesShown = '';

  function inbox_(selector) { return document.querySelector(`#inbox ${selector}`); }

  const avatar = (id, name) => {
    const circle = document.createElement('span');
    circle.className = 'initial';
    circle.setAttribute('aria-hidden', 'true');
    circle.textContent = [...name][0].toUpperCase();
    circle.style.filter = `hue-rotate(${(Number(id) * 67) % 360}deg)`;
    return circle;
  };

  async function removeStory(story) {
    await request(`/admin/stories/${story.id}`, { token, method: 'DELETE' });
    trayStatus.textContent = 'Story deleted.';
    await refresh();
  }

  function drawStories(list) {
    stories = list;
    myRing.classList.toggle('has-story', list.length > 0);
    const signature = list.map((story) => story.id).join();
    if (signature === storiesShown) return;
    storiesShown = signature;
    tray.replaceChildren(...list.map((story, index) => {
      const button = document.createElement('button');
      button.type = 'button';
      const circle = document.createElement('span');
      circle.className = 'circle';
      const picture = document.createElement('img');
      picture.src = window.Stories.url(story);
      picture.alt = '';
      circle.append(picture);
      const hours = Math.max(1, Math.ceil((new Date(story.expires_at) - Date.now()) / 3600000));
      button.append(circle, `${hours}h left`);
      button.addEventListener('click', () => window.Stories.open(stories, { onDelete: removeStory, start: index }));
      return button;
    }));
  }

  // Shrinks the chosen photo in the browser, which also drops its hidden metadata.
  async function shrink(file) {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1080 / bitmap.width, 1920 / bitmap.height);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const context = canvas.getContext('2d');
    context.fillStyle = '#000';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.85, 0.7, 0.5]) {
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
      if (blob.size < 1_000_000) return blob;
    }
    throw new Error('This picture is too large.');
  }

  storyFile.addEventListener('change', async () => {
    const [file] = storyFile.files;
    if (!file) return;
    trayStatus.textContent = 'Uploading…';
    try {
      await request('/admin/stories', { token, file: await shrink(file) });
      trayStatus.textContent = 'Story added. It disappears after 24 hours.';
      await refresh();
    } catch (problem) {
      trayStatus.textContent = problem.name === 'InvalidStateError' ? 'Choose a picture file.' : problem.message;
    }
    storyFile.value = '';
  });

  myRing.addEventListener('click', () => {
    if (stories.length) window.Stories.open(stories, { onDelete: removeStory });
    else storyFile.click();
  });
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
    sendForm.hidden = removeChat.hidden = emailLink.hidden = threadInitial.hidden = true;
    title.textContent = 'Select a chat';
  }

  function signOut(message = '') {
    token = null;
    closeThread();
    formsList.replaceChildren();
    tray.replaceChildren();
    storiesShown = '';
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
    row.className = conversation.unread && conversation.id !== current ? 'unread' : '';
    const meta = document.createElement('small');
    meta.textContent = [conversation.email, when(conversation.last_message_at)].filter(Boolean).join(' · ');
    const preview = document.createElement('span');
    preview.className = 'preview';
    preview.textContent = conversation.last_body;
    button.append(avatar(conversation.id, conversation.name), name, meta, preview);
    if (conversation.unread && conversation.id !== current) {
      const badge = document.createElement('b');
      badge.className = 'chat-badge';
      badge.textContent = conversation.unread;
      button.append(badge);
    }
    button.addEventListener('click', () => {
      current = conversation.id;
      title.textContent = conversation.name;
      threadInitial.textContent = [...conversation.name][0].toUpperCase();
      threadInitial.style.filter = `hue-rotate(${(Number(conversation.id) * 67) % 360}deg)`;
      threadInitial.hidden = false;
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
        const read = document.hidden ? 0 : 1;
        const result = await request(`/admin/conversations/${opened}/messages?after=${lastId(log)}&seen=${read}`, { token });
        if (opened === current) {
          UI.append(log, result.messages, 'owner');
          UI.mark(log, result, 'owner');
        }
      }
      const active = document.hidden ? 0 : 1;
      const { conversations } = await request(`/admin/conversations?active=${active}`, { token });
      drawStories((await request('/admin/stories', { token })).stories);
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

  UI.likes(log, (id, liked) => {
    request(`/admin/conversations/${current}/messages/${id}/like`, { token, body: { liked } })
      .catch((problem) => { threadError.textContent = problem.message; });
  });

  document.getElementById('logout').addEventListener('click', async () => {
    await request('/admin/offline', { token, body: {} }).catch(() => {});
    signOut();
  });
  if (token) open();
})();
