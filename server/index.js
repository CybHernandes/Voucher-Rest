import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getDb, hashPassword, verifyPassword, ensureDataDir } from './db.js';

const PORT = 3001;
const SESSION_COOKIE_NAME = 'voucher_rest_session';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const seedVouchers = [
  {
    id: 'v-1',
    nome: 'Voucher Aniversário',
    tipo: 'Comum',
    valor: 150,
    data_emitida: '2026-09-18',
    data_vencimento: '2026-10-20',
    status: 'ativo',
  },
  {
    id: 'v-2',
    nome: 'Desconto de Boas-vindas',
    tipo: 'Evento',
    valor: 80,
    data_emitida: '2026-09-01',
    data_vencimento: '2026-09-25',
    status: 'ativo',
  },
  {
    id: 'v-3',
    nome: 'Cliente VIP',
    tipo: 'Serviço',
    valor: 320,
    data_emitida: '2026-08-10',
    data_vencimento: '2026-09-15',
    status: 'resgatado',
  },
  {
    id: 'v-4',
    nome: 'Promoção de encerramento',
    tipo: 'Comum',
    valor: 200,
    data_emitida: '2026-07-01',
    data_vencimento: '2026-07-20',
    status: 'cancelado',
  },
];

const seedIfEmpty = (db) => {
  const count = db.prepare('SELECT COUNT(*) AS total FROM vouchers').get().total;
  if (count === 0) {
    const insert = db.prepare(`
      INSERT INTO vouchers (id, nome, tipo, valor, data_emitida, data_vencimento, status)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    for (const voucher of seedVouchers) {
      insert.run(voucher.id, voucher.nome, voucher.tipo, voucher.valor, voucher.data_emitida, voucher.data_vencimento, voucher.status);
    }
  }
};

const generateToken = () => crypto.randomBytes(24).toString('hex');
const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');

const getCookieOptions = () => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax',
  path: '/',
  maxAge: SESSION_TTL_MS,
});

const getClearCookieOptions = () => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax',
  path: '/',
});

const getAllowedOrigins = () => {
  const configuredOrigins = (process.env.CORS_ORIGINS || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  const developmentOrigins = process.env.NODE_ENV === 'production'
    ? []
    : ['http://localhost:5173', 'http://127.0.0.1:5173'];

  return new Set([...developmentOrigins, ...configuredOrigins]);
};

const getSessionToken = (req) => {
  const prefix = `${SESSION_COOKIE_NAME}=`;
  const cookie = (req.headers.cookie || '')
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(prefix));

  return cookie ? cookie.slice(prefix.length) : null;
};

const issueSession = (db, userId, res) => {
  const token = generateToken();
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();
  const now = new Date().toISOString();

  db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now);
  db.prepare(`
    INSERT INTO sessions (token_hash, user_id, expires_at)
    VALUES (?, ?, ?)
  `).run(hashToken(token), userId, expiresAt);

  res.cookie(SESSION_COOKIE_NAME, token, getCookieOptions());
};

const todayBR = () => {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const getPart = (type) => parts.find((part) => part.type === type)?.value;

  return `${getPart('year')}-${getPart('month')}-${getPart('day')}`;
};

const toPublicUser = (user) => ({
  id: user.id,
  name: user.name,
  email: user.email,
  role: user.role,
});

const toVoucher = (row) => ({
  id: row.id,
  nome: row.nome,
  tipo: row.tipo,
  valor: Number(row.valor),
  data_emitida: row.data_emitida,
  data_vencimento: row.data_vencimento,
  status: row.status,
});

const createAuthMiddleware = (db) => (req, res, next) => {
  const token = getSessionToken(req);
  if (!token) {
    return res.status(401).json({ message: 'Authentication required' });
  }

  const tokenHash = hashToken(token);
  const now = new Date().toISOString();
  const session = db.prepare(`
    SELECT users.*
    FROM sessions
    JOIN users ON users.id = sessions.user_id
    WHERE sessions.token_hash = ? AND sessions.expires_at > ?
  `).get(tokenHash, now);

  if (!session) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    res.clearCookie(SESSION_COOKIE_NAME, getClearCookieOptions());
    return res.status(401).json({ message: 'Invalid token' });
  }

  req.user = session;
  req.sessionTokenHash = tokenHash;
  next();
};

const createAdminMiddleware = () => (req, res, next) => {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ message: 'Administrator access required' });
  }

  next();
};

export const createApp = (db = getDb()) => {
  seedIfEmpty(db);

  const app = express();
  const authMiddleware = createAuthMiddleware(db);
  const allowedOrigins = getAllowedOrigins();
  const isProduction = process.env.NODE_ENV === 'production';
  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { message: 'Too many authentication attempts. Try again later.' },
  });

  app.use(helmet({
    contentSecurityPolicy: isProduction
      ? undefined
      : { directives: { upgradeInsecureRequests: null } },
    strictTransportSecurity: isProduction ? undefined : false,
  }));
  app.use(cors({
    origin(origin, callback) {
      callback(null, Boolean(origin && allowedOrigins.has(origin)));
    },
    credentials: true,
  }));
  app.use(['/api/auth/login', '/api/auth/register'], authLimiter);
  app.use(express.json({ limit: '10kb' }));
  app.use((req, res, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      return next();
    }

    const origin = req.get('origin');
    if (!origin || !allowedOrigins.has(origin)) {
      return res.status(403).json({ message: 'Invalid request origin' });
    }

    next();
  });

  app.post('/api/auth/register', (req, res) => {
    const { name, email, password } = req.body || {};

    if (!name || !email || !password) {
      return res.status(400).json({ message: 'Name, email and password are required' });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(normalizedEmail);

    if (existing) {
      return res.status(409).json({ message: 'User already exists' });
    }

    const { hash, salt } = hashPassword(String(password));
    const userId = crypto.randomUUID();
    db.prepare(`
      INSERT INTO users (id, name, email, password_hash, password_salt, role)
      VALUES (?, ?, ?, ?, ?, 'user')
    `).run(userId, String(name).trim(), normalizedEmail, hash, salt);

    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
    issueSession(db, userId, res);

    return res.status(201).json({
      user: toPublicUser(user),
    });
  });

  app.post('/api/auth/login', (req, res) => {
    const { email, password } = req.body || {};

    if (!email || !password) {
      return res.status(400).json({ message: 'Email and password are required' });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const user = db.prepare('SELECT * FROM users WHERE email = ?').get(normalizedEmail);

    if (!user || !verifyPassword(String(password), user.password_hash, user.password_salt)) {
      return res.status(401).json({ message: 'Invalid credentials' });
    }

    issueSession(db, user.id, res);

    return res.json({
      user: toPublicUser(user),
    });
  });

  app.get('/api/auth/me', authMiddleware, (req, res) => {
    res.json({ user: toPublicUser(req.user) });
  });

  app.post('/api/auth/logout', authMiddleware, (req, res) => {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(req.sessionTokenHash);
    res.clearCookie(SESSION_COOKIE_NAME, getClearCookieOptions());
    return res.json({ ok: true });
  });

  app.use('/api/vouchers', authMiddleware, createAdminMiddleware());

  app.post('/api/vouchers/:id/redeem', (req, res) => {
    const result = db.prepare(`
      UPDATE vouchers
      SET status = 'resgatado', updated_at = CURRENT_TIMESTAMP
      WHERE id = ? AND status = 'ativo' AND data_vencimento >= ?
    `).run(req.params.id, todayBR());

    if (result.changes === 0) {
      const voucher = db.prepare(
        'SELECT status, data_vencimento FROM vouchers WHERE id = ?'
      ).get(req.params.id);

      if (!voucher) {
        return res.status(404).json({ message: 'Voucher não encontrado' });
      }

      return res.status(409).json({
        message: `Não resgatável (status: ${voucher.status}, vence em ${voucher.data_vencimento})`,
      });
    }

    return res.json({ ok: true });
  });

  app.post('/api/vouchers/:id/cancel', (req, res) => {
    const result = db.prepare(`
      UPDATE vouchers
      SET status = 'cancelado', updated_at = CURRENT_TIMESTAMP
      WHERE id = ? AND status = 'ativo' AND data_vencimento >= ?
    `).run(req.params.id, todayBR());

    if (result.changes === 0) {
      const voucher = db.prepare(
        'SELECT status, data_vencimento FROM vouchers WHERE id = ?'
      ).get(req.params.id);

      if (!voucher) {
        return res.status(404).json({ message: 'Voucher não encontrado' });
      }

      return res.status(409).json({
        message: `Não cancelável (status: ${voucher.status}, vence em ${voucher.data_vencimento})`,
      });
    }

    return res.json({ ok: true });
  });

  app.get('/api/vouchers', (req, res) => {
    const vouchers = db.prepare('SELECT * FROM vouchers ORDER BY created_at DESC').all();
    res.json({ vouchers: vouchers.map(toVoucher) });
  });

  app.post('/api/vouchers', (req, res) => {
    const payload = req.body || {};
    const id = `voucher-${Date.now()}`;
    const voucher = {
      id,
      nome: payload.nome || 'Novo Voucher',
      tipo: payload.tipo || 'Comum',
      valor: Number(payload.valor || 0),
      data_emitida: payload.data_emitida || new Date().toISOString().slice(0, 10),
      data_vencimento: payload.data_vencimento || new Date().toISOString().slice(0, 10),
      status: 'ativo',
    };

    db.prepare(`
      INSERT INTO vouchers (id, nome, tipo, valor, data_emitida, data_vencimento, status)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(voucher.id, voucher.nome, voucher.tipo, voucher.valor, voucher.data_emitida, voucher.data_vencimento, voucher.status);

    res.status(201).json({ voucher });
  });

  app.patch('/api/vouchers/:id', (req, res) => {
    const { id } = req.params;
    const payload = req.body;
    const editableFields = ['nome', 'tipo', 'valor'];

    if (
      !payload ||
      typeof payload !== 'object' ||
      Array.isArray(payload) ||
      Object.keys(payload).length === 0 ||
      Object.keys(payload).some((field) => !editableFields.includes(field))
    ) {
      return res.status(400).json({ message: 'Only nome, tipo and valor can be updated' });
    }

    if (
      ('nome' in payload && (typeof payload.nome !== 'string' || !payload.nome.trim())) ||
      ('tipo' in payload && (typeof payload.tipo !== 'string' || !payload.tipo.trim())) ||
      ('valor' in payload && (!Number.isFinite(Number(payload.valor)) || Number(payload.valor) <= 0))
    ) {
      return res.status(400).json({ message: 'Invalid voucher fields' });
    }

    const fields = editableFields.filter((field) => field in payload);
    const assignments = fields.map((field) => `${field} = ?`).join(', ');
    const values = fields.map((field) => field === 'valor' ? Number(payload[field]) : payload[field]);
    const result = db.prepare(`
      UPDATE vouchers
      SET ${assignments}, updated_at = CURRENT_TIMESTAMP
      WHERE id = ? AND status = 'ativo' AND data_vencimento >= ?
    `).run(...values, id, todayBR());

    if (result.changes === 0) {
      const existing = db.prepare(
        'SELECT status, data_vencimento FROM vouchers WHERE id = ?'
      ).get(id);

      if (!existing) {
        return res.status(404).json({ message: 'Voucher not found' });
      }

      return res.status(409).json({
        message: `Voucher não editável (status: ${existing.status}, vence em ${existing.data_vencimento})`,
      });
    }

    const voucher = db.prepare('SELECT * FROM vouchers WHERE id = ?').get(id);
    return res.json({ voucher: toVoucher(voucher) });
  });

  app.delete('/api/vouchers/:id', (req, res) => {
    const { id } = req.params;
    const existing = db.prepare('SELECT * FROM vouchers WHERE id = ?').get(id);

    if (!existing) {
      return res.status(404).json({ message: 'Voucher not found' });
    }

    db.prepare('DELETE FROM vouchers WHERE id = ?').run(id);
    return res.json({ deleted: true, id });
  });

  app.use((error, req, res, next) => {
    if (error?.type === 'entity.too.large') {
      return res.status(413).json({ message: 'Request body must not exceed 10 KB' });
    }

    if (error?.type === 'entity.parse.failed') {
      return res.status(400).json({ message: 'Invalid JSON body' });
    }

    return next(error);
  });

  return app;
};

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  ensureDataDir();
  const app = createApp();
  app.listen(PORT, () => {
    console.log(`Voucher Rest API running on http://localhost:${PORT}`);
  });
}
