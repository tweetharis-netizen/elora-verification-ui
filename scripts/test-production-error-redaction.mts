import assert from 'node:assert/strict';
import express from 'express';
import { once } from 'node:events';
import { apiErrorHandler } from '../server/middleware/apiErrorHandler.js';

const originalNodeEnv = process.env.NODE_ENV;
const app = express();
app.get('/explode', (_req, _res) => {
  throw new Error('database-password-and-internal-path');
});
app.use(apiErrorHandler);

const server = app.listen(0, '127.0.0.1');
await once(server, 'listening');
const address = server.address();
if (!address || typeof address === 'string') throw new Error('Test server failed to bind');
const origin = `http://127.0.0.1:${address.port}`;

try {
  process.env.NODE_ENV = 'production';
  const production = await fetch(`${origin}/explode`);
  const productionBody = await production.json() as Record<string, unknown>;
  assert.equal(production.status, 500);
  assert.equal(productionBody.error, 'Internal Server Error');
  assert.equal('details' in productionBody, false);
  assert.equal(JSON.stringify(productionBody).includes('database-password-and-internal-path'), false);

  process.env.NODE_ENV = 'test';
  const development = await fetch(`${origin}/explode`);
  const developmentBody = await development.json() as Record<string, unknown>;
  assert.equal(development.status, 500);
  assert.equal(developmentBody.details, 'database-password-and-internal-path');

  console.log('Production API error redaction tests passed.');
} finally {
  server.close();
  if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
  else process.env.NODE_ENV = originalNodeEnv;
}
