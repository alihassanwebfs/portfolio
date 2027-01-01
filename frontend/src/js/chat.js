'use strict';

(() => {
  const UI = window.ChatUI;
  const { request, lastId } = UI;
  const KEY = 'portfolio-chat';
  const root = document.getElementById('chat');
  const toggle = root.querySelector('.chat-toggle');
  const panel = root.querySelector('.chat-panel');
  const badge = root.querySelector('.chat-badge');
  const log = root.querySelector('.chat-log');
  const startForm = root.querySelector('.chat-start');
  const sendForm = root.querySelector('.chat-send');
  const error = root.querySelector('.chat-error');

  // The visitor's browser keeps the key to their own conversation.
  let session = JSON.parse(localStorage.getItem(KEY) || 'null');
  let seen = session?.seen || 0;
  let timer;
  let statusAt = 0;
  let stories = [];

  /* Owner's online status and stories */
  async function status() {
    statusAt = Date.now();
    try {
      const result = await request('/status');
      stories = result.stories;
      root.classList.toggle('online', result.online);
      root.querySelector('.chat-activity').textContent = UI.activity(result);
      document.querySelectorAll('.story-ring').forEach((ring) => ring.classList.toggle('has-story', stories.length > 0));
      const pill = document.querySelector('.story-pill');
      pill.hidden = stories.length === 0;
      if (stories.length) pill.querySelector('img').src = window.Stories.url(stories.at(-1));
    } catch {
      // Status is a nicety; the chat still works without it.
    }
  }

  document.querySelectorAll('[data-my-story]').forEach((button) => {
    button.addEventListener('click', () => {
      if (stories.length) window.Stories.open(stories);
      else if (button.closest('.site-header')) scrollTo({ top: 0 });
    });
  });

  function show() {
    startForm.hidden = Boolean(session);
    log.hidden = sendForm.hidden = !session;
  }

  function save() {
    localStorage.setItem(KEY, JSON.stringify({ ...session, seen }));
  }

  async function refresh() {
    if (!session) return;
    try {
      const read = panel.hidden || document.hidden ? '' : `&seen=${lastId(log)}`;
      const result = await request(`/chat/${session.id}/messages?after=${lastId(log)}${read}`, session);
      UI.append(log, result.messages, 'visitor');
      UI.mark(log, result, 'visitor');
      const replies = [...log.querySelectorAll('.theirs')].filter((b) => Number(b.dataset.id) > Number(seen));
      if (!panel.hidden) {
        seen = lastId(log);
        save();
        badge.hidden = true;
      } else {
        badge.hidden = replies.length === 0;
        badge.textContent = replies.length;
      }
      error.textContent = '';
    } catch (problem) {
      if (problem.status === 404) {
        localStorage.removeItem(KEY);
        session = null;
        log.replaceChildren();
        show();
      }
    }
  }

  // Poll quickly while the chat is open and slowly while it is closed.
  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      if (!document.hidden) {
        await refresh();
        if (Date.now() - statusAt > (panel.hidden ? 90000 : 15000)) await status();
      }
      schedule();
    }, panel.hidden ? 30000 : 4000);
  }

  function setOpen(open) {
    panel.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    if (open) {
      refresh();
      status();
      (session ? sendForm.elements.body : startForm.elements.name).focus();
    } else {
      toggle.focus();
    }
    schedule();
  }

  toggle.addEventListener('click', () => setOpen(panel.hidden));
  root.querySelector('.chat-close').addEventListener('click', () => setOpen(false));
  panel.addEventListener('keydown', (event) => event.key === 'Escape' && setOpen(false));

  UI.likes(log, (id, liked) => {
    request(`/chat/${session.id}/messages/${id}/like`, { token: session.token, body: { liked } })
      .catch((problem) => { error.textContent = problem.message; });
  });

  startForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = startForm.querySelector('button');
    button.disabled = true;
    error.textContent = '';
    try {
      session = await request('/chat', { body: Object.fromEntries(new FormData(startForm)) });
      save();
      show();
      await refresh();
      sendForm.elements.body.focus();
    } catch (problem) {
      error.textContent = problem.message;
    } finally {
      button.disabled = false;
    }
  });

  sendForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const input = sendForm.elements.body;
    const button = sendForm.querySelector('button');
    const text = input.value.trim();
    if (!text || button.disabled) return;
    button.disabled = true;
    error.textContent = '';
    try {
      await request(`/chat/${session.id}/messages`, { token: session.token, body: { body: text } });
      input.value = '';
      // Fetch from the last shown id so a reply sent just before is not skipped.
      await refresh();
    } catch (problem) {
      error.textContent = problem.message;
    } finally {
      button.disabled = false;
      input.focus();
    }
  });

  root.hidden = false;
  show();
  status();
  refresh();
  schedule();
})();
