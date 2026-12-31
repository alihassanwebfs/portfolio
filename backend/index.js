'use strict';

// Entry point: Vercel detects this Express export; local.js listens on it.
require('express');
const { loadConfig } = require('./src/config');
const { createPool } = require('./src/db');
const { createApp } = require('./src/create-app');

const config = loadConfig();

module.exports = createApp({ db: createPool(config.databaseUrl), config });
