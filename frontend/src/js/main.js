'use strict';

const { apiUrl, githubUrl } = window.APP_CONFIG;

document.getElementById('year').textContent = new Date().getFullYear();

// GitHub links appear only once a real profile address is configured.
if (githubUrl) {
  document.querySelectorAll('[data-github]').forEach((link) => {
    link.href = githubUrl;
    link.closest('[hidden]')?.removeAttribute('hidden');
  });
}

/* Mobile navigation */
const toggle = document.querySelector('.nav-toggle');
const menu = document.getElementById('nav-links');

function setMenu(open) {
  menu.classList.toggle('open', open);
  toggle.setAttribute('aria-expanded', String(open));
}

toggle.addEventListener('click', () => setMenu(!menu.classList.contains('open')));
menu.addEventListener('click', (event) => event.target.closest('a') && setMenu(false));
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && menu.classList.contains('open')) {
    setMenu(false);
    toggle.focus();
  }
});

/* Highlight the section being read, and reveal content on scroll */
if ('IntersectionObserver' in window) {
  const links = [...menu.querySelectorAll('a')];
  const spy = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      links.forEach((link) => {
        link.setAttribute('aria-current', String(link.hash === `#${entry.target.id}`));
      });
    }
  }, { rootMargin: '-45% 0px -50% 0px' });
  document.querySelectorAll('main section[id]').forEach((section) => spy.observe(section));

  const reveal = new IntersectionObserver((entries, observer) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add('visible');
      observer.unobserve(entry.target);
    }
  }, { threshold: 0.1 });
  document.querySelectorAll('.reveal').forEach((element) => reveal.observe(element));
  document.documentElement.classList.add('js');
}

/* Project detail dialogs */
document.querySelectorAll('[data-dialog]').forEach((button) => {
  button.addEventListener('click', () => document.getElementById(button.dataset.dialog).showModal());
});
document.querySelectorAll('dialog').forEach((dialog) => {
  // A click on the backdrop targets the dialog element itself.
  dialog.addEventListener('click', (event) => {
    if (event.target !== dialog) return;
    const box = dialog.getBoundingClientRect();
    const inside = event.clientX >= box.left && event.clientX <= box.right
      && event.clientY >= box.top && event.clientY <= box.bottom;
    if (!inside) dialog.close();
  });
});

/* Contact form */
const form = document.getElementById('contact-form');
const status = form.querySelector('.form-status');
const submit = form.querySelector('[type="submit"]');
const FIELDS = ['name', 'email', 'subject', 'message'];

function showError(field, text) {
  const input = form.elements[field];
  input.setAttribute('aria-invalid', String(Boolean(text)));
  document.getElementById(`${field}-error`).textContent = text || '';
}

function localError(input) {
  const value = input.value.trim();
  const label = input.labels[0].textContent;
  if (!value) return `${label} is required.`;
  if (input.minLength > 0 && value.length < input.minLength) return `${label} must be at least ${input.minLength} characters.`;
  if (input.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value)) return 'Enter a valid email address.';
  return '';
}

function setStatus(text, kind) {
  status.textContent = text;
  status.className = `form-status ${kind || ''}`;
}

FIELDS.forEach((field) => {
  form.elements[field].addEventListener('input', () => showError(field, ''));
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  setStatus('');

  let firstInvalid;
  for (const field of FIELDS) {
    const text = localError(form.elements[field]);
    showError(field, text);
    if (text && !firstInvalid) firstInvalid = form.elements[field];
  }
  if (firstInvalid) return firstInvalid.focus();

  submit.disabled = true;
  setStatus('Sending…');
  try {
    const response = await fetch(`${apiUrl}/api/contact`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(Object.fromEntries(new FormData(form))),
      signal: AbortSignal.timeout(20000),
    });
    const result = await response.json().catch(() => ({}));
    if (response.ok) {
      form.reset();
      setStatus(result.message, 'success');
    } else {
      Object.entries(result.fields || {}).forEach(([field, text]) => showError(field, text));
      setStatus(result.error || 'Your message could not be sent. Please email me instead.', 'failure');
    }
  } catch {
    setStatus('Could not reach the server. Please try again, or email me directly.', 'failure');
  } finally {
    submit.disabled = false;
  }
  return undefined;
});
