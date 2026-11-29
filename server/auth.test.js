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
    { path: '/api/vouchers/v-1/redeem', method: 'POST' },
    { path: '/api/vouchers/v-1/cancel', method: 'POST' },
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

test('administrator can redeem an active, unexpired voucher only once', async (t) => {
  const { db, baseUrl } = await startTestServer(t);
  const registration = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Admin',
      email: 'redeem-admin@example.com',
      password: 'a-secure-password',
    }),
  });
  const { token, user } = await registration.json();
  db.prepare("UPDATE users SET role = 'admin' WHERE id = ?").run(user.id);
  db.prepare(`
    INSERT INTO vouchers (id, nome, tipo, valor, data_emitida, data_vencimento, status)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run('redeemable', 'Redeemable', 'Comum', 25, '2026-01-01', '9999-12-31', 'ativo');
  db.prepare(`
    INSERT INTO vouchers (id, nome, tipo, valor, data_emitida, data_vencimento, status)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run('expired', 'Expired', 'Comum', 25, '2020-01-01', '2020-12-31', 'ativo');
  db.prepare(`
    INSERT INTO vouchers (id, nome, tipo, valor, data_emitida, data_vencimento, status)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run('cancelled', 'Cancelled', 'Comum', 25, '2026-01-01', '9999-12-31', 'cancelado');

  const redeem = (id) => fetch(`${baseUrl}/api/vouchers/${id}/redeem`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });

  const firstRedeem = await redeem('redeemable');
  assert.equal(firstRedeem.status, 200);
  assert.deepEqual(await firstRedeem.json(), { ok: true });
  assert.equal(db.prepare('SELECT status FROM vouchers WHERE id = ?').get('redeemable').status, 'resgatado');

  assert.equal((await redeem('redeemable')).status, 409);
  assert.equal((await redeem('expired')).status, 409);
  assert.equal((await redeem('cancelled')).status, 409);
  assert.equal((await redeem('missing')).status, 404);
});

test('administrator can cancel an active, unexpired voucher only once', async (t) => {
  const { db, baseUrl } = await startTestServer(t);
  const registration = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Admin',
      email: 'cancel-admin@example.com',
      password: 'a-secure-password',
    }),
  });
  const { token, user } = await registration.json();
  db.prepare("UPDATE users SET role = 'admin' WHERE id = ?").run(user.id);
  db.prepare(`
    INSERT INTO vouchers (id, nome, tipo, valor, data_emitida, data_vencimento, status)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run('cancellable', 'Cancellable', 'Comum', 25, '2026-01-01', '9999-12-31', 'ativo');
  db.prepare(`
    INSERT INTO vouchers (id, nome, tipo, valor, data_emitida, data_vencimento, status)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run('expired-cancellable', 'Expired', 'Comum', 25, '2020-01-01', '2020-12-31', 'ativo');

  const cancel = (id) => fetch(`${baseUrl}/api/vouchers/${id}/cancel`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });

  const firstCancel = await cancel('cancellable');
  assert.equal(firstCancel.status, 200);
  assert.deepEqual(await firstCancel.json(), { ok: true });
  assert.equal(db.prepare('SELECT status FROM vouchers WHERE id = ?').get('cancellable').status, 'cancelado');

  assert.equal((await cancel('cancellable')).status, 409);
  assert.equal((await cancel('expired-cancellable')).status, 409);
  assert.equal((await cancel('missing')).status, 404);
});

test('voucher PATCH only updates allowed fields on active, unexpired vouchers', async (t) => {
  const { db, baseUrl } = await startTestServer(t);
  const registration = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Admin',
      email: 'patch-admin@example.com',
      password: 'a-secure-password',
    }),
  });
  const { token, user } = await registration.json();
  db.prepare("UPDATE users SET role = 'admin' WHERE id = ?").run(user.id);
  db.prepare(`
    INSERT INTO vouchers (id, nome, tipo, valor, data_emitida, data_vencimento, status)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run('editable', 'Original', 'Comum', 25, '2026-01-01', '9999-12-31', 'ativo');
  db.prepare(`
    INSERT INTO vouchers (id, nome, tipo, valor, data_emitida, data_vencimento, status)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run('expired-editable', 'Expired', 'Comum', 25, '2020-01-01', '2020-12-31', 'ativo');
  db.prepare(`
    INSERT INTO vouchers (id, nome, tipo, valor, data_emitida, data_vencimento, status)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run('cancelled-editable', 'Cancelled', 'Comum', 25, '2026-01-01', '9999-12-31', 'cancelado');

  const patchVoucher = (id, body) => fetch(`${baseUrl}/api/vouchers/${id}`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  const update = await patchVoucher('editable', { nome: 'Updated', tipo: 'Evento', valor: 40 });
  assert.equal(update.status, 200);
  const { voucher } = await update.json();
  assert.equal(voucher.nome, 'Updated');
  assert.equal(voucher.tipo, 'Evento');
  assert.equal(voucher.valor, 40);
  assert.equal(voucher.data_vencimento, '9999-12-31');
  assert.equal(voucher.status, 'ativo');

  assert.equal((await patchVoucher('editable', { status: 'cancelado' })).status, 400);
  assert.equal((await patchVoucher('expired-editable', { nome: 'No update' })).status, 409);
  assert.equal((await patchVoucher('cancelled-editable', { nome: 'No update' })).status, 409);
  assert.equal((await patchVoucher('missing', { nome: 'No update' })).status, 404);
});
