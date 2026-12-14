// All server calls live here. No DOM code.

class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

let unauthorizedHandler = null;
export function setUnauthorizedHandler(fn) { unauthorizedHandler = fn; }

function jsonBody(data) {
  return { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) };
}

async function request(path, options = {}) {
  const res = await fetch(path, options);
  const isJson = (res.headers.get('content-type') || '').includes('json');
  const data = isJson ? await res.json().catch(() => ({})) : null;

  if (res.status === 401 && !path.startsWith('/api/auth/') && unauthorizedHandler) {
    unauthorizedHandler();
    throw new ApiError('Please log in first.', 401);
  }
  if (!res.ok) throw new ApiError((data && data.error) || 'Request failed. Try again.', res.status);
  return data;
}

function csvQuery(filters) {
  const params = new URLSearchParams();
  for (const key of ['severity', 'priority', 'type', 'status', 'q', 'user', 'unit']) {
    if (filters[key]) params.set(key, filters[key]);
  }
  const text = params.toString();
  return '/api/export.csv' + (text ? '?' + text : '');
}

export const api = {
  me: () => request('/api/auth/me'),
  login: (username, password) => request('/api/auth/login', { method: 'POST', ...jsonBody({ username, password }) }),
  register: (name, username, password) => request('/api/auth/register', { method: 'POST', ...jsonBody({ name, username, password }) }),
  logout: () => request('/api/auth/logout', { method: 'POST' }),

  listBugs: () => request('/api/bugs'),
  getBug: (bugId) => request('/api/bugs/' + encodeURIComponent(bugId)),
  createBug: (formData) => request('/api/bugs', { method: 'POST', body: formData }),
  updateBug: (bugId, formData) => request('/api/bugs/' + encodeURIComponent(bugId), { method: 'PUT', body: formData }),
  deleteBug: (bugId) => request('/api/bugs/' + encodeURIComponent(bugId), { method: 'DELETE' }),
  setStatus: (bugId, status) => request('/api/bugs/' + encodeURIComponent(bugId) + '/status', { method: 'POST', ...jsonBody({ status }) }),

  directory: () => request('/api/directory'),
  refreshDirectory: () => request('/api/directory/refresh', { method: 'POST' }),

  exportUrl: csvQuery,
};

// Both pages refresh the same way: get a fresh list, or keep the saved one if the website is down.
export async function refreshDirectoryData() {
  const response = await api.refreshDirectory();
  const directory = (response && response.directory) || (await api.directory());
  return {
    directory,
    ok: !(response && response.ok === false),
    error: (response && response.error) || '',
  };
}
