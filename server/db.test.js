import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { createDb, hashPassword, verifyPassword } from './db.js';
import { resetLocalPassword } from './reset-local-password.js';

test('hashPassword should create a secure hash and salt', () => {
  const { hash, salt } = hashPassword('123456');

  assert.equal(typeof hash, 'string');
  assert.equal(typeof salt, 'string');
  assert.notEqual(hash, '123456');
  assert.ok(hash.length > 20);
  assert.ok(salt.length > 10);
});

test('local password reset updates the hash and revokes existing sessions', () => {
  const db = createDb(':memory:');
  const oldPassword = hashPassword('old-secure-password');
  db.prepare(`
    INSERT INTO users (id, name, email, password_hash, password_salt)
    VALUES (?, ?, ?, ?, ?)
  `).run('reset-user', 'Reset User', 'reset@example.com', oldPassword.hash, oldPassword.salt);
  db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)')
    .run('session-hash', 'reset-user', new Date(Date.now() + 60_000).toISOString());

  assert.equal(resetLocalPassword(db, 'reset@example.com', 'new-secure-password'), true);

  const user = db.prepare('SELECT password_hash, password_salt FROM users WHERE id = ?').get('reset-user');
  assert.equal(verifyPassword('new-secure-password', user.password_hash, user.password_salt), true);
  assert.equal(verifyPassword('old-secure-password', user.password_hash, user.password_salt), false);
  assert.equal(db.prepare('SELECT COUNT(*) AS total FROM sessions WHERE user_id = ?').get('reset-user').total, 0);
  assert.equal(resetLocalPassword(db, 'missing@example.com', 'new-secure-password'), false);
  db.close();
});

test('createDb should initialize tables', () => {
  const db = createDb(':memory:');

  const tables = db.prepare(
    "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name"
  ).all();

  const names = tables.map((row) => row.name);

  assert.ok(names.includes('users'));
  assert.ok(names.includes('sessions'));
  assert.ok(names.includes('vouchers'));
  assert.equal(
    db.prepare('PRAGMA table_info(users)').all().some((column) => column.name === 'token'),
    false
  );
  db.close();
});

test('createDb removes the legacy plaintext token column and preserves user accounts', (t) => {
  const dbPath = path.join(os.tmpdir(), `voucher-rest-legacy-${crypto.randomUUID()}.sqlite`);
  let migratedDb;

  t.after(() => {
    migratedDb?.close();
    fs.rmSync(dbPath, { force: true });
  });

  const legacyDb = new DatabaseSync(dbPath);
  legacyDb.exec(`
    CREATE TABLE users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      password_salt TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'admin',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      token TEXT
    );
  `);
  legacyDb.prepare(`
    INSERT INTO users (id, name, email, password_hash, password_salt, token)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run('legacy-user', 'Legacy User', 'legacy@example.com', 'hash', 'salt', 'plaintext-token');
  legacyDb.close();

  migratedDb = createDb(dbPath);

  assert.equal(
    migratedDb.prepare('PRAGMA table_info(users)').all().some((column) => column.name === 'token'),
    false
  );
  assert.equal(migratedDb.prepare('SELECT name FROM users WHERE id = ?').get('legacy-user').name, 'Legacy User');
  assert.equal(migratedDb.prepare('SELECT COUNT(*) AS total FROM sessions').get().total, 0);
});
