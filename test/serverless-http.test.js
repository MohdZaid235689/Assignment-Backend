import assert from 'node:assert/strict';
import { test } from 'node:test';
import bcrypt from 'bcryptjs';

process.env.NODE_ENV = 'test';
process.env.MONGO_URI ||= 'mongodb://127.0.0.1:27017/serverless-tests';
process.env.JWT_SECRET ||= 'serverless-tests-only-not-a-production-key';
process.env.CLIENT_URL = 'https://ui.example.test';
process.env.COOKIE_DOMAIN = '';
const { createApp } = await import('../src/app.js');
const { default: Organization } = await import('../src/models/Organization.js');

test('the exported app connects before login queries without running server.js', async () => {
  let connected = false;
  let connectionCalls = 0;
  const app = createApp({
    async connect() {
      connected = true;
      connectionCalls += 1;
    },
  });
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  const previous = Organization.findOne;
  const user = new Organization({
    _id: '507f1f77bcf86cd799439011',
    name: 'Test organization',
    email: 'test@example.test',
    phone: '9876543210',
    passwordHash: await bcrypt.hash('test-only-password', 4),
  });
  Organization.findOne = () => {
    assert.equal(connected, true);

    return {
      async select() {
        return user;
      },
    };
  };
  const base = `http://127.0.0.1:${server.address().port}`;

  try {
    const health = await fetch(`${base}/health`);
    assert.equal(health.status, 200);
    assert.equal(connectionCalls, 0);
    const response = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-EventDesk-Request': '1',
        Origin: 'https://ui.example.test',
      },
      body: JSON.stringify({
        email: 'test@example.test',
        password: 'test-only-password',
      }),
    });
    assert.equal(response.status, 200);
    assert.equal(connectionCalls, 1);
    assert.ok(response.headers.get('set-cookie').includes('HttpOnly'));
    assert.ok(response.headers.get('set-cookie').includes('SameSite=Lax'));
    assert.ok(!response.headers.get('set-cookie').includes('Domain='));
    const body = await response.json();
    assert.equal(body.data.user.passwordHash, undefined);
    const ready = await fetch(`${base}/ready`);
    assert.equal(ready.status, 200);
  } finally {
    Organization.findOne = previous;
    await new Promise((resolve) => {
      server.close(resolve);
    });
  }
});
