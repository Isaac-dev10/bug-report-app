// Login, register and logout screens. This file only touches the auth part of the page.
import { $ } from './dom.js';
import { api } from './api.js';

function setHidden(ids, hidden) {
  for (const id of ids) {
    const el = $(id);
    if (el) el.hidden = hidden;
  }
}

export function showAuth() {
  $('authScreen').hidden = false;
  $('appMain').hidden = true;
  setHidden(['userBadge', 'logoutBtn', 'refreshBtn', 'directoryBtn'], true);
}

export function showApp(user) {
  $('authScreen').hidden = true;
  $('appMain').hidden = false;

  const badge = $('userBadge');
  badge.hidden = false;
  badge.textContent = 'Hello, ' + user.name;

  setHidden(['logoutBtn', 'refreshBtn', 'directoryBtn'], false);
}

function setAuthMode(register) {
  $('loginForm').hidden = register;
  $('registerForm').hidden = !register;
  $('loginTab').classList.toggle('tab-active', !register);
  $('registerTab').classList.toggle('tab-active', register);
  $('authTitle').textContent = register ? 'Create account' : 'Log in';
}

async function submitAuth(form, errorEl, run) {
  errorEl.textContent = '';
  try {
    const user = await run();
    form.reset();
    return user;
  } catch (err) {
    errorEl.textContent = err.message;
    return null;
  }
}

export function wireAuth({ onLogin, onLogout }) {
  $('loginTab').addEventListener('click', () => setAuthMode(false));
  $('registerTab').addEventListener('click', () => setAuthMode(true));

  $('loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.target;
    const values = new FormData(form);
    const user = await submitAuth(form, form.querySelector('[data-auth-error]'),
      async () => (await api.login(values.get('username'), values.get('password'))).user);
    if (user) onLogin(user);
  });

  $('registerForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.target;
    const values = new FormData(form);
    const errorEl = form.querySelector('[data-auth-error]');
    if (values.get('password') !== values.get('password2')) {
      errorEl.textContent = 'The two passwords are not the same.';
      return;
    }
    const user = await submitAuth(form, errorEl,
      async () => (await api.register(values.get('name'), values.get('username'), values.get('password'))).user);
    if (user) onLogin(user);
  });

  $('logoutBtn').addEventListener('click', async () => {
    try { await api.logout(); } catch (_) { /* no session is fine */ }
    onLogout();
  });
}

export async function restoreSession() {
  try {
    const data = await api.me();
    return data.user || null;
  } catch (_) {
    return null;
  }
}
