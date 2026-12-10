import assert from 'node:assert/strict';
import { test } from 'node:test';

process.env.MONGO_URI ||= 'mongodb://127.0.0.1:27017/security-tests';
process.env.JWT_SECRET ||= 'security-tests-only-not-a-production-key';
const { createApp } = await import('../src/app.js');
const app = createApp({ connect: async () => {} });
const { env } = await import('../src/config/env.js');
const { signSession } = await import('../src/security/tokens.js');
const { default: Organization } = await import('../src/models/Organization.js');
const { default: Event } = await import('../src/models/Event.js');

test('HTTP middleware and tenant isolation reject hostile requests without real database operations', async () => {
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  const oldOrg = Organization.findById;
  const oldEvent = Event.findOne;
  const user = new Organization({
    _id: '507f1f77bcf86cd799439011',
    name: 'Test organization',
    email: 'test@example.com',
    phone: '+14155550123',
    passwordHash: 'test-only',
  });
  const authCookie = `gatherly_token=${signSession(user)}`;
  const headers = {
    'Content-Type': 'application/json',
    'X-EventDesk-Request': '1',
    Origin: new URL(env.CLIENT_URL).origin,
  };
  try {
    const health = await fetch(base + '/health');
    assert.equal(health.status, 200);
    assert.equal(health.headers.get('x-powered-by'), null);
    assert.equal(health.headers.get('x-content-type-options'), 'nosniff');
    const csrf = await fetch(base + '/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    assert.equal(csrf.status, 403);
    const hostile = await fetch(base + '/api/auth/login', {
      method: 'POST',
      headers: { ...headers, Origin: 'https://attacker.example' },
      body: '{}',
    });
    assert.equal(hostile.status, 403);
    const injection = await fetch(base + '/api/auth/login', {
      method: 'POST',
      headers,
      body: JSON.stringify({ email: { $ne: null }, password: 'irrelevant' }),
    });
    assert.equal(injection.status, 400);
    const malformed = await fetch(base + '/api/auth/login', {
      method: 'POST',
      headers,
      body: '{broken',
    });
    assert.equal(malformed.status, 400);
    const validation = await fetch(base + '/api/auth/login', {
      method: 'POST',
      headers,
      body: JSON.stringify({ email: ['test@example.com'], password: true }),
    });
    assert.equal(validation.status, 400);
    const privateReceipt = await fetch(
      base + '/api/public/registrations/EVT-TEST12345678',
    );
    assert.equal(privateReceipt.status, 403);
    assert.equal(privateReceipt.headers.get('cache-control'), 'no-store');
    const privateEvents = await fetch(base + '/api/events');
    assert.equal(privateEvents.status, 401);
    Organization.findById = async () => {
      return user;
    };
    let filter;
    Event.findOne = async (value) => {
      filter = value;

      return null;
    };
    const foreign = await fetch(base + '/api/events/507f1f77bcf86cd799439012', {
      headers: { Cookie: authCookie },
    });
    assert.equal(foreign.status, 404);
    assert.equal(filter.org, user.id);
    const participants = await fetch(
      base + '/api/events/507f1f77bcf86cd799439012/participants',
      { headers: { Cookie: authCookie } },
    );
    assert.equal(participants.status, 404);
    assert.equal(filter.org, user.id);
    const admin = await fetch(base + '/api/admin/stats', {
      headers: { Cookie: authCookie },
    });
    assert.equal(admin.status, 403);
  } finally {
    Organization.findById = oldOrg;
    Event.findOne = oldEvent;
    await new Promise((resolve) => {
      return server.close(resolve);
    });
  }
});
