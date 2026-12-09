'use strict';

// ---------- Helpers ----------
const $ = (id) => document.getElementById(id);
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function badgeClass(v) {
  if (['Critical', 'Blocker', 'Open'].includes(v)) return 'badge red';
  if (['High', 'Major'].includes(v)) return 'badge amber';
  if (['Closed', 'Fixed'].includes(v)) return 'badge green';
  return 'badge';
}
const SEVERITY_RANK = { Blocker: 0, Major: 1, Minor: 2 };
const PRIORITY_RANK = { Critical: 0, High: 1, Medium: 2, Low: 3 };

// ---------- State ----------
let currentUser = null;
let bugs = [];
let directory = { users: [], units: [] };
let editingId = null;
let expanded = new Set(JSON.parse(localStorage.getItem('tms_expanded') || '[]'));
const filters = Object.assign(
  { q: '', severity: '', priority: '', type: '', status: '', user: '', unit: '', sort: 'newest', mineOnly: false },
  JSON.parse(localStorage.getItem('tms_filters') || '{}')
);

function saveFilters() { localStorage.setItem('tms_filters', JSON.stringify(filters)); }
function saveExpanded() { localStorage.setItem('tms_expanded', JSON.stringify([...expanded])); }
function bugUser(b) { return b.user || b.createdBy || ''; }
function bugUnit(b) {
  if (b.unit) return b.unit;
  const found = directory.users.find((u) => u.username === (b.username || b.createdByUsername));
  return found ? found.unit : '';
}
function isMine(b) {
  if (!currentUser) return false;
  const owner = b.testerUsername || b.createdByUsername;
  if (owner) return owner === currentUser.username;
  if (b.username) return b.username === currentUser.username;
  return bugUser(b).trim().toLowerCase() === String(currentUser.name).trim().toLowerCase();
}

// ---------- Login ----------
const authScreen = $('authScreen'), appMain = $('appMain');
function showAuth() {
  currentUser = null;
  authScreen.hidden = false;
  appMain.hidden = true;
  $('userBadge').hidden = true;
  $('logoutBtn').hidden = true;
  $('refreshBtn').hidden = true;
  const dirBtn = $('directoryBtn'); if (dirBtn) dirBtn.hidden = true;
}
function showApp(user) {
  currentUser = user;
  const unitEl = $('unitDisplay'); if (unitEl) unitEl.value = user.unit || '';
  authScreen.hidden = true;
  appMain.hidden = false;
  $('userBadge').hidden = false;
  $('userBadge').textContent = 'Hello, ' + user.name;
  $('nameDisplay').value = user.name;
  $('logoutBtn').hidden = false;
  $('refreshBtn').hidden = false;
  const dirBtn = $('directoryBtn'); if (dirBtn) dirBtn.hidden = false;
  loadBugs().catch((err) => { $('empty').textContent = 'Error: ' + err.message; });
}
function setAuthMode(register) {
  $('loginForm').hidden = register;
  $('registerForm').hidden = !register;
  $('loginTab').classList.toggle('active', !register);
  $('registerTab').classList.toggle('active', register);
  $('authTitle').textContent = register ? 'Create account' : 'Log in';
}
$('loginTab').addEventListener('click', () => setAuthMode(false));
$('registerTab').addEventListener('click', () => setAuthMode(true));

async function authPost(path, data, form, errorEl) {
  errorEl.textContent = '';
  const res = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) { errorEl.textContent = body.error || 'Error. Try again.'; return; }
  form.reset();
  showApp(body.user);
}
$('loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = new FormData(e.target);
  authPost('/api/auth/login', { username: f.get('username'), password: f.get('password') }, e.target, e.target.querySelector('[data-auth-error]'));
});
$('registerForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = new FormData(e.target);
  const err = e.target.querySelector('[data-auth-error]');
  if (f.get('password') !== f.get('password2')) { err.textContent = 'The two passwords are not the same.'; return; }
  authPost('/api/auth/register', { name: f.get('name'), username: f.get('username'), password: f.get('password') }, e.target, err);
});
$('logoutBtn').addEventListener('click', async () => {
  await fetch('/api/auth/logout', { method: 'POST' });
  bugs = [];
  $('list').innerHTML = '';
  showAuth();
});

// ---------- Form: photos preview + draft ----------
const form = $('bugForm'), photoInput = $('photoInput'), preview = $('preview');
const formError = $('formError'), formOk = $('formOk');
const DRAFT_KEY = 'tms_draft';

photoInput.addEventListener('change', () => {
  preview.innerHTML = '';
  for (const file of photoInput.files || []) {
    const img = document.createElement('img');
    img.alt = file.name;
    img.src = URL.createObjectURL(file);
    preview.appendChild(img);
  }
});

function saveDraft() {
  if (editingId) return; // do not save an edit as a new-report draft
  const data = {};
  for (const el of form.elements) { if (el.name && el.type !== 'file') data[el.name] = el.value; }
  localStorage.setItem(DRAFT_KEY, JSON.stringify(data));
}
function restoreDraft() {
  let data = {};
  try { data = JSON.parse(localStorage.getItem(DRAFT_KEY) || '{}'); } catch (_) {}
  for (const [k, v] of Object.entries(data)) {
    const el = form.elements[k];
    if (el && el.type !== 'file') el.value = v;
  }
}
function clearDraft() { localStorage.removeItem(DRAFT_KEY); }
form.addEventListener('input', saveDraft);

// ---------- Form: create / edit ----------
function resetFormForNew() {
  editingId = null;
  form.reset();
  form.elements.status.value = 'Open';
  form.elements.priority.value = 'Medium';
  form.elements.severity.value = 'Major';
  preview.innerHTML = '';
  $('existingPhotos').hidden = true;
  $('existingList').innerHTML = '';
  $('formTitle').textContent = 'New bug report';
  $('submitBtn').textContent = 'Submit bug report';
  $('cancelEditBtn').hidden = true;
  syncTestedFromSelect(false);
}
function startEdit(b) {
  editingId = b.bugId;
  formError.textContent = ''; formOk.textContent = '';
  const set = (name, v) => { if (form.elements[name]) form.elements[name].value = v || ''; };
  set('title', b.title); set('module', b.module); set('type', b.type);
  set('priority', b.priority); set('severity', b.severity); set('status', b.status);
  set('description', b.description); set('preconditions', b.preconditions);
  set('steps', b.steps); set('expected', b.expected); set('actual', b.actual);
  set('testedUsername', b.username || b.createdByUsername || '');
  set('unit', b.unit || bugUnit(b));
  syncTestedFromSelect(false);
  photoInput.value = ''; preview.innerHTML = '';
  $('existingList').innerHTML = (b.photos || []).map((p) => `
    <label class="remove-photo">
      <img src="${esc(p.url)}" alt="${esc(p.name)}">
      <span><input type="checkbox" name="removeStoredName" value="${esc(p.storedName)}"> Remove this photo</span>
    </label>`).join('');
  $('existingPhotos').hidden = !(b.photos && b.photos.length);
  $('formTitle').textContent = 'Edit bug ' + b.bugId;
  $('submitBtn').textContent = 'Save changes';
  $('cancelEditBtn').hidden = false;
  form.scrollIntoView({ behavior: 'smooth', block: 'start' });
  form.elements.title.focus();
}
$('cancelEditBtn').addEventListener('click', () => { resetFormForNew(); formError.textContent = ''; formOk.textContent = ''; });

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  formError.textContent = ''; formOk.textContent = '';
  const files = photoInput.files || [];
  if (files.length > 5) { formError.textContent = 'Max photos is 5.'; return; }
  for (const f of files) {
    if (f.size > 10 * 1024 * 1024) { formError.textContent = 'Photo "' + f.name + '" is too large. Max is 10 MB.'; return; }
  }
  const body = new FormData(form);
  const remove = [...form.querySelectorAll('[name="removeStoredName"]:checked')].map((el) => el.value);
  body.delete('removeStoredName');
  if (remove.length) body.append('removePhotos', JSON.stringify(remove));
  const isEdit = !!editingId;
  const targetId = editingId;
  const btn = $('submitBtn');
  btn.disabled = true;
  btn.textContent = 'Saving...';
  try {
    const res = await fetch(isEdit ? '/api/bugs/' + encodeURIComponent(targetId) : '/api/bugs', {
      method: isEdit ? 'PUT' : 'POST', body,
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) { showAuth(); throw new Error('Please log in first.'); }
    if (!res.ok) throw new Error(data.error || 'Save failed.');
    formOk.textContent = isEdit ? 'Saved changes to ' + data.bugId + '.' : 'Saved as ' + data.bugId + '. Thank you.';
    if (!isEdit) clearDraft();
    resetFormForNew();
    await loadBugs();
    expanded.add(data.bugId); saveExpanded(); render();
    const card = $('bug-' + CSS.escape(data.bugId));
    if (card) card.scrollIntoView({ behavior: 'smooth', block: 'center' });
  } catch (err) {
    formError.textContent = err.message;
  } finally {
    btn.disabled = false;
    btn.textContent = isEdit ? 'Save changes' : 'Submit bug report';
  }
});

// ---------- Tested user / unit + directory page ----------
function directoryUserByUsername(username) {
  return (directory.users || []).find((u) => u.username === String(username || '').toLowerCase()) || null;
}
function syncTestedFromSelect(forceFromUserSelect) {
  const userSel = $('testedUserSelect'), unitSel = $('testedUnitSelect');
  if (!userSel || !unitSel) return;
  const picked = directoryUserByUsername(userSel.value);
  if (picked && (forceFromUserSelect || !unitSel.value)) unitSel.value = picked.unit;
  const unit = unitSel.value || (picked ? picked.unit : '');
  const nameEl = $('nameDisplay'), unitEl = $('unitDisplay');
  if (nameEl) nameEl.value = picked ? picked.name : (currentUser ? currentUser.name : '');
  if (unitEl) unitEl.value = unit || (currentUser ? currentUser.unit || '' : '');
  if (picked && unitSel.value !== unit) unitSel.value = unit;
}
function fillTestedSelectors() {
  const userSel = $('testedUserSelect'), unitSel = $('testedUnitSelect');
  if (!userSel || !unitSel) return;
  const oldUser = userSel.value, oldUnit = unitSel.value;
  userSel.innerHTML = '<option value="">Choose the user you tested...</option>' + (directory.users || []).map((u) =>
    '<option value="' + esc(u.username) + '">' + esc(u.name) + ' (@' + esc(u.username) + ') — ' + esc(u.unit) + '</option>').join('');
  const unitNames = [...new Set((directory.units || []).map((u) => u.name).concat((directory.users || []).map((u) => u.unit).filter(Boolean)))];
  unitSel.innerHTML = '<option value="">Choose a unit...</option>' + unitNames.map((n) => '<option value="' + esc(n) + '">' + esc(n) + '</option>').join('');
  if (oldUser && directoryUserByUsername(oldUser)) userSel.value = oldUser;
  else if (!editingId && currentUser && directoryUserByUsername(currentUser.username)) userSel.value = currentUser.username;
  if (oldUnit && unitNames.includes(oldUnit)) unitSel.value = oldUnit;
  syncTestedFromSelect(true);
}

async function refreshDirectory(fromButton) {
  const btn = $('refreshUsersBtn');
  if (btn) btn.disabled = true;
  try {
    const res = await fetch('/api/directory/refresh', { method: 'POST' });
    const data = await res.json().catch(() => ({}));
    if (data.directory) directory = data.directory;
    else if (res.ok) { const r2 = await fetch('/api/directory'); if (r2.ok) directory = await r2.json(); }
    fillTestedSelectors();
    await loadDirectory();
    if (!res.ok && fromButton) alert('Refresh failed: ' + (data.error || 'website not reached'));
  } catch (err) {
    if (fromButton) alert('Refresh failed: ' + err.message);
  } finally {
    if (btn) btn.disabled = false;
  }
}
// Wire tested-user controls (elements exist before app.js runs)
(function wireTested() {
  const userSel = $('testedUserSelect');
  if (userSel) userSel.addEventListener('change', () => { syncTestedFromSelect(true); saveDraft(); });
  const unitSel = $('testedUnitSelect');
  if (unitSel) unitSel.addEventListener('change', () => { syncTestedFromSelect(false); saveDraft(); });
  const refreshUsersBtn = $('refreshUsersBtn');
  if (refreshUsersBtn) refreshUsersBtn.addEventListener('click', (e) => { e.preventDefault(); refreshDirectory(true); });
})();

// ---------- List: filter, sort, expand/shrink ----------
function applyFilters() {
  let shown = bugs.slice();
  const q = filters.q.trim().toLowerCase();
  if (q) shown = shown.filter((b) => [b.bugId, b.title, b.description, b.module, b.type, bugUser(b), bugUnit(b)].join(' ').toLowerCase().includes(q));
  if (filters.severity) shown = shown.filter((b) => b.severity === filters.severity);
  if (filters.priority) shown = shown.filter((b) => b.priority === filters.priority);
  if (filters.type) shown = shown.filter((b) => b.type === filters.type);
  if (filters.status) shown = shown.filter((b) => b.status === filters.status);
  if (filters.user) shown = shown.filter((b) => bugUser(b) === filters.user);
  if (filters.unit) shown = shown.filter((b) => bugUnit(b) === filters.unit);
  if (filters.mineOnly) shown = shown.filter(isMine);
  // Newest first now means the last bug in the list. There is no Created At field.
  const byOrder = (a, b) => bugs.indexOf(a) - bugs.indexOf(b);
  if (filters.sort === 'oldest') shown.sort(byOrder);
  else if (filters.sort === 'newest') shown.sort((a, b) => byOrder(b, a));
  else if (filters.sort === 'severity') shown.sort((a, b) => (SEVERITY_RANK[a.severity] ?? 9) - (SEVERITY_RANK[b.severity] ?? 9) || byOrder(b, a));
  else if (filters.sort === 'priority') shown.sort((a, b) => (PRIORITY_RANK[a.priority] ?? 9) - (PRIORITY_RANK[b.priority] ?? 9) || byOrder(b, a));
  else if (filters.sort === 'title') shown.sort((a, b) => String(a.title).localeCompare(String(b.title)));
  return shown;
}

function render() {
  const shown = applyFilters();
  $('count').textContent = '(' + shown.length + ' of ' + bugs.length + ')';
  $('empty').textContent = bugs.length ? 'No bug matches the current filters. Click “Clear filters”.' : 'No bug reports yet.';
  $('empty').style.display = shown.length ? 'none' : 'block';
  // CSV download follows the same filters, so it exports only what you see.
  const p = new URLSearchParams();
  if (filters.severity) p.set('severity', filters.severity);
  if (filters.priority) p.set('priority', filters.priority);
  if (filters.type) p.set('type', filters.type);
  if (filters.status) p.set('status', filters.status);
  if (filters.q) p.set('q', filters.q);
  if (filters.user) p.set('user', filters.user);
  if (filters.unit) p.set('unit', filters.unit);
  $('exportLink').href = '/api/export.csv' + (p.toString() ? '?' + p.toString() : '');

  $('list').innerHTML = shown.map((b) => {
    const open = expanded.has(b.bugId);
    const mine = isMine(b);
    const bu = bugUser(b), bun = bugUnit(b);
    return `
    <article class="bug${open ? '' : ' collapsed'}" id="bug-${esc(b.bugId)}">
      <div class="bug-top">
        <strong>${esc(b.bugId)} — ${esc(b.title)}</strong>
        <span class="${badgeClass(b.priority)}">Priority: ${esc(b.priority)}</span>
        <span class="${badgeClass(b.severity)}">Severity: ${esc(b.severity)}</span>
        <span class="badge">${esc(b.type)}</span>
        <span class="badge">${esc(b.status)}</span>
        ${mine ? '<span class="badge mine">Mine</span>' : ''}
        <button type="button" class="button secondary small toggle-btn" data-toggle="${esc(b.bugId)}">${open ? 'Shrink' : 'Expand'}</button>
      </div>
      ${open ? '' : `<p class="snippet">${esc(b.description)}</p>`}
      ${open ? `<div class="bug-body">
        <dl>
          <dt>Description</dt><dd>${esc(b.description)}</dd>
          <dt>Preconditions</dt><dd>${esc(b.preconditions)}</dd>
          <dt>Steps to reproduce</dt><dd>${esc(b.steps)}</dd>
          <dt>Expected results</dt><dd>${esc(b.expected)}</dd>
          <dt>Actual results</dt><dd>${esc(b.actual)}</dd>
          <dt>Module / Screen</dt><dd>${esc(b.module)}</dd>
          <dt>User</dt><dd>${esc(bu)}</dd>
          <dt>Unit</dt><dd>${esc(bun)}</dd>
        </dl>
        ${(b.photos && b.photos.length) ? '<div class="photos">' + b.photos.map((ph) => `<a href="${esc(ph.url)}" target="_blank" rel="noopener"><img src="${esc(ph.url)}" alt="${esc(ph.name)}"></a>`).join('') + '</div>' : ''}
        <div class="bug-actions">
          <label style="margin:0;font-weight:600">Status
            <select data-status="${esc(b.bugId)}">
              ${['Open', 'In Progress', 'Fixed', 'Closed', 'Reopened'].map((s) => `<option ${s === b.status ? 'selected' : ''}>${s}</option>`).join('')}
            </select>
          </label>
          ${mine ? `<button type="button" class="button secondary small" data-edit="${esc(b.bugId)}">Edit</button>
          <button type="button" class="button secondary small" data-delete="${esc(b.bugId)}">Delete</button>` : ''}
        </div>
      </div>` : ''}
    </article>`;
  }).join('');
}

// Filter controls: restore saved values, then keep them saved.
function bindFilter(id, key, isCheck) {
  const el = $(id);
  el.checked = isCheck ? !!filters[key] : undefined;
  if (!isCheck) el.value = filters[key] || '';
  el.addEventListener(isCheck ? 'change' : 'input', () => {
    filters[key] = isCheck ? el.checked : el.value;
    saveFilters(); render();
  });
}
bindFilter('search', 'q');
bindFilter('severityFilter', 'severity');
bindFilter('priorityFilter', 'priority');
bindFilter('typeFilter', 'type');
bindFilter('statusFilter', 'status');
bindFilter('userFilter', 'user');
bindFilter('unitFilter', 'unit');
bindFilter('sortSelect', 'sort');
bindFilter('mineOnly', 'mineOnly', true);

$('clearFiltersBtn').addEventListener('click', () => {
  Object.assign(filters, { q: '', severity: '', priority: '', type: '', status: '', user: '', unit: '', sort: 'newest', mineOnly: false });
  $('search').value = ''; $('severityFilter').value = ''; $('priorityFilter').value = '';
  $('typeFilter').value = ''; $('statusFilter').value = ''; $('userFilter').value = ''; $('unitFilter').value = ''; $('sortSelect').value = 'newest'; $('mineOnly').checked = false;
  saveFilters(); render();
});
$('expandAllBtn').addEventListener('click', () => { applyFilters().forEach((b) => expanded.add(b.bugId)); saveExpanded(); render(); });
$('shrinkAllBtn').addEventListener('click', () => { applyFilters().forEach((b) => expanded.delete(b.bugId)); saveExpanded(); render(); });
$('refreshBtn').addEventListener('click', () => loadBugs().catch((err) => { $('empty').textContent = 'Error: ' + err.message; }));

$('list').addEventListener('click', async (e) => {
  const toggleId = e.target.getAttribute('data-toggle');
  if (toggleId) {
    expanded.has(toggleId) ? expanded.delete(toggleId) : expanded.add(toggleId);
    saveExpanded(); render();
    const card = $('bug-' + CSS.escape(toggleId));
    if (card) card.scrollIntoView({ block: 'nearest' });
    return;
  }
  const editId = e.target.getAttribute('data-edit');
  if (editId) {
    const b = bugs.find((x) => x.bugId === editId);
    if (b) startEdit(b);
    return;
  }
  const delId = e.target.getAttribute('data-delete');
  if (delId) {
    if (!confirm('Delete ' + delId + ' and its photos? This step cannot be undone.')) return;
    const res = await fetch('/api/bugs/' + encodeURIComponent(delId), { method: 'DELETE' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { alert(data.error || 'Delete failed.'); return; }
    expanded.delete(delId); saveExpanded();
    if (editingId === delId) resetFormForNew();
    await loadBugs();
  }
});
$('list').addEventListener('change', async (e) => {
  const id = e.target.getAttribute('data-status');
  if (!id) return;
  const res = await fetch('/api/bugs/' + encodeURIComponent(id) + '/status', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: e.target.value }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) { alert(data.error || 'Status change failed.'); }
  await loadBugs();
});

// ---------- Load ----------
async function loadDirectory() {
  try {
    const res = await fetch('/api/directory');
    if (!res.ok) return;
    directory = await res.json();
    const fill = (id, items, label) => {
      const el = $(id); if (!el) return;
      const current = filters[id === 'userFilter' ? 'user' : 'unit'] || '';
      el.innerHTML = '<option value="">' + label + '</option>' + items.map((x) => '<option value="' + esc(x.value) + '">' + esc(x.label) + '</option>').join('');
      el.value = current;
    };
    const seenUsers = new Set();
    fill('userFilter', (directory.users || []).map((u) => ({ value: u.name, label: u.name + (u.unit ? ' — ' + u.unit : '') })).filter((x) => { if (seenUsers.has(x.value)) return false; seenUsers.add(x.value); return true; }), 'All users');
    const unitNames = [...new Set((directory.units || []).map((u) => u.name).concat((directory.users || []).map((u) => u.unit).filter(Boolean)))]
      .concat(bugs.map((b) => bugUnit(b)).filter(Boolean));
    fill('unitFilter', [...new Set(unitNames)].map((n) => ({ value: n, label: n })), 'All units');
    fillTestedSelectors();
    try {
      const picked = localStorage.getItem('tms_picked_tester');
      if (picked && directoryUserByUsername(picked)) {
        localStorage.removeItem('tms_picked_tester');
        const us = $('testedUserSelect');
        if (us) { us.value = picked; syncTestedFromSelect(true); saveDraft(); }
      }
    } catch (_) {}
  } catch (_) {}
}
async function loadBugs() {
  const res = await fetch('/api/bugs');
  if (res.status === 401) { showAuth(); return; }
  bugs = await res.json();
  await loadDirectory();
  render();
}

restoreDraft();
showAuth();
fetch('/api/auth/me')
  .then((r) => (r.ok ? r.json() : null))
  .then((data) => { if (data && data.user) showApp(data.user); })
  .catch(() => {});
