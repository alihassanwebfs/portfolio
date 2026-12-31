'use strict';

// Copies src/ to dist/ and writes the runtime configuration from
// environment variables. Public values only: never put secrets here.
const fs = require('node:fs');
const path = require('node:path');

const src = path.join(__dirname, 'src');
const dist = path.join(__dirname, 'dist');

const apiUrl = (process.env.API_URL || '').trim().replace(/\/$/, '');
if (process.env.VERCEL && !/^https:\/\//.test(apiUrl)) {
  console.error('Set API_URL to the https address of the deployed API.');
  process.exit(1);
}

const config = {
  apiUrl: apiUrl || 'http://localhost:4000',
  githubUrl: (process.env.GITHUB_URL || '').trim(),
};

fs.rmSync(dist, { recursive: true, force: true });
fs.cpSync(src, dist, { recursive: true });
fs.writeFileSync(path.join(dist, 'js', 'config.js'), `window.APP_CONFIG = ${JSON.stringify(config)};\n`);

console.log(`Built dist/ (API: ${config.apiUrl})`);
