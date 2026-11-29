const STORAGE_KEYS = {
  user: 'voucher_rest_user',
};

const API_BASE = '/api';

const getSessionStorage = () => {
  if (typeof window === 'undefined') return null;
  return window.sessionStorage;
};

const persistSession = (user) => {
  const storage = getSessionStorage();
  if (!storage) return;

  storage.setItem(STORAGE_KEYS.user, JSON.stringify(user));
};

const clearSession = () => {
  const storage = getSessionStorage();
  if (!storage) return;

  storage.removeItem(STORAGE_KEYS.user);
};

const request = async (path, options = {}) => {
  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });

  const contentType = response.headers.get('content-type') || '';
  const payload = contentType.includes('application/json') ? await response.json() : null;

  if (!response.ok) {
    const error = new Error(payload?.message || 'Request failed');
    error.status = response.status;
    error.data = payload;
    throw error;
  }

  return payload;
};

const localAuth = {
  async me() {
    const data = await request('/auth/me');
    return data.user;
  },

  async updateMe(data) {
    const currentUser = JSON.parse(sessionStorage.getItem(STORAGE_KEYS.user) || 'null') || { id: 'local-user', email: '', name: 'Local User' };
    const nextUser = { ...currentUser, ...data };
    persistSession(nextUser);
    return nextUser;
  },

  redirectToLogin(nextUrl = window.location.href) {
    if (typeof window === 'undefined') return;
    clearSession();
    const target = new URL(nextUrl, window.location.origin).toString();
    const finalTarget = `${window.location.origin}/login?returnTo=${encodeURIComponent(target)}`;
    window.location.href = finalTarget;
  },

  loginWithProvider(provider, fromUrl = '/') {
    if (typeof window === 'undefined') return;
    const target = new URL(fromUrl, window.location.origin).toString();
    window.location.href = `${window.location.origin}/login?provider=${encodeURIComponent(provider)}&returnTo=${encodeURIComponent(target)}`;
  },

  async logout(redirectUrl) {
    await request('/auth/logout', { method: 'POST' });
    clearSession();

    if (typeof window === 'undefined') return;
    if (redirectUrl === false) return;
    window.location.href = redirectUrl || `${window.location.origin}/login`;
  },

  async register(name, email, password) {
    const normalizedEmail = String(email || '').trim().toLowerCase();
    const response = await request('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ name, email: normalizedEmail, password }),
    });

    persistSession(response.user);
    return { user: response.user };
  },

  async loginViaEmailPassword(email, password) {
    if (!email || !password) {
      const error = new Error('Email and password are required');
      error.status = 400;
      throw error;
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const response = await request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: normalizedEmail, password }),
    });

    persistSession(response.user);
    return { user: response.user };
  },
};

export const base44 = {
  auth: localAuth,
  app: {
    async getPublicSettings() {
      return {
        id: 'local-dev',
        public_settings: {},
      };
    },
  },
};
