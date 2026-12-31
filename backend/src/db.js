'use strict';

const { Pool } = require('pg');

function createPool(databaseUrl) {
  if (!databaseUrl) throw new Error('DATABASE_URL is not set');

  const pool = new Pool({
    connectionString: databaseUrl,
    max: 3, // serverless instances should hold few connections
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000,
  });

  // An idle client losing its connection must not crash the process.
  pool.on('error', (error) => console.error('Database pool error:', error.message));

  return pool;
}

module.exports = { createPool };
