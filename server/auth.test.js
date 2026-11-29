import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from './index.js';
import { createDb } from './db.js';

const startTestServer = async (t) => {
  const db = createDb(':memory:');
  const server = createApp(db).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  t.after(async () => {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
    db.close();
  });

  return {
    db,
    baseUrl: `http://127.0.0.1:${server.address().port}`,
  };
};

test('public registration creates a regular user and cannot access voucher routes', async (t) => {
  const { db, baseUrl } = await startTestServer(t);
  const registration = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'New User',
      email: 'new-user@example.com',
      password: 'a-secure-password',
      role: 'admin',
    }),
  });
  const { token, user } = await registration.json();

  assert.equal(registration.status, 201);
  assert.equal(user.role, 'user');
  assert.equal(db.prepare('SELECT role FROM users WHERE id = ?').get(user.id).role, 'user');

  const voucherRequests = [
    { path: '/api/vouchers', method: 'GET' },
    { path: '/api/vouchers', method: 'POST', body: { nome: 'Unauthorized' } },
    { path: '/api/vouchers/v-1', method: 'PATCH', body: { nome: 'Unauthorized' } },
    { path: '/api/vouchers/v-1', method: 'DELETE' },
  ];

  for (const { path, method, body } of voucherRequests) {
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });

    assert.equal(response.status, 403, `${method} ${path} should require an administrator`);
  }

  assert.equal(db.prepare('SELECT COUNT(*) AS total FROM vouchers').get().total, 4);
});

test('administrator can still read vouchers', async (t) => {
  const { db, baseUrl } = await startTestServer(t);
  const registration = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Admin',
      email: 'admin@example.com',
      password: 'a-secure-password',
    }),
  });
  const { token, user } = await registration.json();
  db.prepare("UPDATE users SET role = 'admin' WHERE id = ?").run(user.id);

  const response = await fetch(`${baseUrl}/api/vouchers`, {
    headers: { Authorization: `Bearer ${token}` },
  });

  assert.equal(response.status, 200);
  assert.equal((await response.json()).vouchers.length, 4);
});
