const API_BASE = '/api';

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
    const error = /** @type {Error & { status: number; data?: unknown }} */ (
      new Error(payload?.message || 'Request failed')
    );
    error.status = response.status;
    error.data = payload;
    throw error;
  }

  return payload;
};

export const authClient = {
  async me() {
    const data = await request('/auth/me');
    return data.user;
  },

  redirectToLogin(nextUrl = window.location.href) {
    if (typeof window === 'undefined') return;
    const target = new URL(nextUrl, window.location.origin).toString();
    const finalTarget = `${window.location.origin}/login?returnTo=${encodeURIComponent(target)}`;
    window.location.href = finalTarget;
  },

  async logout(redirectUrl) {
    await request('/auth/logout', { method: 'POST' });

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

    return { user: response.user };
  },

  async login(email, password) {
    if (!email || !password) {
      const error = /** @type {Error & { status: number }} */ (
        new Error('Email and password are required')
      );
      error.status = 400;
      throw error;
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const response = await request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: normalizedEmail, password }),
    });

    return { user: response.user };
  },
};

export default authClient;
