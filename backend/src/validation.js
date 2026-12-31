'use strict';

const RULES = {
  name: { label: 'Name', min: 2, max: 100 },
  email: { label: 'Email', min: 5, max: 254 },
  subject: { label: 'Subject', min: 3, max: 150 },
  message: { label: 'Message', min: 10, max: 4000 },
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function validateContact(body) {
  const input = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
  const data = {};
  const errors = {};

  for (const [field, { label, min, max }] of Object.entries(RULES)) {
    // PostgreSQL text cannot store NUL characters.
    const value = typeof input[field] === 'string' ? input[field].replaceAll('\u0000', '').trim() : '';
    if (!value) errors[field] = `${label} is required.`;
    else if (value.length < min) errors[field] = `${label} must be at least ${min} characters.`;
    else if (value.length > max) errors[field] = `${label} must be at most ${max} characters.`;
    data[field] = value;
  }

  if (!errors.email && !EMAIL_PATTERN.test(data.email)) {
    errors.email = 'Enter a valid email address.';
  }

  return { data, errors, valid: Object.keys(errors).length === 0 };
}

module.exports = { validateContact, EMAIL_PATTERN };
