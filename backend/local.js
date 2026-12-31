'use strict';

const app = require('./index');
const { loadConfig } = require('./src/config');

const { port } = loadConfig();

app.listen(port, () => console.log(`API listening on http://localhost:${port}`));
