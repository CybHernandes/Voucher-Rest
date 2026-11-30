import { createInterface } from 'node:readline/promises';
import { DatabaseSync } from 'node:sqlite';
import { stdin, stdout } from 'node:process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getDb, hashPassword } from './db.js';

const DB_PATH = path.resolve(process.cwd(), 'server', 'data.sqlite');

const readHidden = (prompt) => new Promise((resolve, reject) => {
  if (!stdin.isTTY || typeof stdin.setRawMode !== 'function') {
    reject(new Error('Run this command from an interactive terminal.'));
    return;
  }

  stdout.write(prompt);
  let value = '';

  const cleanup = () => {
    stdin.setRawMode(false);
    stdin.pause();
    stdin.removeListener('data', onData);
  };

  const onData = (chunk) => {
    for (const character of chunk) {
      if (character === '\u0003') {
        cleanup();
        stdout.write('\n');
        reject(new Error('Password reset cancelled.'));
        return;
      }

      if (character === '\r' || character === '\n') {
        cleanup();
        stdout.write('\n');
        resolve(value);
        return;
      }

      if (character === '\u007f' || character === '\b') {
        if (value) {
          value = Array.from(value).slice(0, -1).join('');
          stdout.write('\b \b');
        }
      } else {
        value += character;
        stdout.write('*');
      }
    }
  };

  stdin.setEncoding('utf8');
  stdin.setRawMode(true);
  stdin.resume();
  stdin.on('data', onData);
});

export const resetLocalPassword = (db, email, password) => {
  const user = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (!user) return false;

  const { hash, salt } = hashPassword(password);
  db.exec('BEGIN IMMEDIATE');

  try {
    db.prepare('UPDATE users SET password_hash = ?, password_salt = ? WHERE id = ?')
      .run(hash, salt, user.id);
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(user.id);
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }

  return true;
};

const main = async () => {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('This local password reset command cannot run in production.');
  }
  if (!fs.existsSync(DB_PATH)) {
    throw new Error(`Local database not found: ${DB_PATH}`);
  }

  const reader = new DatabaseSync(DB_PATH, { readOnly: true });
  const users = reader.prepare('SELECT name, email, role FROM users ORDER BY email').all();
  reader.close();

  if (users.length === 0) {
    throw new Error('No local user accounts were found.');
  }

  stdout.write('Contas locais:\n');
  for (const user of users) {
    stdout.write(`- ${user.name} <${user.email}> (${user.role})\n`);
  }

  const prompt = createInterface({ input: stdin, output: stdout });
  const email = (await prompt.question('E-mail da conta: ')).trim().toLowerCase();
  prompt.close();

  if (!users.some((user) => user.email === email)) {
    throw new Error('No local account matches that email.');
  }

  const password = await readHidden('Nova senha (mínimo 12 caracteres): ');
  const confirmation = await readHidden('Confirme a nova senha: ');
  if (password.length < 12) {
    throw new Error('Choose a password with at least 12 characters.');
  }
  if (password !== confirmation) {
    throw new Error('The passwords do not match.');
  }

  const backupDirectory = path.join(os.homedir(), 'Voucher-Rest-backups');
  fs.mkdirSync(backupDirectory, { recursive: true });
  const timestamp = new Date().toISOString().replaceAll(':', '-');
  const backupPath = path.join(backupDirectory, `data-${timestamp}.sqlite`);
  fs.copyFileSync(DB_PATH, backupPath, fs.constants.COPYFILE_EXCL);

  const db = getDb();
  try {
    if (!resetLocalPassword(db, email, password)) {
      throw new Error('The account no longer exists in the local database.');
    }
  } finally {
    db.close();
  }

  stdout.write(`Senha redefinida. Backup salvo em: ${backupPath}\n`);
  stdout.write('As sessões existentes da conta foram encerradas.\n');
};

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
