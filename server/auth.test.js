import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createApp } from './index.js';
import { createDb } from './db.js';

const FRONTEND_ORIGIN = 'http://localhost:5173';

const getSessionCookie = (response) => response.headers.get('set-cookie')?.split(';', 1)[0];

const getSessionToken = (cookie) => cookie.slice(cookie.indexOf('=') + 1);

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
    headers: { 'Content-Type': 'application/json', Origin: FRONTEND_ORIGIN },
    body: JSON.stringify({
      name: 'New User',
      email: 'new-user@example.com',
      password: 'a-secure-password',
      role: 'admin',
    }),
  });
  const { user, ...payload } = await registration.json();
  const cookie = getSessionCookie(registration);
  const setCookie = registration.headers.get('set-cookie');

  assert.equal(registration.status, 201);
  assert.equal(user.role, 'user');
  assert.equal(db.prepare('SELECT role FROM users WHERE id = ?').get(user.id).role, 'user');
  assert.equal(registration.headers.get('access-control-allow-origin'), FRONTEND_ORIGIN);
  assert.equal(registration.headers.get('access-control-allow-credentials'), 'true');
  assert.equal('token' in payload, false);
  assert.ok(cookie.startsWith('voucher_rest_session='));
  assert.match(setCookie, /;\s*HttpOnly/i);
  assert.match(setCookie, /;\s*SameSite=Lax/i);
  assert.match(setCookie, /;\s*Max-Age=604800/i);
  if (process.env.NODE_ENV === 'production') {
    assert.match(setCookie, /;\s*Secure/i);
  }

  const rawToken = getSessionToken(cookie);
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
  const session = db.prepare('SELECT token_hash, expires_at FROM sessions WHERE user_id = ?').get(user.id);
  assert.equal(session.token_hash, tokenHash);
  assert.notEqual(session.token_hash, rawToken);
  assert.ok(Date.parse(session.expires_at) > Date.now());
  assert.equal(
    db.prepare('PRAGMA table_info(users)').all().some((column) => column.name === 'token'),
    false
  );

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
        Cookie: cookie,
        Origin: FRONTEND_ORIGIN,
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
    headers: { 'Content-Type': 'application/json', Origin: FRONTEND_ORIGIN },
    body: JSON.stringify({
      name: 'Admin',
      email: 'admin@example.com',
      password: 'a-secure-password',
    }),
  });
  const { user } = await registration.json();
  const cookie = getSessionCookie(registration);
  db.prepare("UPDATE users SET role = 'admin' WHERE id = ?").run(user.id);

  const response = await fetch(`${baseUrl}/api/vouchers`, {
    headers: { Cookie: cookie },
  });

  assert.equal(response.status, 200);
  assert.equal((await response.json()).vouchers.length, 4);
});

test('administrator can redeem an active, unexpired voucher only once', async (t) => {
  const { db, baseUrl } = await startTestServer(t);
  const registration = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: FRONTEND_ORIGIN },
    body: JSON.stringify({
      name: 'Admin',
      email: 'redeem-admin@example.com',
      password: 'a-secure-password',
    }),
  });
  const { user } = await registration.json();
  const cookie = getSessionCookie(registration);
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
    headers: { Cookie: cookie, Origin: FRONTEND_ORIGIN },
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
    headers: { 'Content-Type': 'application/json', Origin: FRONTEND_ORIGIN },
    body: JSON.stringify({
      name: 'Admin',
      email: 'cancel-admin@example.com',
      password: 'a-secure-password',
    }),
  });
  const { user } = await registration.json();
  const cookie = getSessionCookie(registration);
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
    headers: { Cookie: cookie, Origin: FRONTEND_ORIGIN },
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
    headers: { 'Content-Type': 'application/json', Origin: FRONTEND_ORIGIN },
    body: JSON.stringify({
      name: 'Admin',
      email: 'patch-admin@example.com',
      password: 'a-secure-password',
    }),
  });
  const { user } = await registration.json();
  const cookie = getSessionCookie(registration);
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
      Cookie: cookie,
      Origin: FRONTEND_ORIGIN,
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

test('each login creates a separate session and logout revokes only its own session', async (t) => {
  const { db, baseUrl } = await startTestServer(t);
  const registration = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: FRONTEND_ORIGIN },
    body: JSON.stringify({
      name: 'Multi-device User',
      email: 'multi-device@example.com',
      password: 'a-secure-password',
    }),
  });
  const { user } = await registration.json();
  const firstDeviceCookie = getSessionCookie(registration);

  const login = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: FRONTEND_ORIGIN },
    body: JSON.stringify({
      email: 'multi-device@example.com',
      password: 'a-secure-password',
    }),
  });
  const secondDeviceCookie = getSessionCookie(login);

  assert.equal(login.status, 200);
  assert.notEqual(firstDeviceCookie, secondDeviceCookie);
  assert.equal(db.prepare('SELECT COUNT(*) AS total FROM sessions WHERE user_id = ?').get(user.id).total, 2);

  const firstLogout = await fetch(`${baseUrl}/api/auth/logout`, {
    method: 'POST',
    headers: { Cookie: firstDeviceCookie, Origin: FRONTEND_ORIGIN },
  });

  assert.equal(firstLogout.status, 200);
  assert.match(firstLogout.headers.get('set-cookie'), /^voucher_rest_session=;/);
  assert.equal(db.prepare('SELECT COUNT(*) AS total FROM sessions WHERE user_id = ?').get(user.id).total, 1);

  const firstDeviceCheck = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { Cookie: firstDeviceCookie },
  });
  const secondDeviceCheck = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { Cookie: secondDeviceCookie },
  });

  assert.equal(firstDeviceCheck.status, 401);
  assert.equal(secondDeviceCheck.status, 200);
});

test('expired sessions are deleted and their cookies cleared', async (t) => {
  const { db, baseUrl } = await startTestServer(t);
  const registration = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: FRONTEND_ORIGIN },
    body: JSON.stringify({
      name: 'Expiring User',
      email: 'expiring@example.com',
      password: 'a-secure-password',
    }),
  });
  const { user } = await registration.json();
  const cookie = getSessionCookie(registration);
  const tokenHash = crypto.createHash('sha256').update(getSessionToken(cookie)).digest('hex');
  db.prepare('UPDATE sessions SET expires_at = ? WHERE token_hash = ?')
    .run(new Date(Date.now() - 1000).toISOString(), tokenHash);

  const response = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { Cookie: cookie },
  });

  assert.equal(response.status, 401);
  assert.match(response.headers.get('set-cookie'), /^voucher_rest_session=;/);
  assert.equal(db.prepare('SELECT COUNT(*) AS total FROM sessions WHERE user_id = ?').get(user.id).total, 0);
});

test('state-changing requests reject untrusted origins', async (t) => {
  const { db, baseUrl } = await startTestServer(t);
  const response = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'https://attacker.example' },
    body: JSON.stringify({
      name: 'Blocked User',
      email: 'blocked@example.com',
      password: 'a-secure-password',
    }),
  });

  assert.equal(response.status, 403);
  assert.equal(response.headers.get('access-control-allow-origin'), null);
  assert.equal(db.prepare('SELECT COUNT(*) AS total FROM users').get().total, 0);
});

test('security headers are applied and HSTS is production-only', async (t) => {
  const { baseUrl } = await startTestServer(t);
  const response = await fetch(`${baseUrl}/api/auth/me`);

  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(response.headers.get('x-powered-by'), null);
  assert.ok(response.headers.get('content-security-policy'));
  if (process.env.NODE_ENV === 'production') {
    assert.ok(response.headers.get('strict-transport-security'));
  } else {
    assert.equal(response.headers.get('strict-transport-security'), null);
  }
});

test('login and registration share a limit of 10 attempts per IP per 15 minutes', async (t) => {
  const { baseUrl } = await startTestServer(t);

  for (let attempt = 0; attempt < 9; attempt += 1) {
    const response = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: FRONTEND_ORIGIN },
      body: JSON.stringify({ email: 'unknown@example.com', password: 'wrong-password' }),
    });
    assert.equal(response.status, 401);
  }

  const registration = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: FRONTEND_ORIGIN },
    body: JSON.stringify({
      name: 'Rate Limited User',
      email: 'rate-limited@example.com',
      password: 'a-secure-password',
    }),
  });
  assert.equal(registration.status, 201);

  const limitedLogin = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: FRONTEND_ORIGIN },
    body: JSON.stringify({ email: 'unknown@example.com', password: 'wrong-password' }),
  });
  assert.equal(limitedLogin.status, 429);
  assert.equal((await limitedLogin.json()).message, 'Too many authentication attempts. Try again later.');
});

test('JSON request bodies larger than 10 KB are rejected', async (t) => {
  const { db, baseUrl } = await startTestServer(t);
  const response = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: FRONTEND_ORIGIN },
    body: JSON.stringify({
      name: 'x'.repeat(11 * 1024),
      email: 'oversized@example.com',
      password: 'a-secure-password',
    }),
  });

  assert.equal(response.status, 413);
  assert.deepEqual(await response.json(), { message: 'Request body must not exceed 10 KB' });
  assert.equal(db.prepare('SELECT COUNT(*) AS total FROM users').get().total, 0);
});

test('malformed JSON bodies return a client error', async (t) => {
  const { baseUrl } = await startTestServer(t);
  const response = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: FRONTEND_ORIGIN },
    body: '{"name":',
  });

  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { message: 'Invalid JSON body' });
});
