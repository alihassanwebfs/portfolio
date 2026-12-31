'use strict';

// Shared by the visitor chat and the owner inbox.
window.ChatUI = {
  async request(path, { body, token, method = body ? 'POST' : 'GET' } = {}) {
    const response = await fetch(`${window.APP_CONFIG.apiUrl}/api${path}`, {
      method,
      headers: {
        ...(body && { 'Content-Type': 'application/json' }),
        ...(token && { Authorization: `Bearer ${token}` }),
      },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(20000),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw Object.assign(new Error(result.error || 'Something went wrong.'), { status: response.status });
    }
    return result;
  },

  // Adds only messages not yet shown. Text is set with textContent, never as HTML.
  append(log, messages, self) {
    for (const message of messages) {
      if (log.querySelector(`[data-id="${message.id}"]`)) continue;
      const bubble = document.createElement('p');
      bubble.className = `bubble ${message.sender === self ? 'mine' : 'theirs'}`;
      bubble.dataset.id = message.id;
      bubble.textContent = message.body;
      const time = document.createElement('time');
      time.textContent = new Date(message.created_at).toLocaleString([], {
        day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
      });
      bubble.append(time);
      const next = [...log.children].find((child) => Number(child.dataset.id) > Number(message.id));
      log.insertBefore(bubble, next || null);
      log.scrollTop = log.scrollHeight;
    }
  },

  lastId(log) {
    return log.lastElementChild?.dataset.id || 0;
  },
};
