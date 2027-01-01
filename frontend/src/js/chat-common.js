'use strict';

// Shared by the visitor chat and the owner inbox.
window.ChatUI = {
  async request(path, { body, file, token, method = body || file ? 'POST' : 'GET' } = {}) {
    const response = await fetch(`${window.APP_CONFIG.apiUrl}/api${path}`, {
      method,
      headers: {
        ...(body && { 'Content-Type': 'application/json' }),
        ...(file && { 'Content-Type': 'image/jpeg' }),
        ...(token && { Authorization: `Bearer ${token}` }),
      },
      body: file || (body && JSON.stringify(body)),
      signal: AbortSignal.timeout(30000),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw Object.assign(new Error(result.error || 'Something went wrong.'), { status: response.status });
    }
    return result;
  },

  lastId(log) {
    const bubbles = log.querySelectorAll('[data-id]');
    return bubbles.length ? bubbles[bubbles.length - 1].dataset.id : 0;
  },

  // Adds only messages not yet shown. Text is set with textContent, never as HTML.
  append(log, messages, self) {
    for (const message of messages) {
      if (log.querySelector(`[data-id="${message.id}"]`)) continue;
      const bubble = document.createElement('p');
      bubble.className = `bubble ${message.sender === self ? 'mine' : 'theirs'}`;
      bubble.dataset.id = message.id;
      bubble.tabIndex = 0;
      bubble.title = 'Double-tap to like';
      bubble.textContent = message.body;
      const time = document.createElement('time');
      time.textContent = new Date(message.created_at).toLocaleString([], {
        day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
      });
      bubble.append(time);
      const next = [...log.querySelectorAll('[data-id]')].find((other) => Number(other.dataset.id) > Number(message.id));
      log.insertBefore(bubble, next || null);
      log.scrollTop = log.scrollHeight;
    }
  },

  // Applies likes and the "Seen" line from a server reply.
  mark(log, { likes = [], ownerSeen = 0, visitorSeen = 0 }, self) {
    const byId = new Map(likes.map((like) => [String(like.id), like]));
    log.querySelectorAll('[data-id]').forEach((bubble) => {
      const like = byId.get(bubble.dataset.id);
      bubble.classList.toggle('liked', Boolean(like));
      bubble.dataset.myLike = like?.[self] ? '1' : '';
    });
    const mine = [...log.querySelectorAll('.bubble.mine')].at(-1);
    let receipt = log.querySelector('.receipt');
    if (!mine || mine !== log.querySelectorAll('[data-id]')[log.querySelectorAll('[data-id]').length - 1]) {
      receipt?.remove();
      return;
    }
    receipt ||= Object.assign(document.createElement('small'), { className: 'receipt' });
    const seen = Number(self === 'owner' ? visitorSeen : ownerSeen) >= Number(mine.dataset.id);
    receipt.textContent = seen ? 'Seen' : 'Sent';
    if (log.lastElementChild !== receipt) log.append(receipt);
  },

  // Double-tap (or Enter on a focused message) likes or unlikes it.
  likes(log, send) {
    const toggle = (bubble) => {
      if (!bubble) return;
      const liked = !bubble.dataset.myLike;
      bubble.dataset.myLike = liked ? '1' : '';
      bubble.classList.toggle('liked', liked);
      send(bubble.dataset.id, liked);
    };
    log.addEventListener('dblclick', (event) => toggle(event.target.closest('.bubble')));
    log.addEventListener('keydown', (event) => event.key === 'Enter' && toggle(event.target.closest('.bubble')));
  },

  activity({ online, lastSeen }) {
    if (online) return 'Active now';
    if (!lastSeen) return 'Offline';
    const minutes = Math.max(1, Math.round((Date.now() - new Date(lastSeen)) / 60000));
    if (minutes < 60) return `Active ${minutes}m ago`;
    return minutes < 1440 ? `Active ${Math.round(minutes / 60)}h ago` : 'Offline';
  },
};
