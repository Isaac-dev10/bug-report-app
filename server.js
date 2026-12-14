// Tender Management System - Bug Report App
// Node.js built-in modules only. No npm install here. No database.
// Data: data/bugs.json, data/users.json  Photos: uploads/

'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const os = require('node:os');

const PORT = process.env.PORT || 4173;
const HOST = process.env.HOST || '0.0.0.0'; // colleagues on same network can open it
const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');
const DATA_DIR = path.join(ROOT, 'data');
const UPLOAD_DIR = path.join(ROOT, 'uploads');
const DATA_FILE = path.join(DATA_DIR, 'bugs.json');
const USERS_FILE = path.join(DATA_DIR, 'users.json');
const SECRET_FILE = path.join(DATA_DIR, 'secret.key');
const UNIT_DATA_FILE = path.join(ROOT, 'unit data', 'DATA', 'passwd.json');
const BACKUP_DIR = path.join(DATA_DIR, 'backups');

const MAX_PHOTO_BYTES = 10 * 1024 * 1024; // 10 MB per photo
const MAX_PHOTOS = 5;
const ALLOWED_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];
const PRIORITIES = ['Low', 'Medium', 'High', 'Critical'];
const SEVERITIES = ['Minor', 'Major', 'Blocker'];
const BUG_TYPES = ['Functional', 'UI / Screen', 'Permission', 'Security', 'Data', 'Performance', 'Report / Export', 'Document Upload', 'Notification', 'Other'];
const STATUSES = ['Open', 'In Progress', 'Fixed', 'Closed', 'Reopened'];

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOAD_DIR, { recursive: true });
if (!fs.existsSync(DATA_FILE)) fs.writeFileSync(DATA_FILE, '[]\n', 'utf8');
if (!fs.existsSync(USERS_FILE)) fs.writeFileSync(USERS_FILE, '[]\n', 'utf8');
if (!fs.existsSync(SECRET_FILE)) fs.writeFileSync(SECRET_FILE, crypto.randomBytes(32).toString('hex') + '\n', 'utf8');
const SECRET = fs.readFileSync(SECRET_FILE, 'utf8').trim();

function readJsonArray(file) {
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8') || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch (_) { return []; }
}
function readBugs() { return readJsonArray(DATA_FILE); }
function writeBugs(bugs) {
  // Version backup: keep the last copy before each change, so a bad edit can be restored.
  try {
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
    if (fs.existsSync(DATA_FILE)) {
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      const dest = path.join(BACKUP_DIR, 'bugs-' + stamp + '.json');
      fs.copyFileSync(DATA_FILE, dest);
      const files = fs.readdirSync(BACKUP_DIR).filter((f) => f.startsWith('bugs-')).sort();
      for (const old of files.slice(0, Math.max(0, files.length - 50))) { try { fs.unlinkSync(path.join(BACKUP_DIR, old)); } catch (_) {} }
    }
  } catch (_) {}
  fs.writeFileSync(DATA_FILE, JSON.stringify(bugs, null, 2) + '\n', 'utf8');
}
function readUsers() { return readJsonArray(USERS_FILE); }
function writeUsers(users) { fs.writeFileSync(USERS_FILE, JSON.stringify(users, null, 2) + '\n', 'utf8'); }

// ---- Website users and units (from the "unit data" file, fetched from the website) ----
// This file holds passwords for the main website. We read ONLY username, display name and unit.
// Passwords from that file are never sent to the browser and never used here.
function loadDirectory() {
  try {
    const raw = JSON.parse(fs.readFileSync(UNIT_DATA_FILE, 'utf8'));
    const unitById = new Map();
    for (const u of raw.units || []) unitById.set(u.id, u);
    const users = (raw.users || []).map((u) => {
      const unit = u.unitId ? unitById.get(u.unitId) : null;
      return {
        username: String(u.username || ''),
        name: String(u.displayName || ((u.firstName || '') + ' ' + (u.lastName || '')).trim() || u.username || ''),
        unit: u.unitName || (unit ? unit.name : '') || 'Platform (no unit)',
        unitCode: unit ? String(unit.code || '') : '',
      };
    }).filter((u) => u.username);
    const units = (raw.units || []).map((u) => ({ code: String(u.code || ''), name: String(u.name || u.code || '') })).filter((u) => u.name);
    units.push({ code: '', name: 'Platform (no unit)' });
    return { users, units };
  } catch (_) { return { users: [], units: [{ code: '', name: 'Platform (no unit)' }] }; }
}
let directoryCache = loadDirectory();
function directoryUser(username) { return directoryCache.users.find((u) => u.username === String(username || '').toLowerCase()) || null; }
function accountUnit(user) {
  if (!user) return 'Platform (no unit)';
  if (user.unit) return user.unit;
  const found = directoryUser(user.username);
  return found ? found.unit : 'Platform (no unit)';
}

function safeName(name) {
  return String(name || 'photo').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80) || 'photo';
}
function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(body) });
  res.end(body);
}
function pick(value, list, fallback) { return list.includes(value) ? value : fallback; }

// ---- Passwords and login session (simple, for office network only) ----
function hashPassword(password, salt) {
  return crypto.pbkdf2Sync(String(password), salt, 100000, 32, 'sha256').toString('hex');
}
function makeToken(username) {
  const payload = Buffer.from(JSON.stringify({ u: username, exp: Date.now() + 30 * 24 * 3600 * 1000 })).toString('base64url');
  const sig = crypto.createHmac('sha256', SECRET).update(payload).digest('base64url');
  return payload + '.' + sig;
}
function verifyToken(token) {
  try {
    const [payload, sig] = String(token || '').split('.');
    if (!payload || !sig) return null;
    const expected = crypto.createHmac('sha256', SECRET).update(payload).digest('base64url');
    const a = Buffer.from(sig), b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!data.u || !data.exp || data.exp < Date.now()) return null;
    return data.u;
  } catch (_) { return null; }
}
function getSessionUser(req) {
  const cookie = req.headers.cookie || '';
  const match = cookie.match(/(?:^|;\s*)tms_session=([^;]+)/);
  const username = match ? verifyToken(decodeURIComponent(match[1])) : null;
  if (!username) return null;
  const user = readUsers().find((u) => u.username === username);
  return user ? { name: user.name, username: user.username, unit: accountUnit(user), unitCode: user.unitCode || (directoryUser(user.username) || {}).unitCode || '' } : null;
}
function setSessionCookie(res, username) {
  res.setHeader('Set-Cookie', 'tms_session=' + encodeURIComponent(makeToken(username)) + '; HttpOnly; Path=/; SameSite=Lax; Max-Age=2592000');
}
function clearSessionCookie(res) {
  res.setHeader('Set-Cookie', 'tms_session=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0');
}
function isMine(bug, user) {
  if (!bug || !user) return false;
  const owner = bug.testerUsername || bug.createdByUsername;
  if (owner) return owner === user.username;
  if (bug.username) return bug.username === user.username;
  return String(bug.createdBy || '').trim().toLowerCase() === String(user.name || '').trim().toLowerCase();
}

// ---- CSV ----
function csvEscape(value) {
  const s = String(value == null ? '' : value);
  return '"' + s.replace(/"/g, '""') + '"';
}
function buildCsv(bugs) {
  const header = ['BUG_ID', 'Bug_Title', 'Description', 'Preconditions', 'steps to reproduce', 'Excpected Resaults', 'Actual Resaults', 'Priority', 'Severity', 'Type', 'attachment', 'Status', 'User', 'Unit'];
  const lines = [header.map(csvEscape).join(',')];
  for (const b of bugs) {
    lines.push([b.bugId, b.title, b.description, b.preconditions, b.steps, b.expected, b.actual, b.priority, b.severity, b.type,
      (b.photos || []).map((p) => p.name).join('; '), b.status, b.user || b.createdBy || '', b.unit || ''].map(csvEscape).join(','));
  }
  return lines.join('\r\n') + '\r\n';
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const limit = 60 * 1024 * 1024;
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) { reject(new Error('Request is too large.')); req.destroy(); return; }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function parseMultipart(req, res) {
  const contentType = req.headers['content-type'] || '';
  const match = contentType.match(/boundary=(.+)$/);
  if (!match) { sendJson(res, 400, { error: 'Use a form with photos.' }); return null; }
  const boundary = '--' + match[1].trim().replace(/^"|"$/g, '');
  const body = await readBody(req);
  const parts = body.toString('binary').split(boundary);
  const fields = {};
  const photos = [];
  for (const part of parts) {
    if (!part || part === '--\r\n' || part === '--') continue;
    const headerEnd = part.indexOf('\r\n\r\n');
    if (headerEnd === -1) continue;
    const headers = part.slice(0, headerEnd);
    let data = part.slice(headerEnd + 4);
    if (data.endsWith('\r\n')) data = data.slice(0, -2);
    const nameMatch = headers.match(/name="([^"]+)"/);
    if (!nameMatch) continue;
    const fieldName = nameMatch[1];
    const fileMatch = headers.match(/filename="([^"]*)"/);
    const typeMatch = headers.match(/Content-Type:\s*([^\r\n]+)/i);
    if (fileMatch && fileMatch[1]) {
      const fileBuffer = Buffer.from(data, 'binary');
      if (fileBuffer.length > MAX_PHOTO_BYTES) { sendJson(res, 400, { error: 'One photo is too large. Max size is 10 MB.' }); return null; }
      const type = (typeMatch ? typeMatch[1].trim() : '').toLowerCase();
      if (type && !ALLOWED_TYPES.includes(type)) { sendJson(res, 400, { error: 'Photo type is not allowed: ' + type }); return null; }
      photos.push({ originalName: fileMatch[1], type, buffer: fileBuffer });
    } else if (!fileMatch) {
      fields[fieldName] = Buffer.from(data, 'binary').toString('utf8');
    }
  }
  return { fields, photos };
}

function nextBugId(bugs) {
  let max = 0;
  for (const b of bugs) { const m = String(b.bugId || '').match(/(\d+)\s*$/); if (m) max = Math.max(max, parseInt(m[1], 10)); }
  return 'BUG_' + (max + 1);
}
function savePhotos(bugId, photos, startIndex) {
  const stamp = Date.now().toString(36);
  const saved = [];
  for (let i = 0; i < photos.length; i++) {
    const p = photos[i];
    const storedName = bugId + '_' + stamp + '_' + (startIndex + i + 1) + '_' + safeName(p.originalName);
    fs.writeFileSync(path.join(UPLOAD_DIR, storedName), p.buffer);
    saved.push({ name: p.originalName, storedName, url: '/uploads/' + encodeURIComponent(storedName), size: p.buffer.length, type: p.type });
  }
  return saved;
}
function bugFieldsFrom(fields, user) {
  // Tester picks one or more users from the website list (testedUsernames, comma separated).
  // Server checks each user against the website list. Each user unit comes from that list.
  // The tester cannot edit the unit. The unit is written to the data file with the bug.
  // If no user is picked, fall back to the logged-in account.
  const csv = fields.testedUsernames || fields.testedUsername || '';
  const usernames = [...new Set(String(csv).split(',').map((s) => s.trim().toLowerCase()).filter(Boolean))];
  const testedUsers = usernames.map((name) => directoryUser(name)).filter(Boolean)
    .map((p) => ({ username: p.username, name: p.name, unit: p.unit, unitCode: p.unitCode || '' }));
  if (!testedUsers.length && user) {
    const found = directoryUser(user.username);
    testedUsers.push({ username: user.username, name: user.name, unit: accountUnit(user), unitCode: found ? (found.unitCode || '') : '' });
  }
  const units = [...new Set(testedUsers.map((u) => u.unit).filter(Boolean))];
  return {
    user: testedUsers.map((u) => u.name).join(', '),
    username: testedUsers.map((u) => u.username).join(', '),
    testedUsers,
    units,
    unit: units.join(', ') || 'Platform (no unit)',
    testerUsername: user ? user.username : '',
    testerName: user ? user.name : '',
    title: (fields.title || '').trim(),
    description: (fields.description || '').trim(),
    preconditions: (fields.preconditions || '').trim(),
    steps: (fields.steps || '').trim(),
    expected: (fields.expected || '').trim(),
    actual: (fields.actual || '').trim(),
    priority: pick(fields.priority, PRIORITIES, 'Medium'),
    severity: pick(fields.severity, SEVERITIES, 'Major'),
    type: pick(fields.type, BUG_TYPES, 'Functional'),
    module: (fields.module || '').trim(),
    status: pick(fields.status, STATUSES, 'Open'),
  };
}

function localIp() {
  const nets = os.networkInterfaces();
  for (const list of Object.values(nets)) {
    for (const net of list || []) {
      if (net.family === 'IPv4' && !net.internal) return net.address;
    }
  }
  return '127.0.0.1';
}

const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
function serveFile(res, filePath) {
  fs.stat(filePath, (err, stat) => {
    if (err || !stat.isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('Not found'); return; }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Content-Length': stat.size, 'Cache-Control': 'no-store' });
    fs.createReadStream(filePath).pipe(res);
  });
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    const pathname = url.pathname;
    const user = getSessionUser(req);
    const publicAuth = ['/api/auth/login', '/api/auth/register', '/api/auth/me', '/api/auth/logout'].includes(pathname);

    if (pathname.startsWith('/api/') && !publicAuth && !user) {
      return sendJson(res, 401, { error: 'Please log in first.' });
    }
    if (pathname.startsWith('/uploads/') && !user) {
      return sendJson(res, 401, { error: 'Please log in first.' });
    }

    // ---- Website directory (public names only, no passwords) ----
    if (pathname === '/api/directory' && req.method === 'GET') {
      if (!user) return sendJson(res, 401, { error: 'Please log in first.' });
      return sendJson(res, 200, directoryCache);
    }

    // ---- API: directory fetch from the website (Refresh button) ----
    // Tries the live website first. If it fails, returns the saved unit data file.
    // Passwords from the website file are never sent to the browser.
    if (pathname === '/api/directory/refresh' && req.method === 'POST') {
      if (!user) return sendJson(res, 401, { error: 'Please log in first.' });
      const scriptDir = path.join(ROOT, 'unit data', 'DATA');
      const { spawn } = require('node:child_process');
      function runRender(args) {
        return new Promise((resolve) => {
          const child = spawn(process.execPath, ['render-html.mjs'].concat(args), { cwd: scriptDir });
          let errText = '';
          const timer = setTimeout(() => { try { child.kill(); } catch (_) {} }, 90000);
          child.stderr.on('data', (c) => { errText += String(c); });
          child.on('error', (err) => { clearTimeout(timer); resolve({ code: 1, errText: err.message }); });
          child.on('close', (code) => { clearTimeout(timer); resolve({ code: code || 1, errText }); });
        });
      }
      // First try a live fetch from the website. If it fails, use the saved list.
      let live = await runRender(['--no-verify']);
      if (live.code !== 0) {
        const saved = await runRender(['--no-fetch']);
        directoryCache = loadDirectory();
        if (saved.code !== 0) return sendJson(res, 200, { ok: false, error: 'Live fetch failed, saved list kept. ' + (live.errText || ''), directory: directoryCache });
        return sendJson(res, 200, { ok: false, live: false, error: 'Live fetch failed. Saved list used.', directory: directoryCache });
      }
      directoryCache = loadDirectory();
      return sendJson(res, 200, { ok: true, live: true, directory: directoryCache });
    }

    // ---- Auth ----
    if (pathname === '/api/auth/me' && req.method === 'GET') {
      if (!user) return sendJson(res, 401, { error: 'Not logged in.' });
      return sendJson(res, 200, { user });
    }
    if (pathname === '/api/auth/register' && req.method === 'POST') {
      const body = await readBody(req);
      let data = {}; try { data = JSON.parse(body.toString('utf8') || '{}'); } catch (_) {}
      const name = String(data.name || '').trim().slice(0, 80);
      const username = String(data.username || '').trim().toLowerCase();
      const password = String(data.password || '');
      if (!name) return sendJson(res, 400, { error: 'Your name is required.' });
      if (!/^[a-z0-9._-]{3,30}$/.test(username)) return sendJson(res, 400, { error: 'Username must be 3 to 30 letters, numbers, dot, dash or underscore.' });
      if (password.length < 6) return sendJson(res, 400, { error: 'Password must be at least 6 signs.' });
      const dept = directoryUser(username);
      const storedUnit = dept ? dept.unit : 'Platform (no unit)';
      const storedUnitCode = dept ? dept.unitCode : '';
      const users = readUsers();
      if (users.some((u) => u.username === username)) return sendJson(res, 409, { error: 'This username is used. Choose another username.' });
      const salt = crypto.randomBytes(16).toString('hex');
      users.push({ name, username, salt, hash: hashPassword(password, salt), unit: storedUnit, unitCode: storedUnitCode });
      writeUsers(users);
      setSessionCookie(res, username);
      return sendJson(res, 201, { user: { name, username, unit: storedUnit, unitCode: storedUnitCode } });
    }
    if (pathname === '/api/auth/login' && req.method === 'POST') {
      const body = await readBody(req);
      let data = {}; try { data = JSON.parse(body.toString('utf8') || '{}'); } catch (_) {}
      const username = String(data.username || '').trim().toLowerCase();
      const password = String(data.password || '');
      const found = readUsers().find((u) => u.username === username);
      const bad = () => sendJson(res, 401, { error: 'Username or password is wrong.' });
      if (!found) return bad();
      const a = Buffer.from(hashPassword(password, found.salt));
      const b = Buffer.from(found.hash || '');
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return bad();
      setSessionCookie(res, username);
      return sendJson(res, 200, { user: { name: found.name, username: found.username, unit: accountUnit(found), unitCode: found.unitCode || (directoryUser(found.username) || {}).unitCode || '' } });
    }
    if (pathname === '/api/auth/logout' && req.method === 'POST') {
      clearSessionCookie(res);
      return sendJson(res, 200, { ok: true });
    }

    // ---- API: list bugs ----
    if (pathname === '/api/bugs' && req.method === 'GET') {
      const bugs = readBugs().slice().reverse(); // newest (last saved) first, no Created At field
      return sendJson(res, 200, bugs);
    }

    // ---- API: create bug ----
    if (pathname === '/api/bugs' && req.method === 'POST') {
      const parsed = await parseMultipart(req, res);
      if (!parsed) return;
      const { fields, photos } = parsed;
      const values = bugFieldsFrom(fields, user);
      if (!values.title) return sendJson(res, 400, { error: 'Bug title is required.' });
      if (!values.description) return sendJson(res, 400, { error: 'Description is required.' });
      if (photos.length > MAX_PHOTOS) return sendJson(res, 400, { error: 'Max photos is ' + MAX_PHOTOS + '.' });
      const bugs = readBugs();
      const bugId = nextBugId(bugs);
      const bug = {
        bugId, ...values,
        createdBy: user.name,
        createdByUsername: user.username,
        photos: savePhotos(bugId, photos, 0),
      };
      bugs.push(bug);
      writeBugs(bugs);
      return sendJson(res, 201, bug);
    }

    // ---- API: one bug ----
    const oneMatch = pathname.match(/^\/api\/bugs\/([^/]+)$/);
    if (oneMatch && req.method === 'GET') {
      const bugId = decodeURIComponent(oneMatch[1]);
      const bug = readBugs().find((b) => b.bugId === bugId);
      if (!bug) return sendJson(res, 404, { error: 'Bug not found.' });
      return sendJson(res, 200, bug);
    }

    // ---- API: update status ----
    const statusMatch = pathname.match(/^\/api\/bugs\/([^/]+)\/status$/);
    if (statusMatch && req.method === 'POST') {
      const bugId = decodeURIComponent(statusMatch[1]);
      const body = await readBody(req);
      let data = {}; try { data = JSON.parse(body.toString('utf8') || '{}'); } catch (_) {}
      const bugs = readBugs();
      const bug = bugs.find((b) => b.bugId === bugId);
      if (!bug) return sendJson(res, 404, { error: 'Bug not found.' });
      if (data.status && STATUSES.includes(data.status)) bug.status = data.status;
      writeBugs(bugs);
      return sendJson(res, 200, bug);
    }

    // ---- API: edit bug (any logged-in user can edit; original tester is kept) ----
    const editMatch = pathname.match(/^\/api\/bugs\/([^/]+)$/);
    if (editMatch && req.method === 'PUT') {
      const bugId = decodeURIComponent(editMatch[1]);
      const bugs = readBugs();
      const bug = bugs.find((b) => b.bugId === bugId);
      if (!bug) return sendJson(res, 404, { error: 'Bug not found.' });
      const parsed = await parseMultipart(req, res);
      if (!parsed) return;
      const { fields, photos } = parsed;
      const values = bugFieldsFrom(fields, user);
      if (!values.title) return sendJson(res, 400, { error: 'Bug title is required.' });
      if (!values.description) return sendJson(res, 400, { error: 'Description is required.' });
      let removeNames = [];
      try { removeNames = JSON.parse(fields.removePhotos || '[]'); } catch (_) { removeNames = []; }
      const kept = (bug.photos || []).filter((p) => !removeNames.includes(p.storedName));
      if (kept.length + photos.length > MAX_PHOTOS) return sendJson(res, 400, { error: 'Max photos is ' + MAX_PHOTOS + '.' });
      for (const p of bug.photos || []) {
        if (removeNames.includes(p.storedName)) { try { fs.unlinkSync(path.join(UPLOAD_DIR, p.storedName)); } catch (_) {} }
      }
      Object.assign(bug, values, { testerUsername: bug.testerUsername || bug.createdByUsername || user.username, testerName: bug.testerName || bug.createdBy || user.name, photos: kept.concat(savePhotos(bugId, photos, kept.length)) });
      writeBugs(bugs);
      return sendJson(res, 200, bug);
    }

    // ---- API: delete own bug and its photos ----
    if (editMatch && req.method === 'DELETE') {
      const bugId = decodeURIComponent(editMatch[1]);
      const bugs = readBugs();
      const bug = bugs.find((b) => b.bugId === bugId);
      if (!bug) return sendJson(res, 404, { error: 'Bug not found.' });
      if (!isMine(bug, user)) return sendJson(res, 403, { error: 'You can delete only your own bugs.' });
      for (const p of bug.photos || []) { try { fs.unlinkSync(path.join(UPLOAD_DIR, p.storedName)); } catch (_) {} }
      writeBugs(bugs.filter((b) => b.bugId !== bugId));
      return sendJson(res, 200, { ok: true });
    }

    // ---- API: export CSV in your template (honours current filters) ----
    if (pathname === '/api/export.csv' && req.method === 'GET') {
      let bugs = readBugs();
      const f = (k) => url.searchParams.get(k) || '';
      if (f('severity')) bugs = bugs.filter((b) => b.severity === f('severity'));
      if (f('priority')) bugs = bugs.filter((b) => b.priority === f('priority'));
      if (f('type')) bugs = bugs.filter((b) => b.type === f('type'));
      if (f('status')) bugs = bugs.filter((b) => b.status === f('status'));
      if (f('q')) { const q = f('q').toLowerCase(); bugs = bugs.filter((b) => [b.bugId, b.title, b.description, b.module, b.type, b.user || b.createdBy, b.unit].join(' ').toLowerCase().includes(q)); }
      if (f('user')) bugs = bugs.filter((b) => (b.testedUsers || []).some((u) => u.name === f('user')) || (b.user || b.createdBy || '') === f('user'));
      if (f('unit')) bugs = bugs.filter((b) => (b.units || []).includes(f('unit')) || (b.testedUsers || []).some((u) => u.unit === f('unit')) || (b.unit || '') === f('unit'));
      res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="Bug_Report.csv"' });
      return res.end('\ufeff' + buildCsv(bugs));
    }

    // ---- Photos ----
    if (pathname.startsWith('/uploads/')) {
      const name = path.basename(decodeURIComponent(pathname.slice('/uploads/'.length)));
      return serveFile(res, path.join(UPLOAD_DIR, name));
    }

    // ---- Static app ----
    if (req.method === 'GET') {
      const rel = pathname === '/' ? 'index.html' : pathname.slice(1);
      const filePath = path.join(PUBLIC_DIR, rel);
      if (!filePath.startsWith(PUBLIC_DIR)) { res.writeHead(403); return res.end('Forbidden'); }
      return serveFile(res, filePath);
    }

    sendJson(res, 405, { error: 'Method not allowed.' });
  } catch (err) {
    sendJson(res, 500, { error: err && err.message ? err.message : 'Server error.' });
  }
});

server.listen(PORT, HOST, () => {
  console.log('');
  console.log('Tender Management System - Bug Report App');
  console.log('Open on this computer:   http://127.0.0.1:' + PORT);
  console.log('Open on office network:  http://' + localIp() + ':' + PORT);
  console.log('Give your colleagues the office network address. First time, each user creates an account with their name.');
  console.log('Keep this window open. Press Ctrl+C to stop.');
  console.log('');
});
