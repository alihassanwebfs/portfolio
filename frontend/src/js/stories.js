'use strict';

// Full-screen story viewer: picture after picture, like a social app.
window.Stories = (() => {
  const DURATION = 5000;
  const url = (story) => `${window.APP_CONFIG.apiUrl}/api/stories/${story.id}/image`;
  let dialog;
  let timer;

  const element = (tag, className, text) => {
    const node = document.createElement(tag);
    node.className = className;
    if (text) node.textContent = text;
    return node;
  };

  function open(stories, { onDelete, start = 0 } = {}) {
    if (!stories.length) return;
    dialog?.remove();
    dialog = element('dialog', 'story-viewer');
    dialog.setAttribute('aria-label', 'Story');
    const bars = element('div', 'story-bars');
    stories.forEach(() => bars.append(element('i', '')));
    const head = element('div', 'story-head');
    const avatar = element('img', '');
    avatar.src = 'assets/profile.jpg';
    avatar.alt = '';
    const who = element('strong', '', 'ali.hassan');
    const age = element('span', '');
    const close = element('button', 'story-close', '×');
    close.type = 'button';
    close.setAttribute('aria-label', 'Close story');
    head.append(avatar, who, age, close);
    const picture = element('img', 'story-picture');
    picture.alt = 'Story by Ali Hassan';
    const previous = element('button', 'story-nav previous');
    const next = element('button', 'story-nav next');
    previous.type = next.type = 'button';
    previous.setAttribute('aria-label', 'Previous story');
    next.setAttribute('aria-label', 'Next story');
    dialog.append(picture, previous, next, bars, head);

    let index = start;
    const show = (target) => {
      clearTimeout(timer);
      if (target >= stories.length) return dialog.close();
      index = Math.max(0, target);
      picture.src = url(stories[index]);
      const hours = Math.floor((Date.now() - new Date(stories[index].created_at)) / 3600000);
      age.textContent = hours < 1 ? 'just now' : `${hours}h`;
      [...bars.children].forEach((bar, i) => {
        bar.className = '';
        void bar.offsetWidth; // restarts the progress animation
        bar.className = i < index ? 'done' : i === index ? 'playing' : '';
      });
      timer = setTimeout(() => show(index + 1), DURATION);
      return undefined;
    };

    previous.addEventListener('click', () => show(index - 1));
    next.addEventListener('click', () => show(index + 1));
    close.addEventListener('click', () => dialog.close());
    dialog.addEventListener('close', () => clearTimeout(timer));

    if (onDelete) {
      const remove = element('button', 'story-delete', 'Delete story');
      remove.type = 'button';
      remove.addEventListener('click', async () => {
        clearTimeout(timer);
        if (!confirm('Delete this story?')) return show(index);
        const story = stories[index];
        dialog.close();
        return onDelete(story);
      });
      dialog.append(remove);
    }

    document.body.append(dialog);
    dialog.showModal();
    show(index);
  }

  return { open, url };
})();
