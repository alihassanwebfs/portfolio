'use strict';

const path = require('node:path');

// Local development reads backend/.env; hosted environments set real variables.
try {
  process.loadEnvFile(path.join(__dirname, '..', '.env'));
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}

function loadConfig(env = process.env) {
  return {
    databaseUrl: env.DATABASE_URL || '',
    allowedOrigins: (env.ALLOWED_ORIGINS || '')
      .split(',')
      .map((origin) => origin.trim().replace(/\/$/, ''))
      .filter(Boolean),
    port: Number(env.PORT) || 4000,
    adminUsername: env.ADMIN_USERNAME || '',
    adminPassword: env.ADMIN_PASSWORD || '',
    contactLimit: Number(env.CONTACT_LIMIT) || 5,
  };
}

module.exports = { loadConfig };
