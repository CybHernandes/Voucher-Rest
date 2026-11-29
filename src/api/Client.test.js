import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../../server/index.js';
import { createDb } from '../../server/db.js';
import { base44 } from './Client.js';

const createSessionStorage = () => {
  const values = new Map();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key),
  };
};

const createWindow = (sessionStorage, path) => {
  const location = new URL(path, 'http://localhost:5173');
  return {
    sessionStorage,
    location: {
      origin: location.origin,
      href: location.href,
      pathname: location.pathname,
      search: location.search,
      hash: location.hash,
    },
    history: {
      replaceState() {},
    },
  };
};

test('local login restores its session after reload and redirects expired tokens locally', async (t) => {
  const db = createDb(':memory:');
  const server = createApp(db).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));

  const originalFetch = globalThis.fetch;
  const originalWindow = globalThis.window;
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const sessionStorage = createSessionStorage();

  t.after(async () => {
    globalThis.fetch = originalFetch;
    if (originalWindow === undefined) {
      delete globalThis.window;
    } else {
      globalThis.window = originalWindow;
    }

    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
    db.close();
  });

  globalThis.fetch = (input, options) => originalFetch(new URL(input, baseUrl), options);

  const registration = await originalFetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Local User',
      email: 'local-user@example.com',
      password: 'a-secure-password',
    }),
  });
  assert.equal(registration.status, 201);

  globalThis.window = createWindow(sessionStorage, '/login');
  const login = await base44.auth.loginViaEmailPassword(' LOCAL-USER@example.com ', 'a-secure-password');
  assert.equal(login.user.email, 'local-user@example.com');
  assert.equal(sessionStorage.getItem('voucher_rest_token'), login.access_token);

  globalThis.window = createWindow(sessionStorage, '/');
  const reloadedAppParams = await import(`../lib/app-params.js?reload=${Date.now()}`);
  assert.equal(reloadedAppParams.appParams.token, login.access_token);
  assert.equal((await base44.auth.me()).id, login.user.id);

  sessionStorage.setItem('voucher_rest_token', 'expired-local-token');
  globalThis.window = createWindow(sessionStorage, '/admin');
  const expiredAppParams = await import(`../lib/app-params.js?expired=${Date.now()}`);
  assert.equal(expiredAppParams.appParams.token, 'expired-local-token');
  await assert.rejects(base44.auth.me(), (error) => error.status === 401);

  const expiredUrl = globalThis.window.location.href;
  base44.auth.redirectToLogin(expiredUrl);

  const redirect = new URL(globalThis.window.location.href);
  assert.equal(redirect.pathname, '/login');
  assert.equal(redirect.searchParams.get('returnTo'), expiredUrl);
  assert.equal(sessionStorage.getItem('voucher_rest_token'), null);
  assert.equal(sessionStorage.getItem('voucher_rest_user'), null);

  globalThis.window = createWindow(sessionStorage, '/login');
  const loginAppParams = await import(`../lib/app-params.js?login=${Date.now()}`);
  assert.equal(loginAppParams.appParams.token, null);
});
