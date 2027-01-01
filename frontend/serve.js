'use strict';

// Minimal static server for local preview of dist/.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, 'dist');
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.js': 'text/javascript', '.svg': 'image/svg+xml' };

http.createServer((req, res) => {
  const { pathname } = new URL(req.url, 'http://localhost');
  const file = path.join(root, { '/': 'index.html', '/admin': 'admin.html' }[pathname] || pathname);
  if (!file.startsWith(root + path.sep)) return res.writeHead(403).end();
  return fs.readFile(file, (error, data) => {
    if (error) return res.writeHead(404).end('Not found');
    return res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' }).end(data);
  });
}).listen(5173, () => console.log('Site on http://localhost:5173'));
